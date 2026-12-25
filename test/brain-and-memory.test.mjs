import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { normalizeBrief, sectionsOf, questionsFor, claimsFor } from '../writer/lib/content-audit.mjs';
import { runPipeline } from '../writer/lib/simon-pipeline.mjs';
import { checkSiblingOverlap, summarizeSiteMemory } from '../writer/lib/site-memory.mjs';
import { checkExternalTextProvider, modelForProvider, resolveRoleProvider, runExternalText } from '../src/providers/text-router.mjs';
import { validatePlan } from '../src/providers/planning.mjs';

const FACT = 'The subdivision record dates the plat for The Enclave to 2018.';
const LINK = 'https://example.com/allen-roofing/';
const BRIEF = normalizeBrief({
  pageRole: 'location',
  primaryQuestion: 'What local records apply to roofing in The Enclave?',
  verifiedFacts: [{ id: 'plat', text: FACT, source: 'City of Allen GIS', required: true }],
  protectedText: ['plat for The Enclave to 2018'],
  requiredLinks: [LINK],
});
const SCOPE = { observable_intent: 'Check Allen roofing records for The Enclave', customer_questions: [], h2_sections: [] };

function makeReport(content, findings = []) {
  return {
    findings,
    sections: sectionsOf(content).map(s => ({ id: s.id, disposition: 'KEEP_IN_PLACE', reason: 'Useful' })),
    questionCoverage: questionsFor(SCOPE, BRIEF).map(q => ({
      question: q.question, status: 'covered', sectionId: 's1', recommendedHome: 'body', reason: 'Answered',
    })),
    claimChecks: claimsFor(BRIEF).map(c => ({
      id: c.id, consistency: 'consistent', sectionId: 's1', excerpt: c.text, reason: 'Matches record',
    })),
    factRequests: [],
  };
}

test('adversarial dual-model pipeline separates writer and auditor and supports surgical targeted repair', async () => {
  const draft = `# The Enclave\n\n${FACT} See [Allen Roofing](${LINK}).\n\n## Hype\n\nWe are the best roofers around.`;
  const firstFix = `# The Enclave\n\n${FACT} See [Allen Roofing](${LINK}).\n\n## Next steps\n\nRequest a clear written scope before work starts, in today's world.`;
  const repaired = `# The Enclave\n\n${FACT} See [Allen Roofing](${LINK}).\n\n## Next steps\n\nRequest a clear written scope before work starts.`;

  const writerCalls = [];
  const auditorCalls = [];
  const writerReplies = [JSON.stringify(SCOPE), draft, firstFix, repaired];
  const initialFinding = {
    sectionId: 's2', criterion: 'value', severity: 'major',
    excerpt: 'We are the best roofers around.', problem: 'Generic unsupported praise', fix: 'Replace with practical scope advice.',
  };
  const minorNovel = {
    sectionId: 's2', criterion: 'clarity', severity: 'minor',
    excerpt: "Request a clear written scope before work starts, in today's world.",
    problem: 'Filler phrase', fix: 'Remove filler phrase.',
  };
  const auditorReplies = [
    JSON.stringify(makeReport(draft, [initialFinding])),
    JSON.stringify(makeReport(firstFix, [minorNovel])),
    JSON.stringify(makeReport(repaired, [])),
  ];

  const out = await runPipeline(
    async prompt => { writerCalls.push(prompt); return writerReplies.shift(); },
    {
      topic: 'The Enclave roofing',
      type: 'article',
      brief: BRIEF,
      basePromptBuilder: block => `WRITE\n${block}`,
      surgicalRepair: true,
      auditGenerate: async prompt => { auditorCalls.push(prompt); return auditorReplies.shift(); },
    },
  );

  assert.equal(out.adversarialAudit, true);
  assert.equal(writerCalls.length, 4);
  assert.equal(auditorCalls.length, 3);
  assert.equal(out.revised, true);
  assert.equal(out.revision.accepted, true);
  assert.equal(out.revision.surgicalRepair, true);
  assert.equal(out.content, repaired);
  assert.ok(out.stages.includes('revise:surgical-repair'));
  assert.ok(out.stages.includes('repair:ok'));
});

test('Site Memory detects repeated Zone 1 openings, overused H2 templates, and unique record marks', () => {
  const siblings = [
    {
      id: 'p1', title: 'Oak Creek Roofing Guide', url: 'https://example.com/oak-creek/',
      content: '# Oak Creek\n\nHomeowners comparing roof repair estimates in Allen should match every charge to a dated photo under PD-104.\n\n## Scope Checklist\n\nCompare flashing.\n\n## HOA Notes\n\nCheck covenants.',
    },
    {
      id: 'p2', title: 'Twin Creeks Roofing Guide', url: 'https://example.com/twin-creeks/',
      content: '# Twin Creeks\n\nTwin Creeks lots recorded under ORD-2019-44 require checking elevation notes before picking shingles.\n\n## Scope Checklist\n\nInspect valleys.\n\n## HOA Notes\n\nRequest approval.',
    },
  ];
  const summary = summarizeSiteMemory(siblings);
  assert.equal(summary.totalPages, 2);
  assert.ok(summary.overusedHeadings.some(h => h.heading === 'Scope Checklist' && h.count === 2));
  assert.ok(summary.knownMarks.includes('PD-104'));

  const cloned = '# The Enclave\n\nHomeowners comparing roof repair estimates in Allen should match every charge to a dated photo under PD-104.\n\n## Scope Checklist\n\nSame heading.';
  const overlap = checkSiblingOverlap(cloned, siblings);
  assert.equal(overlap.distinct, false);
  assert.ok(overlap.overlappingSiblings.length >= 1);
  assert.ok(overlap.duplicateHeadings.includes('Scope Checklist'));
  assert.equal(overlap.uniqueMarks.length, 0);

  const distinctDraft = '# The Enclave\n\nPlat record 2018-7741 for The Enclave shows rear drainage easements along Rowlett Creek.\n\n## Drainage Easements and Fascia Access\n\nVerify ladder clearance before scheduling.';
  const unique = checkSiblingOverlap(distinctDraft, siblings);
  assert.equal(unique.distinct, true);
  assert.deepEqual(unique.overlappingSiblings, []);
  assert.ok(unique.uniqueMarks.includes('2018-7741'));
});

test('text router resolves role providers, checks env readiness, and validates scene cinematography fields', async () => {
  assert.equal(resolveRoleProvider({}, 'write'), 'codex');
  assert.equal(resolveRoleProvider({ textProvider: 'claude', auditProvider: 'gemini' }, 'write'), 'anthropic');
  assert.equal(resolveRoleProvider({ textProvider: 'claude', auditProvider: 'gemini' }, 'audit'), 'gemini');
  assert.equal(modelForProvider('gemini', { geminiModel: 'gemini-2.5-pro' }), 'gemini-2.5-pro');
  assert.equal(checkExternalTextProvider('gemini', {}).ready, false);
  assert.equal(checkExternalTextProvider('gemini', { GEMINI_API_KEY: 'test-key' }).ready, true);
  assert.equal(checkExternalTextProvider('ollama', {}).ready, true);

  const previous = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'fixture-key';
  try {
    const out = await runExternalText({
      provider: 'gemini',
      prompt: 'Draft a line.',
      settings: { geminiModel: 'gemini-2.5-pro' },
      caller: async (provider, prompt, _sys, opts) => `${provider}:${opts.geminiModel}:${prompt}`,
    });
    assert.equal(out.text, 'gemini:gemini-2.5-pro:Draft a line.');
  } finally {
    if (previous === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previous;
  }

  const page = { content: 'Plat 2018-7741 dates The Enclave subdivision. Ask for a written scope.' };
  const brand = { cta: '' };
  const plan = validatePlan({
    title: 'The Enclave',
    mode: 'still-motion',
    style: 'cinema',
    aspectRatio: '9:16',
    scenes: [{
      id: 'scene-1',
      narration: 'Plat 2018-7741 dates the subdivision.',
      visualPrompt: 'Suburban roofline in morning light.',
      sourceQuote: 'Plat 2018-7741 dates The Enclave subdivision.',
      mode: 'still-motion',
      durationSeconds: 7,
      cameraMove: 'push-in',
      sourceCitation: 'City of Allen Plat · 2018',
      headline: 'Start with the recorded plat',
    }],
  }, { page, brand, mode: 'still-motion' });
  assert.equal(plan.style, 'cinema');
  assert.equal(plan.aspectRatio, '9:16');
  assert.equal(plan.scenes[0].cameraMove, 'push-in');
  assert.equal(plan.scenes[0].sourceCitation, 'City of Allen Plat · 2018');
  assert.equal(plan.scenes[0].headline, 'Start with the recorded plat');
  assert.throws(() => validatePlan({
    title: 'Bad', mode: 'still-motion',
    scenes: [{ id: 's1', narration: 'x', visualPrompt: 'y', sourceQuote: 'Ask for a written scope.', mode: 'still-motion', durationSeconds: 5, cameraMove: 'barrel-roll' }],
  }, { page, brand, mode: 'still-motion' }), /cameraMove/);
});
