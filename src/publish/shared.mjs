import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';

export class PublicationError extends Error {
  constructor(code, message, details = undefined) {
    super(message);
    this.name = 'PublicationError';
    this.code = code;
    if (details !== undefined) this.details = details;
  }
}

export const sha256 = value => createHash('sha256').update(value).digest('hex');

export async function sha256File(file) {
  const stat = await fs.stat(file);
  const digest = createHash('sha256');
  for await (const chunk of createReadStream(file)) digest.update(chunk);
  return { sha256: digest.digest('hex'), bytes: stat.size };
}

export function assertString(value, label, maximum = 10_000) {
  if (typeof value !== 'string' || !value.trim() || value.length > maximum) {
    throw new PublicationError('INVALID_PUBLICATION_INPUT', `${label} is required and must be at most ${maximum} characters.`);
  }
  return value.trim();
}

export function assertYoutubeId(value, label = 'YouTube video ID') {
  const id = assertString(value, label, 64);
  if (!/^[A-Za-z0-9_-]{11}$/u.test(id)) throw new PublicationError('INVALID_PUBLICATION_INPUT', `${label} is invalid.`);
  return id;
}

export function contained(root, target) {
  const relative = path.relative(path.resolve(root), path.resolve(target));
  return relative === '' || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative));
}

const samePath = (left, right) => process.platform === 'win32'
  ? path.resolve(left).toLowerCase() === path.resolve(right).toLowerCase()
  : path.resolve(left) === path.resolve(right);

export function normalizeOrigin(value, label, { loopback = false } = {}) {
  let url;
  try { url = new URL(assertString(value, label, 2_048)); }
  catch { throw new PublicationError('INVALID_PUBLICATION_ORIGIN', `${label} must be an absolute URL origin.`); }
  const local = ['127.0.0.1', 'localhost', '::1'].includes(url.hostname);
  if (url.username || url.password || url.search || url.hash || (url.pathname !== '/' && url.pathname !== '')) {
    throw new PublicationError('INVALID_PUBLICATION_ORIGIN', `${label} must contain only a scheme and host.`);
  }
  if (url.protocol !== 'https:' && !(loopback && local && url.protocol === 'http:')) {
    throw new PublicationError('UNSAFE_PUBLICATION_ENDPOINT', `${label} must use HTTPS${loopback ? ' or an explicitly injected loopback fixture' : ''}.`);
  }
  if (local && !loopback) throw new PublicationError('UNSAFE_PUBLICATION_ENDPOINT', `${label} cannot be loopback in production configuration.`);
  return url.origin;
}

async function rejectLink(stat, label) {
  if (stat.isSymbolicLink()) throw new PublicationError('OWNER_PATH_LINK_REFUSED', `${label} cannot be a symbolic link or junction.`);
  if (stat.isFile() && stat.nlink > 1) throw new PublicationError('OWNER_PATH_LINK_REFUSED', `${label} cannot be a hard-linked file.`);
}

export async function resolveOwnedRealPath(rootValue, targetValue, label, { allowMissing = false, type = null } = {}) {
  const configuredRoot = path.resolve(assertString(rootValue, `${label} root`, 32_768));
  const rootStat = await fs.lstat(configuredRoot).catch(() => null);
  if (!rootStat?.isDirectory()) throw new PublicationError('OWNER_ROOT_UNAVAILABLE', `${label} root is not an available directory.`);
  await rejectLink(rootStat, `${label} root`);
  const realRoot = await fs.realpath(configuredRoot);
  if (!samePath(realRoot, configuredRoot)) throw new PublicationError('OWNER_PATH_LINK_REFUSED', `${label} root resolves through a link or junction.`);
  const configuredTarget = path.isAbsolute(targetValue)
    ? path.resolve(assertString(targetValue, label, 32_768))
    : path.resolve(realRoot, assertString(targetValue, label, 32_768));
  if (!contained(realRoot, configuredTarget)) throw new PublicationError('PATH_OUTSIDE_OWNER_ROOT', `${label} must stay inside its configured owner root.`);
  const relative = path.relative(realRoot, configuredTarget);
  let cursor = realRoot;
  let missing = false;
  for (const part of relative.split(path.sep).filter(Boolean)) {
    cursor = path.join(cursor, part);
    const stat = await fs.lstat(cursor).catch(error => error.code === 'ENOENT' ? null : Promise.reject(error));
    if (!stat) { missing = true; break; }
    await rejectLink(stat, label);
  }
  if (missing && !allowMissing) throw new PublicationError('OWNER_PATH_UNAVAILABLE', `${label} is unavailable.`);
  if (!missing) {
    const realTarget = await fs.realpath(configuredTarget);
    if (!contained(realRoot, realTarget) || !samePath(realTarget, configuredTarget)) throw new PublicationError('OWNER_PATH_LINK_REFUSED', `${label} resolves through a link or junction.`);
    const stat = await fs.lstat(realTarget);
    await rejectLink(stat, label);
    if (type === 'file' && !stat.isFile()) throw new PublicationError('OWNER_PATH_UNAVAILABLE', `${label} is not a file.`);
    if (type === 'directory' && !stat.isDirectory()) throw new PublicationError('OWNER_PATH_UNAVAILABLE', `${label} is not a directory.`);
    return { root: realRoot, path: realTarget, exists: true, stat };
  }
  return { root: realRoot, path: configuredTarget, exists: false, stat: null };
}

export function resolveOwnedPath(root, relativePath, label) {
  const ownedRoot = path.resolve(assertString(root, `${label} root`, 32_768));
  const target = path.resolve(ownedRoot, assertString(relativePath, label, 32_768));
  if (!contained(ownedRoot, target)) throw new PublicationError('PATH_OUTSIDE_OWNER_ROOT', `${label} must stay inside its configured owner root.`);
  return target;
}

export function credentialEnvName({ job, settings, kind }) {
  const brandId = assertString(job?.brand?.id ?? job?.brandId, 'Brand ID', 256);
  const destination = job?.destination ?? {};
  const destinationName = kind === 'youtube'
    ? destination.youtubeCredentialEnv ?? destination.credentialEnv
    : destination.siteCredentialEnv ?? destination.credentialEnv;
  const brandName = kind === 'youtube'
    ? job?.brand?.youtube?.credentialEnv ?? job?.brand?.youtubeCredentialEnv
    : job?.brand?.site?.credentialEnv ?? job?.brand?.siteCredentialEnv;
  const configured = settings?.publication?.[kind]?.credentialEnvByBrand?.[brandId];
  const name = destinationName ?? brandName ?? configured;
  if (typeof name !== 'string' || !/^[A-Za-z_][A-Za-z0-9_]{0,127}$/u.test(name)) {
    throw new PublicationError('CREDENTIAL_ENV_REQUIRED', `Configure a valid ${kind} credential environment-variable name for brand ${brandId}.`);
  }
  return name;
}

export function credentialFromEnvironment(input) {
  const name = credentialEnvName(input);
  const value = process.env[name];
  if (typeof value !== 'string' || !value.trim()) {
    throw new PublicationError('CREDENTIAL_UNAVAILABLE', `The configured ${input.kind} credential environment variable is not available.`);
  }
  return { name, value: value.trim() };
}

export function endpoint(base, pathname, search = {}) {
  const url = new URL(pathname, assertString(base, 'Publication endpoint', 2_048).replace(/\/?$/u, '/'));
  const loopback = ['127.0.0.1', 'localhost', '::1'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) {
    throw new PublicationError('UNSAFE_PUBLICATION_ENDPOINT', 'Publication endpoints must use HTTPS; HTTP is allowed only for loopback fixtures.');
  }
  for (const [key, value] of Object.entries(search)) if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
  return url;
}

export function refuseRedirect(response, expectedOrigin, label) {
  if (response.status >= 300 && response.status < 400) {
    const location = response.headers.get('location');
    let destination = null;
    try { destination = location ? new URL(location, response.url || expectedOrigin).origin : null; } catch { /* invalid redirect */ }
    throw new PublicationError('PUBLICATION_REDIRECT_REFUSED', `${label} attempted a redirect${destination && destination !== expectedOrigin ? ' to a different origin' : ''}.`);
  }
}

export async function responseBody(response, maximumBytes = 1_048_576) {
  const chunks = [];
  let length = 0;
  if (response.body) for await (const chunk of response.body) {
    const bytes = Buffer.from(chunk);
    length += bytes.length;
    if (length > maximumBytes) throw new PublicationError('REMOTE_RESPONSE_TOO_LARGE', 'The publication service returned an unexpectedly large response.');
    chunks.push(bytes);
  }
  const bytes = Buffer.concat(chunks, length);
  const text = bytes.toString('utf8');
  if (!text) return null;
  try { return JSON.parse(text); } catch { return text; }
}

export function remoteMessage(body, fallback) {
  if (body && typeof body === 'object') {
    const message = body.error?.message ?? body.message ?? body.error;
    if (typeof message === 'string' && message.trim()) return message.trim().slice(0, 500);
  }
  return fallback;
}

export function makeCheckpoint(seed, onCheckpoint, intentId, clock = () => new Date().toISOString()) {
  if (typeof onCheckpoint !== 'function') throw new PublicationError('CHECKPOINT_REQUIRED', 'Publication requires a durable onCheckpoint callback.');
  let receipt = structuredClone(seed);
  const seen = new Set((receipt.events ?? []).map(event => event.id));
  return {
    get value() { return receipt; },
    async emit(type, key, transform = value => value) {
      const eventId = sha256(`${intentId}\n${type}\n${key}`);
      if (seen.has(eventId)) return receipt;
      const at = clock();
      const next = transform(structuredClone(receipt));
      next.updatedAt = at;
      next.events = [...(next.events ?? []), { id: eventId, type, at }];
      await onCheckpoint(structuredClone(next));
      receipt = next;
      seen.add(eventId);
      return receipt;
    },
  };
}

export async function atomicWrite(target, text) {
  const temporary = `${target}.studio-${process.pid}-${randomUUID()}.tmp`;
  await fs.writeFile(temporary, text, { encoding: 'utf8', flag: 'wx' });
  try {
    await fs.rename(temporary, target);
  } catch (error) {
    await fs.rm(temporary, { force: true });
    throw error;
  }
}

export function mergeDestination(job) {
  const destination = job?.destination ?? {};
  return {
    channelId: destination.channelId ?? destination.youtube?.channelId ?? job?.brand?.channelId ?? job?.brand?.youtube?.channelId,
    visibility: destination.visibility ?? destination.youtube?.visibility ?? job?.brand?.visibility ?? job?.brand?.youtube?.visibility,
    site: destination.site ?? job?.brand?.site,
  };
}
