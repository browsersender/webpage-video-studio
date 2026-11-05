import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, test } from 'node:test';
import { buildEmbed, publicationReadiness, publishSite, reconcileSite, transformWildlifeGeneratorSource, transformWildlifeRegistrySource } from '../src/publish/index.mjs';

const cleanups = [];
afterEach(async () => { while (cleanups.length) await cleanups.pop()(); });
const hash = value => createHash('sha256').update(value).digest('hex');

async function tempRoot() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'wvs-site-'));
  cleanups.push(() => fs.rm(root, { recursive: true, force: true }));
  return root;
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

function publicationFixture(videoId = 'abcDEF12345') {
  return {
    provider: 'youtube', status: 'complete',
    intent: { packageBinding: 'b'.repeat(64), channelId: 'UCfixture1234' },
    video: { id: videoId, publishedAt: '2026-11-05T01:02:03Z', processingStatus: 'succeeded' },
  };
}

function jobFixture(site, url = 'https://example.test/services/demo/') {
  return {
    id: 'job-site-1', action: 'embed', brandId: 'brand-1',
    brand: { id: 'brand-1', site }, destination: { site },
    page: { id: 'page-1', title: 'Demo service', url, sourceHash: 'c'.repeat(64) },
    plan: { title: 'Demo service video' }, package: { durationSeconds: 61.2 },
  };
}

const WORDPRESS_ORIGIN = 'https://owner.example';
const wordpressEtag = raw => `"wvs-${hash(raw)}"`;
const wordpressSite = raw => ({
  type: 'wordpress',
  contentOwner: 'wordpress',
  apiOrigin: WORDPRESS_ORIGIN,
  pageId: 42,
  pageUrl: `${WORDPRESS_ORIGIN}/page/`,
  expectedSourceHash: hash(raw),
  authScheme: 'Bearer',
  credentialEnv: 'WVS_TEST_SITE_CREDENTIAL',
  conditionalWrite: { ownerQualified: true, contract: 'wvs-companion-v1', pluginVersion: '1.0.0' },
});

function wordpressDependencies(loopbackOrigin) {
  return {
    wordpressFixture: {
      explicit: true,
      fetch: (url, options) => {
        const requested = new URL(url);
        assert.equal(requested.origin, WORDPRESS_ORIGIN);
        return fetch(new URL(`${requested.pathname}${requested.search}`, loopbackOrigin), options);
      },
    },
  };
}

function companionContent(raw, body) {
  const embed = `<div class="webpage-video-studio" data-studio-video="${body.videoId}" data-studio-marker="${body.markerId}" style="position:relative;width:100%;aspect-ratio:16 / 9;overflow:hidden;">\n  <iframe src="https://www.youtube-nocookie.com/embed/${body.videoId}" title="${body.title}" width="560" height="315" style="position:absolute;inset:0;width:100%;height:100%;border:0;" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe>\n</div>`;
  const block = `<!-- WEBPAGE_VIDEO_STUDIO_EMBED_START:${body.markerId} -->\n<!-- wp:html -->\n${embed}\n<!-- /wp:html -->\n<!-- WEBPAGE_VIDEO_STUDIO_EMBED_END:${body.markerId} -->`;
  const start = `<!-- WEBPAGE_VIDEO_STUDIO_EMBED_START:${body.markerId} -->`;
  const end = `<!-- WEBPAGE_VIDEO_STUDIO_EMBED_END:${body.markerId} -->`;
  const at = raw.indexOf(start);
  if (at < 0) return `${raw.trimEnd()}\n\n${block}\n`;
  const finish = raw.indexOf(end, at);
  assert.ok(finish >= 0, 'fixture managed block must be complete');
  return `${raw.slice(0, at)}${block}${raw.slice(finish + end.length)}`;
}

const registryFixture = `// Existing guide-only registry
const v = (id, title, uploadDate, seconds, short = true) => ({ id, title, uploadDate, duration: \`PT\${seconds}S\`, short });
module.exports = { CHANNEL: 'https://www.youtube.com/@fixture', videos: { 'existing-guide': [v('oldVIDEO123', 'Existing', '2025-01-01T00:00:00Z', 20)] } };
`;

const generatorFixture = `if (process.env.WVS_TEST_SECRET) throw new Error('inherited secret');
const fs = require('fs');
const path = require('path');
const content = file => require(path.join(__dirname, 'content', file));
function videoBlock(list) { return list.length ? '<div class="video-row">' + list.map(v => '<a class="video-play" data-video="' + v.id + '">' + v.title + '</a>').join('') + '</div>' : ''; }
function videoSchema(list) { return list.map(v => ({ '@type': 'VideoObject', contentUrl: 'https://www.youtube.com/watch?v=' + v.id })); }
function layout(meta, body) { return '<!doctype html><script type="application/ld+json">' + JSON.stringify(meta.schema || []) + '</script><body>' + body + '</body>'; }
function build() { const pagePath = '/services/demo/'; const target = path.join(__dirname, 'site', pagePath, 'index.html'); fs.mkdirSync(path.dirname(target), { recursive: true }); fs.writeFileSync(target, layout({ path: pagePath, schema: [] }, '<main>Demo</main>')); }
build();
`;

test('Wildlife transformers generalize the guide registry to canonical page paths and are idempotent', async () => {
  const video = { id: 'abcDEF12345', title: 'Demo service video', uploadDate: '2026-11-05T01:02:03Z', durationSeconds: 61.2 };
  const registry = transformWildlifeRegistrySource(registryFixture, { pagePath: '/services/demo/', video });
  const generator = transformWildlifeGeneratorSource(generatorFixture);
  assert.equal(transformWildlifeRegistrySource(registry, { pagePath: '/services/demo/', video }), registry);
  assert.equal(transformWildlifeGeneratorSource(generator), generator);
  const root = await tempRoot();
  await fs.mkdir(path.join(root, 'content'));
  await fs.writeFile(path.join(root, 'content', 'videos.js'), registry);
  await fs.writeFile(path.join(root, 'generate-pages.js'), generator);
  const imported = await import(`file:///${path.join(root, 'content', 'videos.js').replaceAll('\\', '/')}?fixture=${Date.now()}`);
  const moduleValue = imported.default;
  assert.equal(moduleValue.getVideosForPage('/guides/existing-guide/')[0].id, 'oldVIDEO123');
  assert.equal(moduleValue.getVideosForPage('/services/demo/')[0].id, 'abcDEF12345');
});

test('Wildlife source apply checkpoints both source boundaries, rebuilds an owned copy, and reads back the lazy player', async () => {
  process.env.WVS_TEST_SECRET = 'must-not-reach-build';
  cleanups.push(async () => { delete process.env.WVS_TEST_SECRET; });
  const root = await tempRoot();
  await fs.mkdir(path.join(root, 'content'));
  await fs.writeFile(path.join(root, 'content', 'videos.js'), registryFixture);
  await fs.writeFile(path.join(root, 'generate-pages.js'), generatorFixture);
  const site = {
    type: 'static', adapter: 'wildlife', sourceRoot: root, pagePath: '/services/demo/',
    expectedSourceFingerprint: { registrySha256: hash(registryFixture), generatorSha256: hash(generatorFixture) },
  };
  const checkpoints = [];
  const receipt = await publishSite({ job: jobFixture(site), publication: publicationFixture(), onCheckpoint: value => { checkpoints.push(value); } });
  assert.equal(receipt.status, 'applied');
  assert.equal(receipt.target.readBack, true);
  assert.equal(receipt.intent.target.sourceRoot, await fs.realpath(root));
  assert.equal(receipt.intent.target.registryPath, await fs.realpath(path.join(root, 'content', 'videos.js')));
  assert.equal(receipt.intent.target.generatorPath, await fs.realpath(path.join(root, 'generate-pages.js')));
  assert.equal(receipt.intent.target.buildScriptPath, receipt.intent.target.generatorPath);
  assert.equal(receipt.intent.target.outputRoot, path.join(await fs.realpath(root), 'site'));
  assert.equal(receipt.intent.target.expectedRegistryHash, hash(registryFixture));
  assert.equal(receipt.intent.target.expectedGeneratorHash, hash(generatorFixture));
  assert.ok(checkpoints.some(value => value.events.at(-1).type === 'wildlife-registry-applied'));
  assert.ok(checkpoints.some(value => value.events.at(-1).type === 'wildlife-generator-applied'));
  assert.ok(checkpoints.some(value => value.events.at(-1).type === 'wildlife-build-complete'));
  const html = await fs.readFile(path.join(root, 'site', 'services', 'demo', 'index.html'), 'utf8');
  assert.match(html, /data-video="abcDEF12345"/u);
  assert.match(html, /VideoObject/u);
});

test('static HTML apply uses exact source identity and refuses a stale owned copy without mutation', async () => {
  const root = await tempRoot();
  const file = path.join(root, 'page.html');
  const original = '<!doctype html><body><main><h1>Page</h1></main></body>';
  await fs.writeFile(file, original);
  const site = { type: 'static', sourceRoot: root, sourceFile: 'page.html', expectedSourceHash: hash(original) };
  const receipt = await publishSite({ job: jobFixture(site), publication: publicationFixture(), onCheckpoint: () => {} });
  assert.equal(receipt.status, 'applied');
  assert.equal(receipt.intent.target.sourceRoot, await fs.realpath(root));
  assert.equal(receipt.intent.target.sourceFile, await fs.realpath(file));
  assert.equal(receipt.intent.target.expectedSourceHash, hash(original));
  assert.match(await fs.readFile(file, 'utf8'), /data-studio-video="abcDEF12345"/u);

  const staleSite = { ...site, expectedSourceHash: '0'.repeat(64) };
  const before = await fs.readFile(file, 'utf8');
  const stale = await publishSite({ job: { ...jobFixture(staleSite), id: 'job-stale' }, publication: publicationFixture(), onCheckpoint: () => {} });
  assert.equal(stale.status, 'stale');
  assert.equal(await fs.readFile(file, 'utf8'), before);
});

test('WordPress companion applies one authenticated conditional embed update and reads it back', async () => {
  process.env.WVS_TEST_SITE_CREDENTIAL = 'fixture-site-token';
  cleanups.push(async () => { delete process.env.WVS_TEST_SITE_CREDENTIAL; });
  let raw = '<p>Owner content</p>';
  let writes = 0;
  const origin = await listen(async (req, res) => {
    assert.equal(req.headers.authorization, 'Bearer fixture-site-token');
    const url = new URL(req.url, 'http://fixture');
    if (url.pathname !== '/wp-json/webpage-video-studio/v1/pages/42/embed') { res.writeHead(404); return void res.end(); }
    if (req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json', ETag: wordpressEtag(raw) });
      return void res.end(JSON.stringify({ contract: 'wvs-companion-v1', pluginVersion: '1.0.0', id: 42, link: `${WORDPRESS_ORIGIN}/page/`, content: { raw, rendered: raw } }));
    }
    if (req.method === 'POST') {
      writes += 1;
      assert.equal(req.headers['if-match'], wordpressEtag(raw));
      const body = JSON.parse((await readRequest(req)).toString('utf8'));
      assert.deepEqual({ pageId: body.pageId, expectedContentHash: body.expectedContentHash }, { pageId: 42, expectedContentHash: hash(raw) });
      assert.match(body.videoId, /^[A-Za-z0-9_-]{11}$/u);
      raw = companionContent(raw, body);
      res.writeHead(200, { 'Content-Type': 'application/json', ETag: wordpressEtag(raw) });
      return void res.end(JSON.stringify({ contract: 'wvs-companion-v1', pluginVersion: '1.0.0', id: 42, link: `${WORDPRESS_ORIGIN}/page/`, content: { raw, rendered: raw } }));
    }
    res.writeHead(405); res.end();
  });
  const site = wordpressSite(raw);
  const receipt = await publishSite({ job: jobFixture(site, site.pageUrl), publication: publicationFixture(), settings: {}, dependencies: wordpressDependencies(origin), onCheckpoint: () => {} });
  assert.equal(receipt.status, 'applied');
  assert.equal(receipt.target.readBack, true);
  assert.equal(receipt.intent.target.apiOrigin, WORDPRESS_ORIGIN);
  assert.equal(receipt.intent.target.credentialEnv, 'WVS_TEST_SITE_CREDENTIAL');
  assert.equal(receipt.intent.target.authScheme, 'Bearer');
  assert.equal(writes, 1);
  assert.match(raw, /youtube-nocookie\.com\/embed\/abcDEF12345/u);

  const firstMarker = receipt.embed.markerId;
  const revisedSite = wordpressSite(raw);
  const revised = await publishSite({ job: jobFixture(revisedSite, revisedSite.pageUrl), publication: publicationFixture('newVIDEO123'), dependencies: wordpressDependencies(origin), onCheckpoint: () => {} });
  assert.equal(revised.status, 'applied');
  assert.equal(revised.embed.markerId, firstMarker);
  assert.equal(writes, 2);
  assert.match(raw, /<p>Owner content<\/p>/u);
  assert.match(raw, /youtube-nocookie\.com\/embed\/newVIDEO123/u);
  assert.doesNotMatch(raw, /abcDEF12345/u);
  assert.equal(raw.match(/WEBPAGE_VIDEO_STUDIO_EMBED_START/gu)?.length, 1);
});

test('reconcileSite reads back timeout-after-commit WordPress state without repeating the write', async () => {
  process.env.WVS_TEST_SITE_CREDENTIAL = 'fixture-site-token';
  cleanups.push(async () => { delete process.env.WVS_TEST_SITE_CREDENTIAL; });
  let raw = '<p>Owner content</p>';
  let writes = 0;
  const origin = await listen(async (req, res) => {
    const url = new URL(req.url, 'http://fixture');
    if (url.pathname !== '/wp-json/webpage-video-studio/v1/pages/42/embed') { res.writeHead(404); return void res.end(); }
    if (req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json', ETag: wordpressEtag(raw) });
      return void res.end(JSON.stringify({ contract: 'wvs-companion-v1', pluginVersion: '1.0.0', id: 42, link: `${WORDPRESS_ORIGIN}/page/`, content: { raw, rendered: raw } }));
    }
    if (req.method === 'POST') {
      writes += 1;
      const body = JSON.parse((await readRequest(req)).toString('utf8'));
      raw = companionContent(raw, body);
      return void res.destroy();
    }
    res.writeHead(405); res.end();
  });
  const site = wordpressSite(raw);
  const job = jobFixture(site, site.pageUrl);
  let siteReceipt;
  await assert.rejects(
    publishSite({ job, publication: publicationFixture(), dependencies: wordpressDependencies(origin), onCheckpoint: value => { siteReceipt = value; } }),
    error => error.code === 'UNKNOWN_OUTCOME',
  );
  assert.equal(writes, 1);
  assert.equal(siteReceipt.status, 'unknown');
  const reconciled = await reconcileSite({ job: { ...job, siteReceipt, publication: publicationFixture() }, dependencies: wordpressDependencies(origin), onCheckpoint: value => { siteReceipt = value; } });
  assert.equal(reconciled.status, 'applied');
  assert.deepEqual(reconciled.reconciliation, { status: 'resolved', resumeAllowed: false, mode: 'read-only', next: null });
  assert.equal(writes, 1);
});

test('WordPress companion conditional conflict is a known stale result and is never replayed', async () => {
  process.env.WVS_TEST_SITE_CREDENTIAL = 'fixture-site-token';
  cleanups.push(async () => { delete process.env.WVS_TEST_SITE_CREDENTIAL; });
  const raw = '<p>Owner content</p>';
  let writes = 0;
  const origin = await listen(async (req, res) => {
    const url = new URL(req.url, 'http://fixture');
    if (url.pathname !== '/wp-json/webpage-video-studio/v1/pages/42/embed') { res.writeHead(404); return void res.end(); }
    if (req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json', ETag: wordpressEtag(raw) });
      return void res.end(JSON.stringify({ contract: 'wvs-companion-v1', pluginVersion: '1.0.0', id: 42, link: `${WORDPRESS_ORIGIN}/page/`, content: { raw, rendered: raw } }));
    }
    if (req.method === 'POST') {
      writes += 1;
      await readRequest(req);
      res.writeHead(412, { 'Content-Type': 'application/json' });
      return void res.end(JSON.stringify({ message: 'The page content changed during the conditional update.' }));
    }
    res.writeHead(405); res.end();
  });
  const site = wordpressSite(raw);
  const receipt = await publishSite({ job: jobFixture(site, site.pageUrl), publication: publicationFixture(), dependencies: wordpressDependencies(origin), onCheckpoint: () => {} });
  assert.equal(receipt.status, 'stale');
  assert.equal(receipt.target.httpStatus, 412);
  assert.equal(writes, 1);
});

test('Oxygen-owned and Squarespace pages export explicitly without making direct service calls', async () => {
  const oxygen = { type: 'wordpress', contentOwner: 'oxygen', baseUrl: 'https://oxygen.invalid', pageId: 7, pageUrl: 'https://oxygen.invalid/page/' };
  const oxygenReceipt = await publishSite({ job: jobFixture(oxygen, oxygen.pageUrl), publication: publicationFixture(), onCheckpoint: () => {} });
  assert.equal(oxygenReceipt.status, 'unsupported');
  assert.match(oxygenReceipt.limitation, /Oxygen owns/u);
  assert.match(oxygenReceipt.embed.html, /youtube-nocookie/u);

  const squarespace = { type: 'squarespace', pageUrl: 'https://square.invalid/demo/' };
  const squareReceipt = await publishSite({ job: jobFixture(squarespace), publication: publicationFixture(), onCheckpoint: () => {} });
  assert.equal(squareReceipt.status, 'unsupported');
  assert.match(squareReceipt.limitation, /do not provide a supported page-content edit/u);
});

test('MUST STAY SILENT: ordinary WordPress REST remains export-only without the companion qualification', async () => {
  const raw = '<p>Owner content</p>';
  const site = { ...wordpressSite(raw), conditionalWrite: undefined, credentialEnv: 'WVS_CREDENTIAL_MUST_NOT_BE_READ' };
  let calls = 0;
  const receipt = await publishSite({
    job: jobFixture(site, site.pageUrl),
    publication: publicationFixture(),
    dependencies: { wordpressFixture: { explicit: true, fetch: async () => { calls += 1; throw new Error('must stay silent'); } } },
    onCheckpoint: () => {},
  });
  assert.equal(receipt.status, 'unsupported');
  assert.match(receipt.limitation, /Core WordPress Pages REST updates do not document atomic compare-and-swap/u);
  assert.equal(calls, 0);
});

test('WordPress refuses origin mismatch before credential use and refuses redirects without forwarding auth', async () => {
  const raw = '<p>Owner content</p>';
  const mismatched = { ...wordpressSite(raw), pageUrl: 'https://different-owner.example/page/', credentialEnv: 'WVS_MISSING_CREDENTIAL' };
  let calls = 0;
  await assert.rejects(
    publishSite({
      job: jobFixture(mismatched, mismatched.pageUrl),
      publication: publicationFixture(),
      dependencies: { wordpressFixture: { explicit: true, fetch: async () => { calls += 1; throw new Error('must stay silent'); } } },
      onCheckpoint: () => {},
    }),
    error => error.code === 'WORDPRESS_ORIGIN_MISMATCH',
  );
  assert.equal(calls, 0);

  process.env.WVS_TEST_SITE_CREDENTIAL = 'redirect-secret';
  cleanups.push(async () => { delete process.env.WVS_TEST_SITE_CREDENTIAL; });
  let sinkHits = 0;
  const sink = await listen((req, res) => { sinkHits += 1; res.end(); });
  const source = await listen((req, res) => {
    assert.equal(req.headers.authorization, 'Bearer redirect-secret');
    res.writeHead(302, { Location: `${sink}/credential-leak` }); res.end();
  });
  const site = wordpressSite(raw);
  await assert.rejects(
    publishSite({ job: jobFixture(site, site.pageUrl), publication: publicationFixture(), dependencies: wordpressDependencies(source), onCheckpoint: () => {} }),
    error => error.code === 'PUBLICATION_REDIRECT_REFUSED',
  );
  assert.equal(sinkHits, 0);
});

test('owner path qualification rejects hard-linked sources and Wildlife output outside sourceRoot', async () => {
  const root = await tempRoot();
  const original = path.join(root, 'original.html');
  const linked = path.join(root, 'linked.html');
  await fs.writeFile(original, '<main>Owner</main>');
  await fs.link(original, linked);
  const linkedSite = { type: 'static', sourceRoot: root, sourceFile: 'linked.html', expectedSourceHash: hash('<main>Owner</main>') };
  await assert.rejects(
    publishSite({ job: jobFixture(linkedSite), publication: publicationFixture(), onCheckpoint: () => {} }),
    error => error.code === 'OWNER_PATH_LINK_REFUSED',
  );

  await fs.mkdir(path.join(root, 'content'));
  await fs.writeFile(path.join(root, 'content', 'videos.js'), registryFixture);
  await fs.writeFile(path.join(root, 'generate-pages.js'), generatorFixture);
  const escaped = {
    type: 'static', adapter: 'wildlife', sourceRoot: root, pagePath: '/services/demo/', outputRoot: '../outside',
    expectedSourceFingerprint: { registrySha256: hash(registryFixture), generatorSha256: hash(generatorFixture) },
  };
  await assert.rejects(
    publishSite({ job: jobFixture(escaped), publication: publicationFixture(), onCheckpoint: () => {} }),
    error => error.code === 'PATH_OUTSIDE_OWNER_ROOT',
  );
});

test('WordPress companion package exposes the exact authenticated CAS and Oxygen refusal contract', async () => {
  const pluginRoot = path.resolve(import.meta.dirname, '..', 'src', 'publish', 'wordpress-companion');
  const source = await fs.readFile(path.join(pluginRoot, 'webpage-video-studio-companion.php'), 'utf8');
  const readme = await fs.readFile(path.join(pluginRoot, 'readme.txt'), 'utf8');
  assert.match(source, /register_rest_route\(WVS_COMPANION_NAMESPACE, '\/pages\/\(\?P<id>\\d\+\)\/embed'/u);
  assert.match(source, /current_user_can\('edit_post', \$page_id\)/u);
  assert.match(source, /hash_equals\(wvs_companion_etag\(\$current\), \$if_match\)/u);
  assert.match(source, /BINARY post_content = BINARY %s/u);
  assert.match(source, /wp_revisions_enabled\(\$post\)/u);
  assert.ok(source.indexOf('wp_save_post_revision($page_id)') < source.indexOf('$wpdb->query($wpdb->prepare('), 'the original revision must be recorded before the conditional update');
  for (const hook of ['edit_post', 'post_updated', 'save_post', 'wp_insert_post', 'wp_after_insert_post']) assert.match(source, new RegExp(hook));
  assert.match(source, /clean_post_cache\(\$page_id\)/u);
  assert.match(source, /wvs_companion_oxygen_owned/u);
  assert.match(source, /\^\[A-Za-z0-9_-\]\{11\}\$/u);
  assert.match(source, /aspect-ratio:16 \/ 9/u);
  assert.match(source, /width="560" height="315"/u);
  assert.doesNotMatch(source, /ct_builder_shortcodes[^\n]*(UPDATE|DELETE)/u);
  assert.match(readme, /does not install or activate the plugin/u);
  assert.match(readme, /A stale precondition returns HTTP 412/u);
});

test('buildEmbed is pure and page-bound', () => {
  const job = jobFixture({ type: 'squarespace' });
  const first = buildEmbed({ job, publication: publicationFixture() });
  const second = buildEmbed({ job, publication: publicationFixture() });
  assert.deepEqual(first, second);
  assert.equal(first.pageId, 'page-1');
  assert.match(first.html, /data-studio-video="abcDEF12345"/u);
  assert.match(first.html, /aspect-ratio:16 \/ 9/u);
  assert.match(first.html, /width="560" height="315"/u);
  const revised = buildEmbed({ job, publication: publicationFixture('newVIDEO123') });
  assert.equal(revised.markerId, first.markerId);
  assert.notEqual(revised.videoId, first.videoId);
});

test('publicationReadiness reads env-name bindings without contacting destinations or exposing credential values', async () => {
  process.env.WVS_READINESS_TOKEN = 'do-not-expose';
  cleanups.push(async () => { delete process.env.WVS_READINESS_TOKEN; });
  const brand = { id: 'ready-brand', channelId: 'UCfixture1234', visibility: 'private', site: { type: 'squarespace' } };
  const result = await publicationReadiness({ brand, settings: { publication: { youtube: { credentialEnvByBrand: { 'ready-brand': 'WVS_READINESS_TOKEN' } } } } });
  assert.equal(result.ready, true);
  assert.equal(result.capabilities.site.directApply, false);
  assert.equal(result.capabilities.youtube.credentialEnv, 'WVS_READINESS_TOKEN');
  assert.ok(!JSON.stringify(result).includes('do-not-expose'));

  const ownerRaw = '<p>Owner content</p>';
  const wordpress = wordpressSite(ownerRaw);
  wordpress.credentialEnv = 'WVS_READINESS_TOKEN';
  const direct = await publicationReadiness({ brand: { ...brand, site: wordpress }, settings: {} });
  assert.equal(direct.capabilities.site.directApply, true);
  assert.match(direct.capabilities.site.qualification, /requalified on action/u);
  assert.ok(!JSON.stringify(direct).includes('do-not-expose'));
});
