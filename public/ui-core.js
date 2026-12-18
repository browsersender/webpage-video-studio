/**
 * Browser-safe UI helpers for the standalone Webpage Video Studio.
 *
 * State language is adapted from the pinned StoryForge workflow sources at
 * storyforge-reuse-4c6e244: source-pinned review, explicit uncertain outcomes,
 * and separate planning/render/delivery stages. This file contains no runtime
 * import or service call to StoryForge, Scene Studio, or Image Studio.
 */

export const ACTIVE_STATUSES = new Set(['queued', 'running', 'generating', 'publishing', 'reconciling']);
export const ATTENTION_STATUSES = new Set(['failed', 'cancelled', 'paused', 'blocked', 'needs-attention', 'uncertain', 'source-stale']);
export const COMPLETE_STATUSES = new Set(['complete', 'completed', 'ready', 'published']);

export const SCREEN_TITLES = Object.freeze({
  brands: 'Brands',
  writer: 'Universal Writer',
  pages: 'Pages',
  studio: 'Studio',
  queue: 'Queue',
  delivery: 'Delivery',
  settings: 'Settings',
});

export function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

export function normalizeApiError(error, fallback = 'The request could not be completed.') {
  if (!error) return fallback;
  if (typeof error === 'string') return error;
  if (typeof error.error === 'string' && error.error.trim()) return error.error.trim();
  if (typeof error.message === 'string' && error.message.trim()) return error.message.trim();
  return fallback;
}

/**
 * Read the literal form ID instead of `form.id`. A named control such as
 * `<input name="id">` shadows the reflected DOM property on HTMLFormElement.
 */
export function formRoute(form) {
  return typeof form?.getAttribute === 'function' ? String(form.getAttribute('id') || '') : '';
}

export function buildImportPayload(values) {
  const brandId = String(values.brandId ?? '').trim();
  const type = String(values.type ?? '').trim();
  if (!brandId) throw new Error('Choose a saved brand.');
  if (!['url', 'html', 'writer'].includes(type)) throw new Error('Choose a source type.');

  if (type === 'url') {
    const raw = String(values.url ?? '').trim();
    let url;
    try { url = new URL(raw); } catch { throw new Error('Enter a complete page address.'); }
    if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Page addresses must begin with http:// or https://.');
    return { brandId, type, url: url.href };
  }

  const titleKey = type === 'html' ? 'htmlTitle' : 'writerTitle';
  const title = String(values[titleKey] ?? '').trim();
  if (type === 'html') {
    const html = String(values.html ?? '').trim();
    if (!html) throw new Error('Paste the page HTML to import.');
    return { brandId, type, html, ...(title ? { title } : {}) };
  }

  const raw = String(values.writer ?? '').trim();
  if (!raw) throw new Error('Paste a Writer JSON result.');
  let writer;
  try { writer = JSON.parse(raw); } catch { throw new Error('Writer content must be valid JSON.'); }
  if (!writer || typeof writer !== 'object' || Array.isArray(writer)) throw new Error('Writer content must be one JSON object.');
  return { brandId, type, writer, ...(title ? { title } : {}) };
}

export function isActiveJob(job) {
  return ACTIVE_STATUSES.has(String(job?.status ?? '').toLowerCase());
}

export function isUnknownOutcome(job) {
  const code = String(job?.code ?? job?.errorCode ?? '').toUpperCase();
  const status = String(job?.status ?? '').toLowerCase();
  return status !== 'reconciling' && (code === 'UNKNOWN_OUTCOME' || status === 'uncertain');
}

export function jobFilterCategory(job) {
  const status = String(job?.status ?? '').toLowerCase();
  if (isActiveJob(job)) return 'active';
  if (ATTENTION_STATUSES.has(status) || job?.error) return 'attention';
  if (COMPLETE_STATUSES.has(status) || job?.package) return 'complete';
  return 'all';
}

export function matchesJobFilter(job, filter) {
  return filter === 'all' || jobFilterCategory(job) === filter;
}

const STAGE_INDEX = Object.freeze({ script: 0, plan: 0, planning: 0, review: 1, media: 2, render: 2, package: 3, publication: 3, site: 3 });

export function stagePresentation(job) {
  const status = String(job?.status ?? 'draft').toLowerCase();
  const stage = String(job?.stage ?? 'script').toLowerCase();
  const index = STAGE_INDEX[stage] ?? 0;
  const unknown = isUnknownOutcome(job);
  let label = 'Draft';
  let tone = 'neutral';

  if (status === 'reconciling') { label = 'Checking saved attempt'; tone = 'active'; }
  else if (unknown) { label = 'Outcome needs review'; tone = 'danger'; }
  else if (status === 'queued') { label = `Queued · ${friendlyStage(stage)}`; tone = 'active'; }
  else if (status === 'running' || status === 'generating') { label = `Working · ${friendlyStage(stage)}`; tone = 'active'; }
  else if (status === 'paused') { label = `Paused · ${friendlyStage(stage)}`; tone = 'warning'; }
  else if (status === 'planned') { label = 'Ready for review'; tone = 'warning'; }
  else if (COMPLETE_STATUSES.has(status) || job?.package) { label = stage === 'publication' ? 'Published' : stage === 'site' ? 'Placed on website' : 'Package ready'; tone = 'success'; }
  else if (ATTENTION_STATUSES.has(status) || job?.error) { label = status === 'cancelled' ? 'Cancelled' : 'Needs attention'; tone = 'danger'; }

  return { label, tone, stage, index, status, unknown };
}

export function friendlyStage(stage) {
  return ({
    script: 'script', planning: 'script plan', plan: 'script plan', review: 'review',
    media: 'visuals and voice', render: 'video assembly', package: 'package',
    publication: 'YouTube delivery', site: 'website placement',
  })[String(stage ?? '').toLowerCase()] ?? String(stage || 'setup').replaceAll('-', ' ');
}

export function humanMode(mode) {
  return ({ 'still-motion': 'ChatGPT images with pan and zoom', 'moving-scene': 'Moving footage (unavailable)', mixed: 'Mixed footage (unavailable)' })[mode] ?? 'Not selected';
}

export function humanSourceType(type) {
  return ({ url: 'Web address', html: 'Page HTML', writer: 'Writer' })[type] ?? 'Imported page';
}

export function formatBytes(bytes) {
  const value = Number(bytes);
  if (!Number.isFinite(value) || value < 0) return 'Not reported';
  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB'];
  let amount = value;
  let unit = 0;
  while (amount >= 1024 && unit < units.length - 1) { amount /= 1024; unit += 1; }
  return `${amount >= 10 || unit === 0 ? amount.toFixed(0) : amount.toFixed(1)} ${units[unit]}`;
}

export function formatDate(value) {
  if (!value) return 'Not yet';
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return 'Not reported';
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

export function safeInteger(value, { name, min, max }) {
  const number = Number(value);
  if (!Number.isInteger(number) || number < min || number > max) throw new Error(`${name} must be between ${min} and ${max}.`);
  return number;
}

export function isEnvironmentName(value) {
  return !value || /^[A-Za-z_][A-Za-z0-9_]{0,127}$/.test(value);
}

export function readinessCards(readiness = {}) {
  const provider = readiness.providers ?? {};
  const renderer = readiness.renderer ?? {};
  const storage = readiness.storage ?? {};
  const capabilities = provider.capabilities ?? {};
  const issueText = value => Array.isArray(value?.issues) ? value.issues.filter(Boolean).map(String) : [];
  const capability = (key, title, description) => ({
    id: key,
    title,
    description,
    ready: capabilities[key] === true && provider.dispatch?.[key] !== false,
    known: Object.hasOwn(capabilities, key),
    issues: capabilities[key] === true && provider.dispatch?.[key] !== false ? [] : (provider.capabilityIssues?.[key] || issueText(provider)),
  });
  return [
    capability('planning', 'Writer & scripts', 'Draft and audit pages, then plan source-linked video scenes.'),
    capability('images', 'Original images', 'Create the visual master for each still scene.'),
    capability('narration', 'Narration', 'Record speech and retain measured timing.'),
    { id: 'renderer', title: 'Video assembly', description: 'Assemble, caption, probe, and verify the package.', ready: renderer.ready === true, known: typeof renderer.ready === 'boolean', issues: issueText(renderer) },
    { id: 'storage', title: 'Production storage', description: 'Use an identified SOLA_MEDIA folder with enough room.', ready: storage.ready === true || Boolean(storage.root && storage.volume), known: typeof storage.ready === 'boolean' || Boolean(storage.root || storage.issues), issues: issueText(storage), detail: storage.usedBytes === undefined ? '' : `${formatBytes(storage.usedBytes)} currently used` },
  ];
}

export function initials(name) {
  return String(name ?? '')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map(part => part[0]?.toUpperCase() ?? '')
    .join('') || 'BR';
}

export function assetUrl(pathValue) {
  const name = String(pathValue ?? '').split(/[\\/]/).at(-1);
  return name ? `/assets/${encodeURIComponent(name)}` : '';
}

export function sceneOrigin(page, quote) {
  const excerpt = quote?.trim();
  if (!excerpt) return 'Choose supporting words from the pinned page.';
  const content = page?.content || '';
  const start = content.indexOf(excerpt);
  if (start < 0) return 'Exact wording not found on the pinned page.';
  if (!page.zoneMap) return 'Exact match on the pinned page.';
  if (content.indexOf(excerpt, start + 1) !== -1) return 'These words appear more than once. Include more context to identify the section.';
  const { end, sections } = page.zoneMap;
  const finish = start + excerpt.length;
  const label = start >= end ? 'Body' : finish <= end ? 'Zone 1' : 'Zone 1 + body';
  const section = sections.find(s => s.start <= start && s.end >= finish);
  return `${label} · ${section?.heading || 'Across sections'}`;
}
