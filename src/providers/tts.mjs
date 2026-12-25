/**
 * Consistent-voice deterministic TTS adapters (pinned voice continuity).
 * Supports:
 *   - openai-tts   (OPENAI_API_KEY + optional OPENAI_BASE_URL, returns 24kHz PCM -> resampled to 48kHz PCM16)
 *   - windows-sapi (Zero API key local Windows SpeechSynthesizer -> 48kHz PCM16 WAV)
 */
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { ProviderError } from './errors.mjs';
import { decodeWavPcm16 } from './util.mjs';

const exec = promisify(execFile);
const TARGET_SAMPLE_RATE = 48000;

export function resamplePcm16Mono(pcm, fromRate, toRate = TARGET_SAMPLE_RATE) {
  if (fromRate === toRate) return pcm;
  const srcCount = Math.floor(pcm.length / 2);
  if (srcCount < 2) return Buffer.alloc(0);
  const dstCount = Math.max(1, Math.round(srcCount * (toRate / fromRate)));
  const out = Buffer.alloc(dstCount * 2);
  const ratio = (srcCount - 1) / Math.max(1, dstCount - 1);
  for (let i = 0; i < dstCount; i += 1) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const s0 = pcm.readInt16LE(idx * 2);
    const s1 = pcm.readInt16LE(Math.min(srcCount - 1, idx + 1) * 2);
    const value = Math.max(-32768, Math.min(32767, Math.round(s0 + (s1 - s0) * frac)));
    out.writeInt16LE(value, i * 2);
  }
  return out;
}

export function ttsReadiness(settings = {}, { env = process.env, platform = process.platform } = {}) {
  const provider = String(settings.narrationProvider || 'codex').trim().toLowerCase();
  if (provider === 'openai-tts') {
    const ready = Boolean(env.OPENAI_API_KEY);
    return {
      ready,
      provider,
      voice: settings.ttsVoice || 'alloy',
      issues: ready ? [] : ['Set OPENAI_API_KEY in the environment to use openai-tts narration.'],
    };
  }
  if (provider === 'windows-sapi') {
    const ready = platform === 'win32';
    return {
      ready,
      provider,
      voice: settings.ttsVoice || 'default',
      issues: ready ? [] : ['windows-sapi narration requires Windows PowerShell SpeechSynthesizer.'],
    };
  }
  return { ready: false, provider, voice: null, issues: [`Unsupported TTS provider: ${provider}.`] };
}

export async function synthesizeTtsScene({ scene, settings = {}, signal, fetcher = fetch } = {}) {
  if (signal?.aborted) throw new ProviderError('ABORTED', 'Narration synthesis cancelled.');
  const provider = String(settings.narrationProvider || '').trim().toLowerCase();
  const text = String(scene?.narration || '').trim();
  if (!text) throw new ProviderError('INVALID_INPUT', 'Scene narration text is required.');

  if (provider === 'openai-tts') {
    const key = process.env.OPENAI_API_KEY;
    if (!key) throw new ProviderError('PROVIDER_UNAVAILABLE', 'OPENAI_API_KEY is not set for openai-tts.');
    const base = (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
    const voice = String(settings.ttsVoice || 'alloy').trim();
    const model = String(settings.ttsModel || process.env.UW_TTS_MODEL || 'gpt-4o-mini-tts').trim();
    const response = await fetcher(`${base}/audio/speech`, {
      method: 'POST',
      signal,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({ model, voice, input: text, response_format: 'pcm' }),
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      throw new ProviderError('PROVIDER_FAILED', `openai-tts HTTP ${response.status}: ${detail.slice(0, 300)}`);
    }
    const rawPcm = Buffer.from(await response.arrayBuffer());
    if (!rawPcm.length || rawPcm.length % 2 !== 0) {
      throw new ProviderError('INVALID_PROVIDER_OUTPUT', 'openai-tts returned invalid PCM16 audio.');
    }
    const pcm = resamplePcm16Mono(rawPcm, 24000, TARGET_SAMPLE_RATE);
    return { pcm, sampleRate: TARGET_SAMPLE_RATE, provider, voice, model, voiceContinuity: 'pinned' };
  }

  if (provider === 'windows-sapi') {
    if (process.platform !== 'win32') throw new ProviderError('PROVIDER_UNAVAILABLE', 'windows-sapi requires Windows.');
    const voice = String(settings.ttsVoice || '').trim();
    const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'wvs-sapi-'));
    const outFile = path.join(dir, 'scene.wav');
    const txtFile = path.join(dir, 'scene.txt');
    try {
      await fsp.writeFile(txtFile, text, 'utf8');
      const script = [
        "$ErrorActionPreference='Stop'",
        'Add-Type -AssemblyName System.Speech',
        '$s = New-Object System.Speech.Synthesis.SpeechSynthesizer',
        voice ? `$s.SelectVoice(${JSON.stringify(voice)})` : '',
        `$fmt = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(${TARGET_SAMPLE_RATE}, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)`,
        `$s.SetOutputToWaveFile(${JSON.stringify(outFile)}, $fmt)`,
        `$s.Speak((Get-Content -LiteralPath ${JSON.stringify(txtFile)} -Raw -Encoding UTF8))`,
        '$s.Dispose()',
      ].filter(Boolean).join('; ');
      await exec('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, timeout: 120000 });
      const wavBytes = await fsp.readFile(outFile);
      const decoded = decodeWavPcm16(wavBytes);
      const pcm = resamplePcm16Mono(decoded.pcm, decoded.sampleRate, TARGET_SAMPLE_RATE);
      return { pcm, sampleRate: TARGET_SAMPLE_RATE, provider, voice: voice || 'windows-default', model: 'System.Speech', voiceContinuity: 'pinned' };
    } finally {
      await fsp.rm(dir, { recursive: true, force: true });
    }
  }

  throw new ProviderError('INVALID_INPUT', `Unsupported TTS provider: ${provider}`);
}
