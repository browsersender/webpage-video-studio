import fs from 'node:fs';
import path from 'node:path';
import { CodexAppServer } from './app-server.mjs';
import { codexHome } from './codex.mjs';

const MAX_ROLLOUT_BYTES = 8 * 1024 * 1024;
const MAX_READING_AGE_MS = 20 * 60 * 1000;
const NATIVE_CACHE_MS = 15 * 60 * 1000;
const NATIVE_UNKNOWN_CACHE_MS = 60 * 1000;
const nativeCache = new Map();

function numeric(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function quotaWindow(value, kind, limitId) {
  if (!value || typeof value !== 'object') return null;
  const usedPercent = numeric(value.used_percent ?? value.usedPercent);
  if (usedPercent === null) return null;
  return {
    limitId,
    kind,
    usedPercent,
    resetsAt: numeric(value.resets_at ?? value.resetsAt),
    windowMinutes: numeric(value.window_minutes ?? value.windowMinutes),
  };
}

function quotaCandidate(row, source, mtimeMs) {
  const payload = row?.payload || row;
  const limits = payload?.rate_limits || payload?.rateLimits || row?.rate_limits || row?.rateLimits;
  const byLimitId = payload?.rate_limits_by_limit_id || payload?.rateLimitsByLimitId || row?.rate_limits_by_limit_id || row?.rateLimitsByLimitId || limits?.rate_limits_by_limit_id || limits?.rateLimitsByLimitId;
  const groups = [];
  if (byLimitId && typeof byLimitId === 'object' && !Array.isArray(byLimitId)) {
    for (const [limitId, value] of Object.entries(byLimitId)) if (value && typeof value === 'object') groups.push([limitId, value]);
  } else if (limits && typeof limits === 'object') {
    groups.push(['account', limits]);
  }
  if (!groups.length) return null;
  const windows = [];
  const unreportedWindows = [];
  const malformedWindows = [];
  for (const [limitId, group] of groups) {
    for (const [kind, keys] of [['primary', ['primary', 'primary_window', 'primaryWindow']], ['secondary', ['secondary', 'secondary_window', 'secondaryWindow']]]) {
      const presentKey = keys.find(key => Object.prototype.hasOwnProperty.call(group, key));
      if (!presentKey || group[presentKey] == null) { unreportedWindows.push(`${limitId}:${kind}`); continue; }
      const parsed = quotaWindow(group[presentKey], kind, limitId);
      if (parsed) windows.push(parsed); else malformedWindows.push(`${limitId}:${kind}`);
    }
  }
  const creditsBalance = numeric(limits?.credits?.balance ?? limits?.credits_balance ?? limits?.creditsBalance ?? payload?.credits?.balance ?? payload?.credits_balance ?? payload?.creditsBalance);
  if (!windows.length && !unreportedWindows.length && !malformedWindows.length) return null;
  const atValue = payload?.timestamp || row?.timestamp || row?.created_at || row?.createdAt;
  const at = atValue && !Number.isNaN(Date.parse(atValue)) ? new Date(atValue).toISOString() : new Date(mtimeMs).toISOString();
  return { windows, unreportedWindows, malformedWindows, creditsBalance, at, source };
}

export function quotaReadingFromValue(value, { source = 'provided', now = new Date() } = {}) {
  return quotaCandidate(value, source, now.getTime());
}

function dayDirectories(home, now) {
  const result = [];
  for (const delta of [0, -1, 1]) {
    const date = new Date(now.getTime() + delta * 86400000).toISOString().slice(0, 10).split('-');
    result.push(path.join(home, 'sessions', ...date));
  }
  return result;
}

export function readLatestQuota(codexHome, now = new Date()) {
  const files = [];
  for (const directory of dayDirectories(codexHome, now)) {
    let names = [];
    try { names = fs.readdirSync(directory); } catch { continue; }
    for (const name of names) {
      if (!name.endsWith('.jsonl')) continue;
      const file = path.join(directory, name);
      try {
        const stat = fs.statSync(file);
        if (stat.isFile() && stat.size <= MAX_ROLLOUT_BYTES) files.push({ file, mtimeMs: stat.mtimeMs });
      } catch { /* ignore disappearing session files */ }
    }
  }
  files.sort((a, b) => b.mtimeMs - a.mtimeMs);
  let latest = null;
  for (const { file, mtimeMs } of files.slice(0, 24)) {
    let lines;
    try { lines = fs.readFileSync(file, 'utf8').split(/\r?\n/u); } catch { continue; }
    for (let index = lines.length - 1; index >= 0; index -= 1) {
      let row;
      try { row = JSON.parse(lines[index]); } catch { continue; }
      const reading = quotaCandidate(row, file, mtimeMs);
      if (!reading) continue;
      if (!latest || Date.parse(reading.at) > Date.parse(latest.at)) latest = reading;
      break;
    }
  }
  return latest;
}

async function readNativeQuota(settings = {}, now = new Date()) {
  const key = `${settings.codexPath || 'auto'}|${codexHome(settings)}`;
  const cached = nativeCache.get(key);
  if (cached && now.getTime() - cached.cachedAt < (cached.reading ? NATIVE_CACHE_MS : NATIVE_UNKNOWN_CACHE_MS)) return cached.reading;
  let rpc;
  let reading = null;
  try {
    rpc = new CodexAppServer(settings, 'planning');
    await rpc.initialize();
    const account = await rpc.call('account/read', { refreshToken: false });
    if (account?.account?.type !== 'chatgpt') throw new Error('native account is not ChatGPT subscription authenticated');
    const result = await rpc.call('account/rateLimits/read', {});
    reading = quotaCandidate(result, 'codex-app-server:account/rateLimits/read', now.getTime());
  } catch {
    reading = null;
  } finally {
    rpc?.close();
  }
  nativeCache.set(key, { cachedAt: now.getTime(), reading });
  return reading;
}

export async function readQuota(settings = {}, now = new Date()) {
  return (await readNativeQuota(settings, now)) || readLatestQuota(codexHome(settings), now);
}

export function evaluateQuota(reading, { reservePercent = 10, now = new Date() } = {}) {
  const reserve = Number(reservePercent);
  if (!Number.isFinite(reserve) || reserve < 10 || reserve > 90) return { allowed: false, code: 'QUOTA_CONFIG_INVALID', reason: 'reservePercent must be between 10 and 90.' };
  if (!reading || !Array.isArray(reading.windows) || !reading.windows.length) return { allowed: false, code: 'QUOTA_UNPROVEN', reason: 'No measured Codex included-usage windows are available.' };
  if (!Array.isArray(reading.malformedWindows) || reading.malformedWindows.length) return { allowed: false, code: 'QUOTA_UNPROVEN', reason: `Codex reported malformed usage window evidence${reading.malformedWindows?.length ? ` (${reading.malformedWindows.join(', ')})` : ''}.` };
  const age = now.getTime() - Date.parse(reading.at);
  if (!Number.isFinite(age) || age < -60000 || age > MAX_READING_AGE_MS) return { allowed: false, code: 'QUOTA_UNPROVEN', reason: 'The newest Codex usage reading is stale or time-inconsistent.' };
  const exhausted = reading.windows.find(window => window.usedPercent >= 100);
  if (exhausted) return { allowed: false, code: 'QUOTA_EXHAUSTED', reason: `Codex ${exhausted.limitId} ${exhausted.kind} included usage is exhausted.` };
  const reserved = reading.windows.find(window => window.usedPercent >= 100 - reserve);
  if (reserved) return { allowed: false, code: 'QUOTA_RESERVE', reason: `Codex ${reserved.limitId} ${reserved.kind} usage is ${reserved.usedPercent}% and the final ${reserve}% is reserved.` };
  return { allowed: true, code: null, reason: null };
}

export function creditsDropped(before, after) {
  return Boolean(before && after && Number.isFinite(before.creditsBalance) && Number.isFinite(after.creditsBalance) && after.creditsBalance < before.creditsBalance);
}
