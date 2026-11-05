import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';

const MAX_PROCESS_OUTPUT = 4 * 1024 * 1024;

export function runProcess(executable, args, { cwd, signal, timeoutMs = 60_000, maxOutputBytes = MAX_PROCESS_OUTPUT, onStdout } = {}) {
  if (signal?.aborted) return Promise.reject(Object.assign(new Error('Render cancelled.'), { code: 'ABORT_ERR' }));
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, { cwd, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = Buffer.alloc(0);
    let stderr = Buffer.alloc(0);
    let settled = false;
    let timedOut = false;
    const append = (current, chunk) => {
      const combined = Buffer.concat([current, chunk]);
      return combined.length <= maxOutputBytes ? combined : combined.subarray(combined.length - maxOutputBytes);
    };
    child.stdout.on('data', chunk => { stdout = append(stdout, chunk); onStdout?.(chunk.toString('utf8')); });
    child.stderr.on('data', chunk => { stderr = append(stderr, chunk); });
    const abort = () => child.kill('SIGKILL');
    signal?.addEventListener('abort', abort, { once: true });
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, timeoutMs);
    const finish = (error, result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      error ? reject(error) : resolve(result);
    };
    child.on('error', error => finish(new Error(`Could not start ${executable}: ${error.message}`)));
    child.on('close', code => {
      if (signal?.aborted) return finish(Object.assign(new Error('Render cancelled.'), { code: 'ABORT_ERR' }));
      if (timedOut) return finish(Object.assign(new Error(`${executable} timed out.`), { code: 'TIMEOUT' }));
      const result = { code, stdout: stdout.toString('utf8'), stderr: stderr.toString('utf8') };
      if (code !== 0) {
        const detail = result.stderr.trim().slice(-2000) || result.stdout.trim().slice(-2000) || `exit code ${code}`;
        return finish(new Error(`${executable} failed: ${detail}`));
      }
      finish(null, result);
    });
  });
}

export async function sha256File(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

export async function regularFile(file, label) {
  let stat;
  try { stat = await fs.lstat(file); } catch (error) {
    if (error.code === 'ENOENT') throw new Error(`${label} does not exist.`);
    throw error;
  }
  if (stat.isSymbolicLink() || !stat.isFile() || stat.size <= 0) throw new Error(`${label} must be a non-empty regular file.`);
  return stat;
}

export async function directoryBytes(root) {
  let total = 0;
  for (const entry of await fs.readdir(root, { withFileTypes: true })) {
    const native = path.join(root, entry.name);
    if (entry.isSymbolicLink()) throw new Error('Render output cannot contain symbolic links.');
    total += entry.isDirectory() ? await directoryBytes(native) : (await fs.stat(native)).size;
  }
  return total;
}

export async function probeJson(ffprobePath, mediaPath, { signal, countFrames = false, timeoutMs = 60_000 } = {}) {
  const entries = [
    'stream=index,codec_type,codec_name,width,height,r_frame_rate,avg_frame_rate,nb_frames,nb_read_frames,duration',
    'format=duration,format_name,size',
  ];
  const args = ['-v', 'error', ...(countFrames ? ['-count_frames'] : []), '-show_entries', entries.join(':'), '-of', 'json', mediaPath];
  const { stdout } = await runProcess(ffprobePath, args, { signal, timeoutMs });
  let parsed;
  try { parsed = JSON.parse(stdout); } catch { throw new Error('ffprobe returned malformed JSON.'); }
  if (!Array.isArray(parsed.streams) || !parsed.format) throw new Error('ffprobe returned incomplete media evidence.');
  return parsed;
}

export function streamDuration(stream, fallback = NaN) {
  const duration = Number(stream?.duration);
  return Number.isFinite(duration) && duration > 0 ? duration : Number(fallback);
}
