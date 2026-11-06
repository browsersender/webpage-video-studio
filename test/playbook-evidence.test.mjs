import assert from 'node:assert/strict';
import test from 'node:test';

import {
  SEO_CORE_RULES,
  SEO_TYPE_RULES,
  scoreSeoQuality,
} from '../lib/seo-playbook.mjs';

test('MUST FIRE: evidence-looking tokens are counted but do not earn editorial-quality points', () => {
  const plain = scoreSeoQuality(`# Roof Repair

Roof repair depends on careful inspection and the material condition. Local crews document damage, recommend sensible options, and explain trade-offs before work begins. Costs vary by roof size and scope, so supplied project evidence should guide the final estimate.`, {
    keywords: 'roof repair',
    targetWords: 45,
    type: 'article',
  });
  const evidenceLooking = scoreSeoQuality(`# Roof Repair

Roof repair depends on Acme inspection and the 2024 material condition. Texas crews report damage, recommend 37 options, and explain trade-offs before work begins. According to Atlas, costs vary by roof size and 55 scope, so supplied project evidence should guide the final estimate.`, {
    keywords: 'roof repair',
    targetWords: 45,
    type: 'article',
  });

  assert.ok(evidenceLooking.numericFacts >= 3, 'observable number count remains available');
  assert.ok(evidenceLooking.inlineSources >= 1, 'observable attribution-phrase count remains available');
  assert.ok(evidenceLooking.properNounDensity > plain.properNounDensity, 'observable proper-noun proxy remains available');
  assert.equal(evidenceLooking.score, plain.score, 'unverified evidence proxies must not increase the score');
  assert.match(evidenceLooking.scoringBasis, /editorial heuristic/i);
  assert.match(evidenceLooking.scoringBasis, /does not predict rankings, citations, or factual accuracy/i);
});

test('MUST STAY SILENT: natural contrast, pronouns, and punctuation are observed without mechanical penalties', () => {
  const natural = scoreSeoQuality(`# Roof Timing

However, roof repair can wait until the supplied inspection confirms whether the leak is active — without guessing.

It can then be scheduled around weather, access, and the client's chosen repair format — with care — as needed.`, {
    keywords: 'roof repair',
    targetWords: 35,
    type: 'article',
  });
  const rewritten = scoreSeoQuality(`# Roof Timing

Generally, roof repair can wait until the supplied inspection confirms whether the leak is active, without guessing.

Work can then be scheduled around weather, access, and the client's chosen repair format, with care, as needed.`, {
    keywords: 'roof repair',
    targetWords: 35,
    type: 'article',
  });

  assert.equal(natural.contrastiveOpeners, 1);
  assert.equal(natural.pronounOpeners, 1);
  assert.equal(natural.emDashes, 3);
  assert.equal(natural.score, rewritten.score);
  assert.ok(!natural.problems.some(problem => /However|pronoun|em-dash|punctuation/i.test(problem)));
});

test('prompt rules require supplied evidence and treat length and FAQs as format or client choices', () => {
  const prompts = `${SEO_CORE_RULES}\n${Object.values(SEO_TYPE_RULES).join('\n')}`;

  assert.match(prompts, /only (?:facts and )?evidence supplied/i);
  assert.match(prompts, /hypothetical/i);
  assert.match(prompts, /format|client/i);
  assert.doesNotMatch(prompts, /Google(?:'s)? (?:passage scorer|answer-passage patent).*penaliz/i);
  assert.doesNotMatch(prompts, /write as someone who has actually done/i);
  assert.doesNotMatch(prompts, /real customer would know/i);
  assert.doesNotMatch(prompts, /\b40-60 words\b/i);
});
