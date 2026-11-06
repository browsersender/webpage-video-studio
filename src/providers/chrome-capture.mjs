import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { ProviderError } from './errors.mjs';
import { minimalChildEnv, redactError, resolveExecutable, sleep } from './util.mjs';

const WINDOWS_CHROME = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
];

export function resolveChrome(settings = {}) {
  if (settings.chromePath) return resolveExecutable(settings.chromePath, null);
  const fromPath = resolveExecutable(null, 'chrome') || resolveExecutable(null, 'google-chrome');
  if (fromPath) return fromPath;
  return WINDOWS_CHROME.find(file => fs.existsSync(file)) || null;
}

async function removeOwnedProfile(profile) {
  const temp = await fsp.realpath(os.tmpdir());
  const actual = await fsp.realpath(profile).catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return null;
  });
  if (!actual) return;
  if (path.relative(temp, path.dirname(actual)) !== '' || !/^wvs-chrome-[\w-]+$/u.test(path.basename(actual)) ||
      (await fsp.lstat(profile)).isSymbolicLink()) throw new Error('Refused to clean a path outside the narration temp profile.');
  await fsp.rm(actual, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}

class CdpClient {
  constructor(url) {
    if (typeof WebSocket !== 'function') throw new ProviderError('PROVIDER_UNAVAILABLE', 'Node WebSocket support is required for the Chrome narration transport.');
    this.socket = new WebSocket(url);
    this.nextId = 1;
    this.pending = new Map();
  }
  async open() {
    if (this.socket.readyState === WebSocket.OPEN) return;
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new ProviderError('PROVIDER_UNAVAILABLE', 'Chrome DevTools connection timed out.')), 10000);
      this.socket.addEventListener('open', () => { clearTimeout(timer); resolve(); }, { once: true });
      this.socket.addEventListener('error', () => { clearTimeout(timer); reject(new ProviderError('PROVIDER_UNAVAILABLE', 'Chrome DevTools connection failed.')); }, { once: true });
    });
    this.socket.addEventListener('message', event => {
      let message;
      try { message = JSON.parse(String(event.data)); } catch { return; }
      if (!message.id) return;
      const pending = this.pending.get(message.id);
      if (!pending) return;
      this.pending.delete(message.id);
      clearTimeout(pending.timer);
      if (message.error) pending.reject(new ProviderError('PROVIDER_FAILED', `Chrome ${pending.method} failed: ${message.error.message}`));
      else pending.resolve(message.result);
    });
  }
  call(method, params = {}, timeoutMs = 30000) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(new ProviderError('PROVIDER_FAILED', `Chrome ${method} timed out.`)); }, timeoutMs);
      this.pending.set(id, { method, resolve, reject, timer });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }
  async evaluate(expression, timeoutMs = 30000) {
    const result = await this.call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true }, timeoutMs);
    if (result.exceptionDetails) throw new ProviderError('PROVIDER_FAILED', `Chrome capture expression failed: ${result.exceptionDetails.text || 'unknown error'}`);
    return result.result?.value;
  }
  close() { try { this.socket.close(); } catch { /* best effort */ } }
}

export async function launchCaptureChrome(settings = {}, signal) {
  const executable = resolveChrome(settings);
  if (!executable) throw new ProviderError('PROVIDER_UNAVAILABLE', 'Google Chrome is unavailable for subscription narration.');
  const profile = await fsp.mkdtemp(path.join(os.tmpdir(), 'wvs-chrome-'));
  const child = spawn(executable, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--autoplay-policy=no-user-gesture-required', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank',
  ], { env: minimalChildEnv(), stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
  const exited = new Promise(resolve => child.once('close', resolve));
  let closed = false;
  const close = async cdp => {
    if (closed) return;
    closed = true;
    if (cdp && child.exitCode === null && child.signalCode === null) {
      try { await cdp.call('Browser.close', {}, 3000); } catch { /* browser may exit before responding */ }
    }
    cdp?.close();
    if (child.exitCode === null && child.signalCode === null) {
      await Promise.race([exited, sleep(1500)]);
      if (child.exitCode === null && child.signalCode === null) {
        try { child.kill(); } catch { /* wait for the owned process to close */ }
      }
    }
    await Promise.race([exited, sleep(4000)]);
    await removeOwnedProfile(profile);
  };
  child.stderr.setEncoding('utf8');
  let stderr = '';
  let browserWs = null;
  child.stderr.on('data', chunk => {
    stderr = (stderr + chunk).slice(-8000);
    const match = stderr.match(/DevTools listening on (ws:\/\/[^\s]+)/u);
    if (match) browserWs = match[1];
  });
  const deadline = Date.now() + 20000;
  while (!browserWs && child.exitCode === null && Date.now() < deadline) {
    if (signal?.aborted) break;
    await sleep(100, signal);
  }
  if (!browserWs) {
    await close().catch(() => {});
    throw new ProviderError('PROVIDER_UNAVAILABLE', `Chrome DevTools did not start: ${redactError(stderr) || '(no diagnostic)'}`);
  }
  const endpoint = new URL(browserWs);
  let pageTarget = null;
  for (let attempt = 0; attempt < 50 && !pageTarget; attempt += 1) {
    try {
      const response = await fetch(`http://${endpoint.host}/json/list`);
      const targets = await response.json();
      pageTarget = targets.find(target => target.type === 'page' && target.webSocketDebuggerUrl);
    } catch { /* Chrome may still be starting */ }
    if (!pageTarget) await sleep(100, signal);
  }
  if (!pageTarget) {
    await close().catch(() => {});
    throw new ProviderError('PROVIDER_UNAVAILABLE', 'Chrome opened but exposed no capturable page.');
  }
  const cdp = new CdpClient(pageTarget.webSocketDebuggerUrl);
  try {
    await cdp.open();
    await cdp.call('Runtime.enable');
  } catch (error) {
    await close(cdp).catch(() => {});
    throw error;
  }
  return {
    cdp,
    child,
    executable,
    close: () => close(cdp),
  };
}

export const CAPTURE_INIT_EXPRESSION = String.raw`(async () => {
  const g = globalThis;
  const ctx = new AudioContext({sampleRate:48000}); await ctx.resume();
  const peer = new RTCPeerConnection(); const channel = peer.createDataChannel('oai-events');
  const state = g.__wvsNarration = {ctx,peer,channel,pcm:[],samples:0,sampleRate:ctx.sampleRate,lastSound:0,armed:false,preCue:false,events:[],models:[],voices:[],graphReady:false,error:null};
  const destination=ctx.createMediaStreamDestination(), zero=ctx.createConstantSource(); zero.offset.value=0; zero.connect(destination); zero.start(); peer.addTrack(destination.stream.getAudioTracks()[0],destination.stream);
  peer.ontrack=e=>{const stream=e.streams[0]||new MediaStream([e.track]); const audio=document.createElement('audio'); audio.autoplay=true; audio.volume=0; audio.srcObject=stream; document.body.appendChild(audio); audio.play().catch(()=>{}); const input=ctx.createMediaStreamSource(stream), processor=ctx.createScriptProcessor(4096,1,1), mute=ctx.createGain(); mute.gain.value=0; processor.onaudioprocess=event=>{const data=new Float32Array(event.inputBuffer.getChannelData(0)); state.pcm.push(data); state.samples+=data.length; let power=0; for(const value of data)power+=value*value; if(Math.sqrt(power/data.length)>0.002){if(!state.armed)state.preCue=true;state.lastSound=performance.now();}}; input.connect(processor);processor.connect(mute);mute.connect(ctx.destination);state.processor=processor;state.graphReady=true;};
  channel.onerror=()=>{state.error='data-channel-error';}; channel.onmessage=e=>{try{const value=JSON.parse(e.data); const candidates=[value,value.session,value.response,value.item,value.turn].filter(Boolean); for(const object of candidates){if(typeof object.model==='string')state.models.push(object.model);if(typeof object.voice==='string')state.voices.push(object.voice);} const transcript=value.turn?.transcript??value.item?.transcript??value.item?.text??value.transcript??value.text??(typeof value.delta==='string'?value.delta:null); if(typeof transcript==='string'&&/transcript|turn\.done|response\.done/i.test(value.type||''))state.events.push({type:value.type,text:transcript,afterCue:state.armed}); if(value.type==='error')state.error=String(value.error?.message||value.message||'realtime error');}catch{}};
  await peer.setLocalDescription(await peer.createOffer()); return peer.localDescription.sdp;
})()`;

export function jsString(value) { return JSON.stringify(String(value)); }
