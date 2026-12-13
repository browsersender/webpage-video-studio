import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { captureBatch, expandPlan, readPlan, summarizeBatch, withoutKeys } from '../lib/visibility-batch.mjs';
import { liveSearch, reportVisibility } from '../lib/visibility.mjs';

const plan = readPlan({
  questions: ['roof leak repair', 'roof leak repair'], cities: ['Dallas, TX'], runs: 2,
  brands: ['Wildlife Roofing'], domains: ['https://www.wildliferoofing.com/'],
});

function serp(query, { overview = '', references = [], organic = [], questions = [] } = {}) {
  return {
    search_parameters: { engine: 'google', q: query, location_requested: 'Dallas, TX' },
    search_metadata: { status: 'Success' },
    ...(overview ? { ai_overview: { text_blocks: [{ snippet: overview }], references } } : {}),
    organic_results: organic, related_questions: questions.map(question => ({ question })),
  };
}

test('plans dedupe inputs, validate limits and expand plain and geotagged queries', () => {
  assert.deepEqual(plan.questions, ['roof leak repair']);
  assert.deepEqual(plan.domains, ['wildliferoofing.com']);
  const jobs = expandPlan(plan);
  assert.equal(jobs.length, 4);
  assert.deepEqual([...new Set(jobs.map(job => job.query))], ['roof leak repair', 'roof leak repair in Dallas, TX']);
  assert.ok(jobs.every(job => job.city === 'Dallas, TX'));
  assert.throws(() => readPlan({ questions: [], cities: ['Dallas, TX'] }), /questions/);
  assert.throws(() => readPlan({ questions: ['q'], cities: ['Dallas'], runs: 11 }), /runs/);
  assert.throws(() => readPlan({ questions: ['q'], cities: ['Dallas'], variants: ['zip'] }), /Unknown variants/);
  assert.throws(() => readPlan({ questions: ['q'], cities: ['Dallas'], geotagTemplate: '{question} near me' }), /geotagTemplate/);
});

test('named, cited and organic are counted separately, and failures are not absences', () => {
  const plain = 'roof leak repair';
  const geo = 'roof leak repair in Dallas, TX';
  const summary = summarizeBatch(plan, [
    { question: plain, city: 'Dallas, TX', variant: 'plain', query: plain, run: 1, capturedAt: '2026-12-09T10:00:00Z',
      raw: serp(plain, { overview: 'Wildlife Roofing repairs leaks.', organic: [{ position: 1, link: 'https://other.com/' }, { position: 4, link: 'https://wildliferoofing.com/leaks' }], questions: ['Is a roof leak an emergency?'] }) },
    { question: plain, city: 'Dallas, TX', variant: 'plain', query: plain, run: 2, capturedAt: '2026-12-09T10:01:00Z',
      raw: serp(plain, { overview: 'Call a roofer.', references: [{ link: 'https://blog.wildliferoofing.com/leak' }], organic: [{ position: 2, link: 'https://www.wildliferoofing.com/' }], questions: ['Is a roof leak an emergency?'] }) },
    { question: plain, city: 'Dallas, TX', variant: 'geotagged', query: geo, run: 1, capturedAt: '2026-12-09T10:02:00Z', raw: serp(geo) },
    { question: plain, city: 'Dallas, TX', variant: 'geotagged', query: geo, run: 2, capturedAt: '2026-12-09T10:03:00Z', error: 'SerpApi returned HTTP 429' },
  ]);
  const [first, second] = summary.results;
  assert.equal(first.runs, 2);
  assert.equal(first.overviewShown, 2);
  assert.deepEqual(first.named, { 'Wildlife Roofing': 1 });
  assert.deepEqual(first.cited, { 'wildliferoofing.com': 1 });
  assert.deepEqual(first.organic, { 'wildliferoofing.com': { ranked: 2, bestPosition: 2, of: 2 } });
  assert.deepEqual(first.citationUrls, [{ url: 'https://blog.wildliferoofing.com/leak', runs: 1 }]);
  assert.equal(second.runs, 1);
  assert.equal(second.failed, 1);
  assert.equal(second.overviewShown, 0);
  assert.deepEqual(second.errors, ['SerpApi returned HTTP 429']);
  assert.deepEqual(summary.searches, { recorded: 4, succeeded: 3, failed: 1 });
  assert.deepEqual(summary.relatedQuestions, [{ question: 'Is a roof leak an emergency?', runs: 2 }]);
  assert.equal(summary.capturedFrom, '2026-12-09T10:00:00Z');
  assert.ok(!('score' in first));
});

test('checker captures leave organic rank unknown and match domains by host only', () => {
  const report = reportVisibility({
    keyword: 'roof repair', has_overview: true, overview_snippet: 'Roofers nearby.',
    sources: [{ link: 'https://notwildliferoofing.com/' }, { link: 'https://wildliferoofing.com.evil.net/' }],
  }, { keyword: 'roof repair', city: 'Dallas, TX', domains: ['wildliferoofing.com'] });
  assert.equal(report.organicPositions, null);
  assert.deepEqual(report.citedDomains, []);
  const summary = summarizeBatch(plan, [{
    question: 'roof repair', city: 'Dallas, TX', variant: 'plain', query: 'roof repair', run: 1,
    raw: { keyword: 'roof repair', has_overview: false },
  }]);
  assert.equal(summary.results[0].organic, null);
});

test('captures are saved after every search and failed searches keep going', async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'uw-batch-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'captures.json');
  let calls = 0;
  const saves = [];
  const captures = await captureBatch(plan, {
    search: async query => {
      calls += 1;
      if (calls === 2) throw new Error('timeout');
      return { ...serp(query), search_parameters: { ...serp(query).search_parameters, api_key: 'secret' } };
    },
    save: async data => {
      saves.push(data.captures.length);
      await writeFile(file, JSON.stringify(data, withoutKeys));
    },
  });
  assert.equal(captures.length, 4);
  assert.equal(captures[1].error, 'timeout');
  assert.deepEqual(saves, [1, 2, 3, 4]);
  assert.ok(!(await readFile(file, 'utf8')).includes('secret'));
});

test('fresh live searches bypass the provider cache', async t => {
  const saved = process.env.SERPAPI_KEY;
  t.after(() => {
    if (saved === undefined) delete process.env.SERPAPI_KEY;
    else process.env.SERPAPI_KEY = saved;
  });
  process.env.SERPAPI_KEY = 'test-only';
  const seen = [];
  const request = async url => {
    seen.push(url.searchParams.get('no_cache'));
    return { ok: true, json: async () => serp('roof repair') };
  };
  await liveSearch('roof repair', 'Dallas, TX', request, { fresh: true });
  await liveSearch('roof repair', 'Dallas, TX', request);
  assert.deepEqual(seen, ['true', null]);
});
