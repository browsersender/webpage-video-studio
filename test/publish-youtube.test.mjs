import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, test } from 'node:test';
import { publishYouTube, reconcilePublication } from '../src/publish/index.mjs';

const cleanups = [];
afterEach(async () => { while (cleanups.length) await cleanups.pop()(); });

async function packageFixture(videoBytes = 600_000) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'wvs-publish-'));
  cleanups.push(() => fs.rm(directory, { recursive: true, force: true }));
  const files = {
    videoPath: path.join(directory, 'video.mp4'),
    captionsPath: path.join(directory, 'captions.srt'),
    thumbnailPath: path.join(directory, 'thumbnail.png'),
    manifestPath: path.join(directory, 'manifest.json'),
  };
  await Promise.all([
    fs.writeFile(files.videoPath, Buffer.alloc(videoBytes, 7)),
    fs.writeFile(files.captionsPath, '1\n00:00:00,000 --> 00:00:01,000\nFixture caption\n'),
    fs.writeFile(files.thumbnailPath, Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3])),
    fs.writeFile(files.manifestPath, JSON.stringify({ fixture: true })),
  ]);
  return { directory, ...files, durationSeconds: 1 };
}

async function listen(handler) {
  const server = http.createServer(handler);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  cleanups.push(() => new Promise(resolve => server.close(resolve)));
  return `http://127.0.0.1:${server.address().port}`;
}

async function readRequest(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks);
}

function jobFixture() {
  return {
    id: 'job-publish-1',
    brandId: 'brand-1',
    brand: { id: 'brand-1', cta: 'Call today' },
    page: { id: 'page-1', title: 'Fixture page', url: 'https://example.test/page/', sourceHash: 'a'.repeat(64) },
    plan: { title: 'Fixture video' },
    destination: { channelId: 'UCfixture1234', visibility: 'unlisted', youtubeCredentialEnv: 'WVS_TEST_YOUTUBE_TOKEN' },
  };
}

function settings() {
  return { publication: { youtube: { chunkSizeBytes: 256 * 1024 } } };
}

function dependencies(origin) {
  return { youtubeFixture: { explicit: true, apiBase: `${origin}/api/`, uploadBase: `${origin}/upload/` } };
}

test('publishes one resumable video, observes processing, and attaches captions and thumbnail once', async () => {
  process.env.WVS_TEST_YOUTUBE_TOKEN = 'fixture-token';
  cleanups.push(async () => { delete process.env.WVS_TEST_YOUTUBE_TOKEN; });
  const pkg = await packageFixture();
  const state = { channels: 0, sessions: 0, chunks: 0, accepted: 0, complete: false, captions: 0, thumbnails: 0, tracks: [] };
  const videoId = 'abcDEF12345';
  const origin = await listen(async (req, res) => {
    assert.equal(req.headers.authorization, 'Bearer fixture-token');
    const url = new URL(req.url, 'http://fixture');
    if (req.method === 'GET' && url.pathname === '/api/channels') { state.channels += 1; return void res.end(JSON.stringify({ items: [{ id: 'UCfixture1234' }] })); }
    if (req.method === 'POST' && url.pathname === '/upload/videos') {
      state.sessions += 1;
      await readRequest(req);
      res.writeHead(200, { Location: `${origin}/session/one`, 'Content-Type': 'application/json' });
      return void res.end('{}');
    }
    if (req.method === 'PUT' && url.pathname === '/session/one') {
      if (req.headers['content-range']?.startsWith('bytes */')) {
        if (state.complete) { res.writeHead(201, { 'Content-Type': 'application/json' }); return void res.end(JSON.stringify({ id: videoId })); }
        res.writeHead(308, state.accepted ? { Range: `bytes=0-${state.accepted - 1}` } : {}); return void res.end();
      }
      const body = await readRequest(req);
      state.chunks += 1;
      const match = /^bytes (\d+)-(\d+)\/(\d+)$/u.exec(req.headers['content-range']);
      assert.equal(Number(match[1]), state.accepted);
      assert.equal(body.length, Number(match[2]) - Number(match[1]) + 1);
      state.accepted += body.length;
      if (state.accepted === Number(match[3])) {
        state.complete = true;
        res.writeHead(201, { 'Content-Type': 'application/json' });
        return void res.end(JSON.stringify({ id: videoId }));
      }
      res.writeHead(308, { Range: `bytes=0-${state.accepted - 1}` }); return void res.end();
    }
    if (req.method === 'GET' && url.pathname === '/api/videos') {
      res.setHeader('Content-Type', 'application/json');
      return void res.end(JSON.stringify({ items: [{ id: videoId, processingDetails: { processingStatus: 'succeeded' }, status: { privacyStatus: 'unlisted' }, snippet: { publishedAt: '2026-11-05T01:02:03Z' } }] }));
    }
    if (req.method === 'GET' && url.pathname === '/api/captions') return void res.end(JSON.stringify({ items: state.tracks }));
    if (req.method === 'POST' && url.pathname === '/upload/captions') {
      state.captions += 1; await readRequest(req);
      state.tracks = [{ id: 'caption-1', snippet: { name: req.headers['content-type'] ? undefined : '', language: 'en' } }];
      res.writeHead(201, { 'Content-Type': 'application/json' }); return void res.end(JSON.stringify({ id: 'caption-1' }));
    }
    if (req.method === 'POST' && url.pathname === '/upload/thumbnails/set') {
      state.thumbnails += 1; await readRequest(req);
      res.writeHead(200, { 'Content-Type': 'application/json' }); return void res.end('{}');
    }
    res.writeHead(404); res.end();
  });
  const checkpoints = [];
  const job = jobFixture();
  const receipt = await publishYouTube({ job, package: pkg, settings: settings(), dependencies: dependencies(origin), onCheckpoint: value => { checkpoints.push(value); } });
  assert.equal(receipt.status, 'complete');
  assert.equal(receipt.video.id, videoId);
  assert.equal(receipt.video.publishedAt, '2026-11-05T01:02:03Z');
  assert.equal(receipt.caption.status, 'complete');
  assert.equal(receipt.thumbnail.status, 'complete');
  assert.equal(state.sessions, 1);
  assert.equal(state.chunks, 3);
  assert.equal(state.captions, 1);
  assert.equal(state.thumbnails, 1);
  assert.equal(state.channels, 1);
  assert.ok(checkpoints.some(value => value.events.at(-1).type === 'intent-recorded'));
  assert.ok(checkpoints.some(value => value.events.at(-1).type === 'session-created'));
  assert.ok(!JSON.stringify(checkpoints).includes('fixture-token'));

  const before = { ...state };
  const resumed = await publishYouTube({ job: { ...job, publication: receipt }, package: pkg, settings: settings(), dependencies: dependencies(origin), onCheckpoint: () => { throw new Error('No completed side effect should checkpoint twice.'); } });
  assert.equal(resumed.status, 'complete');
  assert.equal(state.sessions, before.sessions);
  assert.equal(state.chunks, before.chunks);
  assert.equal(state.captions, before.captions);
  assert.equal(state.thumbnails, before.thumbnails);
  assert.equal(state.channels, before.channels + 1, 'the authorized channel must be reverified on resume');

  await assert.rejects(
    publishYouTube({ job: { ...job, destination: { ...job.destination, channelId: 'UCdifferent99' }, publication: receipt }, package: pkg, settings: settings(), dependencies: dependencies(origin), onCheckpoint: () => {} }),
    error => error.code === 'PUBLICATION_INTENT_MISMATCH',
  );
  assert.equal(state.sessions, before.sessions);
  await fs.appendFile(pkg.videoPath, Buffer.from([9]));
  await assert.rejects(
    publishYouTube({ job: { ...job, publication: receipt }, package: pkg, settings: settings(), dependencies: dependencies(origin), onCheckpoint: () => {} }),
    error => error.code === 'PUBLICATION_INTENT_MISMATCH',
  );
  assert.equal(state.sessions, before.sessions);
});

test('reconciles timeout after final video commit through the same session without a duplicate upload', async () => {
  process.env.WVS_TEST_YOUTUBE_TOKEN = 'fixture-token';
  cleanups.push(async () => { delete process.env.WVS_TEST_YOUTUBE_TOKEN; });
  const pkg = await packageFixture(1_000);
  const state = { sessions: 0, transfers: 0, complete: false, statusChecks: 0 };
  const videoId = 'zyxWVU98765';
  const origin = await listen(async (req, res) => {
    const url = new URL(req.url, 'http://fixture');
    if (req.method === 'GET' && url.pathname === '/api/channels') return void res.end(JSON.stringify({ items: [{ id: 'UCfixture1234' }] }));
    if (req.method === 'POST' && url.pathname === '/upload/videos') {
      state.sessions += 1; await readRequest(req); res.writeHead(200, { Location: `${origin}/session/lost` }); return void res.end();
    }
    if (req.method === 'PUT' && url.pathname === '/session/lost' && req.headers['content-range']?.startsWith('bytes */')) {
      state.statusChecks += 1; res.writeHead(201, { 'Content-Type': 'application/json' }); return void res.end(JSON.stringify({ id: videoId }));
    }
    if (req.method === 'PUT' && url.pathname === '/session/lost') {
      state.transfers += 1; await readRequest(req); state.complete = true; return void res.destroy();
    }
    if (req.method === 'GET' && url.pathname === '/api/videos') return void res.end(JSON.stringify({ items: [{ id: videoId, processingDetails: { processingStatus: 'processing' }, status: { privacyStatus: 'unlisted' } }] }));
    res.writeHead(404); res.end();
  });
  const receipt = await publishYouTube({ job: jobFixture(), package: pkg, settings: settings(), dependencies: dependencies(origin), onCheckpoint: () => {} });
  assert.equal(receipt.status, 'processing');
  assert.equal(receipt.video.id, videoId);
  assert.deepEqual(state, { sessions: 1, transfers: 1, complete: true, statusChecks: 1 });
});

test('persists one unknown transfer outcome and never starts a second session or repeats bytes', async () => {
  process.env.WVS_TEST_YOUTUBE_TOKEN = 'fixture-token';
  cleanups.push(async () => { delete process.env.WVS_TEST_YOUTUBE_TOKEN; });
  const pkg = await packageFixture(1_000);
  const state = { sessions: 0, transfers: 0, statusChecks: 0, resolve: false };
  const origin = await listen(async (req, res) => {
    const url = new URL(req.url, 'http://fixture');
    if (req.method === 'GET' && url.pathname === '/api/channels') return void res.end(JSON.stringify({ items: [{ id: 'UCfixture1234' }] }));
    if (req.method === 'POST' && url.pathname === '/upload/videos') {
      state.sessions += 1; await readRequest(req); res.writeHead(200, { Location: `${origin}/session/unknown` }); return void res.end();
    }
    if (req.method === 'PUT' && url.pathname === '/session/unknown' && req.headers['content-range']?.startsWith('bytes */')) {
      state.statusChecks += 1;
      if (state.resolve) { res.writeHead(308); return void res.end(); }
      return void res.destroy();
    }
    if (req.method === 'PUT' && url.pathname === '/session/unknown') { state.transfers += 1; await readRequest(req); return void res.destroy(); }
    res.writeHead(404); res.end();
  });
  let last;
  await assert.rejects(
    publishYouTube({ job: jobFixture(), package: pkg, settings: settings(), dependencies: dependencies(origin), onCheckpoint: value => { last = value; } }),
    error => error.code === 'UNKNOWN_OUTCOME',
  );
  assert.equal(last.status, 'unknown');
  assert.equal(last.events.filter(event => event.type === 'upload-outcome-unknown').length, 1);
  const before = { ...state };
  let resumed = last;
  await assert.rejects(
    publishYouTube({ job: { ...jobFixture(), publication: last }, package: pkg, settings: settings(), dependencies: dependencies(origin), onCheckpoint: value => { resumed = value; } }),
    error => error.code === 'UNKNOWN_OUTCOME',
  );
  assert.equal(resumed.events.filter(event => event.type === 'upload-outcome-unknown').length, 1);
  assert.equal(state.sessions, before.sessions);
  assert.equal(state.transfers, before.transfers);
  assert.equal(state.statusChecks, before.statusChecks + 1);
  state.resolve = true;
  const effectsBeforeReconcile = { sessions: state.sessions, transfers: state.transfers, statusChecks: state.statusChecks };
  let reconciled = resumed;
  reconciled = await reconcilePublication({ job: { ...jobFixture(), package: pkg, publication: resumed }, settings: settings(), dependencies: dependencies(origin), onCheckpoint: value => { reconciled = value; } });
  assert.deepEqual(reconciled.reconciliation, { status: 'resolved', resumeAllowed: true, mode: 'read-only', next: 'resume-existing-session' });
  assert.equal(state.sessions, effectsBeforeReconcile.sessions);
  assert.equal(state.transfers, effectsBeforeReconcile.transfers);
  assert.equal(state.statusChecks, effectsBeforeReconcile.statusChecks + 1);
});

test('does not repeat an unknown thumbnail write or reupload the completed movie', async () => {
  process.env.WVS_TEST_YOUTUBE_TOKEN = 'fixture-token';
  cleanups.push(async () => { delete process.env.WVS_TEST_YOUTUBE_TOKEN; });
  const pkg = await packageFixture(1_000);
  const state = { sessions: 0, transfers: 0, captions: 0, thumbnails: 0 };
  const videoId = 'thuMBNA1234';
  const origin = await listen(async (req, res) => {
    const url = new URL(req.url, 'http://fixture');
    if (req.method === 'GET' && url.pathname === '/api/channels') return void res.end(JSON.stringify({ items: [{ id: 'UCfixture1234' }] }));
    if (req.method === 'POST' && url.pathname === '/upload/videos') {
      state.sessions += 1; await readRequest(req); res.writeHead(200, { Location: `${origin}/session/thumbnail` }); return void res.end();
    }
    if (req.method === 'PUT' && url.pathname === '/session/thumbnail') {
      if (req.headers['content-range']?.startsWith('bytes */')) { res.writeHead(201, { 'Content-Type': 'application/json' }); return void res.end(JSON.stringify({ id: videoId })); }
      state.transfers += 1; await readRequest(req); res.writeHead(201, { 'Content-Type': 'application/json' }); return void res.end(JSON.stringify({ id: videoId }));
    }
    if (req.method === 'GET' && url.pathname === '/api/videos') return void res.end(JSON.stringify({ items: [{ id: videoId, processingDetails: { processingStatus: 'succeeded' }, status: { privacyStatus: 'unlisted' }, snippet: { publishedAt: '2026-11-05T01:02:03Z' } }] }));
    if (req.method === 'GET' && url.pathname === '/api/captions') return void res.end(JSON.stringify({ items: [] }));
    if (req.method === 'POST' && url.pathname === '/upload/captions') { state.captions += 1; await readRequest(req); res.writeHead(201, { 'Content-Type': 'application/json' }); return void res.end(JSON.stringify({ id: 'caption-thumb' })); }
    if (req.method === 'POST' && url.pathname === '/upload/thumbnails/set') { state.thumbnails += 1; await readRequest(req); return void res.destroy(); }
    res.writeHead(404); res.end();
  });
  let saved;
  const job = jobFixture();
  await assert.rejects(
    publishYouTube({ job, package: pkg, settings: settings(), dependencies: dependencies(origin), onCheckpoint: value => { saved = value; } }),
    error => error.code === 'UNKNOWN_OUTCOME',
  );
  assert.equal(saved.thumbnail.status, 'unknown');
  assert.deepEqual(state, { sessions: 1, transfers: 1, captions: 1, thumbnails: 1 });
  let resumed = saved;
  await assert.rejects(
    publishYouTube({ job: { ...job, publication: saved }, package: pkg, settings: settings(), dependencies: dependencies(origin), onCheckpoint: value => { resumed = value; } }),
    error => error.code === 'UNKNOWN_OUTCOME',
  );
  assert.equal(state.sessions, 1);
  assert.equal(state.transfers, 1);
  assert.equal(state.thumbnails, 1);
  const reconciled = await reconcilePublication({ job: { ...job, package: pkg, publication: resumed }, settings: settings(), dependencies: dependencies(origin), onCheckpoint: value => { resumed = value; } });
  assert.equal(reconciled.reconciliation.status, 'unresolved');
  assert.equal(reconciled.reconciliation.reason, 'thumbnail-has-no-hash-readback');
  assert.equal(state.thumbnails, 1);
});

test('MUST STAY SILENT: persisted endpoint overrides and cross-origin resumable locations never send media', async () => {
  process.env.WVS_TEST_YOUTUBE_TOKEN = 'fixture-token';
  cleanups.push(async () => { delete process.env.WVS_TEST_YOUTUBE_TOKEN; });
  const pkg = await packageFixture(1_000);
  await assert.rejects(
    publishYouTube({
      job: jobFixture(),
      package: pkg,
      settings: { publication: { youtube: { apiBase: 'http://127.0.0.1:9/api/', chunkSizeBytes: 256 * 1024 } } },
      onCheckpoint: () => {},
    }),
    error => error.code === 'INVALID_PUBLICATION_SETTINGS',
  );

  const state = { sessions: 0, mediaRequests: 0 };
  const origin = await listen(async (req, res) => {
    const url = new URL(req.url, 'http://fixture');
    if (req.method === 'GET' && url.pathname === '/api/channels') return void res.end(JSON.stringify({ items: [{ id: 'UCfixture1234' }] }));
    if (req.method === 'POST' && url.pathname === '/upload/videos') {
      state.sessions += 1;
      await readRequest(req);
      res.writeHead(200, { Location: 'https://upload.example.invalid/session/escape' });
      return void res.end();
    }
    state.mediaRequests += 1;
    res.writeHead(500); res.end();
  });
  await assert.rejects(
    publishYouTube({ job: jobFixture(), package: pkg, settings: settings(), dependencies: dependencies(origin), onCheckpoint: () => {} }),
    error => error.code === 'YOUTUBE_SESSION_ORIGIN_MISMATCH',
  );
  assert.deepEqual(state, { sessions: 1, mediaRequests: 0 });
});

test('MUST FIRE: changed package bytes after remote video commit become UNKNOWN without asset writes', async () => {
  process.env.WVS_TEST_YOUTUBE_TOKEN = 'fixture-token';
  cleanups.push(async () => { delete process.env.WVS_TEST_YOUTUBE_TOKEN; });
  const pkg = await packageFixture(1_000);
  const state = { sessions: 0, transfers: 0, captions: 0, thumbnails: 0 };
  const videoId = 'mutATE12345';
  const origin = await listen(async (req, res) => {
    const url = new URL(req.url, 'http://fixture');
    if (req.method === 'GET' && url.pathname === '/api/channels') return void res.end(JSON.stringify({ items: [{ id: 'UCfixture1234' }] }));
    if (req.method === 'POST' && url.pathname === '/upload/videos') {
      state.sessions += 1; await readRequest(req);
      res.writeHead(200, { Location: `${origin}/session/mutation` }); return void res.end();
    }
    if (req.method === 'PUT' && url.pathname === '/session/mutation') {
      state.transfers += 1; await readRequest(req);
      res.writeHead(201, { 'Content-Type': 'application/json' }); return void res.end(JSON.stringify({ id: videoId }));
    }
    if (req.method === 'POST' && url.pathname === '/upload/captions') state.captions += 1;
    if (req.method === 'POST' && url.pathname === '/upload/thumbnails/set') state.thumbnails += 1;
    res.writeHead(500); res.end();
  });
  let saved;
  await assert.rejects(
    publishYouTube({
      job: jobFixture(),
      package: pkg,
      settings: settings(),
      dependencies: dependencies(origin),
      onCheckpoint: async value => {
        saved = value;
        if (value.events.at(-1)?.type === 'video-id-observed') await fs.appendFile(pkg.videoPath, Buffer.from([99]));
      },
    }),
    error => error.code === 'UNKNOWN_OUTCOME',
  );
  assert.equal(saved.status, 'unknown');
  assert.equal(saved.package.verification, 'changed-after-remote-effect');
  assert.deepEqual(state, { sessions: 1, transfers: 1, captions: 0, thumbnails: 0 });
});

test('credential environment-name changes invalidate a completed YouTube intent before channel or upload calls', async () => {
  process.env.WVS_TEST_YOUTUBE_TOKEN = 'fixture-token';
  process.env.WVS_TEST_YOUTUBE_TOKEN_2 = 'fixture-token';
  cleanups.push(async () => { delete process.env.WVS_TEST_YOUTUBE_TOKEN; delete process.env.WVS_TEST_YOUTUBE_TOKEN_2; });
  const pkg = await packageFixture(1_000);
  const state = { calls: 0 };
  const origin = await listen(async (req, res) => {
    state.calls += 1;
    const url = new URL(req.url, 'http://fixture');
    if (req.method === 'GET' && url.pathname === '/api/channels') return void res.end(JSON.stringify({ items: [{ id: 'UCfixture1234' }] }));
    if (req.method === 'POST' && url.pathname === '/upload/videos') { await readRequest(req); res.writeHead(200, { Location: `${origin}/session/credential` }); return void res.end(); }
    if (req.method === 'PUT' && url.pathname === '/session/credential') { await readRequest(req); res.writeHead(201, { 'Content-Type': 'application/json' }); return void res.end(JSON.stringify({ id: 'creDENT1234' })); }
    if (req.method === 'GET' && url.pathname === '/api/videos') return void res.end(JSON.stringify({ items: [{ processingDetails: { processingStatus: 'processing' }, status: { privacyStatus: 'unlisted' } }] }));
    res.writeHead(404); res.end();
  });
  const job = jobFixture();
  const receipt = await publishYouTube({ job, package: pkg, settings: settings(), dependencies: dependencies(origin), onCheckpoint: () => {} });
  const before = state.calls;
  await assert.rejects(
    publishYouTube({
      job: { ...job, destination: { ...job.destination, youtubeCredentialEnv: 'WVS_TEST_YOUTUBE_TOKEN_2' }, publication: receipt },
      package: pkg,
      settings: settings(),
      dependencies: dependencies(origin),
      onCheckpoint: () => {},
    }),
    error => error.code === 'PUBLICATION_INTENT_MISMATCH',
  );
  assert.equal(state.calls, before);
});
