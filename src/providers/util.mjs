import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { ProviderError } from './errors.mjs';

export const SOURCE_REVISION = '4c6e244f14d14005d6d375d94358b72243657702';
export const PROVIDER_VERSION = 1;
export const DEFAULT_MAX_JOB_BYTES = 256 * 1024 * 1024;

function canonical(value, seen = new Set()) {
  if (value === null || typeof value !== 'object') {
    if (typeof value === 'number' && !Number.isFinite(value)) throw new TypeError('Only finite JSON values can be fingerprinted.');
    return value;
  }
  if (seen.has(value)) throw new TypeError('Cyclic values cannot be fingerprinted.');
  seen.add(value);
  const result = Array.isArray(value)
    ? value.map(item => canonical(item, seen))
    : Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key], seen)]));
  seen.delete(value);
  return result;
}

export function stableJson(value) {
  return JSON.stringify(canonical(value));
}

export function sha256(value) {
  return crypto.createHash('sha256').update(Buffer.isBuffer(value) ? value : String(value)).digest('hex');
}

export function fingerprint(value) {
  return sha256(stableJson(value));
}

export async function fileIdentity(file) {
  const stat = await fsp.stat(file);
  if (!stat.isFile()) throw new ProviderError('INVALID_ASSET', `${file} is not a regular file.`);
  const bytes = await fsp.readFile(file);
  return { path: path.resolve(file), sha256: sha256(bytes), bytes: stat.size };
}

async function directoryUsage(root) {
  let total = 0;
  const visit = async current => {
    let entries;
    try { entries = await fsp.readdir(current, { withFileTypes: true }); }
    catch (error) { if (error.code === 'ENOENT') return; throw error; }
    for (const entry of entries) {
      const file = path.join(current, entry.name);
      const stat = await fsp.lstat(file);
      if (stat.isSymbolicLink()) throw new ProviderError('INVALID_PATH', `Job output contains a symbolic link and cannot be budgeted safely: ${file}`);
      if (stat.isDirectory()) await visit(file);
      else if (stat.isFile()) total += stat.size;
    }
  };
  await visit(path.resolve(root));
  return total;
}

function jobLimit(settings = {}) {
  const value = settings.maxJobBytes == null ? DEFAULT_MAX_JOB_BYTES : Number(settings.maxJobBytes);
  if (!Number.isSafeInteger(value) || value < 1) throw new ProviderError('INVALID_INPUT', 'maxJobBytes must be a positive safe integer.');
  return value;
}

export async function jobBudget(outputDir, settings = {}, { destination = null, newBytes = 0, label = 'Provider asset' } = {}) {
  const root = path.resolve(outputDir);
  const limitBytes = jobLimit(settings);
  const usedBytes = await directoryUsage(root);
  let existingBytes = 0;
  if (destination) {
    const target = requireContained(root, destination, 'Budgeted asset path');
    try {
      const stat = await fsp.lstat(target);
      if (!stat.isFile() || stat.isSymbolicLink()) throw new ProviderError('INVALID_PATH', `Budgeted asset path is not a regular file: ${target}`);
      existingBytes = stat.size;
    } catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  const addition = Number(newBytes);
  if (!Number.isSafeInteger(addition) || addition < 0) throw new ProviderError('INVALID_INPUT', 'Budgeted asset bytes must be a nonnegative safe integer.');
  const projectedBytes = usedBytes - existingBytes + addition;
  if (projectedBytes > limitBytes) throw new ProviderError('STORAGE_LIMIT', `${label} would use ${projectedBytes} bytes in a job limited to ${limitBytes} bytes.`, { usedBytes, existingBytes, newBytes: addition, limitBytes });
  return { usedBytes, existingBytes, newBytes: addition, projectedBytes, limitBytes, remainingBytes: limitBytes - (usedBytes - existingBytes) };
}

export function contained(root, target) {
  const base = path.resolve(root);
  const resolved = path.resolve(target);
  const relative = path.relative(base, resolved);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

export function requireContained(root, target, label = 'path') {
  if (!contained(root, target)) throw new ProviderError('INVALID_PATH', `${label} escapes the job output directory.`);
  return path.resolve(target);
}

export function simpleId(value, label = 'identifier') {
  const result = String(value || '');
  if (!/^[-\w]{1,80}$/u.test(result)) throw new ProviderError('INVALID_INPUT', `${label} must be a simple 1-80 character identifier.`);
  return result;
}

export async function readJson(file) {
  try {
    return JSON.parse(await fsp.readFile(file, 'utf8'));
  } catch (error) {
    if (error?.code === 'ENOENT') return null;
    throw new ProviderError('INVALID_RECEIPT', `Could not read ${file}: ${error.message}`, { file }, { cause: error });
  }
}

export async function writeJsonDurable(file, value) {
  await fsp.mkdir(path.dirname(file), { recursive: true });
  const body = `${JSON.stringify(value, null, 2)}\n`;
  const handle = await fsp.open(file, 'w', 0o600);
  try {
    await handle.writeFile(body, 'utf8');
    await handle.sync();
  } finally {
    await handle.close();
  }
  return value;
}

export function writeJsonSyncDurable(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const handle = fs.openSync(file, 'w', 0o600);
  try {
    fs.writeFileSync(handle, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
    fs.fsyncSync(handle);
  } finally {
    fs.closeSync(handle);
  }
  return value;
}

export async function writeExclusive(file, bytes) {
  await fsp.mkdir(path.dirname(file), { recursive: true });
  const handle = await fsp.open(file, 'wx', 0o600);
  try {
    await handle.writeFile(bytes);
    await handle.sync();
  } finally {
    await handle.close();
  }
}

export async function copyVerified(source, destination, expectedSha256 = null) {
  const bytes = await fsp.readFile(source);
  const digest = sha256(bytes);
  if (expectedSha256 && digest !== expectedSha256) throw new ProviderError('INVALID_ASSET', `Source bytes changed before admission: ${source}`);
  try {
    await writeExclusive(destination, bytes);
  } catch (error) {
    if (error?.code !== 'EEXIST') throw error;
    const existing = await fileIdentity(destination);
    if (existing.sha256 !== digest) throw new ProviderError('INVALID_ASSET', `Existing asset does not match the provider output: ${destination}`);
  }
  return fileIdentity(destination);
}

export function redactError(value) {
  return String(value || '')
    .replace(/\bBearer\s+[^\s,;]+/giu, 'Bearer [redacted]')
    .replace(/\b(?:sk|sess|rk)-[\w-]{8,}/giu, '[redacted]')
    .replace(/(["']?\b(?:token|api[-_ ]?key|authorization|cookie|password|client_secret)\b["']?\s*[:=]\s*)[^\s,;]+/giu, '$1[redacted]')
    .slice(-2000);
}

export function minimalChildEnv(source = process.env, additions = {}) {
  const allowed = new Set([
    'SystemRoot', 'SYSTEMROOT', 'WINDIR', 'ComSpec', 'COMSPEC', 'PATHEXT', 'PATH', 'Path',
    'TEMP', 'TMP', 'TMPDIR', 'USERPROFILE', 'HOMEDRIVE', 'HOMEPATH', 'LOCALAPPDATA', 'APPDATA',
    'PROGRAMDATA', 'ProgramFiles', 'PROGRAMFILES', 'ProgramFiles(x86)', 'PROGRAMFILES(X86)',
    'NUMBER_OF_PROCESSORS', 'PROCESSOR_ARCHITECTURE', 'PROCESSOR_IDENTIFIER', 'LANG', 'LC_ALL',
  ]);
  const result = {};
  for (const [key, value] of Object.entries(source || {})) if (allowed.has(key) && typeof value === 'string') result[key] = value;
  for (const [key, value] of Object.entries(additions)) if (value !== undefined && value !== null) result[key] = String(value);
  return result;
}

export function scrubPaidProviderEnv(source = process.env) {
  return minimalChildEnv(source);
}

function executableNames(name) {
  if (process.platform !== 'win32') return [name];
  if (/\.[a-z0-9]+$/iu.test(name)) return [name];
  return [`${name}.exe`, `${name}.cmd`, `${name}.bat`, `${name}.ps1`, name];
}

export function resolveExecutable(configured, fallback) {
  const requested = String(configured || fallback || '').trim();
  if (!requested) return null;
  if (path.isAbsolute(requested) || requested.includes('/') || requested.includes('\\')) {
    const absolute = path.resolve(requested);
    return fs.existsSync(absolute) && fs.statSync(absolute).isFile() ? absolute : null;
  }
  const entries = String(process.env.PATH || process.env.Path || '').split(path.delimiter).filter(Boolean);
  for (const directory of entries) {
    for (const name of executableNames(requested)) {
      const candidate = path.join(directory, name);
      try { if (fs.statSync(candidate).isFile()) return candidate; } catch { /* keep searching */ }
    }
  }
  return null;
}

export function launcherFor(executable) {
  const lower = executable.toLowerCase();
  if (/\.(?:c|m)?js$/u.test(lower)) return { command: process.execPath, args: [executable], label: executable };
  if (lower.endsWith('.cmd') || lower.endsWith('.bat') || lower.endsWith('.ps1')) {
    const entry = path.join(path.dirname(executable), 'node_modules', '@openai', 'codex', 'bin', 'codex.js');
    if (fs.existsSync(entry)) return { command: process.execPath, args: [entry], label: entry };
    if (lower.endsWith('.ps1')) return null;
    return { command: 'cmd.exe', args: ['/d', '/s', '/c', executable], label: executable };
  }
  return { command: executable, args: [], label: executable };
}

export function probeExecutable(executable, args = ['--version'], timeoutMs = 10000, env = minimalChildEnv()) {
  if (!executable) return null;
  const launcher = launcherFor(executable);
  if (!launcher) return null;
  try {
    const result = spawnSync(launcher.command, [...launcher.args, ...args], { encoding: 'utf8', windowsHide: true, timeout: timeoutMs, env });
    if (result.status !== 0) return null;
    return String(result.stdout || result.stderr || '').trim() || null;
  } catch {
    return null;
  }
}

export function assertDispatchFreeSpace(requiredBytes, label = 'External provider dispatch') {
  const required = Number(requiredBytes);
  if (!Number.isSafeInteger(required) || required < 1) throw new ProviderError('INVALID_INPUT', 'Dispatch free-space floor is invalid.');
  const probePath = process.env.SystemRoot || process.env.SYSTEMROOT || os.tmpdir();
  let availableBytes;
  try {
    const stat = fs.statfsSync(probePath);
    availableBytes = Number(stat.bavail) * Number(stat.bsize);
  } catch (error) {
    throw new ProviderError('PROVIDER_UNAVAILABLE', `${label} cannot verify free space on the system volume: ${error.message}`);
  }
  if (!Number.isFinite(availableBytes) || availableBytes < required) throw new ProviderError('PROVIDER_UNAVAILABLE', `${label} requires at least ${required} free bytes on the system volume; measured ${Number.isFinite(availableBytes) ? availableBytes : 'unknown'}.`);
  return { path: path.resolve(probePath), availableBytes, requiredBytes: required, checkedAt: new Date().toISOString() };
}

export async function runProcess({ launcher, args, cwd, env, input, signal, timeoutMs = 600000, maxStdoutBytes = 8 * 1024 * 1024, onStdoutLine, onSpawn, unknownAfterSpawn = false }) {
  if (signal?.aborted) throw new ProviderError('ABORTED', 'Operation was cancelled before the child process started.');
  if (!Number.isSafeInteger(maxStdoutBytes) || maxStdoutBytes < 1024) throw new ProviderError('INVALID_INPUT', 'maxStdoutBytes must be an integer of at least 1024 bytes.');
  return new Promise((resolve, reject) => {
    let child;
    try {
      child = spawn(launcher.command, [...launcher.args, ...args], { cwd, env: env || minimalChildEnv(), stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    } catch (error) {
      reject(new ProviderError('PROVIDER_UNAVAILABLE', `Could not start ${launcher.label}: ${error.message}`, undefined, { cause: error }));
      return;
    }
    onSpawn?.(child);
    let stdout = '';
    let stderr = '';
    let lineBuffer = '';
    let settled = false;
    let timedOut = false;
    let cancelled = false;
    let stdoutBytes = 0;
    let stdoutOverflow = false;
    const kill = () => {
      if (!child.pid) return;
      if (process.platform === 'win32') {
        try { spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { env: minimalChildEnv(), windowsHide: true, timeout: 10000 }); } catch { /* best effort */ }
      } else {
        try { child.kill('SIGKILL'); } catch { /* best effort */ }
      }
    };
    const timer = setTimeout(() => { timedOut = true; kill(); }, timeoutMs);
    timer.unref?.();
    const abort = () => { cancelled = true; kill(); };
    signal?.addEventListener('abort', abort, { once: true });
    const finish = callback => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      callback();
    };
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', chunk => {
      if (stdoutOverflow) return;
      stdoutBytes += Buffer.byteLength(chunk, 'utf8');
      if (stdoutBytes > maxStdoutBytes) {
        stdoutOverflow = true;
        stdout = '';
        lineBuffer = '';
        kill();
        return;
      }
      stdout += chunk;
      lineBuffer += chunk;
      for (let at = lineBuffer.indexOf('\n'); at >= 0; at = lineBuffer.indexOf('\n')) {
        const line = lineBuffer.slice(0, at);
        lineBuffer = lineBuffer.slice(at + 1);
        onStdoutLine?.(line);
      }
    });
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', chunk => { stderr = (stderr + chunk).slice(-8000); });
    child.on('error', error => finish(() => reject(new ProviderError(unknownAfterSpawn ? 'UNKNOWN_OUTCOME' : 'PROVIDER_FAILED', `${launcher.label} failed: ${error.message}`, undefined, { cause: error }))));
    child.on('close', code => finish(() => {
      if (stdoutOverflow) {
        reject(new ProviderError('UNKNOWN_OUTCOME', `${launcher.label} exceeded the ${maxStdoutBytes}-byte stdout safety limit and was terminated; reconcile durable state before retrying.`, { maxStdoutBytes }));
        return;
      }
      if (lineBuffer) onStdoutLine?.(lineBuffer);
      resolve({ code, stdout, stderr: redactError(stderr), timedOut, cancelled, pid: child.pid });
    }));
    try { child.stdin.end(input ?? ''); } catch (error) { finish(() => reject(new ProviderError('PROVIDER_FAILED', `Could not send input to ${launcher.label}: ${error.message}`))); }
  });
}

export function pngDimensions(bytes) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (!Buffer.isBuffer(bytes) || bytes.length < 24 || !bytes.subarray(0, 8).equals(signature) || bytes.subarray(12, 16).toString('ascii') !== 'IHDR') return null;
  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  return width > 0 && height > 0 ? { width, height } : null;
}

export function assertPng(bytes, requested = { width: 1280, height: 720 }) {
  const actual = pngDimensions(bytes);
  if (!actual) throw new ProviderError('INVALID_ASSET', 'Native image output is not a decodable PNG header.');
  const wantedAspect = requested.width / requested.height;
  const actualAspect = actual.width / actual.height;
  if (Math.abs(actualAspect - wantedAspect) / wantedAspect > 0.05) throw new ProviderError('INVALID_ASSET', `Image aspect ${actual.width}x${actual.height} does not match ${requested.width}x${requested.height}.`);
  if (Math.min(actual.width, actual.height) < Math.min(requested.width, requested.height) * 0.5) throw new ProviderError('INVALID_ASSET', `Image ${actual.width}x${actual.height} is below the requested resolution floor.`);
  return actual;
}

export function encodeWavPcm16(pcm, sampleRate = 48000) {
  if (!Buffer.isBuffer(pcm) || pcm.length % 2 || !Number.isInteger(sampleRate) || sampleRate < 8000) throw new ProviderError('INVALID_AUDIO', 'PCM16 audio is malformed.');
  const header = Buffer.alloc(44);
  header.write('RIFF', 0); header.writeUInt32LE(36 + pcm.length, 4); header.write('WAVE', 8);
  header.write('fmt ', 12); header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20); header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24); header.writeUInt32LE(sampleRate * 2, 28); header.writeUInt16LE(2, 32); header.writeUInt16LE(16, 34);
  header.write('data', 36); header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

export function decodeWavPcm16(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 44 || bytes.subarray(0, 4).toString() !== 'RIFF' || bytes.subarray(8, 12).toString() !== 'WAVE') throw new ProviderError('INVALID_AUDIO', 'Narration is not a WAV file.');
  const sampleRate = bytes.readUInt32LE(24);
  const channels = bytes.readUInt16LE(22);
  const bits = bytes.readUInt16LE(34);
  const dataAt = bytes.indexOf(Buffer.from('data'), 12);
  if (channels !== 1 || bits !== 16 || dataAt < 0 || dataAt + 8 > bytes.length) throw new ProviderError('INVALID_AUDIO', 'Narration must be mono PCM16 WAV.');
  const length = bytes.readUInt32LE(dataAt + 4);
  const pcm = bytes.subarray(dataAt + 8, dataAt + 8 + length);
  if (pcm.length !== length || pcm.length % 2) throw new ProviderError('INVALID_AUDIO', 'Narration WAV data is truncated.');
  return { sampleRate, pcm, samples: pcm.length / 2, durationSeconds: pcm.length / 2 / sampleRate };
}

export function trimPcm16(pcm, sampleRate, threshold = 180) {
  const samples = pcm.length / 2;
  let first = 0;
  let last = samples - 1;
  while (first < samples && Math.abs(pcm.readInt16LE(first * 2)) < threshold) first += 1;
  while (last >= first && Math.abs(pcm.readInt16LE(last * 2)) < threshold) last -= 1;
  if (first >= samples) throw new ProviderError('INVALID_AUDIO', 'Captured narration contains no measurable speech.');
  const pad = Math.round(sampleRate * 0.08);
  first = Math.max(0, first - pad);
  last = Math.min(samples - 1, last + pad);
  return { pcm: pcm.subarray(first * 2, (last + 1) * 2), leadingSamples: first, trailingSamples: samples - last - 1 };
}

export function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(new ProviderError('ABORTED', 'Operation cancelled.')); return; }
    const finish = callback => {
      signal?.removeEventListener('abort', abort);
      callback();
    };
    const timer = setTimeout(() => finish(resolve), ms);
    const abort = () => { clearTimeout(timer); finish(() => reject(new ProviderError('ABORTED', 'Operation cancelled.'))); };
    signal?.addEventListener('abort', abort, { once: true });
  });
}

export function temporaryDirectory(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}
