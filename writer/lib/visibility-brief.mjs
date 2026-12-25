/**
 * Visibility-to-Brief closed loop.
 * Converts AI Overview / SERP visibility captures into concrete, evidence-grounded
 * Universal Writer briefs with observed follow-up questions and gap diagnostics.
 */
import { normalizeBrief } from './content-audit.mjs';
import { reportVisibility } from './visibility.mjs';

function hostOf(rawUrl) {
  try { return new URL(String(rawUrl)).hostname.toLowerCase().replace(/^www\./, ''); }
  catch { return null; }
}

function extractObservedQuestions(capture) {
  const candidates = [];
  const add = value => {
    const q = String(value || '').replace(/\s+/g, ' ').trim();
    if (q.length >= 6 && q.length <= 500) candidates.push(q);
  };
  for (const key of ['related_questions', 'people_also_ask', 'questions', 'paa']) {
    const list = capture?.[key];
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      if (typeof item === 'string') add(item);
      else if (item && typeof item === 'object') add(item.question || item.title || item.query);
    }
  }
  const seen = new Set();
  return candidates.filter(q => {
    const key = q.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, 12);
}

export function buildGapBrief(capture, {
  keyword = '', city = '', brands = [], domains = [], pageRole = 'article', existingUrl = null,
} = {}) {
  const report = reportVisibility(capture, { keyword, city, brands, domains });
  const targetDomains = new Set((domains || []).map(d => String(d || '').toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0]).filter(Boolean));

  const overviewSources = report.citationUrls || [];
  const competitorDomains = [...new Set(
    overviewSources
      .map(hostOf)
      .filter(host => host && !targetDomains.has(host)),
  )];

  const observedQuestions = [...new Set([...(report.relatedQuestions || []), ...extractObservedQuestions(capture)])].slice(0, 12);
  const sourceLabel = `Search capture for "${report.keyword || keyword}"${report.city || city ? ` (${report.city || city})` : ''}`;

  const primaryQuestion = observedQuestions[0]
    || (keyword ? `How should readers evaluate ${keyword}${city ? ` in ${city}` : ''}?` : 'What is the primary reader question for this topic?');

  const brief = normalizeBrief({
    pageRole,
    primaryQuestion,
    customerQuestions: observedQuestions.map(question => ({
      question,
      provenance: 'observed',
      source: sourceLabel,
    })),
    ...(existingUrl ? { requiredLinks: [existingUrl] } : {}),
  });

  const named = (report.matchedBrands || []).length > 0;
  const cited = (report.citedDomains || []).length > 0;
  const gaps = [];
  const actions = [];
  if (report.overviewReported) {
    if (!named && !cited) {
      gaps.push('AI Overview appeared, but neither mentioned the brand nor cited your domain.');
      actions.push('Lead Zone 1 with a self-contained, source-backed answer to the primary question and name the entity, service, and audience clearly.');
    } else if (named && !cited) {
      gaps.push('AI Overview named the brand, but cited external domain(s) instead of yours.');
      actions.push('Publish primary, verifiable evidence (local records, concrete scope steps, numbered external citations, and JSON-LD) directly on the target page.');
    } else if (!named && cited) {
      gaps.push('AI Overview cited your domain without naming the business clearly.');
      actions.push('State the business name alongside the offering naturally in Zone 1 so passages remain clear out of context.');
    }
    if (competitorDomains.length) {
      actions.push(`Inspect what primary facts ${competitorDomains.slice(0, 3).join(', ')} supplied, and verify whether you have stronger first-hand or public-record evidence.`);
    }
  } else {
    gaps.push('No AI Overview appeared for this capture; focus on organic clarity and direct answers.');
    actions.push('Use clear headings, direct Zone 1 opening, and verified internal links to related service/hub pages.');
  }

  if (observedQuestions.length) {
    actions.push(`Answer the ${observedQuestions.length} observed follow-up question(s) in dedicated body sections or a focused FAQ without padding.`);
  }

  return {
    visibility: report,
    competitorDomains,
    observedQuestions,
    gaps,
    actions,
    brief,
  };
}
