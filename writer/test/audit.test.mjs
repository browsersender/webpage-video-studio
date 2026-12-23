import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { normalizeBrief, normalizeAudit, sectionsOf, validateContent, questionsFor, claimsFor, contentHash } from '../lib/content-audit.mjs';
import { runPipeline, parseJsonLoose } from '../lib/simon-pipeline.mjs';

const temporary = mkdtempSync(path.join(os.tmpdir(), 'uw-audit-'));
process.env.UW_DATA_DIR = temporary;
const { setLLM } = await import('../core/llm.mjs');
const { generate, auditContent, routes } = await import('../index.mjs');
after(() => { setLLM(null); rmSync(temporary, { recursive: true, force: true }); });

// Synthetic fixtures exercise the real pipeline and storage, not SEO outcomes.
const FACT = 'Inspection appointments depend on crew availability.';
const LINK = 'https://example.com/inspection';
const DRAFT = `# Roof inspection\n\n${FACT}\n\n## Booking\n\nRequest a time through [our booking page](${LINK}).\n\n## Why choose us\n\nOur service is the best in the business.`;
const FIXED = `# Roof inspection\n\n${FACT}\n\n## Booking\n\nRequest a time through [our booking page](${LINK}).`;
const BRIEF = normalizeBrief({ pageRole: 'service', primaryQuestion: 'How do I book?', verifiedFacts: [{ id: 'availability', text: FACT, source: 'Synthetic test brief', required: true }], protectedText: ['Request a time'], requiredLinks: [LINK] });
const SCOPE = { observable_intent: 'Book a roof inspection', customer_questions: [], h2_sections: [] };
function report(content, { findings = [], brief = BRIEF, scope = SCOPE } = {}) {
  return { findings, sections: sectionsOf(content).map(s => ({ id: s.id, disposition: 'KEEP_IN_PLACE', reason: 'Serves the page question' })), questionCoverage: questionsFor(scope, brief).map(q => ({ question: q.question, status: 'covered', sectionId: 's2', recommendedHome: 'body', reason: 'Booking explains the next step' })), claimChecks: claimsFor(brief).map(c => { const section = sectionsOf(content).find(s => s.text.includes(c.text)); return { id: c.id, consistency: section ? 'consistent' : 'not_used', sectionId: section?.id ?? null, excerpt: section ? c.text : '', reason: 'Synthetic fixture assessment' }; }), factRequests: [] };
}
const ISSUE = { sectionId: 's3', criterion: 'value', severity: 'major', excerpt: 'Our service is the best in the business.', problem: 'Unsupported generic praise', fix: 'Cut this section; retain the booking details and availability condition.' };
function draftReport() { const out = report(DRAFT, { findings: [ISSUE] }); out.sections[2].disposition = 'CUT'; return out; }
function sequence(values, prompts = []) {
  return async prompt => { prompts.push(prompt); assert.ok(values.length, 'Unexpected extra model call'); const value = values.shift(); return typeof value === 'string' ? value : JSON.stringify(value); };
}
function params() { return { topic: 'Roof inspection', type: 'article', brief: BRIEF, basePromptBuilder: block => `WRITE\n${block}` }; }

test('MUST FIRE: missing fact condition and exact required URL produce critical findings', () => {
  const corrupted = FIXED.replace(' depend on crew availability', ' are guaranteed').replace(LINK, `${LINK}-other`);
  const out = normalizeAudit(report(corrupted), corrupted, BRIEF, SCOPE);
  assert.equal(out.counts.critical, 2);
  assert.equal(out.counts.total, 2);
  assert.equal(out.status, 'REVIEW_REQUIRED'); // Required assertion is not assessed in context.
  assert.equal(out.validation.ok, false);
});

test('MUST STAY SILENT: markup/whitespace changes preserve complete text and real links', () => {
  const html = `<h1>Roof inspection</h1><p>Inspection appointments depend on <strong>crew availability.</strong></p><h2>Booking</h2><p>Request a\n time through <a href="${LINK}">our booking page</a>.</p>`;
  assert.equal(validateContent(html, BRIEF).ok, true);
  assert.equal(validateContent(html.replace('crew availability.', ''), BRIEF).ok, false);
  const concealed = `<script>${FACT}</script><p>Request a time</p><span data-href="${LINK}">Booking</span>`;
  assert.equal(validateContent(concealed, BRIEF).ok, false);
  const linkBrief = normalizeBrief({ requiredLinks: [LINK] });
  assert.equal(validateContent(`![image](${LINK})`, linkBrief).ok, false);
  assert.equal(validateContent(`[${LINK}](https://example.com/elsewhere)`, linkBrief).ok, false);
  assert.equal(validateContent(`<a href="https://example.com/elsewhere">${LINK}</a>`, linkBrief).ok, false);
});

test('navigation, hidden text, CTAs and sibling cards cannot supply missing article evidence', () => {
  const copy = '<article><h1>Booking</h1><p>Arrange a visit.</p></article>';
  const extra = '<h2>Other</h2><p>' + FACT + ' <a href="' + LINK + '">Request a time</a></p>';
  for (const tag of ['nav', 'div hidden', 'div data-cta', 'article']) {
    const html = copy + '<' + tag + '>' + extra + '</' + tag.split(' ')[0] + '>';
    assert.deepEqual(sectionsOf(html), sectionsOf(copy));
    assert.deepEqual(validateContent(html, BRIEF).checks.map(c => c.passed), [true, false, false, false]);
    assert.notEqual(normalizeAudit(report(html), html, BRIEF, SCOPE).status, 'PASS');
  }
  assert.equal(validateContent('<p>Visit ' + LINK + '.</p>', normalizeBrief({ requiredLinks: [LINK] })).ok, true);
});

test('invalid excerpts, incomplete section plans and fabricated model totals cannot pass', () => {
  const raw = report(DRAFT, { findings: [{ ...ISSUE, excerpt: 'This sentence does not exist.' }] });
  raw.score = 100; raw.status = 'PUBLISH'; raw.counts = { total: 0 }; raw.sections = [];
  const out = normalizeAudit(raw, DRAFT, BRIEF, SCOPE);
  assert.equal(out.status, 'REVIEW_REQUIRED');
  assert.equal(out.counts.total, 0);
  assert.equal(out.score, null);
  assert.ok(out.validationWarnings.length >= 2);
});

test('counts derive from anchored findings, not the model verdict', () => {
  const raw = { ...draftReport(), score: 100, status: 'PASS', counts: { total: 100 } };
  const out = normalizeAudit(raw, DRAFT, BRIEF, SCOPE);
  assert.equal(out.counts.total, 1);
  assert.equal(out.counts.major, 1);
  assert.equal(out.counts.byCriterion.value, 1);
  assert.equal(out.status, 'MINOR_FIXES');
});

test('question provenance is assigned from supplied evidence, never from model labels', () => {
  const brief = normalizeBrief({ customerQuestions: [{ question: 'Do you serve Dallas?', provenance: 'observed', source: 'Synthetic call log' }] });
  const scope = { customer_questions: [{ question: 'What is the price?', provenance: 'observed', source: 'Invented PAA' }] };
  const questions = questionsFor(scope, brief);
  assert.equal(questions[0].provenance, 'observed');
  assert.equal(questions[1].provenance, 'inferred');
  assert.equal(questions[1].source, null);
  const out = normalizeAudit(report(FIXED, { brief, scope }), FIXED, brief, scope);
  assert.equal(out.questionCoverage[1].provenance, 'inferred');
});

test('primary, urgent and FAQ questions cannot disappear from coverage', () => {
  const scope = { ...SCOPE, tier1_questions: ['What should I do first?'], faq_questions: ['Is access required?'] };
  const out = normalizeAudit(report(FIXED), FIXED, BRIEF, scope);
  assert.equal(out.status, 'REVIEW_REQUIRED');
  assert.equal(out.questionCoverage.filter(q => q.status === 'unknown').length, 2);
  assert.equal(out.questionCoverage[0].question, BRIEF.primaryQuestion);
});

test('a model cannot waive a primary question by routing it to omit', () => {
  const raw = report(FIXED);
  Object.assign(raw.questionCoverage[0], { status: 'uncovered', sectionId: null, recommendedHome: 'omit' });
  assert.equal(normalizeAudit(raw, FIXED, BRIEF, SCOPE).status, 'REVIEW_REQUIRED');
});

test('failed scope retains topic coverage and cannot return a passing audit', async () => {
  const brief = normalizeBrief();
  const fallback = { observable_intent: 'Roof inspection' };
  const out = await runPipeline(sequence(['invalid scope', FIXED, report(FIXED, { brief, scope: fallback })]), { ...params(), brief });
  assert.equal(out.scopeValid, false);
  assert.equal(out.audit.status, 'REVIEW_REQUIRED');
  assert.equal(out.audit.questionCoverage[0].question, 'Roof inspection');
});

test('scope fact requests survive an audit model omission', async () => {
  const scope = { ...SCOPE, fact_requests: [{ question: 'What fee applies?', reason: 'No price supplied' }] };
  const out = await runPipeline(sequence([scope, FIXED, report(FIXED)]), params());
  assert.equal(out.audit.status, 'REVIEW_REQUIRED');
  assert.equal(out.audit.factRequests[0].question, 'What fee applies?');
});

test('preserved substrings do not override a contextual contradiction or missing consistency check', () => {
  const negated = FIXED.replace(FACT, `It is false that ${FACT}`);
  assert.equal(validateContent(negated, BRIEF).ok, true, 'presence alone is not semantic verification');
  const raw = report(negated);
  raw.claimChecks[0] = { id: 'fact-availability', consistency: 'contradicted', sectionId: 's1', excerpt: `It is false that ${FACT}`, reason: 'The sentence negates the supplied assertion.' };
  const out = normalizeAudit(raw, negated, BRIEF, SCOPE);
  assert.equal(out.status, 'REWRITE');
  assert.equal(out.counts.critical, 1);
  delete raw.claimChecks;
  assert.equal(normalizeAudit(raw, negated, BRIEF, SCOPE).status, 'REVIEW_REQUIRED');
});

test('ambiguous excerpt anchors cannot authorize a revision', () => {
  const copy = DRAFT.replace('Our service is the best in the business.', 'Our service is the best in the business. Our service is the best in the business.');
  const out = normalizeAudit(report(copy, { findings: [ISSUE] }), copy, BRIEF, SCOPE);
  assert.equal(out.status, 'REVIEW_REQUIRED');
  assert.equal(out.findings.length, 0);
  const repeatedClaim = FIXED.replace(FACT, `${FACT} ${FACT}`);
  const raw = report(repeatedClaim);
  raw.claimChecks[0].consistency = 'contradicted';
  const ambiguousClaim = normalizeAudit(raw, repeatedClaim, BRIEF, SCOPE);
  assert.equal(ambiguousClaim.status, 'REVIEW_REQUIRED');
  assert.equal(ambiguousClaim.findings.length, 0);
});

test('direct pipeline calls normalize partial briefs before model access', async () => {
  let calls = 0;
  await assert.rejects(runPipeline(async () => { calls++; return ''; }, { ...params(), brief: { protectedTexts: ['typo'] } }), /Unknown brief/);
  assert.equal(calls, 0);
  assert.deepEqual(normalizeBrief(normalizeBrief({ customerQuestions: [{ question: 'Price?', provenance: 'operator' }] })), normalizeBrief({ customerQuestions: [{ question: 'Price?', provenance: 'operator' }] }));
});

test('brief rejects silent loss, false observed provenance and unsafe URL inputs', () => {
  assert.throws(() => normalizeBrief({ customerQuestions: [{ question: 'Price?', provenance: 'observed' }] }), /require a source/);
  assert.throws(() => normalizeBrief({ protectedTexts: ['typo'] }), /Unknown brief field/);
  assert.throws(() => normalizeBrief({ requiredLinks: ['javascript:alert(1)'] }), /HTTP/);
  assert.throws(() => normalizeBrief({ verifiedFacts: [{ id: 'f', text: FACT, source: 'x', required: 'true' }] }), /boolean/);
  assert.throws(() => normalizeBrief({ protectedText: ['<script>hidden</script>'] }), /readable text/);
});

test('JSON repair preserves quoted comma/bracket content and rejects arrays', () => {
  assert.deepEqual(parseJsonLoose('```json\n{"value":"literal ,} and ,]",}\n```'), { value: 'literal ,} and ,]' });
  assert.equal(parseJsonLoose('[]'), null);
});

test('MUST FIRE: structural revision is validated and final audit describes final content', async () => {
  const prompts = [];
  const out = await runPipeline(sequence([SCOPE, DRAFT, draftReport(), FIXED, report(FIXED)], prompts), params());
  assert.equal(out.content, FIXED);
  assert.equal(out.revised, true);
  assert.equal(out.audit.status, 'PASS');
  assert.equal(out.audit.contentHash, contentHash(FIXED));
  assert.notEqual(out.initialAudit.contentHash, out.audit.contentHash);
  assert.equal(prompts.length, 5);
  assert.match(prompts[3], /CUT/);
  assert.match(prompts[4], /crew availability/);
});

test('plat-year source and relationship checks reach the editor and the final re-audit', async () => {
  const sourceContent = 'Subdivision record for The Enclave. Year_Plat = 2018.';
  const draft = 'The roofs in The Enclave were installed in 2018.';
  const fixed = 'The subdivision record dates the plat for The Enclave to 2018.';
  const brief = normalizeBrief();
  const scope = { observable_intent: 'When was the subdivision platted?' };
  const assessment = content => ({
    ...report(content, { brief, scope }),
    questionCoverage: [{ question: scope.observable_intent, status: 'covered', sectionId: 's1', recommendedHome: 'body', reason: 'The paragraph gives a date.' }],
  });
  const initial = assessment(draft);
  initial.findings.push({ sectionId: 's1', criterion: 'evidence', severity: 'critical', excerpt: draft,
    problem: 'The year dates the plat.', fix: 'Identify what the record dates.' });
  const prompts = [];
  const out = await runPipeline(sequence([scope, draft, initial, fixed, assessment(fixed)], prompts),
    { ...params(), brief, topic: scope.observable_intent, sourceContent });
  for (const i of [0, 2, 3, 4]) assert.ok(prompts[i].includes(sourceContent));
  assert.match(prompts[0], /the precise verb and its object/);
  assert.match(prompts[2], /Flag a changed relationship/);
  assert.match(prompts[3], /Restore a changed relationship/);
  assert.match(prompts[4], /Accept paraphrases/);
  assert.equal(out.initialAudit.zones.zone1.text, draft);
  assert.equal(out.initialAudit.zones.weightedFindings, 2);
  assert.equal(out.audit.zones.zone1.text, fixed);
  assert.equal(out.audit.zones.weightedFindings, 0);
  assert.equal(out.initialAudit.counts.critical, 1);
  assert.equal(out.audit.counts.total, 0);
  assert.equal(out.content, fixed);
});

test('MUST STAY SILENT: already clean copy is not revised and malformed audit cannot trigger edits', async () => {
  const cleanPrompts = [];
  const clean = await runPipeline(sequence([SCOPE, FIXED, report(FIXED)], cleanPrompts), params());
  assert.equal(clean.revised, false);
  assert.equal(clean.audit.status, 'PASS');
  assert.equal(cleanPrompts.length, 3);
  const badPrompts = [];
  const invalid = await runPipeline(sequence([SCOPE, DRAFT, { score: 100, status: 'PUBLISH', issues: [] }], badPrompts), params());
  assert.equal(invalid.audit.status, 'REVIEW_REQUIRED');
  assert.equal(invalid.revision.attempted, false);
  assert.equal(badPrompts.length, 3);
});

test('revision cannot drop a protected qualifier or be accepted without a valid final audit', async () => {
  const dropped = FIXED.replace(FACT, 'Inspection appointments are guaranteed.');
  const rejected = await runPipeline(sequence([SCOPE, DRAFT, draftReport(), dropped]), params());
  assert.equal(rejected.content, DRAFT);
  assert.equal(rejected.revision.accepted, false);
  const failedAudit = await runPipeline(sequence([SCOPE, DRAFT, draftReport(), FIXED, 'not JSON']), params());
  assert.equal(failedAudit.content, DRAFT);
  assert.match(failedAudit.revision.reason, /final audit/);
});

test('missing facts stay explicit rather than being filled by an automatic rewrite', async () => {
  const raw = report(FIXED); raw.factRequests = [{ question: 'What inspection fee applies?', reason: 'No fee was supplied' }];
  const prompts = [];
  const out = await runPipeline(sequence([SCOPE, FIXED, raw], prompts), params());
  assert.equal(out.audit.status, 'REVIEW_REQUIRED');
  assert.equal(out.audit.factRequests.length, 1);
  assert.equal(prompts.length, 3);
});

test('accepted revisions cannot erase unresolved fact requests', async () => {
  const initial = draftReport();
  initial.factRequests = [{ question: 'What inspection fee applies?', reason: 'No supplied fee' }];
  const out = await runPipeline(sequence([SCOPE, DRAFT, initial, FIXED, report(FIXED)]), params());
  assert.equal(out.revised, true);
  assert.equal(out.audit.status, 'REVIEW_REQUIRED');
  assert.equal(out.audit.factRequests[0].question, initial.factRequests[0].question);
});

test('new critical findings reject the candidate even when the original critical count is equal', async () => {
  const initial = draftReport(); initial.findings[0] = { ...ISSUE, severity: 'critical' };
  const final = report(FIXED, { findings: [{ ...ISSUE, sectionId: 's1', severity: 'critical', excerpt: FACT, problem: 'A different critical issue', fix: 'Check this assertion' }] });
  const out = await runPipeline(sequence([SCOPE, DRAFT, initial, FIXED, final]), params());
  assert.equal(out.revised, false);
  assert.equal(out.content, DRAFT);
});

test('equal-count replacement defects reject a revision', async () => {
  const final = report(FIXED, { findings: [{ ...ISSUE, sectionId: 's2', excerpt: 'Request a time through', problem: 'A new unsupported commitment', fix: 'Remove the new commitment' }] });
  const out = await runPipeline(sequence([SCOPE, DRAFT, draftReport(), FIXED, final]), params());
  assert.equal(out.revised, false);
  assert.equal(out.content, DRAFT);
});

test('generate returns and stores exact audited content without a later condense pass', async () => {
  const prompts = [];
  const next = sequence([SCOPE, DRAFT, draftReport(), FIXED, report(FIXED)], prompts);
  setLLM(async (_provider, prompt) => next(prompt));
  try {
    const out = await generate({ type: 'article', topic: 'Roof inspection', model: 'fixture', config: { pipeline: true, wordCount: 5, brief: BRIEF, targetUrl: LINK } });
    assert.equal(out.content, FIXED);
    assert.equal(out.simon.audit.contentHash, contentHash(out.content));
    assert.equal(out.metadata.condensed, false);
    assert.equal(out.requiresReview, false);
    assert.equal(prompts.length, 5);
    const stored = JSON.parse(readFileSync(path.join(temporary, 'universal-writer', `${out.trainingId}.json`), 'utf8'));
    assert.equal(stored.content, out.content);
    assert.equal(stored.simon.audit.contentHash, contentHash(stored.content));
    assert.match(prompts[1], /Synthetic test brief/);
  } finally { setLLM(null); }
});

test('single-shot condensing and social polishing retain protected facts', async () => {
  const long = `${FACT}\nRequest a time.\n${LINK}\n${'Useful detail. '.repeat(30)}`;
  setLLM(async (_provider, prompt) => prompt.startsWith('Edit this article') ? 'Short unqualified statement.' : long);
  try {
    const out = await generate({ type: 'article', topic: 'Roof inspection', model: 'fixture', config: { wordCount: 5, brief: BRIEF } });
    assert.equal(out.content, long.trim());
    assert.equal(out.metadata.condensed, false);
  } finally { setLLM(null); }
  const responses = [FIXED, 'We guarantee appointments.'];
  setLLM(async () => responses.shift());
  try {
    const out = await generate({ type: 'social', topic: 'Roof inspection', model: 'fixture', polishThreshold: 101, config: { platforms: ['gbp'], brief: BRIEF } });
    assert.equal(out.content, FIXED);
    assert.equal(out.validation.ok, true);
    assert.equal(out.metadata.polished, false);
  } finally { setLLM(null); }
});

test('audit-only route returns findings without rewriting and invalid input fails before model access', async () => {
  let calls = 0;
  setLLM(async (_provider, prompt) => { calls++; assert.match(prompt, /INDEXED SECTIONS/); return JSON.stringify(draftReport()); });
  try {
    const route = routes.find(r => r.path.endsWith('/audit'));
    const result = await route.handler({}, { content: DRAFT, topic: 'Roof inspection', model: 'fixture', config: { brief: BRIEF } });
    assert.equal(result.success, true);
    assert.equal(result.data.content, DRAFT);
    assert.equal(result.data.audit.counts.total, 1);
    assert.equal(calls, 1);
    await assert.rejects(auditContent({ content: 'x'.repeat(60001) }), /60000/);
    assert.equal(calls, 1);
  } finally { setLLM(null); }
});
