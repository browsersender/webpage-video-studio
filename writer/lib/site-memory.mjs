/**
 * Site Memory — deterministic cross-page uniqueness & sibling overlap analyzer.
 * Prevents "1,000 neighborhood pages that all read like the same template" by
 * tracking opening hooks, H2 structures, first internal anchors, and unique
 * record marks across a brand's saved pages.
 */
import { analyzeZones } from './zones.mjs';

const MARK_RE = /\b(?:[A-Z]{1,4}-)?\d[\d,./-]{2,}\b|\bPD[- ]?\d+\b/gi;
const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'your', 'have', 'will',
  'are', 'was', 'were', 'been', 'into', 'about', 'what', 'when', 'where', 'which',
]);

function normalizeText(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9\s]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function words(value) {
  return normalizeText(value).split(' ').filter(Boolean);
}

function shingles(value, size = 4) {
  const tokens = words(value);
  const out = new Set();
  if (tokens.length < size) {
    if (tokens.length >= 2) out.add(tokens.join(' '));
    return out;
  }
  for (let i = 0; i <= tokens.length - size; i += 1) {
    out.add(tokens.slice(i, i + size).join(' '));
  }
  return out;
}

function jaccard(left, right) {
  if (!left.size || !right.size) return 0;
  let shared = 0;
  for (const token of left) if (right.has(token)) shared += 1;
  return shared / (left.size + right.size - shared);
}

function firstSentenceOf(text) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  const match = clean.match(/^.+?[.!?](?=\s|$)/);
  return (match ? match[0] : clean.slice(0, 220)).trim();
}

export function extractMarks(text) {
  const found = String(text || '').match(MARK_RE) || [];
  return [...new Set(found.map(token => token.toUpperCase().replace(/[.,]$/, '')))];
}

export function extractPageSignature(page = {}) {
  const raw = page.writer?.content ?? page.content ?? '';
  const zones = analyzeZones(raw, { pageUrl: page.url || '' });
  const zone1Text = zones.zone1?.text || '';
  const headings = (zones.sections || [])
    .map(section => String(section.heading || '').trim())
    .filter(heading => heading && heading !== 'Opening');
  return {
    id: page.id || null,
    title: page.title || '',
    url: page.url || null,
    firstSentence: firstSentenceOf(zone1Text),
    openingChars: zones.zone1?.characters || 0,
    headings,
    normalizedHeadings: headings.map(normalizeText).filter(Boolean),
    marks: extractMarks(zones.text || raw),
    firstLinks: (zones.links || []).slice(0, 10).map(link => ({ target: link.target, anchor: link.anchor, placement: link.placement })),
    shingles: shingles(zone1Text, 4),
    leadKey: words(zone1Text).filter(w => !STOPWORDS.has(w)).slice(0, 6).join(' '),
  };
}

export function summarizeSiteMemory(pages = [], { excludePageId = null, maxPages = 30 } = {}) {
  const filtered = pages.filter(page => !excludePageId || page.id !== excludePageId);
  const signatures = filtered.map(extractPageSignature);
  const headingCounts = new Map();
  const markCounts = new Map();
  for (const sig of signatures) {
    for (const h of new Set(sig.headings)) headingCounts.set(h, (headingCounts.get(h) || 0) + 1);
    for (const m of sig.marks) markCounts.set(m, (markCounts.get(m) || 0) + 1);
  }
  const overusedHeadings = [...headingCounts.entries()]
    .filter(([, count]) => count >= 2)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 12)
    .map(([heading, count]) => ({ heading, count }));

  const recentOpenings = signatures.slice(0, maxPages).map(sig => ({
    id: sig.id,
    title: sig.title,
    url: sig.url,
    firstSentence: sig.firstSentence,
    headings: sig.headings.slice(0, 8),
    marks: sig.marks.slice(0, 12),
  }));

  const guidance = signatures.length
    ? [
        `This brand already has ${signatures.length} saved sibling page(s).`,
        'Open Zone 1 with a concrete, page-specific answer and lead sentence that differs from existing siblings.',
        ...(overusedHeadings.length ? [`Avoid reusing repeated H2 templates verbatim: ${overusedHeadings.slice(0, 5).map(item => `"${item.heading}"`).join(', ')}.`] : []),
        'Include at least one distinguishing record number, ordinance, date, or neighborhood-specific condition supported by supplied evidence.',
      ]
    : ['No sibling pages are saved for this brand yet. Establish a clear, specific opening angle and evidence-backed structure.'];

  return {
    totalPages: signatures.length,
    recentOpenings,
    overusedHeadings,
    knownMarks: [...markCounts.keys()].slice(0, 60),
    guidance,
  };
}

export function checkSiblingOverlap(candidateContent, siblingPages = [], { pageUrl = '', excludePageId = null } = {}) {
  const candidate = extractPageSignature({ content: candidateContent, url: pageUrl });
  const siblings = siblingPages
    .filter(page => !excludePageId || page.id !== excludePageId)
    .map(extractPageSignature);

  if (!siblings.length) {
    return {
      siblingCount: 0,
      maxOpeningSimilarity: 0,
      overlappingSiblings: [],
      duplicateHeadings: [],
      uniqueMarks: candidate.marks,
      distinct: true,
      warnings: [],
    };
  }

  let maxOpeningSimilarity = 0;
  const overlappingSiblings = [];
  const siblingHeadingSet = new Map();
  const siblingMarks = new Set();

  for (const sib of siblings) {
    for (const mark of sib.marks) siblingMarks.add(mark);
    for (const norm of new Set(sib.normalizedHeadings)) {
      siblingHeadingSet.set(norm, (siblingHeadingSet.get(norm) || 0) + 1);
    }
    const sim = Math.round(jaccard(candidate.shingles, sib.shingles) * 1000) / 1000;
    const sameLead = Boolean(candidate.leadKey && sib.leadKey && candidate.leadKey === sib.leadKey);
    if (sim > maxOpeningSimilarity) maxOpeningSimilarity = sim;
    if (sim >= 0.25 || sameLead) {
      overlappingSiblings.push({
        id: sib.id,
        title: sib.title,
        url: sib.url,
        similarity: sim,
        sameLead,
        siblingFirstSentence: sib.firstSentence,
      });
    }
  }

  overlappingSiblings.sort((a, b) => b.similarity - a.similarity);
  const duplicateHeadings = candidate.headings.filter((heading, index) => {
    const norm = candidate.normalizedHeadings[index];
    return norm && (siblingHeadingSet.get(norm) || 0) >= 2;
  });
  const uniqueMarks = candidate.marks.filter(mark => !siblingMarks.has(mark));

  const warnings = [];
  if (overlappingSiblings.length) {
    const top = overlappingSiblings[0];
    warnings.push(`Zone 1 opening closely overlaps sibling "${top.title || top.url || top.id}" (${Math.round(top.similarity * 100)}% 4-gram overlap${top.sameLead ? ', matching lead' : ''}). Rewrite the opening around this page's specific evidence.`);
  }
  if (duplicateHeadings.length) {
    warnings.push(`Repeated H2 template detected across siblings: ${duplicateHeadings.slice(0, 4).map(h => `"${h}"`).join(', ')}. Tailor section headings to this page's actual questions.`);
  }
  if (siblings.length >= 2 && candidate.marks.length === 0) {
    warnings.push('No distinguishing record number, date, ordinance, or concrete local marker found compared to sibling pages.');
  } else if (siblings.length >= 2 && uniqueMarks.length === 0 && candidate.marks.length > 0) {
    warnings.push('Every record/date marker in this draft already appears on sibling pages; verify this page is not reusing another neighborhood\'s record.');
  }

  return {
    siblingCount: siblings.length,
    maxOpeningSimilarity,
    overlappingSiblings: overlappingSiblings.slice(0, 10),
    duplicateHeadings,
    uniqueMarks,
    distinct: overlappingSiblings.length === 0 && warnings.length === 0,
    warnings,
  };
}
