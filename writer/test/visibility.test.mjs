import test from 'node:test';
import assert from 'node:assert/strict';
import { liveSearch, reportVisibility } from '../lib/visibility.mjs';

const search = { keyword: 'roof repair', city: 'Dallas, TX', brands: ['AC Roof', 'AC Roofing'] };
const result = {
  search_parameters: { engine: 'google', q: search.keyword, location_requested: search.city },
  search_metadata: { status: 'Success' },
};

test('a brand can appear without a citation and a partial name stays silent', () => {
  const report = reportVisibility({
    keyword: search.keyword, has_overview: true, overview_snippet: 'Call AC Roofing.', sources: [],
    questions: [{ question: 'Which roofing company?', url: 'https://example.com/question' }],
  }, search);
  assert.deepEqual(report.matchedBrands, ['AC Roofing']);
  assert.deepEqual(report.citationUrls, []);
  assert.equal(report.locationSource, 'operator');
});

test('absent and incomplete overviews stay distinct and unrelated organic links are excluded', () => {
  const report = reportVisibility({ ...result, organic_results: [{ link: 'https://example.com/' }] }, search);
  assert.equal(report.overviewReported, false);
  assert.deepEqual(report.citationUrls, []);
  assert.throws(() => reportVisibility({ ...result, ai_overview: { page_token: 'next' } }, search), /incomplete/);
  assert.throws(() => reportVisibility(result, { ...search, city: 'Plano' }), /location differs/);
});

test('deferred live provider responses retain only overview citations and match nested text', async t => {
  const saved = process.env.SERPAPI_KEY;
  t.after(() => {
    if (saved === undefined) delete process.env.SERPAPI_KEY;
    else process.env.SERPAPI_KEY = saved;
  });
  process.env.SERPAPI_KEY = 'test-only';
  const calls = [];
  const request = async url => {
    calls.push(url.searchParams.get('engine'));
    const body = calls.length === 1 ? { ...result, ai_overview: { page_token: 'next' } } : {
      ai_overview: { text_blocks: [{ list: [{ snippet: 'AC Roofing' }] }], references: [
        { link: 'https://example.com/roof' }, { link: 'https://example.com/roof' }, { link: 'javascript:void(0)' },
      ] },
    };
    return { ok: true, json: async () => body };
  };
  const report = reportVisibility(await liveSearch(search.keyword, search.city, request), search);
  assert.deepEqual(calls, ['google', 'google_ai_overview']);
  assert.deepEqual(report.citationUrls, ['https://example.com/roof']);
  assert.deepEqual(report.matchedBrands, ['AC Roofing']);
});
