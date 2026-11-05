import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  PublicationError,
  assertString,
  assertYoutubeId,
  atomicWrite,
  credentialEnvName,
  credentialFromEnvironment,
  makeCheckpoint,
  mergeDestination,
  normalizeOrigin,
  refuseRedirect,
  remoteMessage,
  resolveOwnedRealPath,
  responseBody,
  sha256,
} from './shared.mjs';
import { normalizePagePath, transformWildlifeGeneratorSource, transformWildlifeRegistrySource } from './wildlife.mjs';

const STATIC_MARKER_START = '<!-- WEBPAGE_VIDEO_STUDIO_EMBED_START:';
const STATIC_MARKER_END = '<!-- WEBPAGE_VIDEO_STUDIO_EMBED_END:';
const WORDPRESS_CONTRACT = 'wvs-companion-v1';
const WORDPRESS_PLUGIN_VERSION = '1.0.0';
const WORDPRESS_CONDITIONAL_LIMITATION = 'Core WordPress Pages REST updates do not document atomic compare-and-swap semantics. Direct apply requires the owner-installed Webpage Video Studio Companion route; this receipt exports the embed without writing.';

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/gu, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
}

function publicationVideo(publication) {
  const value = publication?.provider === 'youtube' ? publication : publication?.youtube ?? publication;
  const id = value?.video?.id ?? value?.videoId;
  return {
    id: assertYoutubeId(id),
    publishedAt: value?.video?.publishedAt ?? value?.video?.uploadDate ?? null,
    short: value?.video?.short ?? false,
    packageBinding: value?.intent?.packageBinding ?? null,
    channelId: value?.intent?.channelId ?? null,
  };
}

function normalizedHash(value, label) {
  const result = assertString(value, label, 128).toLowerCase();
  if (!/^[a-f0-9]{64}$/u.test(result)) throw new PublicationError('INVALID_SITE_TARGET', `${label} must be a SHA-256 hex digest.`);
  return result;
}

function normalizeComparableUrl(value, label = 'Page URL') {
  let url;
  try { url = new URL(assertString(value, label, 2_048)); }
  catch { throw new PublicationError('INVALID_SITE_TARGET', `${label} must be an absolute URL.`); }
  url.hash = '';
  url.search = '';
  url.pathname = url.pathname.replace(/\/+$/u, '') || '/';
  return url.toString();
}

function pathInside(root, target) {
  const relative = path.relative(root, target);
  return relative === '' || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative));
}

async function qualifyStatic(site) {
  const rootInfo = await resolveOwnedRealPath(assertString(site.sourceRoot, 'Static source root', 32_768), '.', 'Static source root', { type: 'directory' });
  const source = await resolveOwnedRealPath(rootInfo.path, assertString(site.sourceFile, 'Static source file', 32_768), 'Static source file', { type: 'file' });
  return {
    kind: 'static-html',
    sourceRoot: rootInfo.path,
    sourceFile: source.path,
    expectedSourceHash: normalizedHash(site.expectedSourceHash, 'Static expected source hash'),
  };
}

function sourceFingerprint(site) {
  return site?.expectedSourceFingerprint ?? {
    registrySha256: site?.expectedSourceHash,
    generatorSha256: site?.expectedGeneratorHash,
  };
}

async function qualifyWildlife(site, job) {
  const rootInfo = await resolveOwnedRealPath(assertString(site.sourceRoot, 'Wildlife source root', 32_768), '.', 'Wildlife source root', { type: 'directory' });
  const root = rootInfo.path;
  const registry = await resolveOwnedRealPath(root, site.registryPath ?? 'content/videos.js', 'Wildlife registry', { type: 'file' });
  const generator = await resolveOwnedRealPath(root, site.generatorPath ?? 'generate-pages.js', 'Wildlife generator', { type: 'file' });
  const buildScript = await resolveOwnedRealPath(root, site.buildScript ?? generator.path, 'Wildlife build script', { type: 'file' });
  const outputRoot = await resolveOwnedRealPath(root, site.outputRoot ?? 'site', 'Wildlife output root', { allowMissing: true, type: 'directory' });
  const pagePath = normalizePagePath(site.pagePath ?? job.page?.url);
  const renderedCandidate = path.resolve(outputRoot.path, `.${pagePath}`, 'index.html');
  if (!pathInside(outputRoot.path, renderedCandidate)) throw new PublicationError('PATH_OUTSIDE_OWNER_ROOT', 'Wildlife generated page must stay inside its configured output root.');
  const rendered = await resolveOwnedRealPath(root, renderedCandidate, 'Wildlife generated page', { allowMissing: true, type: 'file' });
  const expected = sourceFingerprint(site);
  const generatorIsBuildScript = process.platform === 'win32'
    ? generator.path.toLowerCase() === buildScript.path.toLowerCase()
    : generator.path === buildScript.path;
  return {
    kind: 'wildlife-source',
    sourceRoot: root,
    registryPath: registry.path,
    generatorPath: generator.path,
    buildScriptPath: buildScript.path,
    outputRoot: outputRoot.path,
    renderedPath: rendered.path,
    pagePath,
    expectedRegistryHash: normalizedHash(expected.registrySha256, 'Wildlife registry source hash'),
    expectedGeneratorHash: normalizedHash(expected.generatorSha256, 'Wildlife generator source hash'),
    expectedBuildScriptHash: generatorIsBuildScript ? null : normalizedHash(site.expectedBuildScriptHash, 'Wildlife custom build-script hash'),
    generatorIsBuildScript,
  };
}

const wordpressEtag = sourceHash => `"wvs-${sourceHash}"`;

function qualifyWordPress(job, site, settings) {
  const pageId = Number(site.pageId);
  if (!Number.isSafeInteger(pageId) || pageId < 1) throw new PublicationError('INVALID_SITE_TARGET', 'WordPress pageId must be a positive integer.');
  const pageUrl = normalizeComparableUrl(site.pageUrl ?? job.page?.url, 'WordPress page URL');
  const pageOrigin = normalizeOrigin(new URL(pageUrl).origin, 'WordPress page origin');
  const ownerOrigin = normalizeOrigin(site.ownerOrigin ?? pageOrigin, 'WordPress owner origin');
  const apiOrigin = normalizeOrigin(site.apiOrigin ?? site.baseUrl, 'WordPress API origin');
  if (apiOrigin !== pageOrigin || apiOrigin !== ownerOrigin) {
    throw new PublicationError('WORDPRESS_ORIGIN_MISMATCH', 'The configured WordPress API origin must exactly match the pinned page and owner origin before credentials can be used.');
  }
  const authScheme = site.authScheme ?? 'Bearer';
  if (!['Bearer', 'Basic'].includes(authScheme)) throw new PublicationError('INVALID_SITE_TARGET', 'WordPress authScheme must be Bearer or Basic.');
  const owner = site.contentOwner ?? site.editor ?? null;
  const expectedSourceHash = site.expectedSourceHash || site.expectedContentHash
    ? normalizedHash(site.expectedSourceHash ?? site.expectedContentHash, 'WordPress expected content hash')
    : null;
  const conditional = site.conditionalWrite;
  let qualifiedConditionalWrite = null;
  if (conditional !== undefined && conditional !== null) {
    if (conditional.ownerQualified !== true || conditional.contract !== WORDPRESS_CONTRACT || conditional.pluginVersion !== WORDPRESS_PLUGIN_VERSION) {
      throw new PublicationError('WORDPRESS_CONDITIONAL_ROUTE_UNQUALIFIED', `WordPress conditionalWrite must qualify ${WORDPRESS_CONTRACT} plugin version ${WORDPRESS_PLUGIN_VERSION}.`);
    }
    if (!expectedSourceHash) throw new PublicationError('INVALID_SITE_TARGET', 'WordPress conditional publishing requires an expected content hash.');
    const route = new URL(`/wp-json/webpage-video-studio/v1/pages/${pageId}/embed`, `${apiOrigin}/`);
    qualifiedConditionalWrite = {
      contract: WORDPRESS_CONTRACT,
      pluginVersion: WORDPRESS_PLUGIN_VERSION,
      ownerQualified: true,
      routeUrl: route.toString(),
      method: 'POST',
      expectedEtag: wordpressEtag(expectedSourceHash),
    };
  }
  const credentialEnv = qualifiedConditionalWrite && owner === 'wordpress'
    ? credentialEnvName({ job, settings, kind: 'site' })
    : null;
  return {
    kind: 'wordpress',
    owner,
    pageId,
    pageUrl,
    pageOrigin,
    ownerOrigin,
    apiOrigin,
    authScheme,
    credentialEnv,
    expectedSourceHash,
    conditionalWrite: qualifiedConditionalWrite,
  };
}

async function siteIntentContext(job, publication, settings) {
  const site = mergeDestination(job).site;
  if (!site || typeof site !== 'object') throw new PublicationError('SITE_TARGET_REQUIRED', 'The pinned destination has no site target.');
  const type = assertString(site.type, 'Site type', 64).toLowerCase();
  let target;
  if (type === 'static' && site.adapter === 'wildlife') target = await qualifyWildlife(site, job);
  else if (type === 'static') target = await qualifyStatic(site);
  else if (type === 'wordpress') target = qualifyWordPress(job, site, settings);
  else if (type === 'squarespace') target = { kind: 'squarespace-export', pageUrl: normalizeComparableUrl(site.pageUrl ?? job.page?.url, 'Squarespace page URL') };
  else target = { kind: 'export-only', type };
  const targetBinding = sha256(JSON.stringify(target));
  const video = publicationVideo(publication);
  const intentId = sha256(JSON.stringify({ version: 2, jobId: job.id, videoId: video.id, packageBinding: video.packageBinding, targetBinding }));
  return { site, type, target, targetBinding, video, intentId };
}

export function buildEmbed({ job, publication }) {
  const video = publicationVideo(publication);
  const pageId = assertString(job?.page?.id ?? job?.pageId, 'Page ID', 256);
  const title = assertString(job?.plan?.title ?? job?.page?.title, 'Video title', 1_000).slice(0, 200);
  const markerId = sha256(`page\n${pageId}`).slice(0, 24);
  const embedUrl = `https://www.youtube-nocookie.com/embed/${video.id}`;
  const watchUrl = `https://www.youtube.com/watch?v=${video.id}`;
  const html = `<div class="webpage-video-studio" data-studio-video="${video.id}" data-studio-marker="${markerId}" style="position:relative;width:100%;aspect-ratio:16 / 9;overflow:hidden;">
  <iframe src="${embedUrl}" title="${escapeHtml(title)}" width="560" height="315" style="position:absolute;inset:0;width:100%;height:100%;border:0;" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe>
</div>`;
  return { version: 1, pageId, sourceHash: job?.page?.sourceHash ?? null, videoId: video.id, channelId: video.channelId, markerId, title, watchUrl, embedUrl, html };
}

function managedHtml(source, embed) {
  const start = `${STATIC_MARKER_START}${embed.markerId} -->`;
  const end = `${STATIC_MARKER_END}${embed.markerId} -->`;
  const block = `${start}\n${embed.html}\n${end}`;
  const startIndex = source.indexOf(start);
  if (startIndex >= 0) {
    const endIndex = source.indexOf(end, startIndex);
    if (endIndex < 0) throw new PublicationError('SITE_SOURCE_INVALID', 'The existing managed video block is incomplete.');
    return `${source.slice(0, startIndex)}${block}${source.slice(endIndex + end.length)}`;
  }
  const insertion = source.search(/<\/main\s*>/iu);
  if (insertion >= 0) return `${source.slice(0, insertion)}${block}\n${source.slice(insertion)}`;
  const body = source.search(/<\/body\s*>/iu);
  if (body >= 0) return `${source.slice(0, body)}${block}\n${source.slice(body)}`;
  return `${source.trimEnd()}\n${block}\n`;
}

function wordpressContent(source, embed) {
  const start = `<!-- WEBPAGE_VIDEO_STUDIO_EMBED_START:${embed.markerId} -->`;
  const end = `<!-- WEBPAGE_VIDEO_STUDIO_EMBED_END:${embed.markerId} -->`;
  const block = `${start}\n<!-- wp:html -->\n${embed.html}\n<!-- /wp:html -->\n${end}`;
  const at = source.indexOf(start);
  if (at >= 0) {
    const finish = source.indexOf(end, at);
    if (finish < 0) throw new PublicationError('SITE_SOURCE_INVALID', 'The WordPress managed video block is incomplete.');
    return `${source.slice(0, at)}${block}${source.slice(finish + end.length)}`;
  }
  return `${source.trimEnd()}\n\n${block}\n`;
}

async function readText(file, label) {
  try { return await fs.readFile(file, 'utf8'); }
  catch { throw new PublicationError('SITE_SOURCE_UNAVAILABLE', `${label} is unavailable.`); }
}

function strippedBuildEnvironment() {
  const result = {};
  for (const name of ['SystemRoot', 'WINDIR', 'ComSpec', 'TEMP', 'TMP']) if (typeof process.env[name] === 'string') result[name] = process.env[name];
  return result;
}

async function killProcessTree(child, env) {
  if (!child.pid) return;
  if (process.platform !== 'win32') {
    try { process.kill(-child.pid, 'SIGKILL'); } catch { /* already gone */ }
    return;
  }
  const windowsRoot = env.SystemRoot ?? env.WINDIR;
  const taskkill = windowsRoot ? path.join(windowsRoot, 'System32', 'taskkill.exe') : 'taskkill.exe';
  await new Promise(resolve => {
    const killer = spawn(taskkill, ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore', env });
    killer.once('error', resolve);
    killer.once('exit', resolve);
  });
}

async function runNodeScript({ root, script, timeoutMs, signal }) {
  const outputLimit = 256 * 1024;
  const env = strippedBuildEnvironment();
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [script], { cwd: root, windowsHide: true, detached: true, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = Buffer.alloc(0);
    let stderr = Buffer.alloc(0);
    let settled = false;
    const append = (current, chunk) => Buffer.concat([current, chunk]).subarray(0, outputLimit);
    child.stdout.on('data', chunk => { stdout = append(stdout, chunk); });
    child.stderr.on('data', chunk => { stderr = append(stderr, chunk); });
    const finish = () => { clearTimeout(timer); signal?.removeEventListener('abort', abort); };
    const stop = async reason => {
      if (settled) return;
      settled = true;
      finish();
      await killProcessTree(child, env);
      reject(new PublicationError('SITE_BUILD_FAILED', reason));
    };
    const timer = setTimeout(() => { void stop('The static-site rebuild exceeded its configured timeout.'); }, timeoutMs);
    const abort = () => { void stop('The static-site rebuild was cancelled.'); };
    signal?.addEventListener('abort', abort, { once: true });
    child.once('error', () => { void stop('The static-site rebuild process could not start.'); });
    child.once('exit', code => {
      if (settled) return;
      settled = true;
      finish();
      if (code === 0) resolve({ code, stdout: stdout.toString('utf8'), stderr: stderr.toString('utf8') });
      else reject(new PublicationError('SITE_BUILD_FAILED', `The static-site rebuild exited with code ${code}.`, { stderr: stderr.toString('utf8').slice(0, 2_000) }));
    });
  });
}

async function publishStaticHtml({ target, embed, checkpoint }) {
  const current = await readText(target.sourceFile, 'Static source file');
  const currentHash = sha256(Buffer.from(current));
  if (current.includes(`data-studio-video="${embed.videoId}"`) && [checkpoint.value.target?.sourceSha256After, checkpoint.value.target?.intendedSourceSha256After].includes(currentHash)) {
    await checkpoint.emit('static-readback-reconciled', currentHash, value => ({ ...value, status: 'applied', target: { ...value.target, sourceSha256After: currentHash, readBack: true } }));
    return checkpoint.value;
  }
  if (currentHash !== target.expectedSourceHash) {
    await checkpoint.emit('static-source-stale', currentHash, value => ({ ...value, status: 'stale', target: { ...value.target, observedSourceSha256: currentHash } }));
    return checkpoint.value;
  }
  const next = managedHtml(current, embed);
  const nextHash = sha256(Buffer.from(next));
  await checkpoint.emit('static-write-intent', `${currentHash}:${nextHash}`, value => ({ ...value, status: 'applying', target: { ...value.target, sourceSha256Before: currentHash, intendedSourceSha256After: nextHash } }));
  await atomicWrite(target.sourceFile, next);
  const readBack = await readText(target.sourceFile, 'Updated static source file');
  if (sha256(Buffer.from(readBack)) !== nextHash || !readBack.includes(`data-studio-video="${embed.videoId}"`)) throw new PublicationError('SITE_READBACK_FAILED', 'The static source write did not read back as intended.');
  await checkpoint.emit('static-applied', nextHash, value => ({ ...value, status: 'applied', target: { ...value.target, sourceSha256After: nextHash, readBack: true } }));
  return checkpoint.value;
}

async function publishWildlife({ job, site, target, embed, publication, checkpoint, signal }) {
  const [registrySource, generatorSource] = await Promise.all([readText(target.registryPath, 'Wildlife video registry'), readText(target.generatorPath, 'Wildlife generator')]);
  const currentRegistryHash = sha256(Buffer.from(registrySource));
  const currentGeneratorHash = sha256(Buffer.from(generatorSource));
  const video = publicationVideo(publication);
  const record = { id: video.id, title: embed.title, uploadDate: video.publishedAt, durationSeconds: job.package?.durationSeconds, short: video.short };
  const nextRegistry = transformWildlifeRegistrySource(registrySource, { pagePath: target.pagePath, video: record });
  const nextGenerator = transformWildlifeGeneratorSource(generatorSource);
  const nextRegistryHash = sha256(Buffer.from(nextRegistry));
  const nextGeneratorHash = sha256(Buffer.from(nextGenerator));
  const prior = checkpoint.value.target ?? {};
  const registryAlreadyApplied = [prior.registrySha256After, prior.intendedRegistrySha256After].includes(currentRegistryHash) && registrySource.includes(video.id);
  const generatorAlreadyApplied = [prior.generatorSha256After, prior.intendedGeneratorSha256After].includes(currentGeneratorHash) && generatorSource.includes('WEBPAGE_VIDEO_STUDIO_LAYOUT_START');
  if (registryAlreadyApplied && prior.registrySha256After !== currentRegistryHash) await checkpoint.emit('wildlife-registry-reconciled', currentRegistryHash, value => ({ ...value, target: { ...value.target, registrySha256After: currentRegistryHash } }));
  if (generatorAlreadyApplied && prior.generatorSha256After !== currentGeneratorHash) await checkpoint.emit('wildlife-generator-reconciled', currentGeneratorHash, value => ({ ...value, target: { ...value.target, generatorSha256After: currentGeneratorHash } }));
  if (!registryAlreadyApplied && currentRegistryHash !== target.expectedRegistryHash) {
    await checkpoint.emit('wildlife-registry-stale', currentRegistryHash, value => ({ ...value, status: 'stale', target: { ...value.target, observedRegistrySha256: currentRegistryHash } }));
    return checkpoint.value;
  }
  if (!generatorAlreadyApplied && currentGeneratorHash !== target.expectedGeneratorHash) {
    await checkpoint.emit('wildlife-generator-stale', currentGeneratorHash, value => ({ ...value, status: 'stale', target: { ...value.target, observedGeneratorSha256: currentGeneratorHash } }));
    return checkpoint.value;
  }
  if (!registryAlreadyApplied) {
    await checkpoint.emit('wildlife-registry-write-intent', `${currentRegistryHash}:${nextRegistryHash}`, value => ({ ...value, status: 'applying-source', target: { ...value.target, registrySha256Before: currentRegistryHash, intendedRegistrySha256After: nextRegistryHash } }));
    await atomicWrite(target.registryPath, nextRegistry);
    const readBack = await readText(target.registryPath, 'Updated Wildlife video registry');
    if (sha256(Buffer.from(readBack)) !== nextRegistryHash || !readBack.includes(video.id)) throw new PublicationError('SITE_READBACK_FAILED', 'The Wildlife registry did not read back as intended.');
    await checkpoint.emit('wildlife-registry-applied', nextRegistryHash, value => ({ ...value, target: { ...value.target, registrySha256After: nextRegistryHash } }));
  }
  if (!generatorAlreadyApplied) {
    await checkpoint.emit('wildlife-generator-write-intent', `${currentGeneratorHash}:${nextGeneratorHash}`, value => ({ ...value, status: 'applying-source', target: { ...value.target, generatorSha256Before: currentGeneratorHash, intendedGeneratorSha256After: nextGeneratorHash } }));
    await atomicWrite(target.generatorPath, nextGenerator);
    const readBack = await readText(target.generatorPath, 'Updated Wildlife generator');
    if (sha256(Buffer.from(readBack)) !== nextGeneratorHash || !readBack.includes('WEBPAGE_VIDEO_STUDIO_LAYOUT_START')) throw new PublicationError('SITE_READBACK_FAILED', 'The Wildlife generator did not read back as intended.');
    await checkpoint.emit('wildlife-generator-applied', nextGeneratorHash, value => ({ ...value, status: 'source-updated', target: { ...value.target, generatorSha256After: nextGeneratorHash } }));
  }
  if (checkpoint.value.build?.status !== 'complete') {
    const scriptSource = await readText(target.buildScriptPath, 'Wildlife build script');
    const observedBuildHash = sha256(Buffer.from(scriptSource));
    const requiredBuildHash = target.generatorIsBuildScript ? nextGeneratorHash : target.expectedBuildScriptHash;
    if (observedBuildHash !== requiredBuildHash) throw new PublicationError('WILDLIFE_BUILD_SCRIPT_MISMATCH', 'The Wildlife build script no longer matches its pinned path and SHA-256 identity.');
    const timeoutMs = Math.min(Math.max(Number(site.buildTimeoutMs ?? 300_000), 1_000), 600_000);
    const buildKey = sha256(JSON.stringify({ script: target.buildScriptPath, scriptSha256: requiredBuildHash, registrySha256: nextRegistryHash, generatorSha256: nextGeneratorHash }));
    await checkpoint.emit('wildlife-build-intent', buildKey, value => ({ ...value, status: 'building', build: { status: 'running', script: target.buildScriptPath, scriptSha256: requiredBuildHash } }));
    try { await runNodeScript({ root: target.sourceRoot, script: target.buildScriptPath, timeoutMs, signal }); }
    catch (error) {
      await checkpoint.emit('wildlife-build-failed', buildKey, value => ({ ...value, status: 'source-updated-build-failed', build: { ...value.build, status: 'failed', error: error.message } }));
      throw error;
    }
    await checkpoint.emit('wildlife-build-complete', buildKey, value => ({ ...value, status: 'built', build: { ...value.build, status: 'complete' } }));
  }
  const output = await resolveOwnedRealPath(target.sourceRoot, target.renderedPath, 'Generated Wildlife page', { type: 'file' });
  const rendered = await readText(output.path, 'Generated Wildlife page');
  if (!rendered.includes(video.id) || !rendered.includes('data-video=')) throw new PublicationError('SITE_READBACK_FAILED', 'The generated Wildlife page does not contain the expected lazy-player video.');
  const renderedHash = sha256(Buffer.from(rendered));
  await checkpoint.emit('wildlife-page-readback', `${target.pagePath}:${renderedHash}`, value => ({ ...value, status: 'applied', target: { ...value.target, pagePath: target.pagePath, renderedSha256: renderedHash, readBack: true } }));
  return checkpoint.value;
}

function wordpressFetch(dependencies) {
  const fixture = dependencies?.wordpressFixture;
  if (!fixture) return globalThis.fetch;
  if (fixture.explicit !== true || typeof fixture.fetch !== 'function') throw new PublicationError('INVALID_TEST_DEPENDENCY', 'WordPress fixture transport requires explicit dependency injection.');
  return fixture.fetch;
}

async function wordpressRequest(fetchImpl, url, expectedOrigin, options, fallback) {
  if (new URL(url).origin !== expectedOrigin) throw new PublicationError('WORDPRESS_ORIGIN_MISMATCH', 'Refusing to send a WordPress request outside the pinned API origin.');
  let response;
  try { response = await fetchImpl(url, { ...options, redirect: 'manual' }); }
  catch { return { kind: 'unknown', message: fallback }; }
  refuseRedirect(response, expectedOrigin, fallback);
  const body = await responseBody(response);
  const result = { body, status: response.status, etag: response.headers.get('etag') };
  if (response.status >= 500) return { ...result, kind: 'unknown', message: remoteMessage(body, fallback) };
  if (!response.ok) return { ...result, kind: 'rejected', message: remoteMessage(body, fallback) };
  return { ...result, kind: 'ok' };
}

function wordpressRaw(body, target) {
  if (body?.contract !== WORDPRESS_CONTRACT || body?.pluginVersion !== WORDPRESS_PLUGIN_VERSION) {
    throw new PublicationError('WORDPRESS_CONDITIONAL_ROUTE_INVALID', 'The WordPress route did not identify the qualified companion contract and version.');
  }
  if (Number(body?.id) !== target.pageId) throw new PublicationError('SITE_PAGE_MISMATCH', 'The WordPress companion route returned a different page ID.');
  const observedUrl = normalizeComparableUrl(body?.link, 'WordPress response page URL');
  if (observedUrl !== target.pageUrl) throw new PublicationError('SITE_PAGE_MISMATCH', 'The WordPress page ID does not resolve to the pinned page URL.');
  const raw = body?.content?.raw;
  if (typeof raw !== 'string') throw new PublicationError('WORDPRESS_CONTENT_UNAVAILABLE', 'The WordPress companion route did not expose canonical raw page content.');
  return raw;
}

async function publishWordPress({ job, target, embed, checkpoint, settings, signal, dependencies }) {
  if (target.owner !== 'wordpress') {
    const reason = target.owner === 'oxygen'
      ? 'Oxygen owns this page. The companion plugin does not mutate Oxygen builder data, so this adapter exported the embed without a site write.'
      : 'Direct WordPress apply requires a qualified page whose canonical content owner is WordPress.';
    await checkpoint.emit('direct-apply-unsupported', sha256(reason), value => ({ ...value, status: 'unsupported', limitation: reason }));
    return checkpoint.value;
  }
  if (!target.conditionalWrite) {
    await checkpoint.emit('direct-apply-unsupported', sha256(WORDPRESS_CONDITIONAL_LIMITATION), value => ({ ...value, status: 'unsupported', limitation: WORDPRESS_CONDITIONAL_LIMITATION }));
    return checkpoint.value;
  }
  const credential = credentialFromEnvironment({ job, settings, kind: 'site' });
  if (credential.name !== target.credentialEnv) throw new PublicationError('SITE_INTENT_MISMATCH', 'The WordPress credential environment reference changed after intent qualification.');
  const fetchImpl = wordpressFetch(dependencies);
  const headers = { Authorization: `${target.authScheme} ${credential.value}` };
  const read = () => wordpressRequest(fetchImpl, target.conditionalWrite.routeUrl, target.apiOrigin, { headers, signal }, 'Unable to read the Webpage Video Studio Companion route.');
  const current = await read();
  if (current.kind !== 'ok') {
    if (current.kind === 'unknown') throw new PublicationError('REMOTE_UNAVAILABLE', current.message);
    throw new PublicationError('WORDPRESS_READ_REJECTED', current.message);
  }
  if (!current.etag) throw new PublicationError('WORDPRESS_CONDITIONAL_ROUTE_INVALID', 'The WordPress companion route did not return an ETag.');
  const raw = wordpressRaw(current.body, target);
  const rawHash = sha256(Buffer.from(raw));
  if (raw.includes(embed.videoId) && raw.includes(`WEBPAGE_VIDEO_STUDIO_EMBED_START:${embed.markerId}`) && String(current.body?.content?.rendered ?? '').includes(embed.videoId)) {
    await checkpoint.emit('wordpress-reconciled', `${rawHash}:${current.etag}`, value => ({ ...value, status: 'applied', target: { ...value.target, pageId: target.pageId, sourceSha256After: rawHash, etagAfter: current.etag, readBack: true } }));
    return checkpoint.value;
  }
  if (current.etag !== target.conditionalWrite.expectedEtag || rawHash !== target.expectedSourceHash) {
    await checkpoint.emit('wordpress-source-stale', `${rawHash}:${current.etag}`, value => ({ ...value, status: 'stale', target: { ...value.target, pageId: target.pageId, observedSourceSha256: rawHash, observedEtag: current.etag } }));
    return checkpoint.value;
  }
  const next = wordpressContent(raw, embed);
  const nextHash = sha256(Buffer.from(next));
  const operationId = sha256(`${checkpoint.value.intent.id}:${rawHash}:${current.etag}:${nextHash}`);
  await checkpoint.emit('wordpress-write-intent', operationId, value => ({ ...value, status: 'applying', target: { ...value.target, pageId: target.pageId, sourceSha256Before: rawHash, intendedSourceSha256After: nextHash, etagBefore: current.etag, concurrency: WORDPRESS_CONTRACT } }));
  const update = await wordpressRequest(fetchImpl, target.conditionalWrite.routeUrl, target.apiOrigin, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json', 'If-Match': current.etag },
    body: JSON.stringify({ pageId: target.pageId, expectedContentHash: rawHash, videoId: embed.videoId, markerId: embed.markerId, title: embed.title }),
    signal,
  }, 'The WordPress companion update outcome was not observed.');
  if (update.kind === 'unknown') {
    await checkpoint.emit('wordpress-outcome-unknown', operationId, value => ({ ...value, status: 'unknown', target: { ...value.target, outcome: 'unknown' } }));
    throw new PublicationError('UNKNOWN_OUTCOME', 'The WordPress conditional write may have committed; reconcile before any retry.');
  }
  if (update.kind === 'rejected') {
    const stale = [409, 412].includes(update.status);
    await checkpoint.emit(stale ? 'wordpress-condition-failed' : 'wordpress-update-rejected', `${operationId}:${update.status}`, value => ({ ...value, status: stale ? 'stale' : 'failed', target: { ...value.target, httpStatus: update.status, error: update.message } }));
    return checkpoint.value;
  }
  if (!update.etag) {
    await checkpoint.emit('wordpress-outcome-unknown', `${operationId}:missing-etag`, value => ({ ...value, status: 'unknown', target: { ...value.target, outcome: 'accepted-without-etag' } }));
    throw new PublicationError('UNKNOWN_OUTCOME', 'The WordPress write was accepted without the required ETag; reconcile before any retry.');
  }
  const readBack = await read();
  if (readBack.kind !== 'ok' || !readBack.etag) {
    await checkpoint.emit('wordpress-readback-unknown', operationId, value => ({ ...value, status: 'unknown', target: { ...value.target, outcome: 'write-accepted-readback-unavailable', acceptedEtag: update.etag } }));
    throw new PublicationError('UNKNOWN_OUTCOME', 'The WordPress conditional write was accepted but readback is unavailable.');
  }
  const readRaw = wordpressRaw(readBack.body, target);
  const readHash = sha256(Buffer.from(readRaw));
  if (readHash !== nextHash || !readRaw.includes(embed.videoId) || !String(readBack.body?.content?.rendered ?? '').includes(embed.videoId)) {
    await checkpoint.emit('wordpress-readback-unknown', `${operationId}:mismatch`, value => ({ ...value, status: 'unknown', target: { ...value.target, outcome: 'write-accepted-readback-mismatch', observedSourceSha256: readHash, observedEtag: readBack.etag } }));
    throw new PublicationError('UNKNOWN_OUTCOME', 'The WordPress write was accepted but exact content readback did not match.');
  }
  await checkpoint.emit('wordpress-applied', `${readHash}:${readBack.etag}`, value => ({ ...value, status: 'applied', target: { ...value.target, pageId: target.pageId, sourceSha256After: readHash, etagAfter: readBack.etag, readBack: true } }));
  return checkpoint.value;
}

function previousSiteReceipt(job) {
  return job?.siteReceipt ?? job?.publication?.site ?? (job?.publication?.provider === 'site' ? job.publication : null);
}

export async function publishSite({ job, publication = job?.publication, settings = {}, signal, onCheckpoint, dependencies }) {
  const context = await siteIntentContext(job, publication, settings);
  const { site, type, target, targetBinding, video, intentId } = context;
  const previous = previousSiteReceipt(job);
  if (previous?.intent?.id && previous.intent.id !== intentId) throw new PublicationError('SITE_INTENT_MISMATCH', 'The saved site receipt belongs to a different video, origin, credential, owner source path, or source identity.');
  const seed = previous?.intent?.id === intentId ? previous : {
    version: 2,
    provider: 'site',
    status: 'new',
    intent: { id: intentId, jobId: job.id, videoId: video.id, packageBinding: video.packageBinding, targetBinding, target },
    embed: buildEmbed({ job, publication }),
    target: {},
    events: [],
  };
  const checkpoint = makeCheckpoint(seed, onCheckpoint, intentId);
  await checkpoint.emit('site-intent-recorded', targetBinding, value => ({ ...value, status: value.status === 'new' ? 'intent-recorded' : value.status }));
  const embed = checkpoint.value.embed;
  if (type === 'static' && target.kind === 'wildlife-source') return publishWildlife({ job, site, target, embed, publication, checkpoint, signal });
  if (type === 'static') return publishStaticHtml({ target, embed, checkpoint });
  if (type === 'wordpress') return publishWordPress({ job, target, embed, checkpoint, settings, signal, dependencies });
  const reason = type === 'squarespace'
    ? 'Squarespace public APIs do not provide a supported page-content edit operation. The embed artifact is complete for an owner-controlled manual or extension workflow.'
    : `No qualified direct site adapter exists for ${type}. The embed artifact was exported without a site mutation.`;
  await checkpoint.emit('direct-apply-unsupported', sha256(reason), value => ({ ...value, status: 'unsupported', limitation: reason }));
  return checkpoint.value;
}

async function reconcileWordPress({ job, target, checkpoint, settings, signal, dependencies }) {
  if (target.owner !== 'wordpress' || !target.conditionalWrite) {
    await checkpoint.emit('site-reconcile-unsupported', sha256(WORDPRESS_CONDITIONAL_LIMITATION), value => ({ ...value, reconciliation: { status: 'resolved', resumeAllowed: false, mode: 'read-only', reason: 'no-qualified-companion-route' } }));
    return checkpoint.value;
  }
  const credential = credentialFromEnvironment({ job, settings, kind: 'site' });
  if (credential.name !== target.credentialEnv) throw new PublicationError('SITE_INTENT_MISMATCH', 'The WordPress credential environment reference changed after intent qualification.');
  const fetchImpl = wordpressFetch(dependencies);
  const current = await wordpressRequest(fetchImpl, target.conditionalWrite.routeUrl, target.apiOrigin, { headers: { Authorization: `${target.authScheme} ${credential.value}` }, signal }, 'Unable to read the WordPress companion route during reconciliation.');
  if (current.kind !== 'ok' || !current.etag) {
    await checkpoint.emit('site-reconcile-unresolved', `${current.kind}:${current.status ?? ''}`, value => ({ ...value, reconciliation: { status: 'unresolved', resumeAllowed: false, mode: 'read-only', reason: current.kind === 'ok' ? 'missing-etag' : current.kind } }));
    return checkpoint.value;
  }
  const raw = wordpressRaw(current.body, target);
  const observed = sha256(Buffer.from(raw));
  if (raw.includes(checkpoint.value.embed.videoId) && raw.includes(`WEBPAGE_VIDEO_STUDIO_EMBED_START:${checkpoint.value.embed.markerId}`) && String(current.body?.content?.rendered ?? '').includes(checkpoint.value.embed.videoId)) {
    await checkpoint.emit('site-reconcile-applied', `${observed}:${current.etag}`, value => ({ ...value, status: 'applied', target: { ...value.target, sourceSha256After: observed, etagAfter: current.etag, readBack: true }, reconciliation: { status: 'resolved', resumeAllowed: false, mode: 'read-only', next: null } }));
  } else if (observed === target.expectedSourceHash && current.etag === target.conditionalWrite.expectedEtag) {
    await checkpoint.emit('site-reconcile-no-effect', `${observed}:${current.etag}`, value => ({ ...value, status: 'retryable', reconciliation: { status: 'resolved', resumeAllowed: true, mode: 'read-only', next: 'apply-wordpress-companion' } }));
  } else {
    await checkpoint.emit('site-reconcile-stale', `${observed}:${current.etag}`, value => ({ ...value, status: 'stale', reconciliation: { status: 'resolved', resumeAllowed: false, mode: 'read-only', reason: 'wordpress-content-or-etag-changed' } }));
  }
  return checkpoint.value;
}

export async function reconcileSite({ job, publication = job?.publication, settings = {}, signal, onCheckpoint, dependencies }) {
  const saved = previousSiteReceipt(job);
  if (!saved?.intent?.id) throw new PublicationError('SITE_RECEIPT_REQUIRED', 'A saved site receipt is required for reconciliation.');
  const context = await siteIntentContext(job, publication, settings);
  const { type, target, intentId } = context;
  if (saved.intent.id !== intentId || saved.intent.targetBinding !== context.targetBinding || JSON.stringify(saved.intent.target) !== JSON.stringify(target)) {
    throw new PublicationError('SITE_INTENT_MISMATCH', 'The saved site receipt does not match the pinned site origin, credential, owner paths, hashes, and video.');
  }
  const checkpoint = makeCheckpoint(saved, onCheckpoint, intentId);
  await checkpoint.emit('site-reconcile-requested', sha256(`${saved.status}:${saved.target?.outcome ?? ''}`), value => ({ ...value, reconciliation: { status: 'checking', resumeAllowed: false, mode: 'read-only' } }));
  if (type === 'wordpress') return reconcileWordPress({ job, target, checkpoint, settings, signal, dependencies });
  if (type === 'static' && target.kind === 'static-html') {
    const source = await readText(target.sourceFile, 'Static source file');
    const observed = sha256(Buffer.from(source));
    if (source.includes(`data-studio-video="${saved.embed.videoId}"`)) await checkpoint.emit('site-reconcile-applied', observed, value => ({ ...value, status: 'applied', target: { ...value.target, sourceSha256After: observed, readBack: true }, reconciliation: { status: 'resolved', resumeAllowed: false, mode: 'read-only', next: null } }));
    else if (observed === target.expectedSourceHash) await checkpoint.emit('site-reconcile-no-effect', observed, value => ({ ...value, status: 'retryable', reconciliation: { status: 'resolved', resumeAllowed: true, mode: 'read-only', next: 'apply-static' } }));
    else await checkpoint.emit('site-reconcile-stale', observed, value => ({ ...value, status: 'stale', reconciliation: { status: 'resolved', resumeAllowed: false, mode: 'read-only', reason: 'static-source-changed' } }));
    return checkpoint.value;
  }
  if (type === 'static' && target.kind === 'wildlife-source') {
    const output = await fs.readFile(target.renderedPath, 'utf8').catch(() => null);
    if (output?.includes(saved.embed.videoId) && output.includes('data-video=')) {
      const observed = sha256(Buffer.from(output));
      await checkpoint.emit('site-reconcile-applied', observed, value => ({ ...value, status: 'applied', target: { ...value.target, renderedSha256: observed, readBack: true }, reconciliation: { status: 'resolved', resumeAllowed: false, mode: 'read-only', next: null } }));
    } else await checkpoint.emit('site-reconcile-no-effect', 'wildlife-output-absent', value => ({ ...value, status: 'retryable', reconciliation: { status: 'resolved', resumeAllowed: true, mode: 'read-only', next: 'resume-wildlife-source-build' } }));
    return checkpoint.value;
  }
  await checkpoint.emit('site-reconcile-export-only', type, value => ({ ...value, reconciliation: { status: 'resolved', resumeAllowed: false, mode: 'read-only', reason: 'export-only-adapter' } }));
  return checkpoint.value;
}
