/**
 * Simon Pipeline — premium multi-stage article generation for the Universal Writer.
 * Condensed from the Simon writer-orchestrator (C:\tmp\simon\prompts\*),
 * the "gold standard" 7-stage pipeline: scope → write → audit → revise.
 *
 * Key innovations ported:
 *  - "Intent Behind the Intent": 3-layer intent analysis (observable / inferred /
 *    hidden emotional+functional drivers) BEFORE writing; drivers decide the
 *    opening approach and section structure. (prompts/scope-agent.md)
 *  - Audit gate with Simon's 6 criteria: scope fit, value density per H2, DRY,
 *    LLM citability, banned patterns, structural limits. ≥85 PUBLISH,
 *    65-84 MINOR_FIXES, <65 REWRITE. (prompts/audit-agent.md)
 *  - Revision pass that fixes ONLY audited issues. (prompts/revision-agent.md)
 *
 * Used by server.mjs /api/writer/generate when body.pipeline === true.
 * Default (pipeline off) stays single-shot — no extra cost unless asked for.
 */

// ── Stage 1: Scope / intent analysis (condensed scope-agent.md) ──
export function buildScopePrompt({ topic, keywords, clientName, niche, city, type, requestedWords }) {
  return `You are a content strategist analyzing search intent before an article is written.

QUERY/TOPIC: ${topic}
${keywords ? `TARGET KEYWORDS: ${keywords}` : ''}
BUSINESS: ${clientName || 'the client'}${niche ? ` (${niche})` : ''}${city ? ` in ${city}` : ''}
CONTENT TYPE: ${type}
${requestedWords ? `REQUESTED LENGTH: ~${requestedWords} words — this is the client's requested target. Set word_range to a band around it (roughly ±15%) and plan enough genuinely valuable sections to fill it WITHOUT padding. Only deviate if the topic truly cannot support it (say so in word_range).` : ''}

Analyze the intent behind the intent, then output ONLY valid JSON (no markdown fences):

{
  "observable_intent": "literal meaning of the query",
  "inferred_intent": "informational|diagnostic|transactional|commercial|emergency",
  "emotional_driver": "primary emotion — be specific (e.g. 'fear of cost escalation', 'frustration with recurring problem')",
  "functional_driver": "problem_resolution|decision_support|cost_clarity|validation|capability_building",
  "trust_heuristics": ["2-3 things that will convince THIS searcher, e.g. 'upfront pricing', 'licensed/insured', 'same-day response'"],
  "opening_approach": "one sentence: how the first 75 words should open given the emotional driver (fear→reassure+safety first; frustration→validate+promise resolution; uncertainty→help identify; urgency→skip preamble, immediate actions; cost anxiety→address cost early)",
  "content_type": "diagnostic|emergency_protocol|how_to|cost_guide|comparison|reassurance|deep_dive|decision_framework",
  "word_range": "e.g. 700-1200 — based on distinct answers: 1 answer=400-700, 2-4=700-1200, 5-8=1200-1800, 9+=1800-3000. High-risk (safety/health/major cost) topics need comprehensive coverage",
  "central_entity": "the ONE main entity/thing this page is about — will be the grammatical subject of the H1 and most section-opening sentences",
  "entity_attributes": ["5-8 attributes of the central entity to cover, prioritized by relevance to THIS angle — e.g. for 'AC repair cost': typical price range, cost by problem type, repair-vs-replace threshold, warranty impact, emergency surcharge. Each becomes a section that states the attribute's value directly. Prefer attributes that differentiate this page from generic competitors, not just the obvious ones."],
  "h2_sections": [{"title": "...", "entity": "the entity/sub-entity that is this section's grammatical subject", "serves": "which driver this addresses", "value": "actionable|data|decision|safety"}],
  "tier1_questions": ["3-5 questions that MUST be answered in the first 300 words"],
  "faq_questions": ["2-3 real follow-up questions for the FAQ section"],
  "must_cover": ["items required by the intent"],
  "cut": ["items that would dilute focus"]
}`;
}

// ── Stage 3: Audit (condensed audit-agent.md — Simon's 6 criteria) ──
export function buildAuditPrompt(article, scope) {
  return `You are a strict content quality auditor. Audit this article against the scope and criteria. Output ONLY valid JSON (no markdown fences).

CRITERIA (100 points):
1. Scope fit (20): word count within ${scope?.word_range || 'the planned range'}; all must-cover items present (${(scope?.must_cover || []).join('; ') || 'per scope'}); no cut-candidate content.
2. Value density (30): EVERY H2 section must contain at least one of: an actionable step, a specific number/cost/measurement, a decision factor, or a safety warning. All pass=30, 1 fails=22, 2 fail=15, 3+ fail=0.
3. DRY (20): each concept appears in one section only (10); business/professional mentions ≤3 (5); no two sections competing to answer the same question (5).
4. LLM citability (15): first 300 words directly answer the core query (10); one idea per paragraph (5).
5. Banned patterns (10): em-dashes, "important to note", "worth noting", "you're not alone", "don't worry", "in this article", "let's dive in". None=10, 1-2=7, 3+=0.
6. Structure (15 → scale to fit 100 total): every H2 section ≤400 words (5); lists ≤6 items (5); no table repeating what prose already says (5).

TIER-1 CHECK: these questions must be answered in the first 300 words: ${(scope?.tier1_questions || []).join(' | ') || 'the core query'}

ARTICLE:
${article}

Output:
{"score": <0-100>, "status": "<PUBLISH|MINOR_FIXES|REWRITE>", "issues": [{"criterion": "...", "problem": "specific problem", "fix": "specific instruction to fix it"}]}
Status: >=85 PUBLISH, 65-84 MINOR_FIXES, <65 REWRITE.`;
}

// ── Stage 4: Revision (condensed revision-agent.md) ──
export function buildRevisionPrompt(article, issues) {
  return `You are a content editor. Fix ONLY the listed issues in this article. Keep everything else exactly as it is — same voice, same structure, same facts. Do not add filler. Output ONLY the corrected article, no commentary.

ISSUES TO FIX:
${issues.map((i, n) => `${n + 1}. [${i.criterion}] ${i.problem} → FIX: ${i.fix}`).join('\n')}

ARTICLE:
${article}`;
}

/** Parse model output that should be JSON. Hardened over the original: strips
 *  ```json fences, extracts the outermost object, and repairs trailing commas —
 *  gemini/glm intermittently emit those and the strict version silently failed. */
export function parseJsonLoose(text) {
  if (!text) return null;
  let s = String(text);
  const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) s = fence[1];
  const first = s.indexOf('{');
  const last = s.lastIndexOf('}');
  if (first === -1 || last <= first) return null;
  const body = s.slice(first, last + 1);
  for (const attempt of [body, body.replace(/,(\s*[}\]])/g, '$1')]) {
    try { return JSON.parse(attempt); } catch {}
  }
  return null;
}

/** Scope JSON → prompt block injected into the writing prompt. */
export function scopeToPromptBlock(scope) {
  if (!scope) return '';
  const h2s = (scope.h2_sections || []).map(s => `- ${s.title}${s.entity ? ` [open with "${s.entity}" as grammatical subject]` : ''} (${s.value || 'value'}; serves: ${s.serves || 'reader'})`).join('\n');
  return `
INTENT ANALYSIS (write to THIS, not just the topic):
- The searcher's real motivation: ${scope.emotional_driver || 'n/a'} / ${scope.functional_driver || 'n/a'} (${scope.inferred_intent || 'informational'})
- OPENING: ${scope.opening_approach || 'answer the core query directly in the first 75 words'}
- Answer these in the FIRST 300 WORDS: ${(scope.tier1_questions || []).join(' | ')}
- Trust signals to weave in naturally: ${(scope.trust_heuristics || []).join(', ')}
- Target length: ${scope.word_range || 'as long as genuinely useful'} — do not pad past it.
SEMANTIC BRIEF:
- CENTRAL ENTITY (grammatical subject of the H1 and most section openers): ${scope.central_entity || scope.observable_intent || 'the topic'}
- ATTRIBUTES TO COVER (state each attribute's value directly, one per section where it fits): ${(scope.entity_attributes || []).join(' | ') || 'the core attributes of the entity'}
PLANNED SECTIONS (follow this plan):
${h2s || '- (use your judgment)'}
FAQ at the end answering: ${(scope.faq_questions || []).join(' | ') || '2-3 real follow-ups'}
MUST COVER: ${(scope.must_cover || []).join('; ') || '—'}
DO NOT INCLUDE: ${(scope.cut || []).join('; ') || '—'}`;
}

/**
 * Run the full premium pipeline: scope → write → audit → (revise if needed).
 * @param {function(string):Promise<string>} generate — takes a prompt, returns model text
 * @param {object} p — { topic, keywords, clientName, niche, city, type, basePromptBuilder }
 *   basePromptBuilder(scopeBlock) must return the full writing prompt with the scope block included.
 * @returns {Promise<{content:string, scope:object|null, audit:object|null, revised:boolean, stages:string[]}>}
 */
export async function runPipeline(generate, p) {
  const stages = [];

  // 1. Scope / intent analysis
  let scope = null;
  try {
    const scopeRaw = await generate(buildScopePrompt(p));
    scope = parseJsonLoose(scopeRaw);
    stages.push(scope ? 'scope:ok' : 'scope:parse-failed(fallback to single-shot structure)');
  } catch (e) {
    stages.push(`scope:error(${e.message || e})`);
  }

  // 2. Write with intent-driven structure
  let content = await generate(p.basePromptBuilder(scopeToPromptBlock(scope)));
  stages.push('write:ok');

  // 3. Audit against Simon's criteria
  let audit = null;
  try {
    audit = parseJsonLoose(await generate(buildAuditPrompt(content, scope)));
    stages.push(audit ? `audit:${audit.status}(${audit.score})` : 'audit:parse-failed');
  } catch (e) {
    stages.push(`audit:error(${e.message || e})`);
  }

  // 4. One revision pass if the audit demands it
  let revised = false;
  if (audit && audit.status !== 'PUBLISH' && Array.isArray(audit.issues) && audit.issues.length) {
    try {
      const fixed = await generate(buildRevisionPrompt(content, audit.issues.slice(0, 8)));
      if (fixed && fixed.split(/\s+/).length > content.split(/\s+/).length * 0.5) {
        content = fixed;
        revised = true;
        stages.push('revise:ok');
      } else {
        stages.push('revise:rejected(too-short)');
      }
    } catch (e) {
      stages.push(`revise:error(${e.message || e})`);
    }
  }

  return { content, scope, audit, revised, stages };
}
