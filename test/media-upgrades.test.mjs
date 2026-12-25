import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { qualifyStorage } from '../src/storage.mjs';
import { resamplePcm16Mono, synthesizeTtsScene, ttsReadiness } from '../src/providers/tts.mjs';
import { buildImagePrompt, imageRequestContext } from '../src/providers/image.mjs';
import { recoverPackage, renderPackage } from '../src/render/index.mjs';

const exec = promisify(execFile);
const sha = async file => createHash('sha256').update(await fsp.readFile(file)).digest('hex');

test('local storageMode qualifies an app-owned folder across platforms and rejects roots and symlinks', async t => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'wvs-local-storage-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  const mediaRoot = path.join(dir, 'studio-media');

  const qualified = await qualifyStorage({ storageMode: 'local', mediaRoot, maxMediaBytes: 500 * 1024 * 1024, maxJobBytes: 50 * 1024 * 1024 });
  assert.equal(qualified.ready, true);
  assert.equal(qualified.volume.label, 'LOCAL_MEDIA');
  assert.equal(qualified.volume.mode, 'local');

  await assert.rejects(() => qualifyStorage({ storageMode: 'local', mediaRoot: path.parse(dir).root }), /volume root/i);

  const linkPath = path.join(dir, 'linked-media');
  await fsp.symlink(mediaRoot, linkPath);
  await assert.rejects(() => qualifyStorage({ storageMode: 'local', mediaRoot: linkPath, maxMediaBytes: 500 * 1024 * 1024, maxJobBytes: 50 * 1024 * 1024 }), /link/i);
});

test('pluggable TTS resamples 24kHz PCM to 48kHz PCM16 with pinned voice continuity', async () => {
  assert.equal(ttsReadiness({ narrationProvider: 'openai-tts' }, { env: {} }).ready, false);
  assert.equal(ttsReadiness({ narrationProvider: 'openai-tts', ttsVoice: 'nova' }, { env: { OPENAI_API_KEY: 'test' } }).ready, true);

  const pcm24k = Buffer.alloc(24000 * 2); // 1 second at 24kHz
  for (let i = 0; i < 24000; i += 1) pcm24k.writeInt16LE(Math.round(Math.sin(i * 0.05) * 12000), i * 2);
  const up = resamplePcm16Mono(pcm24k, 24000, 48000);
  assert.equal(up.length, 48000 * 2);

  const prev = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = 'fixture-key';
  try {
    const out = await synthesizeTtsScene({
      scene: { id: 's1', narration: 'Check the plat record before scheduling.' },
      settings: { narrationProvider: 'openai-tts', ttsVoice: 'nova' },
      fetcher: async () => new Response(pcm24k, { status: 200 }),
    });
    assert.equal(out.sampleRate, 48000);
    assert.equal(out.voice, 'nova');
    assert.equal(out.voiceContinuity, 'pinned');
    assert.equal(out.pcm.length, 48000 * 2);
  } finally {
    if (prev === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = prev;
  }
});

test('sceneContinuity attaches Scene-1 frame to imageRequestContext and prompt', async t => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'wvs-continuity-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  const scene1File = path.join(dir, 'scene-1.png');
  await fsp.writeFile(scene1File, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]));
  const scene1Hash = await sha(scene1File);
  const job = {
    id: 'job-c',
    page: { id: 'p1', revision: 1, sourceHash: 'a'.repeat(64) },
    brand: { id: 'b1', revision: 1, name: 'Roof Co', colors: { primary: '#112233', accent: '#d88b28' }, referenceAssets: [] },
    mode: 'still-motion',
    plan: { scenes: [] },
  };
  const scene = { id: 'scene-2', visualPrompt: 'Roof flashing detail in afternoon light', mode: 'still-motion', durationSeconds: 5 };
  const without = await imageRequestContext({ job, scene, settings: { sceneContinuity: false }, continuityReference: { path: scene1File, sha256: scene1Hash } });
  assert.equal(without.references.length, 0);
  const withAnchor = await imageRequestContext({ job, scene, settings: { sceneContinuity: true }, continuityReference: { path: scene1File, sha256: scene1Hash } });
  assert.equal(withAnchor.references.length, 1);
  assert.equal(withAnchor.references[0].role, 'continuity-anchor');
  assert.notEqual(without.requestFingerprint, withAnchor.requestFingerprint);
  const prompt = buildImagePrompt({ scene, brand: job.brand, hasContinuityAnchor: true });
  assert.match(prompt, /visual continuity anchor/i);
});

test('Cinema renderer produces 9:16 vertical video with xfade transitions, camera moves, source citation badges, and exact clock', { timeout: 120_000 }, async t => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'wvs-cinema-9x16-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  const img1 = path.join(dir, 's1.png');
  const img2 = path.join(dir, 's2.png');
  const audio = path.join(dir, 'narration.wav');
  await exec('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-nostdin', '-n', '-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=1:duration=1', '-frames:v', '1', img1]);
  await exec('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-nostdin', '-n', '-f', 'lavfi', '-i', 'color=c=0x1e3a4c:s=1280x720:d=0.1', '-frames:v', '1', img2]);
  await exec('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-nostdin', '-n', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=4', '-c:a', 'pcm_s16le', audio]);

  const job = {
    id: 'cinema-vertical',
    mode: 'still-motion',
    page: { id: 'p1', revision: 1, title: 'The Enclave Roofing Records', url: 'https://example.test/enclave/', sourceHash: 'b'.repeat(64) },
    brand: { id: 'b1', revision: 1, name: 'North Texas Roof Notes', colors: { primary: '#10373b', accent: '#d88b28' }, cta: 'Compare two written scopes.' },
    plan: {
      title: 'The Enclave Roofing Records',
      narration: 'Scene one narration. Scene two narration.',
      mode: 'still-motion',
      style: 'cinema',
      aspectRatio: '9:16',
      scenes: [
        { id: 's1', narration: 'Scene one narration.', visualPrompt: 'Roofline', sourceQuote: 'Plat 2018.', mode: 'still-motion', durationSeconds: 2, cameraMove: 'push-in', sourceCitation: 'City of Allen Plat · 2018' },
        { id: 's2', narration: 'Scene two narration.', visualPrompt: 'Estimates', sourceQuote: 'Compare scopes.', mode: 'still-motion', durationSeconds: 2, cameraMove: 'tilt-up' },
      ],
    },
  };
  const media = {
    scenes: [
      { id: 's1', kind: 'image', path: img1, durationSeconds: 2, sha256: await sha(img1) },
      { id: 's2', kind: 'image', path: img2, durationSeconds: 2, sha256: await sha(img2) },
    ],
    narration: {
      path: audio,
      durationSeconds: 4,
      cues: [{ start: 0, end: 1.9, text: 'Scene one narration.' }, { start: 2.1, end: 4, text: 'Scene two narration.' }],
    },
  };
  const outputDir = path.join(dir, 'pkg');
  const pkg = await renderPackage({ job, media, outputDir, settings: { maxJobBytes: 40 * 1024 * 1024 } });
  assert.equal(pkg.aspectRatio, '9:16');
  assert.equal(pkg.style, 'cinema');
  const manifest = JSON.parse(await fsp.readFile(pkg.manifestPath, 'utf8'));
  assert.equal(manifest.clock.width, 1080);
  assert.equal(manifest.clock.height, 1920);
  assert.equal(manifest.clock.frames, 96);
  assert.equal(manifest.job.transitions, 'xfade-dissolve');
  assert.equal(manifest.scenes[0].cameraMove, 'push-in');
  assert.equal(manifest.scenes[0].sourceCitation, 'City of Allen Plat · 2018');

  const recovered = await recoverPackage({ job, outputDir, settings: { maxJobBytes: 40 * 1024 * 1024 } });
  assert.deepEqual(recovered, pkg);
});
