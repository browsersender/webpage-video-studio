import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import { recoverPackage, renderPackage, rendererReadiness } from '../src/render/index.mjs';

const exec = promisify(execFile);
const LIMIT = 20 * 1024 * 1024;
const sha = async file => createHash('sha256').update(await fs.readFile(file)).digest('hex');

async function command(file, args, options = {}) {
  return exec(file, args, { windowsHide: true, timeout: 120_000, maxBuffer: 16 * 1024 * 1024, ...options });
}

async function bytes(root) {
  let total = 0;
  for (const entry of await fs.readdir(root, { withFileTypes: true })) {
    const file = path.join(root, entry.name);
    total += entry.isDirectory() ? await bytes(file) : (await fs.stat(file)).size;
  }
  return total;
}

async function fixture(root) {
  const still = path.join(root, 'synthetic-still.png');
  const panStill = path.join(root, 'synthetic-pan-still.png');
  const moving = path.join(root, 'synthetic-moving.mp4');
  const audio = path.join(root, 'synthetic-narration.wav');
  const logo = path.join(root, 'synthetic-logo.png');
  await command('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-nostdin', '-n', '-f', 'lavfi', '-i', 'color=c=0x224466:s=1920x1080:d=0.1', '-frames:v', '1', still]);
  await command('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-nostdin', '-n', '-f', 'lavfi', '-i', 'testsrc2=size=1920x1080:rate=1:duration=1', '-frames:v', '1', panStill]);
  await command('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-nostdin', '-n', '-f', 'lavfi', '-i', 'testsrc2=size=1920x1080:rate=24:duration=2', '-an', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', moving]);
  await command('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-nostdin', '-n', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=2', '-c:a', 'pcm_s16le', audio]);
  await command('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-nostdin', '-n', '-f', 'lavfi', '-i', 'color=c=yellow:s=200x100:d=0.1', '-frames:v', '1', logo]);
  return { still, panStill, moving, audio, logo, stillHash: await sha(still), panStillHash: await sha(panStill), movingHash: await sha(moving) };
}

function records(files, mode) {
  const measuredSpecs = mode === 'mixed'
    ? [{ id: 'still-1', mode: 'still-motion', durationSeconds: 1 }, { id: 'move-1', mode: 'moving-scene', durationSeconds: 1 }]
    : [{ id: mode === 'still-motion' ? 'still-1' : 'move-1', mode, durationSeconds: 2 }];
  const authoredSpecs = mode === 'mixed'
    ? [{ ...measuredSpecs[0], durationSeconds: 1.35 }, { ...measuredSpecs[1], durationSeconds: 0.65 }]
    : measuredSpecs;
  const scenes = measuredSpecs.map(scene => scene.mode === 'still-motion'
    ? { id: scene.id, kind: 'image', path: mode === 'still-motion' ? files.panStill : files.still, durationSeconds: scene.durationSeconds, sha256: mode === 'still-motion' ? files.panStillHash : files.stillHash }
    : { id: scene.id, kind: 'video', path: files.moving, durationSeconds: scene.durationSeconds, sha256: files.movingHash });
  const job = {
    id: `synthetic-${mode}`,
    mode,
    page: { id: 'page-synthetic', revision: 1, title: `Synthetic: 50% [safe]; O'Neil \\ test`, url: 'https://example.test/synthetic', sourceHash: 'a'.repeat(64) },
    brand: { id: 'brand-synthetic', revision: 1, name: `ACME: 50% [A]; O'Neil \\ demo`, website: 'https://example.test', colors: { primary: '#112233', accent: '#FFD700' }, logoPath: files.logo, cta: 'Call now: 555-0100, save 20% [today]' },
    plan: { title: 'Synthetic fixture', narration: 'Synthetic tone only.', mode, scenes: authoredSpecs.map(scene => ({ ...scene, narration: 'Synthetic tone.', visualPrompt: 'Synthetic fixture.', sourceQuote: 'Synthetic.' })) },
  };
  const media = { scenes, narration: { path: files.audio, durationSeconds: 2, cues: [{ start: 0, end: 0.9, text: 'Clearly synthetic caption one.' }, { start: 1, end: 2, text: 'Synthetic caption two: 50% [safe].' }] }, receipts: [] };
  return { job, media };
}

async function probe(file) {
  const { stdout } = await command('ffprobe', ['-v', 'error', '-count_frames', '-show_entries', 'stream=codec_type,codec_name,width,height,nb_read_frames:format=duration', '-of', 'json', file]);
  return JSON.parse(stdout);
}

async function rawCrop(video, crop, at = '0.5') {
  const { stdout } = await command('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-nostdin', '-ss', String(at), '-i', video, '-frames:v', '1', '-vf', `crop=${crop}`, '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'], { encoding: 'buffer' });
  return stdout;
}

test('MUST FIRE: local FFmpeg readiness exposes every strict renderer capability', async () => {
  const readiness = await rendererReadiness({ ffmpegPath: 'ffmpeg', ffprobePath: 'ffprobe' });
  assert.equal(readiness.ready, true, readiness.issues.join('\n'));
  assert.deepEqual(readiness.issues, []);
});

test('MUST FIRE: synthetic still, moving, and mixed packages carry branded picture, audio, captions, thumbnail, and exact clock', { timeout: 180_000 }, async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'webpage-video-render-synthetic-'));
  t.after(async () => {
    await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    await assert.rejects(fs.stat(root), { code: 'ENOENT' });
  });
  const files = await fixture(root);
  assert.equal(await recoverPackage({ job: records(files, 'mixed').job, outputDir: path.join(root, 'absent-package'), settings: { maxJobBytes: LIMIT } }), null);
  let mixed;
  let stillMotion;
  let movingScene;
  for (const mode of ['still-motion', 'moving-scene', 'mixed']) {
    const { job, media } = records(files, mode);
    const outputDir = path.join(root, `package-${mode}`);
    const result = await renderPackage({ job, media, outputDir, settings: { ffmpegPath: 'ffmpeg', ffprobePath: 'ffprobe', maxJobBytes: LIMIT } });
    const names = (await fs.readdir(outputDir)).sort();
    assert.deepEqual(names, ['captions.srt', 'manifest.json', 'thumbnail.jpg', 'video.mp4']);
    const evidence = await probe(result.videoPath);
    assert.equal(evidence.streams.filter(stream => stream.codec_type === 'video').length, 1);
    assert.equal(evidence.streams.filter(stream => stream.codec_type === 'audio').length, 1);
    assert.equal(evidence.streams.filter(stream => stream.codec_type === 'subtitle' && stream.codec_name === 'mov_text').length, 1);
    assert.equal(Number(evidence.streams.find(stream => stream.codec_type === 'video').nb_read_frames), 48);
    assert.equal(Number(evidence.streams.find(stream => stream.codec_type === 'video').width), 1920);
    assert.equal(Number(evidence.streams.find(stream => stream.codec_type === 'video').height), 1080);
    assert.ok(Math.abs(Number(evidence.format.duration) - 2) <= 0.1);
    const thumb = await probe(result.thumbnailPath);
    assert.equal(Number(thumb.streams[0].width), 1920);
    assert.equal(Number(thumb.streams[0].height), 1080);
    const manifest = JSON.parse(await fs.readFile(result.manifestPath, 'utf8'));
    assert.equal(manifest.job.mode, mode);
    assert.equal(manifest.verification.fullDecode, true);
    assert.equal(manifest.verification.captionStreams, 1);
    assert.equal(manifest.provenance.providerCalls, 0);
    assert.equal(manifest.provenance.publicationEffects, 0);
    if (mode === 'mixed') {
      assert.deepEqual(manifest.scenes.map(scene => scene.authoredDurationSeconds), [1.35, 0.65]);
      assert.deepEqual(manifest.scenes.map(scene => scene.measuredDurationSeconds), [1, 1]);
    }
    if (mode === 'mixed') mixed = { result, job, media, manifestHash: await sha(result.manifestPath) };
    if (mode === 'still-motion') stillMotion = result;
    if (mode === 'moving-scene') movingScene = result;
  }
  const center = '500:400:710:260';
  assert.notEqual(createHash('sha256').update(await rawCrop(stillMotion.videoPath, center, 0.2)).digest('hex'), createHash('sha256').update(await rawCrop(stillMotion.videoPath, center, 1.7)).digest('hex'), 'still-motion output must visibly pan/zoom over time');
  assert.notEqual(createHash('sha256').update(await rawCrop(movingScene.videoPath, center, 0.2)).digest('hex'), createHash('sha256').update(await rawCrop(movingScene.videoPath, center, 1.7)).digest('hex'), 'moving-scene output must retain moving source frames');
  const logo = await rawCrop(mixed.result.videoPath, '300:180:1600:0');
  let yellow = 0;
  for (let i = 0; i < logo.length; i += 3) if (logo[i] > 180 && logo[i + 1] > 150 && logo[i + 2] < 120) yellow++;
  assert.ok(yellow > 2000, `expected visible yellow logo pixels, found ${yellow}`);
  const brandText = await rawCrop(mixed.result.videoPath, '1000:104:0:0');
  const colors = new Map();
  for (let i = 0; i < brandText.length; i += 3) {
    const key = `${brandText[i]},${brandText[i + 1]},${brandText[i + 2]}`;
    colors.set(key, (colors.get(key) || 0) + 1);
  }
  const dominant = [...colors.entries()].sort((a, b) => b[1] - a[1])[0][0].split(',').map(Number);
  let visibleText = 0;
  for (let i = 0; i < brandText.length; i += 3) if (Math.abs(brandText[i] - dominant[0]) + Math.abs(brandText[i + 1] - dominant[1]) + Math.abs(brandText[i + 2] - dominant[2]) > 30) visibleText++;
  assert.ok(visibleText > 200, `expected brand-text contrast against the synthetic uniform header, found ${visibleText} pixels`);
  assert.ok(await bytes(root) <= LIMIT, 'the complete synthetic fixture must remain within 20 MiB');
  const recovered = await recoverPackage({ job: mixed.job, outputDir: mixed.result.directory, settings: { ffmpegPath: 'ffmpeg', ffprobePath: 'ffprobe', maxJobBytes: LIMIT } });
  assert.deepEqual(recovered, mixed.result);
  const mismatched = structuredClone(mixed.job);
  mismatched.plan.title = 'Different immutable plan';
  await assert.rejects(recoverPackage({ job: mismatched, outputDir: mixed.result.directory, settings: { maxJobBytes: LIMIT } }), /plan identity does not match/u);
  assert.equal(await sha(mixed.result.manifestPath), mixed.manifestHash);
  await assert.rejects(renderPackage({ job: mixed.job, media: mixed.media, outputDir: mixed.result.directory, settings: { ffmpegPath: 'ffmpeg', ffprobePath: 'ffprobe', maxJobBytes: LIMIT } }), /already exists; refusing to overwrite/u);
  assert.equal(await sha(mixed.result.manifestPath), mixed.manifestHash);
});

test('MUST STAY SILENT: invalid caption timing creates no package or partial destination', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'webpage-video-render-reject-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const files = await fixture(root);
  const { job, media } = records(files, 'still-motion');
  media.narration.cues[1].start = 0.5;
  const outputDir = path.join(root, 'must-not-exist');
  await assert.rejects(renderPackage({ job, media, outputDir, settings: { maxJobBytes: LIMIT } }), /overlaps the previous cue/u);
  await assert.rejects(fs.stat(outputDir), { code: 'ENOENT' });
  assert.equal((await fs.readdir(root)).some(name => name.includes('.render-')), false);
});

test('MUST STAY SILENT: renderer modules import only Node or app-local files', async () => {
  const root = path.resolve(import.meta.dirname, '..', 'src', 'render');
  for (const name of (await fs.readdir(root)).filter(name => name.endsWith('.mjs'))) {
    const source = await fs.readFile(path.join(root, name), 'utf8');
    const imports = [...source.matchAll(/from\s+['"]([^'"]+)['"]/gu)].map(match => match[1]);
    assert.ok(imports.every(specifier => specifier.startsWith('node:') || specifier.startsWith('./')), `${name} has an external import`);
  }
});
