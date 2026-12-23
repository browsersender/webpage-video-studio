import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { buildStoryboard } from '../scripts/share.mjs';
import { importSource } from '../src/intake.mjs';
import { validatePlan } from '../src/providers/planning.mjs';

const example = JSON.parse(await readFile(new URL('../docs/porchlight/scene-plan.json', import.meta.url), 'utf8'));

test('the offline tour reproduces current Writer results without remote resources', async () => {
  const script = fileURLToPath(new URL('../scripts/writer-tour.mjs', import.meta.url));
  execFileSync(process.execPath, [script, '--check'], { windowsHide: true });
  const html = await readFile(new URL('../docs/writer-tour.html', import.meta.url), 'utf8');
  assert.doesNotMatch(html, /<(?:script|iframe|img|link)\b|@import|url\s*\(/i);
});

test('the Porchlight storyboard matches the scene plan and real Writer import', async () => {
  const page = await importSource({ type: 'writer', writer: example.page });
  const context = { page, brand: example.brand, mode: 'still-motion' };
  const { scenes } = validatePlan(example.plan, context);
  const html = await readFile(new URL('../public/porchlight/index.html', import.meta.url), 'utf8');
  const buttons = [...html.matchAll(/<button [^>]*aria-controls="([^"]+)"[^>]*><small>\d+<\/small><span>([^<]+)<\/span>/g)];
  const figures = [...html.matchAll(/<figure id="([^"]+)" data-seconds="(\d+)"[^>]*>\s*<img src="([^"]+)"[^>]*>\s*<figcaption>([^<]+)<\/figcaption>/g)];
  assert.deepEqual(buttons.map(m => m.slice(1)), scenes.map(s => [s.id, s.sourceQuote]));
  assert.deepEqual(figures.map(m => m.slice(1)), scenes.map(s => [s.id, String(s.durationSeconds), s.id + '.jpg', s.narration]));
  const seconds = scenes.reduce((sum, scene) => sum + scene.durationSeconds, 0);
  assert.ok(html.includes('id="timeline" max="' + seconds + '"'));
  const changedPage = { ...page, content: page.content.replace('sidewalk', 'street') };
  assert.throws(() => validatePlan(example.plan, { ...context, page: changedPage }), /source quote is not exact page text/);
});

test('the scene editor can take the full sample prompts without clipping art direction', async () => {
  const app = await readFile(new URL('../public/app.js', import.meta.url), 'utf8');
  const limit = Number(app.match(/name="visualPrompt"[^>]*maxlength="(\d+)"/)?.[1]);
  for (const scene of example.plan.scenes) assert.ok(scene.visualPrompt.length <= limit, scene.id);
});

test('the single-file edition embeds just the three shared images and runs offline', async () => {
  const html = await buildStoryboard();
  assert.match(html, /<style>[^]*\.player/);
  assert.match(html, /<script>[^]*playState/);
  assert.doesNotMatch(html, /(?:src|href)="(?!data:)|https?:\/\/|fetch\(|XMLHttpRequest|localStorage|\/api\//i);
  const images = [...html.matchAll(/src="data:image\/jpeg;base64,([^"]+)"/g)];
  assert.equal(images.length, example.plan.scenes.length);
  for (const [index, image] of images.entries()) {
    const file = new URL('../public/porchlight/' + example.plan.scenes[index].id + '.jpg', import.meta.url);
    assert.ok(Buffer.from(image[1], 'base64').equals(await readFile(file)));
  }
});
