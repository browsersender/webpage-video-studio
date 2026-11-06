import { spawn } from 'node:child_process';
import { ProviderError } from './errors.mjs';
import { CHATGPT_CODEX_ENDPOINT, codexCapabilityStatus, codexExecEnvironment } from './codex.mjs';
import { redactError } from './util.mjs';

// The isolated ChatGPT session needs native realtime transport; inherited
// text-router URLs may accept model calls but cannot negotiate realtime audio.

export class CodexAppServer {
  constructor(settings = {}, capability = 'narration') {
    const containment = codexCapabilityStatus(settings, capability, { checkLogin: false });
    if (!containment.ready) throw new ProviderError('PROVIDER_UNAVAILABLE', containment.issue);
    const runtime = containment.runtime;
    this.runtime = runtime;
    this.capabilityProfile = containment.profile;
    this.nextId = 1;
    this.pending = new Map();
    this.events = [];
    this.deniedRequests = [];
    this.stderr = '';
    const args = [
      ...runtime.launcher.args,
      'app-server', '--listen', 'stdio://',
      '-c', 'forced_login_method=chatgpt', '-c', 'model_provider=openai',
      '-c', `openai_base_url=${JSON.stringify(CHATGPT_CODEX_ENDPOINT)}`,
      '-c', 'approval_policy=never', '-c', 'sandbox_mode=read-only',
      '-c', 'mcp_servers={}', '-c', 'shell_environment_policy.inherit=none',
      '--strict-config', ...containment.args,
    ];
    this.child = spawn(runtime.launcher.command, args, {
      env: codexExecEnvironment(runtime),
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });
    this.child.stdout.setEncoding('utf8');
    this.child.stderr.setEncoding('utf8');
    let buffer = '';
    this.child.stdout.on('data', chunk => {
      buffer += chunk;
      for (let at = buffer.indexOf('\n'); at >= 0; at = buffer.indexOf('\n')) {
        const line = buffer.slice(0, at).trim();
        buffer = buffer.slice(at + 1);
        if (line) this.#message(line);
      }
    });
    this.child.stderr.on('data', chunk => { this.stderr = redactError((this.stderr + chunk).slice(-4000)); });
    this.child.on('error', error => this.#failAll(new ProviderError('PROVIDER_FAILED', `Codex app-server failed: ${error.message}`)));
    this.child.on('exit', code => this.#failAll(new ProviderError('PROVIDER_FAILED', `Codex app-server exited ${code ?? '?'}: ${this.stderr || '(no diagnostic)'}`)));
  }

  #write(value) {
    if (!this.child.stdin.writable) throw new ProviderError('PROVIDER_FAILED', 'Codex app-server input is closed.');
    this.child.stdin.write(`${JSON.stringify(value)}\n`);
  }

  #message(line) {
    let message;
    try { message = JSON.parse(line); } catch { return; }
    if (message.id !== undefined && (message.result !== undefined || message.error !== undefined) && !message.method) {
      const pending = this.pending.get(String(message.id));
      if (!pending) return;
      this.pending.delete(String(message.id));
      clearTimeout(pending.timer);
      if (message.error) pending.reject(new ProviderError('PROVIDER_FAILED', `Codex app-server ${pending.method} failed: ${redactError(message.error.message || JSON.stringify(message.error))}`));
      else pending.resolve(message.result);
      return;
    }
    if (message.id !== undefined && message.method) {
      this.deniedRequests.push(String(message.method));
      this.#write({ id: message.id, error: { code: -32601, message: 'Webpage Video Studio narration denies all server-initiated requests.' } });
      return;
    }
    if (message.method) {
      this.events.push(message);
      this.onEvent?.(message);
    }
  }

  #failAll(error) {
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(error);
    }
    this.pending.clear();
  }

  call(method, params = {}, timeoutMs = 30000) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(String(id));
        reject(new ProviderError('PROVIDER_FAILED', `Codex app-server ${method} timed out.`));
      }, timeoutMs);
      timer.unref?.();
      this.pending.set(String(id), { method, resolve, reject, timer });
      try { this.#write({ id, method, params }); }
      catch (error) { clearTimeout(timer); this.pending.delete(String(id)); reject(error); }
    });
  }

  notify(method, params = {}) {
    this.#write({ method, params });
  }

  async initialize() {
    await this.call('initialize', { clientInfo: { name: 'webpage-video-studio', title: 'Webpage Video Studio narration', version: '0.1.0' }, capabilities: { experimentalApi: true } });
    this.notify('initialized', {});
  }

  close() {
    try { this.child.stdin.end(); } catch { /* best effort */ }
    try { this.child.kill(); } catch { /* best effort */ }
  }
}
