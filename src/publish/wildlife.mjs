import { PublicationError, assertYoutubeId } from './shared.mjs';

export const WILDLIFE_REGISTRY_START = '/* WEBPAGE_VIDEO_STUDIO_PAGE_REGISTRY_START */';
export const WILDLIFE_REGISTRY_END = '/* WEBPAGE_VIDEO_STUDIO_PAGE_REGISTRY_END */';
export const WILDLIFE_GENERATOR_START = '/* WEBPAGE_VIDEO_STUDIO_LAYOUT_START */';
export const WILDLIFE_GENERATOR_END = '/* WEBPAGE_VIDEO_STUDIO_LAYOUT_END */';

export function normalizePagePath(value) {
  let pathname;
  try { pathname = new URL(value, 'https://studio.invalid').pathname; }
  catch { throw new PublicationError('INVALID_SITE_TARGET', 'The site page path is invalid.'); }
  pathname = pathname.replace(/\/{2,}/gu, '/');
  if (!pathname.startsWith('/')) pathname = `/${pathname}`;
  if (!pathname.endsWith('/')) pathname = `${pathname}/`;
  if (pathname.includes('/../') || pathname.includes('/./')) throw new PublicationError('INVALID_SITE_TARGET', 'The site page path cannot traverse directories.');
  return pathname;
}

export function wildlifeVideoRecord({ id, title, uploadDate, durationSeconds, short = false }) {
  const videoId = assertYoutubeId(id);
  if (typeof title !== 'string' || !title.trim() || title.length > 200) throw new PublicationError('INVALID_SITE_VIDEO', 'Wildlife video title is required.');
  if (typeof uploadDate !== 'string' || !/^\d{4}-\d{2}-\d{2}T/u.test(uploadDate) || Number.isNaN(Date.parse(uploadDate))) {
    throw new PublicationError('PUBLICATION_METADATA_INCOMPLETE', 'Wildlife publication requires the observed YouTube upload date.');
  }
  const seconds = Number(durationSeconds);
  if (!Number.isFinite(seconds) || seconds <= 0 || seconds > 86_400) throw new PublicationError('INVALID_SITE_VIDEO', 'Wildlife video duration must be a positive measured number of seconds.');
  return { id: videoId, title: title.trim(), uploadDate: new Date(uploadDate).toISOString(), duration: `PT${Math.ceil(seconds)}S`, short: Boolean(short) };
}

function existingStudioPages(source) {
  const start = source.indexOf(WILDLIFE_REGISTRY_START);
  if (start < 0) return {};
  const end = source.indexOf(WILDLIFE_REGISTRY_END, start);
  if (end < 0) throw new PublicationError('WILDLIFE_SOURCE_INVALID', 'The Wildlife registry has an incomplete Studio-managed block.');
  const block = source.slice(start, end);
  const match = /const studioPageVideos = Object\.freeze\((\{[\s\S]*?\})\);/u.exec(block);
  if (!match) throw new PublicationError('WILDLIFE_SOURCE_INVALID', 'The Wildlife registry Studio block cannot be read safely.');
  try { return JSON.parse(match[1]); }
  catch { throw new PublicationError('WILDLIFE_SOURCE_INVALID', 'The Wildlife registry Studio block contains invalid page data.'); }
}

function replaceManaged(source, startMarker, endMarker, block) {
  const start = source.indexOf(startMarker);
  if (start < 0) return `${source.trimEnd()}\n\n${block}\n`;
  const end = source.indexOf(endMarker, start);
  if (end < 0) throw new PublicationError('WILDLIFE_SOURCE_INVALID', `Managed block ${startMarker} is incomplete.`);
  return `${source.slice(0, start)}${block}${source.slice(end + endMarker.length)}`;
}

export function transformWildlifeRegistrySource(source, { pagePath, video }) {
  if (typeof source !== 'string' || !/module\.exports\s*=\s*\{/u.test(source) || !/\bvideos\s*:/u.test(source)) {
    throw new PublicationError('WILDLIFE_SOURCE_INVALID', 'The Wildlife video registry does not match its supported CommonJS owner seam.');
  }
  const pages = existingStudioPages(source);
  pages[normalizePagePath(pagePath)] = [wildlifeVideoRecord(video)];
  const ordered = Object.fromEntries(Object.keys(pages).sort().map(key => [key, pages[key]]));
  const json = JSON.stringify(ordered, null, 2);
  const block = `${WILDLIFE_REGISTRY_START}
// App-local compatibility layer: canonical page paths cover guides, services, cities, hubs and posts.
const studioPageVideos = Object.freeze(${json});
const studioNormalizePagePath = value => {
  let pagePath = new URL(String(value), 'https://wildliferoofing.com').pathname.replace(/\\/{2,}/g, '/');
  if (!pagePath.startsWith('/')) pagePath = '/' + pagePath;
  return pagePath.endsWith('/') ? pagePath : pagePath + '/';
};
const studioLegacyGuidePages = Object.fromEntries(Object.entries(module.exports.videos || {}).map(([slug, items]) => ['/guides/' + slug + '/', items]));
const studioPages = Object.freeze({ ...studioLegacyGuidePages, ...studioPageVideos });
const getVideosForPage = value => studioPages[studioNormalizePagePath(value)] || [];
module.exports = { ...module.exports, pages: studioPages, getVideosForPage };
${WILDLIFE_REGISTRY_END}`;
  return replaceManaged(source, WILDLIFE_REGISTRY_START, WILDLIFE_REGISTRY_END, block);
}

export function transformWildlifeGeneratorSource(source) {
  if (typeof source !== 'string' || !/function\s+layout\s*\(/u.test(source) || !/function\s+videoBlock\s*\(/u.test(source) || !/function\s+videoSchema\s*\(/u.test(source) || !/\nbuild\(\);\s*$/u.test(source)) {
    throw new PublicationError('WILDLIFE_SOURCE_INVALID', 'The Wildlife generator does not match the supported shared-layout/video owner seam.');
  }
  const block = `${WILDLIFE_GENERATOR_START}
// The existing click-to-play renderer remains authoritative; this wrapper routes canonical page entries to every page type.
const studioVideoRegistry = content('videos.js');
const studioOriginalLayout = layout;
layout = function studioPageVideoLayout(meta, body) {
  const pageVideos = typeof studioVideoRegistry.getVideosForPage === 'function' ? studioVideoRegistry.getVideosForPage(meta.path) : [];
  const missing = pageVideos.filter(video => !String(body).includes('data-video="' + video.id + '"'));
  if (!missing.length) return studioOriginalLayout(meta, body);
  const videoSection = '\\n  <section class="content-section studio-page-video"><div class="container"><h2>Watch the Video</h2>' + videoBlock(missing) + '</div></section>';
  const schemaText = JSON.stringify(meta.schema || []);
  const missingSchema = missing.filter(video => !schemaText.includes('watch?v=' + video.id));
  return studioOriginalLayout({ ...meta, schema: [...(meta.schema || []), ...videoSchema(missingSchema)] }, String(body) + videoSection);
};
${WILDLIFE_GENERATOR_END}`;
  const start = source.indexOf(WILDLIFE_GENERATOR_START);
  if (start >= 0) return replaceManaged(source, WILDLIFE_GENERATOR_START, WILDLIFE_GENERATOR_END, block);
  const insertion = source.lastIndexOf('\nbuild();');
  return `${source.slice(0, insertion)}\n\n${block}\n${source.slice(insertion)}`;
}
