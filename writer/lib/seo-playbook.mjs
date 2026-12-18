/**
 * SEO Writing Playbook — people-first editorial guidance for the Universal Writer.
 *
 * Full research (per-claim citations): C:\tmp\seo-writing-research.md
 * Web version: https://claude.ai/code/artifact/c0322749-8601-4a12-a2ad-629c20e186eb
 * Local reference copy: plugins/ponmelli/docs/seo-writing-research.md
 *
 * Used by the Universal Writer (/api/writer/generate in server.mjs):
 *   - SEO_CORE_RULES  → injected into every generation prompt
 *   - SEO_TYPE_RULES  → appended per content type
 *   - scoreSeoQuality → deterministic editorial heuristic (not a ranking or truth model)
 */

export const PLAN_RELATIONSHIPS = 'Before drafting, choose the relationships that answer the reader’s question. For each, identify the subject, the precise verb and its object, along with any source, condition or limit. In prose, connect sentences through a detail the reader already knows when it helps explain the next idea. Keep this planning shorthand out of the published copy.';
export const REVIEW_RELATIONSHIPS = 'Compare each edited claim with its source. Keep the same subject, relationship and object, including who reported it, where and when it applies, and how certain it is. A paraphrase or a clear pronoun can preserve all of these. Restore a changed relationship to the supported meaning, or omit the unsupported detail.';

// Simon's pinned llm-audit checks inspired some observable counters below. They do
// not independently validate facts, predict citations, or establish a Google formula.
export const SEO_CORE_RULES = `
WRITING RULES — use these as people-first editorial guidance, not as a Google ranking or citation formula:
ZONE 1: Lead with the reader's answer. Establish the relevant business or place, service and audience naturally and include one supported statement that stands on its own. Aim for the first fifth of the visible page, up to 2,000 characters. Short pages need no padding. Give each later section one useful point with enough evidence and context to support a scene. For related pages, use the supplied root topic in the first contextual link to each destination where it reads naturally.
1. PEOPLE-FIRST: write for the reader's actual purpose. Answer the question completely enough to be useful, acknowledge material limits, and avoid content written only to attract search traffic.
2. CLEAR ANSWERS: make the main answer easy to find and understand. Place it where it suits the format and client brief; there is no universal required word position, heading interval, tiny-chunk rule, or writing formula.
3. EVIDENCE BOUNDARY: use only evidence supplied in the brief or source material for factual, local, quantitative, attributed, or first-hand claims. A number, proper noun, quotation, or attribution phrase is not evidence by itself. If support is missing, stay honestly general, ask for evidence, or omit the claim.
4. EXPERIENCE WITHOUT INVENTION: include first-hand experience, customer observations, tests, reviews, names, timing, prices, and local details only when the supplied evidence supports them. Never imply that the writer, client, or a customer personally did or saw something that was not supplied.
5. USEFUL SPECIFICITY: prefer concrete details when they are supported and relevant. When an example would help but no real example is supplied, label it clearly as hypothetical and do not present it as a fact, testimonial, or result.
6. NATURAL STRUCTURE: use descriptive headings, paragraphs, lists, tables, and sentence lengths when they improve comprehension. Fit the structure to the material instead of forcing fixed counts or intervals.
7. KEYWORDS: use target terms only where they read naturally. Use ordinary synonyms when helpful; keyword density is not a goal, and repeated phrasing should not displace clear prose.
8. LENGTH AND FAQS: follow an explicit format or client length choice when one is provided. Otherwise use the space needed to answer well, cut filler, and add an FAQ only when the format or reader's follow-up questions justify one. Google does not require an ideal length or FAQ formula.
9. INTENT MATCH: informational content teaches; commercial content compares honestly, including downsides; transactional content makes the next step clear. Adapt when the brief calls for another purpose.
10. CLAIM CLARITY: ${PLAN_RELATIONSHIPS} Use a name or a pronoun according to which reads more clearly.
11. NATURAL FLOW: contrastive openers such as "However" and "But", questions, varied punctuation, and varied paragraph shapes are allowed when they help the reader. Do not rewrite natural prose to satisfy a mechanical extraction theory.
12. SOURCES: name and link a source when the brief supplies one and attribution helps the reader verify a claim. Never invent a source, statistic, quote, review, or citation. Attribution wording alone does not verify truth.
13. TONE: be candid, specific, and proportionate. Avoid unsupported superlatives, disguised promotion, repetitive stock phrasing, and certainty that exceeds the evidence.
BANNED (editorial filler patterns penalized by this writer's heuristic, not proof of a search penalty): filler openers ("In today's world...", "When it comes to...", "In the ever-evolving landscape..."); "it's important to note"; "delve"; "unlock"; "look no further"; "in the realm of"; generic fluff paragraphs that could appear in any article; keyword-stuffed headings; unsupported superlatives ("industry-leading", "best in the business"); promising information that does not exist; repeating the same stock phrases.`;

// ── Per-type additions (playbook Part B applied to each content type) ──
export const SEO_TYPE_RULES = {
  article: `ARTICLE EXTRAS: Make the core answer easy to find, then develop it at the depth requested by the client or format. Use supported facts, examples, and trade-offs from the supplied evidence. Add an FAQ only when requested or when genuine follow-up questions improve the piece; its length and question count follow the format or client choice. Close with a useful next step when appropriate. Do not claim practitioner experience that the source material does not establish.`,
  blog: `BLOG EXTRAS: Give practical advice and include an honest caveat or trade-off. Use a first-hand scenario only when the supplied evidence contains one. Otherwise use a clearly hypothetical example when appropriate, or explain the point without pretending it happened.`,
  gbp: `GBP EXTRAS: Use only a supplied offer, update, benefit, location, and call to action. Keep the post concise for the selected platform and avoid hashtags or hype unless the client asks for them.`,
  social: `SOCIAL EXTRAS: Use a clear hook suited to the platform. A number or surprising fact may be used only when supported; a relevant question or concrete non-factual observation can work instead. Make platform versions genuinely distinct when multiple versions are requested.`,
  pbn: `EDITORIAL EXTRAS: Provide useful independent editorial value with natural structure and no template feel. Include contextual anchors only as requested, keep surrounding language non-promotional, and never manufacture facts to make an anchor seem relevant.`,
  review: `REVIEW EXTRAS: Use only facts and evidence supplied in an authentic customer account. Do not invent a customer identity, first-hand use, timing, staff name, observation, imperfection, or result. If no real account is supplied, write neutral review-support copy or a clearly labeled hypothetical example only when the requested format permits it. Avoid marketing vocabulary.`,
  paa: `PAA EXTRAS: Answer each question directly and self-containedly, using a length suited to the format or client choice. Add a supporting specific only when the supplied evidence supports it. Skip preambles such as "great question."`,
  technical: `TECHNICAL EXTRAS: Give the depth the reader and client brief require. Use exact figures, units, tolerances, model numbers, standards, practitioner observations, and primary-source citations only when they appear in supplied evidence. Define terms when the intended reader may need it; use tables for genuine comparisons and numbered lists for procedures. State uncertainty and situational variation honestly. Add a technical FAQ only when requested or useful for real follow-up questions.`,
};

// ── Banned/AI-tell phrases (deterministic penalty list for the scorer) ──
export const BANNED_PHRASES = [
  'in today’s world', "in today's world", 'when it comes to', 'it’s important to note', "it's important to note",
  'delve', 'in the realm of', 'unlock the', 'look no further', 'ever-evolving', 'in the digital age',
  'game-changer', 'elevate your', 'seamlessly', 'landscape of', 'navigating the', 'a testament to',
  // Simon audit-agent banned patterns (prompts/audit-agent.md §5)
  'worth noting', "you're not alone", 'you’re not alone', "don't worry", 'don’t worry',
  'in this article', "let's dive in", 'let’s dive in',
];

/**
 * Deterministic editorial heuristic for observable text traits. This is not an
 * estimate of ranking, citation likelihood, factual accuracy, or verified truth.
 * Backward compatible with the old scorer's fields (score, wordCount, hasHeadings,
 * keywordsFound, avgSentenceLen, note) and its later observable count fields.
 */
export function scoreSeoQuality(text, { keywords = '', targetWords = null, topic = '', type = 'article' } = {}) {
  const lower = text.toLowerCase();
  const wordCountActual = text.split(/\s+/).filter(Boolean).length;
  const kwList = keywords ? keywords.split(',').map(k => k.trim().toLowerCase()).filter(Boolean) : [];

  // Structure
  const hasHeadings = /^#{1,3}\s/m.test(text) || /<h[123][\s>]/i.test(text);
  const h2Count = (text.match(/^##\s/gm) || []).length + (text.match(/<h2[\s>]/gi) || []).length;
  const sentenceCount = (text.match(/[.!?]+/g) || []).length;
  const avgSentenceLen = sentenceCount > 0 ? Math.round(wordCountActual / sentenceCount) : 0;

  // Backward-compatible observation only: a topic/keyword appears in the opening
  // excerpt. Presence is not proof that the text answers the query, and the fixed
  // excerpt is not treated as a Google requirement or scoring signal.
  const first75 = text.split(/\s+/).slice(0, 75).join(' ').toLowerCase();
  const topicTerms = topic.toLowerCase().split(/\s+/).filter(w => w.length > 3);
  const answerFirst = topicTerms.some(w => first75.includes(w)) || kwList.some(k => first75.includes(k));

  // Keywords: coverage + stuffing detection
  const keywordsFound = kwList.filter(k => lower.includes(k)).length;
  let stuffedKeyword = null;
  for (const k of kwList) {
    if (!k) continue;
    const hits = lower.split(k).length - 1;
    const cap = Math.max(5, Math.round(wordCountActual / 100)); // ~1 per 100 words, min 5
    if (hits > cap) { stuffedKeyword = k; break; }
  }

  // Banned/AI-tell phrases
  const bannedHits = BANNED_PHRASES.filter(pat => lower.includes(pat));
  // Observable punctuation count retained for compatibility; punctuation style is
  // contextual and does not affect the score by itself.
  const emDashes = (text.match(/—/g) || []).length;

  // Evidence-looking token counts are observations, not verification. These may be
  // invented, irrelevant, or merely formatting, so they never earn score points.
  const numericFacts = (text.match(/(\$\s?\d[\d,.]*|\d+\s?%|\b\d{2,}\b)/g) || []).length;

  // Style observations retained for backward compatibility. Natural contrast and
  // clear pronouns are not mechanical defects and do not affect the score.
  const answerLineStarts = text.split('\n')
    .map(l => l.trim())
    .filter(l => l.length > 0 && !/^#{1,6}\s/.test(l) && !/^<h[1-6][\s>]/i.test(l))
    .map(l => l.replace(/^[>\-*\d.\s]+/, '').trim());
  const contrastiveOpeners = answerLineStarts.filter(l => /^(however|but|conversely|on the other hand|yet|nevertheless|nonetheless|that said)[,\s]/i.test(l)).length;
  const pronounOpeners = answerLineStarts.filter(l => /^(it|this|they|these|those|that)\s+(is|are|was|were|can|will|has|have|does|do)\b/i.test(l)).length;
  // Attribution wording and proper nouns are also observations, not evidence.
  const inlineSources = (text.match(/\b(according to|per |reports?|found that|estimates?|study|survey|data from|research (by|from)|states? that)\b/gi) || []).length;
  const properNouns = (text.match(/\b[A-Z][a-z]{2,}\b/g) || []).length;
  const properNounDensity = wordCountActual > 0 ? properNouns / wordCountActual : 0;

  // Editorial checklist score: deductions for observable issues, not evidence proxies.
  // Only caller-selected length fit, useful long-form structure,
  // filler, and obvious keyword repetition affect this deliberately bounded score.
  let score = 100;
  const longform = ['article', 'blog', 'pbn', 'paa', 'technical'].includes(type);
  const requestedTargetWords = Number(targetWords);
  const hasLengthChoice = Number.isFinite(requestedTargetWords) && requestedTargetWords > 0;
  const overshoot = hasLengthChoice && wordCountActual > requestedTargetWords * 1.6;
  const undershoot = hasLengthChoice && wordCountActual < requestedTargetWords * 0.6;
  if (undershoot) score -= 10;
  else if (hasLengthChoice && wordCountActual < requestedTargetWords * 0.8) score -= 5;
  if (overshoot) score -= 5;
  if (!hasHeadings && longform) score -= 10;
  score -= Math.min(15, bannedHits.length * 5);
  if (stuffedKeyword) score -= 10;
  if (!wordCountActual) score = 0;
  score = Math.max(0, Math.min(100, score));

  const problems = [];
  if (!wordCountActual) problems.push('no content');
  if (bannedHits.length) problems.push(`AI-tell/filler phrases: ${bannedHits.slice(0, 3).join('; ')}`);
  if (stuffedKeyword) problems.push(`keyword stuffing: "${stuffedKeyword}"`);
  if (overshoot) problems.push(`overshot requested length (${wordCountActual} vs ~${requestedTargetWords} target) — likely padding`);
  if (undershoot) problems.push(`below requested length (${wordCountActual} vs ~${requestedTargetWords} target) — check whether the reader's question is answered`);
  if (longform && !hasHeadings) problems.push('no headings');

  return {
    score,
    wordCount: wordCountActual,
    hasHeadings,
    keywordsFound,
    avgSentenceLen,
    answerFirst,
    h2Count,
    numericFacts,
    inlineSources,
    properNounDensity: Math.round(properNounDensity * 1000) / 1000,
    contrastiveOpeners,
    pronounOpeners,
    bannedHits,
    emDashes,
    stuffedKeyword,
    problems,
    scoringBasis: 'Editorial heuristic only; does not predict rankings, citations, or factual accuracy and does not verify truth.',
    note: problems.length ? `Editorial checklist: ${problems.join('; ')}`
        : 'Editorial checklist: no listed issues; facts and usefulness still need review',
  };
}
