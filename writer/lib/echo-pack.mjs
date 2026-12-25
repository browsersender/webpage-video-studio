/**
 * Grounded Campaign Echo Packs + Cited HTML & JSON-LD builder.
 * One truth-locked master page spawns verified multi-channel derivatives and
 * production structured data without introducing unsupported claims or numbers.
 */
import { PLATFORM_PROFILES, resolveProfile } from '../index.mjs';
import { normalizeBrief, plainText } from './content-audit.mjs';
import { BANNED, checkEntry, ledgerIndex, renderLocalGuide } from './local-evidence.mjs';
import { BANNED_PHRASES } from './seo-playbook.mjs';
import { extractMarks } from './site-memory.mjs';
import { analyzeZones } from './zones.mjs';

const NUMERIC_CLAIM_RE = /(?:\$\s?\d[\d,.]*|\b\d+(?:\.\d+)?\s?%|\b(?:19|20)\d{2}\b|\b\d{1,3}(?:,\d{3})+\b)/g;
const URL_RE = /https?:\/\/[^\s<>"')]+/gi;

function extractNumerics(text) {
  const found = String(text || '').match(NUMERIC_CLAIM_RE) || [];
  return [...new Set(found.map(item => item.replace(/\s+/g, '').toLowerCase()))];
}

export function buildJsonLd({ page = {}, brand = {}, citations = [], faqs = [], video = null } = {}) {
  const graph = [];
  const article = {
    '@type': 'Article',
    headline: String(page.title || page.topic || '').trim(),
    ...(page.url ? { url: page.url, mainEntityOfPage: page.url } : {}),
    ...(brand.name ? {
      publisher: {
        '@type': 'Organization',
        name: brand.name,
        ...(brand.website ? { url: brand.website } : {}),
      },
    } : {}),
    ...(citations.length ? { citation: citations } : {}),
  };
  if (article.headline) graph.push(article);

  const validFaqs = (faqs || []).filter(item => item?.question && item?.answer);
  if (validFaqs.length) {
    graph.push({
      '@type': 'FAQPage',
      mainEntity: validFaqs.map(item => ({
        '@type': 'Question',
        name: String(item.question).trim(),
        acceptedAnswer: { '@type': 'Answer', text: String(item.answer).trim() },
      })),
    });
  }

  if (video && (video.title || video.name)) {
    const durationSec = Math.round(Number(video.durationSeconds || 0));
    graph.push({
      '@type': 'VideoObject',
      name: String(video.title || video.name).trim(),
      description: String(video.description || video.narration || '').trim().slice(0, 500),
      ...(durationSec > 0 ? { duration: `PT${durationSec}S` } : {}),
      ...(video.thumbnailUrl ? { thumbnailUrl: video.thumbnailUrl } : {}),
      ...(video.contentUrl ? { contentUrl: video.contentUrl } : {}),
      ...(video.embedUrl ? { embedUrl: video.embedUrl } : {}),
    });
  }

  const ld = { '@context': 'https://schema.org', '@graph': graph };
  const scriptTag = `<script type="application/ld+json">\n${JSON.stringify(ld, null, 2).replace(/<\/script/gi, '<\\/script')}\n</script>`;
  return { jsonLd: ld, scriptTag };
}

export function buildCitedPageBundle({
  entry, name = '', city = '', aliases = [], sources = [], profile = 'roofing,wildlife',
  siblings = [], cities = [], sourceText = null, brand = {}, pageUrl = null, faqs = [], video = null,
} = {}) {
  const ledger = sources instanceof Map ? sources : ledgerIndex(sources);
  const findings = checkEntry(entry, { name, city, aliases, sources: ledger, profile, siblings, cities, sourceText });
  const errors = findings.filter(f => f.severity === 'error');
  const warnings = findings.filter(f => f.severity === 'warn');
  const rendered = renderLocalGuide(entry || { summary: '', facts: [], services: {} }, { name, sources: ledger });
  const structured = buildJsonLd({
    page: { title: name ? `Local records for ${name}` : 'Local records', url: pageUrl },
    brand,
    citations: rendered.citations,
    faqs,
    video,
  });
  return {
    ok: errors.length === 0,
    errors,
    warnings,
    html: rendered.html,
    citations: rendered.citations,
    jsonLd: structured.jsonLd,
    scriptTag: structured.scriptTag,
  };
}

export function listEchoPlatforms() {
  return Object.values(PLATFORM_PROFILES).map(profile => ({
    id: profile.id,
    label: profile.label,
    category: profile.category,
    format: profile.format,
    maxLength: profile.maxLength,
    idealLength: profile.idealLength,
    tone: profile.tone,
  }));
}

export function prepareEchoPack({
  content, topic = '', url = null, brandName = '', cta = '', brief = null,
  platforms = ['gbp', 'linkedin', 'reddit', 'quora', 'twitter'],
} = {}) {
  const normalizedBrief = normalizeBrief(brief || {});
  const zones = analyzeZones(String(content || ''), { pageUrl: url || '', brief: normalizedBrief });
  const visible = zones.text || plainText(String(content || ''));
  const allowedNumbers = extractNumerics([visible, ...normalizedBrief.verifiedFacts.map(f => f.text)].join(' '));
  const marks = extractMarks(visible);

  const selected = (Array.isArray(platforms) && platforms.length ? platforms : ['gbp', 'linkedin', 'twitter'])
    .map(name => resolveProfile(name));

  const channels = selected.map(profile => ({
    id: profile.id,
    label: profile.label,
    category: profile.category,
    format: profile.format,
    maxLength: profile.maxLength,
    idealLength: profile.idealLength,
    tone: profile.tone,
    rules: profile.rules,
    avoidPatterns: profile.avoidPatterns,
    promptGuidance: [
      profile.promptInjection,
      'GROUNDING RULE: Use ONLY facts, dates, numbers, and conditions established in the verified master page below. Never invent statistics, reviews, prices, credentials, or guarantees.',
      brandName ? `Brand: ${brandName}` : '',
      url ? `Master URL: ${url}` : '',
      cta ? `Approved CTA (use only if appropriate for this platform): ${cta}` : '',
    ].filter(Boolean).join('\n'),
  }));

  return {
    topic,
    url,
    brandName: brandName || null,
    opening: zones.zone1,
    allowedNumbers,
    marks,
    verifiedFacts: normalizedBrief.verifiedFacts,
    protectedText: normalizedBrief.protectedText,
    channels,
  };
}

export function verifyEchoDraft({ platform, text, masterContent = '', brief = null, pageUrl = null } = {}) {
  const profile = resolveProfile(platform);
  const raw = String(text || '').trim();
  const normalizedBrief = normalizeBrief(brief || {});
  const issues = [];
  const warnings = [];

  if (!raw) {
    issues.push({ code: 'empty', detail: 'Draft text is empty.' });
    return { ok: false, platform: profile.id, length: 0, maxLength: profile.maxLength, issues, warnings };
  }

  if (profile.maxLength > 0 && raw.length > profile.maxLength) {
    issues.push({ code: 'max-length', detail: `${profile.label} allows at most ${profile.maxLength} characters (got ${raw.length}).` });
  }

  const lower = raw.toLowerCase();
  const filler = BANNED_PHRASES.filter(phrase => lower.includes(phrase));
  if (filler.length) {
    warnings.push({ code: 'filler-phrases', detail: `AI-tell/filler phrases found: ${filler.join(', ')}.` });
  }

  const firstLine = raw.split(/\r?\n/)[0] || '';
  const urlsInDraft = raw.match(URL_RE) || [];
  if (['gbp', 'quora'].includes(profile.id) && URL_RE.test(firstLine)) {
    issues.push({ code: 'first-line-link', detail: `${profile.label} posts should not place a link in the first line.` });
  }
  if (profile.id === 'pinterest' && !urlsInDraft.length && pageUrl) {
    warnings.push({ code: 'missing-destination-url', detail: `Pinterest pins should include the destination URL (${pageUrl}).` });
  }
  if (profile.id === 'reddit' && urlsInDraft.length) {
    warnings.push({ code: 'reddit-link', detail: 'Reddit draft includes a URL; confirm links are allowed in the target community.' });
  }

  // Grounding check: numbers/years/percentages/dollars must appear in master copy or verified facts.
  const masterPool = [plainText(masterContent), ...normalizedBrief.verifiedFacts.map(f => f.text)].join(' ');
  const masterNumbers = new Set(extractNumerics(masterPool));
  const draftNumbers = extractNumerics(raw);
  const ungroundedNumbers = draftNumbers.filter(num => !masterNumbers.has(num));
  if (masterPool.trim() && ungroundedNumbers.length) {
    issues.push({
      code: 'ungrounded-number',
      detail: `Derivative mentions number(s)/year(s) absent from the master page or brief: ${ungroundedNumbers.join(', ')}.`,
      values: ungroundedNumbers,
    });
  }

  // Check banned unsupported claims unless already present in verified master copy.
  for (const rule of BANNED) {
    if (rule.severity === 'warn') continue;
    const match = rule.re.exec(raw);
    if (match && !rule.re.test(masterPool)) {
      issues.push({
        code: `banned:${rule.id}`,
        detail: `Derivative introduces unsupported claim (${rule.why}): "${match[0]}".`,
      });
    }
  }

  return {
    ok: issues.length === 0,
    platform: profile.id,
    label: profile.label,
    length: raw.length,
    maxLength: profile.maxLength,
    ungroundedNumbers,
    issues,
    warnings,
  };
}
