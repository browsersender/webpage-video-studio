import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  PublicationError,
  assertString,
  credentialFromEnvironment,
  endpoint,
  makeCheckpoint,
  mergeDestination,
  normalizeOrigin,
  refuseRedirect,
  remoteMessage,
  resolveOwnedRealPath,
  responseBody,
  sha256,
} from './shared.mjs';

const GOOGLE_ORIGIN = 'https://www.googleapis.com';
const DEFAULT_API_BASE = `${GOOGLE_ORIGIN}/youtube/v3/`;
const DEFAULT_UPLOAD_BASE = `${GOOGLE_ORIGIN}/upload/youtube/v3/`;
const MIN_CHUNK = 256 * 1024;
const DEFAULT_CHUNK = 8 * 1024 * 1024;
const MAX_CHUNK = 64 * 1024 * 1024;

function config(settings, dependencies) {
  const value = settings?.publication?.youtube ?? {};
  const chunkSizeBytes = Number(value.chunkSizeBytes ?? DEFAULT_CHUNK);
  if (!Number.isSafeInteger(chunkSizeBytes) || chunkSizeBytes < MIN_CHUNK || chunkSizeBytes > MAX_CHUNK || chunkSizeBytes % MIN_CHUNK !== 0) {
    throw new PublicationError('INVALID_PUBLICATION_SETTINGS', 'YouTube chunkSizeBytes must be a 256 KiB multiple between 256 KiB and 64 MiB.');
  }
  if (value.apiBase || value.uploadBase) throw new PublicationError('INVALID_PUBLICATION_SETTINGS', 'YouTube endpoint overrides cannot be stored in application settings.');
  const injected = dependencies?.youtubeFixture;
  if (!injected) return { apiBase: DEFAULT_API_BASE, uploadBase: DEFAULT_UPLOAD_BASE, apiOrigin: GOOGLE_ORIGIN, uploadOrigin: GOOGLE_ORIGIN, fixture: false, fetch: globalThis.fetch, chunkSizeBytes, captionLanguage: value.captionLanguage ?? 'en' };
  if (injected.explicit !== true) throw new PublicationError('INVALID_TEST_DEPENDENCY', 'Loopback YouTube endpoints require explicit fixture dependency injection.');
  const apiBase = new URL(assertString(injected.apiBase, 'Injected YouTube API base', 2_048));
  const uploadBase = new URL(assertString(injected.uploadBase, 'Injected YouTube upload base', 2_048));
  const apiOrigin = normalizeOrigin(apiBase.origin, 'Injected YouTube API origin', { loopback: true });
  const uploadOrigin = normalizeOrigin(uploadBase.origin, 'Injected YouTube upload origin', { loopback: true });
  if (!['127.0.0.1', 'localhost', '::1'].includes(apiBase.hostname) || !['127.0.0.1', 'localhost', '::1'].includes(uploadBase.hostname)) {
    throw new PublicationError('INVALID_TEST_DEPENDENCY', 'Injected YouTube endpoints must be loopback fixtures.');
  }
  return { apiBase: apiBase.toString(), uploadBase: uploadBase.toString(), apiOrigin, uploadOrigin, fixture: true, fetch: injected.fetch ?? globalThis.fetch, chunkSizeBytes, captionLanguage: value.captionLanguage ?? 'en' };
}

const statIdentity = stat => ({ dev: String(stat.dev), ino: String(stat.ino), size: String(stat.size), mtimeNs: String(stat.mtimeNs), ctimeNs: String(stat.ctimeNs) });
const sameStat = (left, right) => JSON.stringify(statIdentity(left)) === JSON.stringify(statIdentity(right));

async function hashHandle(handle, expectedStat = null) {
  const before = await handle.stat({ bigint: true });
  if (expectedStat && !sameStat(before, expectedStat)) throw new PublicationError('PACKAGE_CHANGED', 'A package file changed after it was pinned.');
  const digest = createHash('sha256');
  let offset = 0;
  while (offset < Number(before.size)) {
    const bytes = Buffer.allocUnsafe(Math.min(1024 * 1024, Number(before.size) - offset));
    const result = await handle.read(bytes, 0, bytes.length, offset);
    if (result.bytesRead !== bytes.length) throw new PublicationError('PACKAGE_CHANGED', 'A package file changed while it was being read.');
    digest.update(bytes);
    offset += result.bytesRead;
  }
  const after = await handle.stat({ bigint: true });
  if (!sameStat(before, after)) throw new PublicationError('PACKAGE_CHANGED', 'A package file changed while it was being hashed.');
  return { sha256: digest.digest('hex'), bytes: Number(after.size), stat: after };
}

async function packageIdentity(pkg) {
  const directoryValue = assertString(pkg?.directory, 'Package directory', 32_768);
  const directoryInfo = await resolveOwnedRealPath(directoryValue, '.', 'Package directory', { type: 'directory' });
  const directory = directoryInfo.path;
  const names = ['videoPath', 'captionsPath', 'thumbnailPath', 'manifestPath'];
  const result = {};
  const handles = [];
  try {
    for (const name of names) {
      const info = await resolveOwnedRealPath(directory, assertString(pkg?.[name], `Package ${name}`, 32_768), `Package ${name}`, { type: 'file' });
      const handle = await fs.open(info.path, 'r');
      handles.push(handle);
      result[name] = { path: info.path, handle, ...(await hashHandle(handle)) };
    }
  } catch (error) {
    await Promise.allSettled(handles.map(handle => handle.close()));
    throw error;
  }
  if (result.videoPath.bytes < 1) {
    await Promise.allSettled(handles.map(handle => handle.close()));
    throw new PublicationError('PACKAGE_FILE_MISSING', 'The package video is empty.');
  }
  return { directory, ...result, async close() { await Promise.allSettled(handles.map(handle => handle.close())); } };
}

async function verifyPackageIdentity(identity) {
  for (const name of ['videoPath', 'captionsPath', 'thumbnailPath', 'manifestPath']) {
    const observed = await hashHandle(identity[name].handle, identity[name].stat);
    if (observed.sha256 !== identity[name].sha256 || observed.bytes !== identity[name].bytes) throw new PublicationError('PACKAGE_CHANGED', `${name} content changed after publication intent was pinned.`);
  }
}

function previousReceipt(job) {
  if (job?.publication?.provider === 'youtube') return job.publication;
  if (job?.publication?.youtube?.provider === 'youtube') return job.publication.youtube;
  return null;
}

function packageBinding(identity) {
  return sha256(JSON.stringify({
    video: identity.videoPath.sha256,
    captions: identity.captionsPath.sha256,
    thumbnail: identity.thumbnailPath.sha256,
    manifest: identity.manifestPath.sha256,
  }));
}

function publicationIntentId({ job, channelId, visibility, binding, cfg, credentialEnv }) {
  return sha256(JSON.stringify({ version: 1, jobId: job.id, brandId: job.brand?.id ?? job.brandId, channelId, visibility, packageBinding: binding, apiOrigin: cfg.apiOrigin, uploadOrigin: cfg.uploadOrigin, credentialEnv }));
}

const captionTrackName = intentId => `Webpage Video Studio ${intentId.slice(0, 16)}`;

function youtubeHeaders(token, extra = {}) {
  return { Authorization: `Bearer ${token}`, ...extra };
}

async function fetchBody(cfg, url, options, expected, fallback, expectedOrigin) {
  let response;
  try { response = await cfg.fetch(url, { ...options, redirect: 'manual' }); }
  catch (error) { throw new PublicationError('REMOTE_UNAVAILABLE', fallback, { cause: error?.name ?? 'network-error' }); }
  refuseRedirect(response, expectedOrigin, fallback);
  const body = await responseBody(response);
  if (!expected.includes(response.status)) {
    throw new PublicationError('REMOTE_REJECTED', remoteMessage(body, `${fallback} (HTTP ${response.status}).`), { status: response.status, body });
  }
  return { response, body };
}

function refuseYoutubeRedirect(response, expectedOrigin, label) {
  if (response.status === 308 && !response.headers.get('location')) return;
  refuseRedirect(response, expectedOrigin, label);
}

function parseAcceptedOffset(response, totalBytes) {
  const value = response.headers.get('range');
  if (!value) return 0;
  const match = /^bytes=0-(\d+)$/u.exec(value.trim());
  if (!match) throw new PublicationError('YOUTUBE_PROTOCOL_ERROR', 'YouTube returned an invalid resumable Range header.');
  const offset = Number(match[1]) + 1;
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > totalBytes) throw new PublicationError('YOUTUBE_PROTOCOL_ERROR', 'YouTube returned a resumable offset outside the package.');
  return offset;
}

function videoIdFrom(body) {
  const id = body && typeof body === 'object' ? body.id : null;
  if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{11}$/u.test(id)) throw new PublicationError('YOUTUBE_PROTOCOL_ERROR', 'YouTube completed the upload without a valid video ID.');
  return id;
}

async function readChunk(file, start, end) {
  const length = end - start + 1;
  const bytes = Buffer.allocUnsafe(length);
  const stat = await file.handle.stat({ bigint: true });
  if (!sameStat(stat, file.stat)) throw new PublicationError('PACKAGE_CHANGED', 'The package video changed while it was being uploaded.');
  const result = await file.handle.read(bytes, 0, length, start);
  if (result.bytesRead !== length) throw new PublicationError('PACKAGE_CHANGED', 'The package video changed while it was being uploaded.');
  return bytes;
}

async function readPinnedBytes(file, maximum, label) {
  if (file.bytes > maximum) throw new PublicationError('PACKAGE_FILE_TOO_LARGE', `${label} exceeds its publication limit.`);
  const stat = await file.handle.stat({ bigint: true });
  if (!sameStat(stat, file.stat)) throw new PublicationError('PACKAGE_CHANGED', `${label} changed after it was pinned.`);
  const bytes = Buffer.allocUnsafe(file.bytes);
  const result = await file.handle.read(bytes, 0, bytes.length, 0);
  if (result.bytesRead !== bytes.length) throw new PublicationError('PACKAGE_CHANGED', `${label} changed while it was being read.`);
  return bytes;
}

async function requirePackageStable(identity, checkpoint, stage) {
  try { await verifyPackageIdentity(identity); }
  catch (error) {
    if (!checkpoint.value.video?.id) throw error;
    await checkpoint.emit('package-changed-after-remote-effect', stage, value => ({ ...value, status: 'unknown', package: { ...value.package, verification: 'changed-after-remote-effect', stage } }));
    throw new PublicationError('UNKNOWN_OUTCOME', 'The pinned package changed after a remote video existed. The upload will not be repeated.');
  }
}

function validatedSessionUrl(value, cfg, initiationUrl = null) {
  let url;
  try { url = new URL(assertString(value, 'YouTube resumable session URL', 8_192), initiationUrl ?? cfg.uploadOrigin); }
  catch { throw new PublicationError('YOUTUBE_PROTOCOL_ERROR', 'YouTube returned an invalid resumable session URL.'); }
  if (url.origin !== cfg.uploadOrigin) throw new PublicationError('YOUTUBE_SESSION_ORIGIN_MISMATCH', 'The resumable session URL did not use the pinned YouTube upload origin.');
  if (!cfg.fixture && !url.pathname.startsWith('/upload/youtube/v3/videos')) throw new PublicationError('YOUTUBE_SESSION_ORIGIN_MISMATCH', 'The resumable session URL did not use the official YouTube upload path.');
  return url.toString();
}

async function sessionStatus({ cfg, sessionUrl, token, totalBytes, signal }) {
  const pinnedUrl = validatedSessionUrl(sessionUrl, cfg);
  let response;
  try {
    response = await cfg.fetch(pinnedUrl, {
      method: 'PUT',
      headers: youtubeHeaders(token, { 'Content-Length': '0', 'Content-Range': `bytes */${totalBytes}` }),
      signal,
      redirect: 'manual',
    });
  } catch (error) {
    return { kind: 'unknown', reason: error?.name ?? 'network-error' };
  }
  refuseYoutubeRedirect(response, cfg.uploadOrigin, 'YouTube resumable status request');
  const body = await responseBody(response);
  if ([200, 201].includes(response.status)) return { kind: 'complete', videoId: videoIdFrom(body), body };
  if (response.status === 308) return { kind: 'incomplete', offset: parseAcceptedOffset(response, totalBytes) };
  if (response.status === 404) return { kind: 'expired' };
  if (response.status >= 500) return { kind: 'unknown', reason: `HTTP ${response.status}` };
  return { kind: 'failed', status: response.status, message: remoteMessage(body, `YouTube rejected the resumable status request (HTTP ${response.status}).`) };
}

async function listCaptions({ cfg, token, videoId, signal }) {
  const url = endpoint(cfg.apiBase, 'captions', { part: 'id,snippet', videoId });
  const { body } = await fetchBody(cfg, url, { headers: youtubeHeaders(token), signal }, [200], 'Unable to read YouTube caption tracks.', cfg.apiOrigin);
  return Array.isArray(body?.items) ? body.items : [];
}

function captionMultipart({ videoId, language, name, bytes, boundary }) {
  const metadata = Buffer.from(JSON.stringify({ snippet: { videoId, language, name, isDraft: false } }), 'utf8');
  return Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n`, 'utf8'), metadata,
    Buffer.from(`\r\n--${boundary}\r\nContent-Type: application/x-subrip\r\n\r\n`, 'utf8'), bytes,
    Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8'),
  ]);
}

async function observeProcessing({ cfg, token, videoId, signal }) {
  const url = endpoint(cfg.apiBase, 'videos', { part: 'processingDetails,status,snippet', id: videoId });
  const { body } = await fetchBody(cfg, url, { headers: youtubeHeaders(token), signal }, [200], 'Unable to read YouTube processing status.', cfg.apiOrigin);
  const item = body?.items?.[0];
  if (!item) return { status: 'not-found', privacyStatus: null, publishedAt: null };
  return {
    status: item.processingDetails?.processingStatus ?? 'unknown',
    privacyStatus: item.status?.privacyStatus ?? null,
    publishedAt: item.snippet?.publishedAt ?? null,
  };
}

export async function publishYouTube(args) {
  const identity = await packageIdentity(args.package);
  try { return await publishYouTubePinned({ ...args, identity }); }
  finally { await identity.close(); }
}

async function publishYouTubePinned({ job, settings = {}, signal, onCheckpoint, dependencies, identity }) {
  const destination = mergeDestination(job);
  const channelId = assertString(destination.channelId, 'Destination YouTube channel ID', 128);
  if (!/^[A-Za-z0-9_-]{10,64}$/u.test(channelId)) throw new PublicationError('INVALID_PUBLICATION_INPUT', 'Destination YouTube channel ID is invalid.');
  const visibility = assertString(destination.visibility, 'YouTube visibility', 32);
  if (!['private', 'unlisted', 'public'].includes(visibility)) throw new PublicationError('INVALID_PUBLICATION_INPUT', 'YouTube visibility must be private, unlisted, or public.');
  const cfg = config(settings, dependencies);
  const credential = credentialFromEnvironment({ job, settings, kind: 'youtube' });
  const packageBindingValue = packageBinding(identity);
  const intentId = publicationIntentId({ job, channelId, visibility, binding: packageBindingValue, cfg, credentialEnv: credential.name });
  const previous = previousReceipt(job);
  if (previous?.intent?.id && previous.intent.id !== intentId) {
    throw new PublicationError('PUBLICATION_INTENT_MISMATCH', 'The saved publication belongs to a different package, channel, visibility, origin, or credential reference. It will not be resumed.');
  }
  const seed = previous?.intent?.id === intentId ? previous : {
    version: 1,
    provider: 'youtube',
    status: 'new',
    intent: { id: intentId, jobId: job.id, packageBinding: packageBindingValue, channelId, visibility, apiOrigin: cfg.apiOrigin, uploadOrigin: cfg.uploadOrigin, credentialEnv: credential.name },
    package: {
      videoSha256: identity.videoPath.sha256,
      captionsSha256: identity.captionsPath.sha256,
      thumbnailSha256: identity.thumbnailPath.sha256,
      manifestSha256: identity.manifestPath.sha256,
      videoBytes: identity.videoPath.bytes,
    },
    upload: { status: 'new', offset: 0, totalBytes: identity.videoPath.bytes, sessionCreateAttempts: 0, transferAttempts: 0 },
    caption: { status: 'pending' },
    thumbnail: { status: 'pending' },
    events: [],
  };
  const checkpoint = makeCheckpoint(seed, onCheckpoint, intentId);
  await checkpoint.emit('intent-recorded', 'v1', receipt => ({ ...receipt, status: receipt.status === 'new' ? 'intent-recorded' : receipt.status }));

  let receipt = checkpoint.value;
  await checkpoint.emit('channel-check-intent', `${channelId}:${credential.name}:${cfg.apiOrigin}`);
  const channelUrl = endpoint(cfg.apiBase, 'channels', { part: 'id', mine: 'true' });
  const { body: channelBody } = await fetchBody(cfg, channelUrl, { headers: youtubeHeaders(credential.value), signal }, [200], 'Unable to verify the authorized YouTube channel.', cfg.apiOrigin);
  const observed = (channelBody?.items ?? []).map(item => item?.id).filter(Boolean);
  if (!observed.includes(channelId)) {
    await checkpoint.emit('channel-mismatch', sha256(JSON.stringify(observed)), value => ({ ...value, status: 'refused', channel: { verified: false, expectedId: channelId, observedIds: observed, credentialEnv: credential.name, apiOrigin: cfg.apiOrigin } }));
    throw new PublicationError('YOUTUBE_CHANNEL_MISMATCH', 'The authorized YouTube account does not match the pinned brand channel.');
  }
  await checkpoint.emit('channel-verified', `${channelId}:${credential.name}:${cfg.apiOrigin}`, value => ({ ...value, channel: { verified: true, expectedId: channelId, observedId: channelId, credentialEnv: credential.name, apiOrigin: cfg.apiOrigin } }));

  receipt = checkpoint.value;
  if (!receipt.video?.id) {
    let offset = Number(receipt.upload?.offset ?? 0);
    let sessionUrl = receipt.upload?.sessionUrl ?? null;
    if (sessionUrl) {
      await checkpoint.emit('upload-status-intent', `${sessionUrl}:${receipt.upload?.transferAttempts ?? 0}`);
      const status = await sessionStatus({ cfg, sessionUrl, token: credential.value, totalBytes: identity.videoPath.bytes, signal });
      if (status.kind === 'complete') {
        await checkpoint.emit('video-id-observed', status.videoId, value => ({ ...value, status: 'uploaded', upload: { ...value.upload, status: 'complete', offset: identity.videoPath.bytes }, video: { id: status.videoId } }));
      } else if (status.kind === 'incomplete') {
        offset = status.offset;
        await checkpoint.emit('upload-offset-observed', String(offset), value => ({ ...value, status: 'uploading', upload: { ...value.upload, status: 'uploading', offset } }));
      } else if (status.kind === 'expired' && !(receipt.upload?.transferAttempts > 0)) {
        sessionUrl = null;
        offset = 0;
        await checkpoint.emit('unused-session-expired', receipt.upload.sessionUrl, value => ({ ...value, upload: { ...value.upload, sessionUrl: null, status: 'new', offset: 0 } }));
      } else if (status.kind === 'expired' || status.kind === 'unknown') {
        await checkpoint.emit('upload-outcome-unknown', receipt.upload?.operationId ?? receipt.upload?.sessionUrl, value => ({ ...value, status: 'unknown', upload: { ...value.upload, status: 'unknown', uncertainty: status.kind === 'expired' ? 'session-expired-after-transfer' : status.reason } }));
        throw new PublicationError('UNKNOWN_OUTCOME', 'The upload session outcome could not be reconciled; no new upload was started.');
      } else if (status.kind === 'failed') {
        throw new PublicationError('YOUTUBE_UPLOAD_FAILED', status.message);
      }
    }

    receipt = checkpoint.value;
    if (!receipt.video?.id && !sessionUrl) {
      const attempt = Number(receipt.upload?.sessionCreateAttempts ?? 0) + 1;
      await checkpoint.emit('session-create-intent', String(attempt), value => ({ ...value, status: 'starting-upload', upload: { ...value.upload, sessionCreateAttempts: attempt } }));
      const title = assertString(job.plan?.title ?? job.page?.title, 'Video title', 1_000).slice(0, 100);
      const description = [job.page?.url, job.brand?.cta].filter(Boolean).join('\n\n').slice(0, 5_000);
      const url = endpoint(cfg.uploadBase, 'videos', { uploadType: 'resumable', part: 'snippet,status' });
      let response;
      try {
        response = await cfg.fetch(url, {
          method: 'POST',
          headers: youtubeHeaders(credential.value, {
            'Content-Type': 'application/json; charset=UTF-8',
            'X-Upload-Content-Length': String(identity.videoPath.bytes),
            'X-Upload-Content-Type': 'video/mp4',
          }),
          body: JSON.stringify({ snippet: { title, description }, status: { privacyStatus: visibility } }),
          signal,
          redirect: 'manual',
        });
      } catch (error) {
        await checkpoint.emit('session-create-unobserved', String(attempt), value => ({ ...value, status: 'retryable', upload: { ...value.upload, status: 'session-create-unobserved' } }));
        throw new PublicationError('YOUTUBE_SESSION_UNAVAILABLE', 'The resumable session response was not observed. No video bytes were sent, so a later retry may safely create a new session.');
      }
      refuseRedirect(response, cfg.uploadOrigin, 'YouTube resumable session creation');
      const body = await responseBody(response);
      if (![200, 201].includes(response.status)) {
        await checkpoint.emit('session-create-rejected', `${attempt}:${response.status}`, value => ({ ...value, status: 'failed', upload: { ...value.upload, status: 'failed', httpStatus: response.status } }));
        throw new PublicationError('YOUTUBE_SESSION_REJECTED', remoteMessage(body, `YouTube rejected the resumable session (HTTP ${response.status}).`));
      }
      sessionUrl = response.headers.get('location');
      if (!sessionUrl) throw new PublicationError('YOUTUBE_PROTOCOL_ERROR', 'YouTube did not return a resumable session URL.');
      sessionUrl = validatedSessionUrl(sessionUrl, cfg, url);
      await checkpoint.emit('session-created', sha256(sessionUrl), value => ({ ...value, status: 'uploading', upload: { ...value.upload, status: 'uploading', sessionUrl, offset: 0 } }));
      offset = 0;
    }

    while (!checkpoint.value.video?.id && offset < identity.videoPath.bytes) {
      const end = Math.min(offset + cfg.chunkSizeBytes, identity.videoPath.bytes) - 1;
      const attempt = Number(checkpoint.value.upload?.transferAttempts ?? 0) + 1;
      const operationId = sha256(`${intentId}:${attempt}:${offset}:${end}`);
      await checkpoint.emit('chunk-transfer-intent', operationId, value => ({ ...value, status: 'uploading', upload: { ...value.upload, status: 'uploading', operationId, transferAttempts: attempt, requestedRange: [offset, end] } }));
      const bytes = await readChunk(identity.videoPath, offset, end);
      let response;
      try {
        const pinnedSessionUrl = validatedSessionUrl(sessionUrl, cfg);
        response = await cfg.fetch(pinnedSessionUrl, {
          method: 'PUT',
          headers: youtubeHeaders(credential.value, {
            'Content-Type': 'video/mp4',
            'Content-Length': String(bytes.length),
            'Content-Range': `bytes ${offset}-${end}/${identity.videoPath.bytes}`,
          }),
          body: bytes,
          signal,
          redirect: 'manual',
        });
      } catch {
        response = null;
      }
      if (response) refuseYoutubeRedirect(response, cfg.uploadOrigin, 'YouTube resumable upload');
      if (response && [200, 201].includes(response.status)) {
        const body = await responseBody(response);
        const id = videoIdFrom(body);
        await checkpoint.emit('video-id-observed', id, value => ({ ...value, status: 'uploaded', upload: { ...value.upload, status: 'complete', offset: identity.videoPath.bytes }, video: { id } }));
        break;
      }
      if (response?.status === 308) {
        offset = parseAcceptedOffset(response, identity.videoPath.bytes);
        if (offset <= checkpoint.value.upload.offset) throw new PublicationError('YOUTUBE_PROTOCOL_ERROR', 'YouTube did not advance the resumable offset.');
        await checkpoint.emit('chunk-accepted', `${operationId}:${offset}`, value => ({ ...value, status: 'uploading', upload: { ...value.upload, status: 'uploading', offset } }));
        continue;
      }
      if (response && response.status < 500 && response.status !== 404) {
        const body = await responseBody(response);
        await checkpoint.emit('chunk-rejected', `${operationId}:${response.status}`, value => ({ ...value, status: 'failed', upload: { ...value.upload, status: 'failed', httpStatus: response.status } }));
        throw new PublicationError('YOUTUBE_UPLOAD_FAILED', remoteMessage(body, `YouTube rejected the upload chunk (HTTP ${response.status}).`));
      }
      const reconciliation = await sessionStatus({ cfg, sessionUrl, token: credential.value, totalBytes: identity.videoPath.bytes, signal });
      if (reconciliation.kind === 'complete') {
        await checkpoint.emit('video-id-observed', reconciliation.videoId, value => ({ ...value, status: 'uploaded', upload: { ...value.upload, status: 'complete', offset: identity.videoPath.bytes }, video: { id: reconciliation.videoId } }));
        break;
      }
      if (reconciliation.kind === 'incomplete') {
        offset = reconciliation.offset;
        await checkpoint.emit('chunk-reconciled', `${operationId}:${offset}`, value => ({ ...value, status: 'uploading', upload: { ...value.upload, status: 'uploading', offset } }));
        continue;
      }
      await checkpoint.emit('upload-outcome-unknown', operationId, value => ({ ...value, status: 'unknown', upload: { ...value.upload, status: 'unknown', uncertainty: reconciliation.kind } }));
      throw new PublicationError('UNKNOWN_OUTCOME', 'A video transfer outcome could not be reconciled; no duplicate upload was started.');
    }
  }

  receipt = checkpoint.value;
  await requirePackageStable(identity, checkpoint, 'video-upload');
  const processing = await observeProcessing({ cfg, token: credential.value, videoId: receipt.video.id, signal });
  await checkpoint.emit('processing-observed', `${receipt.video.id}:${processing.status}:${processing.privacyStatus ?? ''}:${processing.publishedAt ?? ''}`, value => ({ ...value, status: processing.status === 'succeeded' ? 'attaching-assets' : processing.status === 'failed' ? 'partial' : 'processing', video: { ...value.video, processingStatus: processing.status, privacyStatus: processing.privacyStatus, publishedAt: processing.publishedAt ?? value.video?.publishedAt ?? null } }));
  if (processing.status !== 'succeeded') return checkpoint.value;

  receipt = checkpoint.value;
  const captionName = captionTrackName(intentId);
  if (receipt.caption?.status !== 'complete') {
    let captionMatches = [];
    try {
      const tracks = await listCaptions({ cfg, token: credential.value, videoId: receipt.video.id, signal });
      captionMatches = tracks.filter(track => track?.snippet?.name === captionName && track?.snippet?.language === cfg.captionLanguage);
    } catch (error) {
      if (receipt.caption?.status === 'unknown') throw new PublicationError('UNKNOWN_OUTCOME', 'The uncertain caption upload could not be reconciled.');
      throw error;
    }
    if (captionMatches.length === 1) {
      await checkpoint.emit('caption-reconciled', captionMatches[0].id, value => ({ ...value, caption: { status: 'complete', id: captionMatches[0].id, name: captionName, language: cfg.captionLanguage } }));
    } else if (captionMatches.length > 1 || receipt.caption?.status === 'unknown') {
      throw new PublicationError('UNKNOWN_OUTCOME', 'The caption outcome is ambiguous; no duplicate caption was uploaded.');
    } else {
      const attempt = Number(receipt.caption?.attempts ?? 0) + 1;
      const operationId = sha256(`${intentId}:caption:${attempt}`);
      await checkpoint.emit('caption-upload-intent', operationId, value => ({ ...value, caption: { ...value.caption, status: 'uploading', attempts: attempt, operationId, name: captionName, language: cfg.captionLanguage } }));
      await requirePackageStable(identity, checkpoint, 'caption-upload');
      const captionBytes = await readPinnedBytes(identity.captionsPath, 10 * 1024 * 1024, 'Caption file');
      const boundary = `studio-${intentId.slice(0, 24)}`;
      const body = captionMultipart({ videoId: receipt.video.id, language: cfg.captionLanguage, name: captionName, bytes: captionBytes, boundary });
      const url = endpoint(cfg.uploadBase, 'captions', { uploadType: 'multipart', part: 'snippet' });
      let response;
      try { response = await cfg.fetch(url, { method: 'POST', headers: youtubeHeaders(credential.value, { 'Content-Type': `multipart/related; boundary=${boundary}`, 'Content-Length': String(body.length) }), body, signal, redirect: 'manual' }); }
      catch { response = null; }
      if (response) refuseRedirect(response, cfg.uploadOrigin, 'YouTube caption upload');
      if (response && [200, 201].includes(response.status)) {
        const payload = await responseBody(response);
        const id = assertString(payload?.id, 'YouTube caption ID', 256);
        await checkpoint.emit('caption-uploaded', id, value => ({ ...value, caption: { status: 'complete', id, name: captionName, language: cfg.captionLanguage, attempts: attempt } }));
      } else if (response && response.status < 500) {
        const payload = await responseBody(response);
        await checkpoint.emit('caption-rejected', `${operationId}:${response.status}`, value => ({ ...value, caption: { ...value.caption, status: 'failed', httpStatus: response.status, error: remoteMessage(payload, 'Caption upload rejected.') } }));
      } else {
        let matches = [];
        try { matches = (await listCaptions({ cfg, token: credential.value, videoId: receipt.video.id, signal })).filter(track => track?.snippet?.name === captionName && track?.snippet?.language === cfg.captionLanguage); }
        catch { /* preserve unknown */ }
        if (matches.length === 1) {
          await checkpoint.emit('caption-reconciled', matches[0].id, value => ({ ...value, caption: { status: 'complete', id: matches[0].id, name: captionName, language: cfg.captionLanguage, attempts: attempt } }));
        } else {
          await checkpoint.emit('caption-outcome-unknown', operationId, value => ({ ...value, status: 'unknown', caption: { ...value.caption, status: 'unknown' } }));
          throw new PublicationError('UNKNOWN_OUTCOME', 'The caption upload outcome could not be reconciled; no duplicate caption was started.');
        }
      }
    }
  }

  receipt = checkpoint.value;
  if (receipt.thumbnail?.status === 'unknown') throw new PublicationError('UNKNOWN_OUTCOME', 'The thumbnail write outcome has no hash readback and will not be repeated automatically.');
  if (receipt.thumbnail?.status !== 'complete') {
    const attempt = Number(receipt.thumbnail?.attempts ?? 0) + 1;
    const operationId = sha256(`${intentId}:thumbnail:${attempt}`);
    await checkpoint.emit('thumbnail-set-intent', operationId, value => ({ ...value, thumbnail: { ...value.thumbnail, status: 'uploading', attempts: attempt, operationId } }));
    await requirePackageStable(identity, checkpoint, 'thumbnail-upload');
    const bytes = await readPinnedBytes(identity.thumbnailPath, 50 * 1024 * 1024, 'Thumbnail file');
    const extension = path.extname(identity.thumbnailPath.path).toLowerCase();
    const contentType = extension === '.png' ? 'image/png' : extension === '.jpg' || extension === '.jpeg' ? 'image/jpeg' : 'application/octet-stream';
    const url = endpoint(cfg.uploadBase, 'thumbnails/set', { videoId: receipt.video.id, uploadType: 'media' });
    let response;
    try { response = await cfg.fetch(url, { method: 'POST', headers: youtubeHeaders(credential.value, { 'Content-Type': contentType, 'Content-Length': String(bytes.length) }), body: bytes, signal, redirect: 'manual' }); }
    catch { response = null; }
    if (response) refuseRedirect(response, cfg.uploadOrigin, 'YouTube thumbnail upload');
    if (response && [200, 201].includes(response.status)) {
      await responseBody(response);
      await checkpoint.emit('thumbnail-set', operationId, value => ({ ...value, thumbnail: { status: 'complete', sha256: identity.thumbnailPath.sha256, attempts: attempt } }));
    } else if (response && response.status < 500) {
      const payload = await responseBody(response);
      await checkpoint.emit('thumbnail-rejected', `${operationId}:${response.status}`, value => ({ ...value, thumbnail: { ...value.thumbnail, status: 'failed', httpStatus: response.status, error: remoteMessage(payload, 'Thumbnail rejected.') } }));
    } else {
      await checkpoint.emit('thumbnail-outcome-unknown', operationId, value => ({ ...value, status: 'unknown', thumbnail: { ...value.thumbnail, status: 'unknown' } }));
      throw new PublicationError('UNKNOWN_OUTCOME', 'The thumbnail write outcome could not be reconciled and will not be repeated automatically.');
    }
  }

  await requirePackageStable(identity, checkpoint, 'publication-complete');
  const complete = checkpoint.value.caption?.status === 'complete' && checkpoint.value.thumbnail?.status === 'complete';
  await checkpoint.emit(complete ? 'publication-complete' : 'publication-partial', `${checkpoint.value.caption?.status}:${checkpoint.value.thumbnail?.status}`, value => ({ ...value, status: complete ? 'complete' : 'partial' }));
  return checkpoint.value;
}

export async function reconcilePublication(args) {
  const identity = await packageIdentity(args.job?.package);
  try { return await reconcilePublicationPinned({ ...args, identity }); }
  finally { await identity.close(); }
}

async function reconcilePublicationPinned({ job, settings = {}, signal, onCheckpoint, dependencies, identity }) {
  const saved = previousReceipt(job);
  if (!saved?.intent?.id) throw new PublicationError('PUBLICATION_RECEIPT_REQUIRED', 'A saved YouTube publication receipt is required for reconciliation.');
  const destination = mergeDestination(job);
  const channelId = assertString(destination.channelId, 'Destination YouTube channel ID', 128);
  const visibility = assertString(destination.visibility, 'YouTube visibility', 32);
  const cfg = config(settings, dependencies);
  const credential = credentialFromEnvironment({ job, settings, kind: 'youtube' });
  const binding = packageBinding(identity);
  const intentId = publicationIntentId({ job, channelId, visibility, binding, cfg, credentialEnv: credential.name });
  if (saved.intent.id !== intentId || saved.intent.channelId !== channelId || saved.intent.visibility !== visibility || saved.intent.packageBinding !== binding || saved.intent.apiOrigin !== cfg.apiOrigin || saved.intent.uploadOrigin !== cfg.uploadOrigin || saved.intent.credentialEnv !== credential.name) {
    throw new PublicationError('PUBLICATION_INTENT_MISMATCH', 'The saved YouTube receipt does not match the pinned package, channel, and visibility.');
  }
  const checkpoint = makeCheckpoint(saved, onCheckpoint, intentId);
  await checkpoint.emit('reconcile-requested', sha256(`${saved.status}:${saved.upload?.operationId ?? ''}:${saved.caption?.operationId ?? ''}:${saved.thumbnail?.operationId ?? ''}`), value => ({ ...value, reconciliation: { status: 'checking', resumeAllowed: false, mode: 'read-only' } }));
  const channelUrl = endpoint(cfg.apiBase, 'channels', { part: 'id', mine: 'true' });
  let channelBody;
  try { ({ body: channelBody } = await fetchBody(cfg, channelUrl, { headers: youtubeHeaders(credential.value), signal }, [200], 'Unable to reverify the authorized YouTube channel.', cfg.apiOrigin)); }
  catch (error) {
    await checkpoint.emit('reconcile-unresolved', 'channel-read-unavailable', value => ({ ...value, reconciliation: { status: 'unresolved', resumeAllowed: false, mode: 'read-only', reason: error.code ?? 'channel-read-unavailable' } }));
    return checkpoint.value;
  }
  const observedChannels = (channelBody?.items ?? []).map(item => item?.id).filter(Boolean);
  if (!observedChannels.includes(channelId)) {
    await checkpoint.emit('reconcile-unresolved', `channel-mismatch:${sha256(JSON.stringify(observedChannels))}`, value => ({ ...value, status: 'refused', channel: { verified: false, expectedId: channelId, observedIds: observedChannels, credentialEnv: credential.name, apiOrigin: cfg.apiOrigin }, reconciliation: { status: 'unresolved', resumeAllowed: false, mode: 'read-only', reason: 'channel-mismatch' } }));
    return checkpoint.value;
  }
  await checkpoint.emit('reconcile-channel-verified', `${channelId}:${credential.name}:${cfg.apiOrigin}`, value => ({ ...value, channel: { verified: true, expectedId: channelId, observedId: channelId, credentialEnv: credential.name, apiOrigin: cfg.apiOrigin } }));
  let receipt = checkpoint.value;

  if (!receipt.video?.id) {
    if (!receipt.upload?.sessionUrl) {
      const noMediaSent = Number(receipt.upload?.transferAttempts ?? 0) === 0;
      await checkpoint.emit(noMediaSent ? 'reconcile-no-media-sent' : 'reconcile-unresolved', noMediaSent ? 'safe-new-session' : 'missing-session-after-transfer', value => ({
        ...value,
        status: noMediaSent ? 'retryable' : 'unknown',
        reconciliation: { status: noMediaSent ? 'resolved' : 'unresolved', resumeAllowed: noMediaSent, mode: 'read-only', next: noMediaSent ? 'create-session' : null },
      }));
      return checkpoint.value;
    }
    const status = await sessionStatus({ cfg, sessionUrl: receipt.upload.sessionUrl, token: credential.value, totalBytes: identity.videoPath.bytes, signal });
    if (status.kind === 'complete') {
      await checkpoint.emit('reconcile-video-id', status.videoId, value => ({
        ...value,
        status: 'uploaded',
        upload: { ...value.upload, status: 'complete', offset: identity.videoPath.bytes },
        video: { ...(value.video ?? {}), id: status.videoId },
        reconciliation: { status: 'resolved', resumeAllowed: true, mode: 'read-only', next: 'observe-processing' },
      }));
      receipt = checkpoint.value;
    } else if (status.kind === 'incomplete') {
      await checkpoint.emit('reconcile-upload-offset', String(status.offset), value => ({
        ...value,
        status: 'uploading',
        upload: { ...value.upload, status: 'uploading', offset: status.offset },
        reconciliation: { status: 'resolved', resumeAllowed: true, mode: 'read-only', next: 'resume-existing-session' },
      }));
      return checkpoint.value;
    } else if (status.kind === 'expired' && Number(receipt.upload?.transferAttempts ?? 0) === 0) {
      await checkpoint.emit('reconcile-unused-session-expired', sha256(receipt.upload.sessionUrl), value => ({
        ...value,
        status: 'retryable',
        upload: { ...value.upload, status: 'expired-before-media' },
        reconciliation: { status: 'resolved', resumeAllowed: true, mode: 'read-only', next: 'create-session' },
      }));
      return checkpoint.value;
    } else {
      await checkpoint.emit('reconcile-unresolved', status.kind, value => ({
        ...value,
        status: 'unknown',
        reconciliation: { status: 'unresolved', resumeAllowed: false, mode: 'read-only', reason: status.kind },
      }));
      return checkpoint.value;
    }
  }

  receipt = checkpoint.value;
  let processing;
  try { processing = await observeProcessing({ cfg, token: credential.value, videoId: receipt.video.id, signal }); }
  catch (error) {
    await checkpoint.emit('reconcile-unresolved', 'processing-read-unavailable', value => ({ ...value, reconciliation: { status: 'unresolved', resumeAllowed: false, mode: 'read-only', reason: error.code ?? 'remote-unavailable' } }));
    return checkpoint.value;
  }
  await checkpoint.emit('reconcile-processing-observed', `${receipt.video.id}:${processing.status}:${processing.privacyStatus ?? ''}:${processing.publishedAt ?? ''}`, value => ({
    ...value,
    status: processing.status === 'succeeded' ? value.status : 'processing',
    video: { ...value.video, processingStatus: processing.status, privacyStatus: processing.privacyStatus, publishedAt: processing.publishedAt ?? value.video?.publishedAt ?? null },
  }));

  receipt = checkpoint.value;
  if (receipt.caption?.status === 'unknown') {
    try {
      const name = captionTrackName(intentId);
      const tracks = await listCaptions({ cfg, token: credential.value, videoId: receipt.video.id, signal });
      const matches = tracks.filter(track => track?.snippet?.name === name && track?.snippet?.language === cfg.captionLanguage);
      if (matches.length === 1) {
        await checkpoint.emit('reconcile-caption', matches[0].id, value => ({ ...value, caption: { ...value.caption, status: 'complete', id: matches[0].id, name, language: cfg.captionLanguage } }));
      } else {
        await checkpoint.emit('reconcile-unresolved', `caption-matches:${matches.length}`, value => ({ ...value, reconciliation: { status: 'unresolved', resumeAllowed: false, mode: 'read-only', reason: 'caption-outcome-ambiguous' } }));
        return checkpoint.value;
      }
    } catch {
      await checkpoint.emit('reconcile-unresolved', 'caption-read-unavailable', value => ({ ...value, reconciliation: { status: 'unresolved', resumeAllowed: false, mode: 'read-only', reason: 'caption-read-unavailable' } }));
      return checkpoint.value;
    }
  }
  if (checkpoint.value.thumbnail?.status === 'unknown') {
    await checkpoint.emit('reconcile-unresolved', 'thumbnail-has-no-hash-readback', value => ({ ...value, reconciliation: { status: 'unresolved', resumeAllowed: false, mode: 'read-only', reason: 'thumbnail-has-no-hash-readback' } }));
    return checkpoint.value;
  }
  await checkpoint.emit('reconcile-resolved', `${checkpoint.value.video.id}:${checkpoint.value.video.processingStatus}`, value => ({
    ...value,
    reconciliation: { status: 'resolved', resumeAllowed: true, mode: 'read-only', next: value.video?.processingStatus === 'succeeded' ? 'resume-assets' : 'observe-processing' },
  }));
  return checkpoint.value;
}
