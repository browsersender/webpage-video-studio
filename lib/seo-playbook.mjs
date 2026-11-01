/**
 * SEO Writing Playbook — distilled from the 2026-07-07 research dive on Google's
 * helpful content system, core updates 2022-2026, spam policies, quality rater
 * guidelines, and AI Overview citation studies.
 *
 * Full research (per-claim citations): C:\tmp\seo-writing-research.md
 * Web version: https://claude.ai/code/artifact/c0322749-8601-4a12-a2ad-629c20e186eb
 * Local reference copy: plugins/ponmelli/docs/seo-writing-research.md
 *
 * Used by the Universal Writer (/api/writer/generate in server.mjs):
 *   - SEO_CORE_RULES  → injected into every generation prompt
 *   - SEO_TYPE_RULES  → appended per content type
 *   - scoreSeoQuality → deterministic post-generation quality gate (B8 checklist)
 */

// ── Core rules (Google-verified: people-first doc, spam policies, Jan 2025 QRG) ──
export const SEO_CORE_RULES = `
WRITING RULES — follow every one (based on Google's helpful content system, spam policies, and quality rater guidelines):
1. PEOPLE-FIRST: write for a real reader who would want this even if search engines didn't exist. The reader must finish with their question fully answered — never leave them needing to search again.
2. ANSWER FIRST: give the direct answer in the first 40-75 words, then expand. Same inside each section — the first 1-2 sentences under every H2/H3 must stand alone as a complete answer (this is what gets quoted in Google's AI Overviews).
3. INFORMATION GAIN: include things a generic article won't have — specific numbers, concrete local details, first-hand observations, honest trade-offs, real scenarios. Never just restate what every other article says.
4. SHOW EXPERIENCE: write like someone who has actually done, used, or seen the thing. Concrete specifics ("the compressor kicked back on within 20 minutes"), not abstract praise ("great fast service").
5. SPECIFIC OVER GENERIC: attach a number, range, example, or named detail to claims where truthful ("$80-150 in most areas" beats "prices vary"). NEVER invent statistics, quotes, or facts — if a specific isn't known, stay honestly general.
6. STRUCTURE: descriptive non-clickbait title; descriptive or question-style H2s; short paragraphs (2-4 sentences); numbered lists for steps; tables for comparisons; sentences averaging 10-20 words.
7. KEYWORDS: use them only where they read naturally; use synonyms and related phrases freely. Keyword density is NOT a goal — stuffing gets content demoted.
8. LENGTH: the word target is a ceiling for usefulness, not a quota. Cut filler rather than pad. A complete shorter piece beats a padded longer one.
9. INTENT MATCH: informational topic = teach it fully; commercial = compare honestly including downsides; transactional = direct, clear, next-step focused.
10. SEMANTIC TRIPLES + ATOMIC FACTS: state key facts as clear subject-predicate-object sentences — [entity] [relation] [value] ("A heat pump defrost cycle lasts 5-15 minutes", "Dayton requires HVAC contractors to hold a state license"). ONE fact per sentence for key claims — never bundle multiple stats into one compound sentence, because each fact must be quotable standing alone. Name the entity explicitly instead of using pronouns in important claims, and keep the entity, its attribute, and the value in the SAME sentence. Definitions follow the same shape: "[Term] is a [category] that [distinguishing function]." One idea per paragraph. Use roughly ONE triple-style sentence per key claim — do NOT convert every sentence into rigid triples; over-doing it reads mechanical.

PASSAGE-EXTRACTION RULES (these are grounded in Google's answer-passage-scoring patents — they decide whether a section gets pulled into a featured snippet or AI Overview):
11. ENTITY-AS-SUBJECT: open every H2/H3 section with the section's main entity as the grammatical SUBJECT of the first sentence, immediately followed by the verb and the direct answer. Not "It can be caused by..." — instead "A furnace blows cold air when the pilot light fails." Restate the entity by name; never open a section with a pronoun (It/This/They) pointing back at the heading.
12. NO CONTRASTIVE OR QUESTION OPENERS on answer sentences: never begin an answer/first sentence with "However", "But", "Conversely", "On the other hand" — Google's passage scorer penalizes it. Never phrase the answer sentence itself as a question (the question belongs in the H2 heading; the sentence under it is a flat declarative answer). Keep the complete answer inside one paragraph — don't split a fact across a heading or paragraph break.
13. VERB-CENTRIC RELATIONS: prefer a verb that carries the relationship ("Ibuprofen reduces inflammation") over noun-mediated phrasing ("the anti-inflammatory properties of ibuprofen"). Google's extraction is verb/predicate-driven, and verb-centric sentences parse more cleanly.
14. CITE + QUANTIFY IN THE SENTENCE: the single best-evidenced way to get cited by AI search (Princeton GEO study, peer-reviewed) is to add a specific statistic, a named source, or a direct quotation to a claim — IN the body sentence, not just as a link. Write "the EPA estimates AC repair averages $350" not "repair costs vary". Name the source inline. Front-load: put the single strongest, most specific claim of the whole piece in the first 30% of the article, not saved for the end.
15. TONE + RHYTHM: keep tone neutral and analytical, never promotional (promotional tone is the strongest single negative signal for AI citation). Vary sentence length and rhythm — mix short 8-word sentences with longer 20-word ones; three identical subject-verb-object sentences in a row reads as templated AI writing and risks the scaled-content signature. Predictable IDEAS bad; predictable SENTENCE RHYTHM also bad — fix both.
BANNED (these exact patterns get sites demoted): filler openers ("In today's world...", "When it comes to...", "In the ever-evolving landscape..."); "it's important to note"; "delve"; "unlock"; "look no further"; "in the realm of"; generic fluff paragraphs that could appear in any article; keyword-stuffed headings; unsupported superlatives ("industry-leading", "best in the business"); promising information that doesn't exist; repeating the same stock phrases.`;

// ── Per-type additions (playbook Part B applied to each content type) ──
export const SEO_TYPE_RULES = {
  article: `ARTICLE EXTRAS: Open by answering the core search intent within the first 75 words. Include at least 3 specific facts/numbers/examples a lazy competitor wouldn't have. Add a short FAQ section near the end answering 2-3 real follow-up questions (each answer 40-60 words, self-contained). Close with one clear next step. Write as a knowledgeable practitioner with hands-on experience of this exact topic — concrete scenarios, real trade-offs, no theory-only fluff.`,
  blog: `BLOG EXTRAS: Include at least one first-hand style scenario or concrete example (something seen, tried, or handled — with specifics). Give practical advice the reader can act on today. One honest caveat or trade-off makes it credible.`,
  gbp: `GBP EXTRAS: One concrete offer/update + one specific benefit + one clear CTA. Name the city naturally once. No hashtags, no hype adjectives.`,
  social: `SOCIAL EXTRAS: Hook line must contain a specific (number, question, or surprising fact) — not a generic opener. Each platform version must be genuinely different, not the same text reshuffled.`,
  pbn: `EDITORIAL EXTRAS: This must read as genuinely useful independent editorial that would survive a human quality-rater review — real information value, varied structure, no template feel. Exactly 1-2 subtle contextual anchor opportunities, nothing promotional around them. Never reuse structure or phrasing patterns from other pieces.`,
  review: `REVIEW EXTRAS: One specific detail only a real customer would know (timing, a name, a small observation, a minor imperfection). Vary length and structure from other reviews. No marketing vocabulary.`,
  paa: `PAA EXTRAS: Each answer starts with a direct, self-contained 1-2 sentence answer (40-60 words total per answer works best — this is the format Google's AI Overviews quote). Then one supporting specific. No preamble, no "great question" filler.`,
  technical: `TECHNICAL EXTRAS: Depth IS the value — but every section still opens with its direct answer in the first 1-2 sentences (deep sections get quoted individually by AI search via query fan-out). Demonstrate real expertise: exact figures with units, tolerances/ranges, model numbers or standards where truthful, honest trade-offs between approaches, and what practitioners actually encounter vs. theory. Define terms at first use. Use tables for specs/comparisons and numbered lists for procedures. Cite the kind of primary source a professional would trust (standards, manufacturer docs, code requirements) rather than vague "experts say". Never dumb it down into generic filler — and never invent specifics you don't know; state honestly when something varies by situation. End with a short FAQ answering 2-3 genuinely technical follow-ups.`,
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
 * Deterministic quality gate — implements the pre-publish checklist (B8) items
 * that can be checked without an LLM. Returns a 0-100 score plus per-check detail.
 * Backward compatible with the old scorer's fields (score, wordCount, hasHeadings,
 * keywordsFound, avgSentenceLen, note).
 */
export function scoreSeoQuality(text, { keywords = '', targetWords = 800, topic = '', type = 'article' } = {}) {
  const lower = text.toLowerCase();
  const wordCountActual = text.split(/\s+/).filter(Boolean).length;
  const kwList = keywords ? keywords.split(',').map(k => k.trim().toLowerCase()).filter(Boolean) : [];

  // Structure
  const hasHeadings = /^#{1,3}\s/m.test(text) || /<h[123][\s>]/i.test(text);
  const h2Count = (text.match(/^##\s/gm) || []).length + (text.match(/<h2[\s>]/gi) || []).length;
  const sentenceCount = (text.match(/[.!?]+/g) || []).length;
  const avgSentenceLen = sentenceCount > 0 ? Math.round(wordCountActual / sentenceCount) : 0;

  // Answer-first: topic or a keyword appears in the first ~75 words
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
  // Em-dash overuse (Simon audit rule: banned pattern in generated articles)
  const emDashes = (text.match(/—/g) || []).length;

  // Specificity: numeric facts (prices, counts, years, percentages)
  const numericFacts = (text.match(/(\$\s?\d[\d,.]*|\d+\s?%|\b\d{2,}\b)/g) || []).length;

  // Passage-extraction checks (patent-grounded, deep-dive #2)
  // Section/answer sentences that open with a contrastive discourse marker — Google's
  // answer-passage-scoring patent (US9940367B1) penalizes these. Check line/heading starts.
  const answerLineStarts = text.split('\n')
    .map(l => l.replace(/^[#>\-*\d.\s]+/, '').trim()) // strip markdown heading/list markers
    .filter(l => l.length > 0 && !/^#{1,6}\s/.test(l));
  const contrastiveOpeners = answerLineStarts.filter(l => /^(however|but|conversely|on the other hand|yet|nevertheless|nonetheless|that said)[,\s]/i.test(l)).length;
  // Sections that open with a bare pronoun (weak entity salience)
  const pronounOpeners = answerLineStarts.filter(l => /^(it|this|they|these|those|that)\s+(is|are|was|were|can|will|has|have|does|do)\b/i.test(l)).length;
  // Inline named-source attribution (Princeton GEO: strongest citation lever)
  const inlineSources = (text.match(/\b(according to|per |reports?|found that|estimates?|study|survey|data from|research (by|from)|states? that)\b/gi) || []).length;
  // Named-entity / proper-noun density proxy (cited content skews high on proper nouns)
  const properNouns = (text.match(/\b[A-Z][a-z]{2,}\b/g) || []).length;
  const properNounDensity = wordCountActual > 0 ? properNouns / wordCountActual : 0;

  // ── Score (base 45, cap 100, floor 0) ──
  let score = 45;
  const longform = ['article', 'blog', 'pbn', 'paa', 'technical'].includes(type);
  const overshoot = wordCountActual > targetWords * 1.6; // padding past the requested length
  if (wordCountActual >= targetWords * 0.8 && !overshoot) score += 10;
  else if (wordCountActual >= targetWords * 0.6) score += 5;
  if (overshoot) score -= 5;
  if (hasHeadings && longform) score += 10;
  if (h2Count >= 3 && longform) score += 5;
  if (answerFirst) score += 10;
  if (kwList.length && keywordsFound >= Math.ceil(kwList.length * 0.6)) score += 8;
  if (avgSentenceLen >= 10 && avgSentenceLen <= 22) score += 7;
  if (numericFacts >= 3) score += 5; // information-gain proxy
  if (inlineSources >= 1 && longform) score += 4; // Princeton GEO: named-source-in-body is the top citation lever
  if (longform && properNounDensity >= 0.06) score += 3; // cited content skews proper-noun-dense
  score -= Math.min(15, bannedHits.length * 5);
  if (stuffedKeyword) score -= 10;
  if (emDashes > 2) score -= 5;
  score -= Math.min(9, contrastiveOpeners * 3); // patent US9940367B1 penalizes contrastive-opener passages
  score -= Math.min(6, pronounOpeners * 2); // pronoun-opened sections = weak entity salience
  score = Math.max(0, Math.min(100, score));

  const problems = [];
  if (!answerFirst) problems.push('no direct answer in first 75 words');
  if (bannedHits.length) problems.push(`AI-tell/filler phrases: ${bannedHits.slice(0, 3).join('; ')}`);
  if (stuffedKeyword) problems.push(`keyword stuffing: "${stuffedKeyword}"`);
  if (emDashes > 2) problems.push(`em-dash overuse (${emDashes}) — rewrite as separate sentences`);
  if (overshoot) problems.push(`overshot requested length (${wordCountActual} vs ~${targetWords} target) — likely padding`);
  if (longform && !hasHeadings) problems.push('no headings');
  if (numericFacts < 3 && longform) problems.push('low specificity — add real numbers/examples');
  if (contrastiveOpeners) problems.push(`${contrastiveOpeners} passage(s) open with "However/But/Conversely" — Google's answer-passage patent penalizes this; lead with the fact`);
  if (pronounOpeners) problems.push(`${pronounOpeners} section(s) open with a pronoun (It/This/They) — restate the entity by name for salience/extraction`);
  if (longform && inlineSources === 0 && numericFacts >= 3) problems.push('has numbers but no inline source attribution — name the source in the sentence ("per the EPA...")');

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
    note: score < 60 ? `LOW QUALITY — review before publishing${problems.length ? ' (' + problems.join('; ') + ')' : ''}`
        : score < 80 ? `Acceptable — consider polish pass${problems.length ? ' (' + problems.join('; ') + ')' : ''}`
        : 'Good quality',
  };
}
