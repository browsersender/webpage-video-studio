import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  buildImportPayload,
  formRoute,
  isActiveJob,
  isUnknownOutcome,
  matchesJobFilter,
  readinessCards,
  stagePresentation,
} from '../public/ui-core.js';
import { brandSchema, settingsSchema } from '../src/config.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [html, css, app, notes] = await Promise.all([
  readFile(path.join(root, 'public', 'index.html'), 'utf8'),
  readFile(path.join(root, 'public', 'styles.css'), 'utf8'),
  readFile(path.join(root, 'public', 'app.js'), 'utf8'),
  readFile(path.join(root, 'public', 'UI-NOTES.md'), 'utf8'),
]);

test('ships every contract screen with persistent navigation and accessible status regions', () => {
  for (const screen of ['brands', 'writer', 'pages', 'studio', 'queue', 'delivery', 'settings']) {
    assert.match(html, new RegExp(`data-screen="${screen}"`));
    assert.match(html, new RegExp(`data-screen-target="${screen}"`));
  }
  assert.match(html, /class="skip-link"/);
  assert.match(html, /id="app-alert"[^>]+role="alert"/);
  assert.match(html, /id="live-status"[^>]+role="status"/);
  assert.match(html, /aria-live="polite"/);
  assert.match(css, /@media \(max-width: 820px\)/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
});

test('routes form submissions by the literal id attribute when a named id control shadows form.id', () => {
  const shadowingInput = { tagName: 'INPUT', name: 'id', value: '' };
  for (const id of ['brand-form', 'page-form', 'plan-form', 'settings-form']) {
    const formLike = { id: shadowingInput, getAttribute: name => name === 'id' ? id : null };
    assert.equal(formRoute(formLike), id);
  }
  assert.doesNotMatch(app, /event\.target\.id\s*===/);
  assert.match(app, /const route = formRoute\(event\.target\)/);
});

test('uses the project visual tokens without a font, image, or stylesheet network dependency', () => {
  for (const token of ['#f8f1e5', '#17313b', '#0f766e', '#d97706']) assert.match(css.toLowerCase(), new RegExp(token));
  assert.doesNotMatch(html, /<(?:link|script|img)[^>]+(?:src|href)="https?:\/\//i);
  assert.doesNotMatch(html, /fonts\.(googleapis|gstatic)/i);
  assert.doesNotMatch(css, /@import\s+url/i);
});

test('Studio links to the local storyboard without inline markup that the server blocks', () => {
  assert.match(html, /href="\/porchlight\/index\.html" target="_blank" rel="noopener"/);
  assert.doesNotMatch(html + app, /\sstyle\s*=\s*["']/i);
});

test('keeps browser imports app-local and calls only the standalone contract surface', () => {
  const imports = [...app.matchAll(/from\s+['"]([^'"]+)['"]/g)].map(match => match[1]);
  assert.deepEqual(imports, ['./ui-core.js', './writer.js']);
  assert.doesNotMatch(app, /fetch\(['"]https?:\/\//i);
  for (const route of ['/api/state', '/api/brands', '/api/pages', '/api/jobs', '/api/settings', '/api/assets']) assert.ok(app.includes(route), `missing UI binding for ${route}`);
  assert.match(app, /X-Studio-Token/);
  assert.match(app, /function validateVisible\(/);
  assert.match(app, /showFormMessage\(messageName/);
  assert.match(notes, /No StoryForge, Scene Studio, or Image Studio runtime or installation is called/);
});

test('imports URL, HTML, and Writer JSON with validated contract payloads', () => {
  assert.deepEqual(buildImportPayload({ brandId: 'b1', type: 'url', url: 'https://example.com/page' }), {
    brandId: 'b1', type: 'url', url: 'https://example.com/page',
  });
  assert.deepEqual(buildImportPayload({ brandId: 'b1', type: 'html', html: '<main>Hello</main>', htmlTitle: 'Hello' }), {
    brandId: 'b1', type: 'html', html: '<main>Hello</main>', title: 'Hello',
  });
  assert.deepEqual(buildImportPayload({ brandId: 'b1', type: 'writer', writer: '{"title":"Guide","content":"Body"}' }), {
    brandId: 'b1', type: 'writer', writer: { title: 'Guide', content: 'Body' },
  });
  assert.throws(() => buildImportPayload({ brandId: 'b1', type: 'url', url: 'file:///secret.html' }), /http:\/\/ or https:\/\//);
  assert.throws(() => buildImportPayload({ brandId: 'b1', type: 'writer', writer: 'not json' }), /valid JSON/);
});

test('holds uncertain outcomes and filters queue states without inventing success', () => {
  const unknown = { status: 'needs-attention', code: 'UNKNOWN_OUTCOME', stage: 'media', error: 'Stopped during a call.' };
  assert.equal(isUnknownOutcome(unknown), true);
  assert.equal(stagePresentation(unknown).label, 'Outcome needs review');
  assert.equal(stagePresentation(unknown).tone, 'danger');
  assert.equal(matchesJobFilter(unknown, 'attention'), true);
  assert.equal(matchesJobFilter({ status: 'running' }, 'active'), true);
  assert.equal(matchesJobFilter({ status: 'complete', package: {} }, 'complete'), true);
  assert.equal(stagePresentation({ status: 'paused', stage: 'publication' }).label, 'Paused · YouTube delivery');
  assert.equal(isActiveJob({ status: 'reconciling' }), true);
  assert.match(app, /Check saved attempt/);
  assert.match(app, /jobAction\(control\.dataset\.jobId, 'reconcile'/);
  assert.doesNotMatch(app, /UNKNOWN_OUTCOME[^\n]{0,120}(run-job|enqueue)/);
  assert.match(app, /Generated moving footage is unavailable/);
  assert.doesNotMatch(html, /value="(?:moving-scene|mixed|animatediff)"/);
  assert.doesNotMatch(html, /name="motion_/);
  assert.doesNotMatch(app, /motionRuntime/);
});

test('renders concrete provider, renderer, and storage readiness values', () => {
  const cards = readinessCards({
    providers: { ready: false, capabilities: { planning: true, images: false, narration: true, motion: false }, issues: ['Motion tool is unavailable.'] },
    renderer: { ready: true, issues: [] },
    storage: { ready: false, issues: ['No SOLA_MEDIA volume is attached.'] },
  });
  assert.equal(cards.length, 5);
  assert.equal(cards.find(card => card.id === 'planning').ready, true);
  assert.equal(cards.find(card => card.id === 'motion'), undefined, 'unavailable footage is not a required setting');
  assert.deepEqual(cards.find(card => card.id === 'renderer').issues, []);
  assert.match(cards.find(card => card.id === 'storage').issues[0], /SOLA_MEDIA/);
  const held=readinessCards({providers:{capabilities:{images:true},dispatch:{images:false},issues:['System volume free space is too low.']}}).find(card=>card.id==='images');
  assert.equal(held.ready,false);assert.match(held.issues[0],/free space/);
});

test('wires bounded settings, env-name destinations, explicit delivery confirmation, and logo upload', () => {
  for (const field of ['mediaRoot', 'maxMediaGiB', 'maxJobMiB', 'concurrency', 'reservePercent', 'retentionDays', 'ffmpegPath', 'ffprobePath', 'codexPath', 'codexHome', 'chromePath', 'codexModel', 'codexEffort', 'codexTimeoutMinutes']) assert.match(html, new RegExp(`name="${field}"`));
  for (const field of ['youtubeCredentialEnv', 'siteCredentialEnv']) assert.match(html, new RegExp(`name="${field}"`));
  for (const field of ['siteSourceRoot', 'siteSourceFile', 'siteExpectedSourceHash', 'wildlifeSourceRoot', 'wildlifePagePath', 'wildlifeRegistrySha256', 'wildlifeGeneratorSha256', 'wordpressContentOwner', 'wordpressAuthScheme', 'siteBaseUrl', 'sitePageId', 'wordpressPageUrl', 'wordpressExpectedSourceHash', 'squarespaceBaseUrl', 'squarespacePageUrl']) assert.match(html, new RegExp(`name="${field}"`));
  assert.doesNotMatch(app, /siteTarget|site:\s*\{[^}]*target/u);
  assert.match(html, /accept="image\/png,image\/jpeg"/);
  assert.match(app, /logo\.size > 5 \* 1024 \* 1024/);
  assert.match(app, /data-confirm-publish/);
  assert.match(app, /data-confirm-site/);
  assert.match(app, /body: \{ apply: false \}/);
  assert.match(app, /jobAction\([^\n]+\{ apply: true \}\)/);
});

test('UI configuration fields stay inside the strict core schemas', () => {
  for (const field of ['name', 'website', 'colors', 'logoPath', 'cta', 'visualStyle', 'channelId', 'visibility', 'youtubeCredentialEnv', 'siteCredentialEnv', 'site', 'durationSeconds', 'revision']) {
    assert.ok(brandSchema[field], `brandSchema is missing ${field}`);
  }
  for (const field of ['type', 'adapter', 'sourceRoot', 'sourceFile', 'expectedSourceHash', 'pagePath', 'expectedSourceFingerprint', 'contentOwner', 'authScheme', 'baseUrl', 'pageId', 'pageUrl', 'credentialEnv']) {
    assert.ok(brandSchema.site[field], `brandSchema.site is missing ${field}`);
  }
  for (const field of ['mediaRoot', 'maxMediaBytes', 'maxJobBytes', 'concurrency', 'reservePercent', 'retentionDays', 'ffmpegPath', 'ffprobePath', 'codexPath', 'codexHome', 'chromePath', 'codexModel', 'codexEffort', 'codexTimeoutMs']) {
    assert.ok(settingsSchema[field], `settingsSchema is missing ${field}`);
  }
});
