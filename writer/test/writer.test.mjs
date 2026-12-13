import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Isolate saved results; the fake model below is a wiring check only, not output quality.
const temporary = mkdtempSync(path.join(os.tmpdir(), 'uw-test-'));
process.env.UW_DATA_DIR = temporary;
after(() => rmSync(temporary, { recursive: true, force: true }));

const { setLLM } = await import('../core/llm.mjs');
const { generate } = await import('../index.mjs');
const { SEO_CORE_RULES, scoreSeoQuality } = await import('../lib/seo-playbook.mjs');

test('article generation sends the SEO playbook rules to the model and saves the result', async () => {
  const prompts = [];
  setLLM(async (_provider, prompt) => {
    prompts.push(prompt);
    return '# Roof Repair in Dallas\n\nRoof repair in Dallas costs $350-1,200 for most leak fixes.\n\n## How long does roof repair take?\n\nA typical roof repair takes one day.';
  });
  const result = await generate({ type: 'article', topic: 'roof repair dallas', config: { keywords: 'roof repair dallas' }, model: 'fake' });
  assert.ok(prompts.length >= 1);
  assert.ok(prompts[0].includes('PEOPLE-FIRST'), 'core SEO rules must be in the prompt');
  assert.match(prompts[0], /the subject, the precise verb and its object/);
  assert.ok(result.content.includes('Roof repair in Dallas'));
  assert.equal(typeof result.score, 'number');
  assert.ok(result.trainingId);
  assert.ok(readdirSync(path.join(process.env.UW_DATA_DIR, 'universal-writer')).length >= 1);
  setLLM(null);
});

test('scorer penalizes banned filler phrases', () => {
  assert.ok(SEO_CORE_RULES.includes('BANNED'));
  const clean = scoreSeoQuality('Roof repair in Dallas costs $350 for a leak. A crew finishes in one day.', { keywords: 'roof repair' });
  const filler = scoreSeoQuality("In today's world, it's important to note that we delve into roof repair. Unlock the realm of roofs.", { keywords: 'roof repair' });
  assert.ok(filler.score < clean.score, `filler ${filler.score} should score below clean ${clean.score}`);
});

test('empty model output fails loudly', async () => {
  setLLM(async () => '');
  await assert.rejects(generate({ type: 'article', topic: 'x', model: 'fake' }), /no content/);
  setLLM(null);
});
