import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ProviderError } from './errors.mjs';
import { importPriorStage, loadReceipt, mediaDirectory, newReceipt, receiptPath, saveReceipt, stageFingerprint, verifyReceiptAsset } from './receipts.mjs';
import { contained, fileIdentity, fingerprint, jobBudget, launcherFor, minimalChildEnv, probeExecutable, resolveExecutable, runProcess, writeExclusive, writeJsonDurable, writeJsonSyncDurable } from './util.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ANIMATEDIFF_RUNNER = path.join(HERE, 'runtime', 'animatediff_runner.py');
const WIDTH = 1280;
const HEIGHT = 720;
const FPS = 24;
const MOTION_FRAME_RESERVE_BYTES = 16 * ((384 * 384 * 4) + (64 * 1024));
const RUNTIME_FORMAT = 'webpage-video-motion-runtime-v1';
const hashCache = new Map();

function hashFile(file, stat) {
  const key = `${file}|${stat.size}|${stat.mtimeMs}`;
  if (hashCache.has(key)) return hashCache.get(key);
  const hash = crypto.createHash('sha256');
  const handle = fs.openSync(file, 'r');
  const buffer = Buffer.allocUnsafe(4 * 1024 * 1024);
  try {
    for (;;) {
      const count = fs.readSync(handle, buffer, 0, buffer.length, null);
      if (!count) break;
      hash.update(buffer.subarray(0, count));
    }
  } finally { fs.closeSync(handle); }
  const digest = hash.digest('hex');
  hashCache.set(key, digest);
  return digest;
}

function exactFile(file, label) {
  if (!file || !path.isAbsolute(file)) throw new ProviderError('PROVIDER_UNAVAILABLE', `${label} must be an absolute file path.`);
  let stat;
  const resolved = path.resolve(file);
  try { stat = fs.lstatSync(resolved); } catch { throw new ProviderError('PROVIDER_UNAVAILABLE', `${label} does not exist.`); }
  if (!stat.isFile() || stat.isSymbolicLink()) throw new ProviderError('PROVIDER_UNAVAILABLE', `${label} must be a regular non-link file.`);
  return { path: resolved, stat };
}

function exactPath(value, label, { directory = false } = {}) {
  if (!value || !path.isAbsolute(value)) throw new ProviderError('PROVIDER_UNAVAILABLE', `${label} must be an absolute path.`);
  const resolved = path.resolve(value);
  let stat;
  try { stat = fs.lstatSync(resolved); } catch { throw new ProviderError('PROVIDER_UNAVAILABLE', `${label} does not exist.`); }
  if (stat.isSymbolicLink() || (directory ? !stat.isDirectory() : (!stat.isDirectory() && !stat.isFile()))) throw new ProviderError('PROVIDER_UNAVAILABLE', `${label} must be a ${directory ? 'directory' : 'regular file or directory'} without a symbolic-link root.`);
  return { path: resolved, stat };
}

function inventoryTree(root, role) {
  const qualified = exactPath(root, role, { directory: role === 'motion-adapter' });
  const pins = [];
  const visit = (current, relativeBase) => {
    const stat = fs.lstatSync(current);
    if (stat.isSymbolicLink()) throw new ProviderError('PROVIDER_UNAVAILABLE', `${role} contains a symbolic link: ${current}`);
    if (stat.isFile()) {
      pins.push({ role: `${role}-file`, path: current, relativePath: relativeBase || '.', sha256: hashFile(current, stat), bytes: stat.size });
      return;
    }
    if (!stat.isDirectory()) throw new ProviderError('PROVIDER_UNAVAILABLE', `${role} contains a non-file entry: ${current}`);
    for (const entry of fs.readdirSync(current).sort()) visit(path.join(current, entry), relativeBase ? path.join(relativeBase, entry) : entry);
  };
  visit(qualified.path, '');
  if (!pins.length) throw new ProviderError('PROVIDER_UNAVAILABLE', `${role} contains no local model files.`);
  return { root: qualified.path, role, pins };
}

function executablePin(file, role) {
  const value = exactFile(file, role);
  return { role, path: value.path, sha256: hashFile(value.path, value.stat), bytes: value.stat.size };
}

function verifyPinnedFiles(runtime, receipt) {
  if (!Array.isArray(receipt.files) || !receipt.files.length) throw new ProviderError('PROVIDER_UNAVAILABLE', 'Motion runtime receipt has no pinned files.');
  const required = new Set(['ffmpeg-executable', 'ffprobe-executable', 'python-executable', 'base-model-file', 'motion-adapter-file']);
  for (const entry of receipt.files) {
    if (!entry || typeof entry.role !== 'string' || typeof entry.path !== 'string' || !/^[a-f0-9]{64}$/u.test(entry.sha256 || '') || !Number.isSafeInteger(entry.bytes) || entry.bytes < 1) throw new ProviderError('PROVIDER_UNAVAILABLE', 'Motion runtime receipt has a malformed file pin.');
    const value = exactFile(entry.path, `Motion runtime ${entry.role}`);
    if (value.stat.size !== entry.bytes || hashFile(value.path, value.stat) !== entry.sha256) throw new ProviderError('PROVIDER_UNAVAILABLE', `Motion runtime file changed: ${entry.path}`);
    if (entry.role === 'base-model-file' && !contained(runtime.baseModelPath, value.path) && path.resolve(runtime.baseModelPath) !== value.path) throw new ProviderError('PROVIDER_UNAVAILABLE', 'Base-model pin is outside baseModelPath.');
    if (entry.role === 'motion-adapter-file' && !contained(runtime.motionAdapterPath, value.path) && path.resolve(runtime.motionAdapterPath) !== value.path) throw new ProviderError('PROVIDER_UNAVAILABLE', 'Motion-adapter pin is outside motionAdapterPath.');
    required.delete(entry.role);
  }
  if (required.size) throw new ProviderError('PROVIDER_UNAVAILABLE', `Motion runtime receipt is missing required pins: ${[...required].join(', ')}.`);
  for (const tree of receipt.trees || []) {
    const current = inventoryTree(tree.root, tree.role);
    const expected = tree.files || [];
    const actual = current.pins.map(pin => pin.relativePath);
    if (fingerprint(actual) !== fingerprint(expected)) throw new ProviderError('PROVIDER_UNAVAILABLE', `Motion runtime ${tree.role} inventory changed after qualification.`);
  }
}

export async function createMotionRuntimeReceipt(settings = {}) {
  const configured = settings.motionRuntime || {};
  if (configured.provider !== 'animatediff') throw new ProviderError('INVALID_INPUT', 'motionRuntime.provider must be animatediff; no generic or demo motion backend is supported.');
  if (!configured.receiptPath || !path.isAbsolute(configured.receiptPath)) throw new ProviderError('INVALID_PATH', 'motionRuntime.receiptPath must be an absolute receipt destination.');
  if (fs.existsSync(configured.receiptPath)) throw new ProviderError('INVALID_PATH', 'Qualification will not overwrite an existing motion runtime receipt.');
  const ffmpeg = resolveExecutable(settings.ffmpegPath, 'ffmpeg');
  const ffprobe = resolveExecutable(settings.ffprobePath, 'ffprobe');
  if (!ffmpeg || !probeExecutable(ffmpeg, ['-version'])) throw new ProviderError('PROVIDER_UNAVAILABLE', 'FFmpeg is unavailable for qualification.');
  if (!ffprobe || !probeExecutable(ffprobe, ['-version'])) throw new ProviderError('PROVIDER_UNAVAILABLE', 'ffprobe is unavailable for qualification.');
  const files = [executablePin(ffmpeg, 'ffmpeg-executable'), executablePin(ffprobe, 'ffprobe-executable')];
  const paths = { ffmpegPath: path.resolve(ffmpeg), ffprobePath: path.resolve(ffprobe) };
  const trees = [];
  let qualification;
  const python = resolveExecutable(configured.pythonPath, configured.pythonPath ? null : (process.platform === 'win32' ? 'python.exe' : 'python3'));
  if (!python || !probeExecutable(python, ['--version'])) throw new ProviderError('PROVIDER_UNAVAILABLE', 'AnimateDiff Python is unavailable for qualification.');
  const base = inventoryTree(configured.baseModelPath, 'base-model');
  const adapter = inventoryTree(configured.motionAdapterPath, 'motion-adapter');
  const probe = await runProcess({
    launcher: launcherFor(python), args: [ANIMATEDIFF_RUNNER, '--qualify'], cwd: HERE,
    env: minimalChildEnv(process.env, { PYTHONDONTWRITEBYTECODE: '1', HF_HUB_OFFLINE: '1', TRANSFORMERS_OFFLINE: '1', HF_DATASETS_OFFLINE: '1', DIFFUSERS_OFFLINE: '1' }),
    timeoutMs: 60000,
  });
  if (probe.code !== 0 || probe.timedOut) throw new ProviderError('PROVIDER_UNAVAILABLE', `AnimateDiff dependency qualification failed: ${probe.stderr || probe.code}`);
  try { qualification = JSON.parse(probe.stdout); } catch { throw new ProviderError('PROVIDER_UNAVAILABLE', 'AnimateDiff qualification returned invalid evidence.'); }
  if (qualification.format !== 'webpage-video-animatediff-qualification-v1' || qualification.rendered !== false || qualification.downloaded !== false) throw new ProviderError('PROVIDER_UNAVAILABLE', 'AnimateDiff qualification evidence is malformed.');
  paths.pythonPath = path.resolve(python);
  paths.baseModelPath = base.root;
  paths.motionAdapterPath = adapter.root;
  files.push(executablePin(python, 'python-executable'), ...base.pins, ...adapter.pins);
  trees.push({ role: base.role, root: base.root, files: base.pins.map(pin => pin.relativePath) }, { role: adapter.role, root: adapter.root, files: adapter.pins.map(pin => pin.relativePath) });
  const receipt = {
    format: RUNTIME_FORMAT,
    version: 1,
    provider: configured.provider,
    qualifiedAt: new Date().toISOString(),
    sourceRevision: '4c6e244f14d14005d6d375d94358b72243657702',
    qualification,
    paths,
    files,
    trees,
    claims: { rendered: false, downloaded: false, networkUsed: false },
  };
  await writeExclusive(path.resolve(configured.receiptPath), Buffer.from(`${JSON.stringify(receipt, null, 2)}\n`, 'utf8'));
  return {
    receiptPath: path.resolve(configured.receiptPath),
    receipt,
    settings: {
      ffmpegPath: paths.ffmpegPath,
      ffprobePath: paths.ffprobePath,
      motionRuntime: { provider: 'animatediff', receiptPath: path.resolve(configured.receiptPath), pythonPath: paths.pythonPath, baseModelPath: paths.baseModelPath, motionAdapterPath: paths.motionAdapterPath },
    },
  };
}

export function qualifyMotionRuntime(settings = {}) {
  const runtime = settings.motionRuntime;
  if (!runtime || runtime.provider !== 'animatediff') throw new ProviderError('PROVIDER_UNAVAILABLE', 'Select a qualified AnimateDiff motion runtime; there is no generic or demo motion fallback.');
  const receiptFile = exactFile(runtime.receiptPath, 'motionRuntime.receiptPath').path;
  let receipt;
  try { receipt = JSON.parse(fs.readFileSync(receiptFile, 'utf8')); } catch (error) { throw new ProviderError('PROVIDER_UNAVAILABLE', `Motion runtime receipt is unreadable: ${error.message}`); }
  if (receipt.format !== RUNTIME_FORMAT || receipt.version !== 1 || receipt.provider !== runtime.provider) throw new ProviderError('PROVIDER_UNAVAILABLE', 'Motion runtime receipt format/provider does not match the selected adapter.');
  const ffmpeg = resolveExecutable(settings.ffmpegPath, 'ffmpeg');
  const ffprobe = resolveExecutable(settings.ffprobePath, 'ffprobe');
  if (!ffmpeg || !probeExecutable(ffmpeg, ['-version'])) throw new ProviderError('PROVIDER_UNAVAILABLE', 'FFmpeg is unavailable for verified motion encoding.');
  if (!ffprobe || !probeExecutable(ffprobe, ['-version'])) throw new ProviderError('PROVIDER_UNAVAILABLE', 'ffprobe is unavailable for motion verification.');
  const result = { ...runtime, receipt, receiptFile, ffmpeg, ffprobe };
  if (receipt.paths?.ffmpegPath !== path.resolve(ffmpeg) || receipt.paths?.ffprobePath !== path.resolve(ffprobe)) throw new ProviderError('PROVIDER_UNAVAILABLE', 'FFmpeg paths do not match their qualification receipt.');
  const python = exactFile(runtime.pythonPath, 'motionRuntime.pythonPath').path;
  if (!probeExecutable(python, ['--version'])) throw new ProviderError('PROVIDER_UNAVAILABLE', 'The selected AnimateDiff Python runtime does not launch.');
  for (const [key, label] of [['baseModelPath', 'base model'], ['motionAdapterPath', 'motion adapter']]) {
    if (!runtime[key] || !path.isAbsolute(runtime[key]) || !fs.existsSync(runtime[key])) throw new ProviderError('PROVIDER_UNAVAILABLE', `motionRuntime.${key} must identify the installed local ${label}.`);
  }
  if (receipt.paths?.pythonPath !== path.resolve(python) || receipt.paths?.baseModelPath !== path.resolve(runtime.baseModelPath) || receipt.paths?.motionAdapterPath !== path.resolve(runtime.motionAdapterPath)) throw new ProviderError('PROVIDER_UNAVAILABLE', 'AnimateDiff runtime paths do not match their qualification receipt.');
  result.pythonPath = python;
  verifyPinnedFiles(result, receipt);
  return result;
}

export function motionReadiness(settings = {}) {
  try {
    const runtime = qualifyMotionRuntime(settings);
    return { ready: true, issues: [], provider: runtime.provider, receiptPath: runtime.receiptFile };
  } catch (error) {
    return { ready: false, issues: [error.message], provider: settings.motionRuntime?.provider || null, receiptPath: settings.motionRuntime?.receiptPath || null };
  }
}

function negativePrompt() {
  return 'text, logo, watermark, captions, signs, letters, numbers, static frame, frozen subject, malformed motion, duplicate subjects, camera-only zoom';
}

function runnerRequest({ runtime, scene, job, scratch }) {
  return {
    format: 'webpage-video-animatediff-request-v1', prompt: scene.visualPrompt, negativePrompt: negativePrompt(),
    seed: Number.parseInt(fingerprint({ job: job.id, scene: scene.id }).slice(0, 8), 16), width: 384, height: 384,
    frames: 16, fps: 8, steps: 25, guidanceScale: 7.5,
    maxFramesBytes: MOTION_FRAME_RESERVE_BYTES,
    baseModelPath: path.resolve(runtime.baseModelPath), motionAdapterPath: path.resolve(runtime.motionAdapterPath),
    framesDirectory: path.join(scratch, 'frames'), localFilesOnly: true,
  };
}

async function runNative(runtime, requestFile, request, scratch, signal, onStarted) {
  const result = await runProcess({
    launcher: launcherFor(runtime.pythonPath), args: [ANIMATEDIFF_RUNNER, '--request', requestFile], cwd: scratch,
    env: minimalChildEnv(process.env, { HF_HUB_OFFLINE: '1', TRANSFORMERS_OFFLINE: '1', HF_DATASETS_OFFLINE: '1', DIFFUSERS_OFFLINE: '1' }),
    signal, timeoutMs: 60 * 60 * 1000, onSpawn: onStarted,
  });
  if (result.timedOut || result.cancelled || result.code !== 0) throw new ProviderError(result.cancelled ? 'ABORTED' : 'PROVIDER_FAILED', result.timedOut ? 'AnimateDiff timed out.' : result.cancelled ? 'AnimateDiff was cancelled.' : `AnimateDiff failed: ${result.stderr || result.code}`);
  const frames = (await fsp.readdir(request.framesDirectory)).filter(name => /^frame-\d{3}\.png$/u.test(name)).sort();
  if (frames.length !== request.frames) throw new ProviderError('INVALID_ASSET', `AnimateDiff returned ${frames.length} frames; expected ${request.frames}.`);
  return { nativeKind: 'frames', input: path.join(request.framesDirectory, 'frame-%03d.png'), nativeFps: request.fps, nativeFrames: request.frames, nativeDurationSeconds: request.frames / request.fps, runnerStdoutFingerprint: fingerprint(result.stdout) };
}

async function encodeTimeline(runtime, native, destination, durationSeconds, maxOutputBytes, scratch, signal) {
  const inputArgs = ['-stream_loop', '-1', '-framerate', String(native.nativeFps), '-i', native.input];
  const filter = `scale=720:720:flags=lanczos,pad=${WIDTH}:${HEIGHT}:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1`;
  const args = ['-hide_banner', '-nostdin', ...inputArgs, '-t', Number(durationSeconds).toFixed(3), '-vf', filter, '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', '-r', String(FPS), '-movflags', '+faststart', '-fs', String(maxOutputBytes), '-n', destination];
  const result = await runProcess({ launcher: launcherFor(runtime.ffmpeg), args, cwd: scratch, env: minimalChildEnv(), signal, timeoutMs: Math.max(120000, Math.ceil(Number(durationSeconds) * 30000)) });
  if (result.timedOut || result.cancelled || result.code !== 0) throw new ProviderError(result.cancelled ? 'ABORTED' : 'PROVIDER_FAILED', result.timedOut ? 'Motion timeline encoding timed out.' : result.cancelled ? 'Motion timeline encoding was cancelled.' : `Motion timeline encoding failed: ${result.stderr || result.code}`);
  return args;
}

async function probeVideo(runtime, file) {
  const result = await runProcess({ launcher: launcherFor(runtime.ffprobe), args: ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file], cwd: path.dirname(file), env: minimalChildEnv(), timeoutMs: 30000 });
  if (result.code !== 0 || result.timedOut) throw new ProviderError('INVALID_ASSET', `ffprobe rejected moving scene: ${result.stderr || result.code}`);
  let data;
  try { data = JSON.parse(result.stdout); } catch { throw new ProviderError('INVALID_ASSET', 'ffprobe returned invalid JSON for moving scene.'); }
  const video = data.streams?.find(stream => stream.codec_type === 'video');
  const durationSeconds = Number(data.format?.duration ?? video?.duration);
  if (!video || Number(video.width) !== WIDTH || Number(video.height) !== HEIGHT || !Number.isFinite(durationSeconds) || durationSeconds <= 0) throw new ProviderError('INVALID_ASSET', 'Moving scene lacks a verified 1280x720 video clock.');
  return { width: WIDTH, height: HEIGHT, durationSeconds, codec: video.codec_name || null, frameRate: video.avg_frame_rate || null, audioStreams: data.streams.filter(stream => stream.codec_type === 'audio').length };
}

export async function generateMovingScene({ job, scene, durationSeconds, outputDir, settings, signal, onProgress }) {
  const runtime = qualifyMotionRuntime(settings);
  const requestFingerprint = stageFingerprint({ job, stage: 'motion', scene, extra: { durationSeconds, provider: runtime.provider, runtimeReceipt: fingerprint(runtime.receipt) } });
  const file = receiptPath(outputDir, 'motion', scene.id);
  const destination = path.join(mediaDirectory(outputDir), 'motion', `${scene.id}.mp4`);
  let receipt = await loadReceipt(file, requestFingerprint);
  if (receipt?.state === 'complete') return { asset: await verifyReceiptAsset(outputDir, receipt, { allowKinds: ['video'] }), receipt };
  if (!receipt) {
    const reused = await importPriorStage({ job, outputDir, settings, stage: 'motion', id: scene.id, requestFingerprint, destination, allowKinds: ['video'] });
    if (reused) return reused;
  }
  if (receipt?.state === 'running' || receipt?.state === 'unknown') {
    let alive = false;
    try { process.kill(Number(receipt.childPid), 0); alive = true; } catch { alive = false; }
    if (alive) throw new ProviderError('UNKNOWN_OUTCOME', `Motion process ${receipt.childPid} is still active; it cannot be duplicated.`);
    receipt = await saveReceipt(file, receipt, { state: 'failed', childExited: true, error: 'Reconciled: recorded local motion process is no longer active.' });
  }
  const scratch = path.join(mediaDirectory(outputDir), 'motion-work', `${scene.id}-${requestFingerprint.slice(0, 12)}`);
  if (receipt?.state === 'failed') {
    try { await fsp.unlink(destination); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    await fsp.rm(scratch, { recursive: true, force: true });
  }
  await jobBudget(outputDir, settings, { newBytes: MOTION_FRAME_RESERVE_BYTES + (64 * 1024), label: `AnimateDiff ${scene.id} frame reserve` });
  await fsp.mkdir(scratch, { recursive: true });
  await fsp.mkdir(path.dirname(destination), { recursive: true });
  const request = runnerRequest({ runtime, scene, job, scratch });
  const requestFile = path.join(scratch, 'request.json');
  await writeJsonDurable(requestFile, request);
  receipt ||= newReceipt({ id: scene.id, stage: 'motion', requestFingerprint, provider: `app-local-${runtime.provider}`, details: { externalStarted: false } });
  await saveReceipt(file, receipt);
  onProgress?.({ stage: 'motion', sceneId: scene.id, state: 'starting', provider: runtime.provider });
  try {
    const native = await runNative(runtime, requestFile, request, scratch, signal, child => {
      receipt = { ...receipt, state: 'running', externalStarted: false, childPid: child.pid, updatedAt: new Date().toISOString() };
      writeJsonSyncDurable(file, receipt);
    });
    const budget = await jobBudget(outputDir, settings, { destination, newBytes: 0, label: `Motion ${scene.id} output budget` });
    if (budget.remainingBytes < 1) throw new ProviderError('STORAGE_LIMIT', `Motion ${scene.id} has no remaining job bytes for encoded output.`);
    const command = await encodeTimeline(runtime, native, destination, durationSeconds, budget.remainingBytes, scratch, signal);
    const identity = await fileIdentity(destination);
    const probe = await probeVideo(runtime, destination);
    if (Math.abs(probe.durationSeconds - Number(durationSeconds)) > Math.max(0.2, 2 / FPS)) throw new ProviderError('INVALID_ASSET', `Moving-scene clock ${probe.durationSeconds}s does not match measured edit duration ${durationSeconds}s.`);
    const complete = await saveReceipt(file, receipt, {
      state: 'complete', childExited: true,
      provider: { id: `app-local-${runtime.provider}`, runtimeReceiptPath: runtime.receiptFile, runtimeReceiptFingerprint: fingerprint(runtime.receipt), sourceRevision: receipt.sourceRevision, serviceCalls: [], networkDownloads: false },
      asset: {
        kind: 'video', ...identity, contentType: 'video/mp4', durationSeconds: probe.durationSeconds, probe,
        motionEvidence: { provider: runtime.provider, actualGeneratedMotion: true, cameraPanZoomOnly: false, nativeFrames: native.nativeFrames, nativeFps: native.nativeFps, nativeDurationSeconds: native.nativeDurationSeconds, timelineDurationSeconds: probe.durationSeconds, repeatedOrRetimed: probe.durationSeconds > native.nativeDurationSeconds + 0.1 },
      },
      native: { kind: native.nativeKind, frames: native.nativeFrames, fps: native.nativeFps, durationSeconds: native.nativeDurationSeconds, ...(native.nativeSha256 ? { sha256: native.nativeSha256 } : {}) },
      encodeCommandFingerprint: fingerprint(command),
    });
    await fsp.rm(scratch, { recursive: true, force: true });
    onProgress?.({ stage: 'motion', sceneId: scene.id, state: 'complete', provider: runtime.provider, path: complete.asset.path });
    return { asset: complete.asset, receipt: complete };
  } catch (error) {
    await saveReceipt(file, receipt, { state: 'failed', childExited: true, error: error.message });
    throw error;
  }
}
