import { readFile, writeFile } from 'node:fs/promises';
import { liveSearch, normalizeDomain, reportVisibility } from './visibility.mjs';

const VARIANTS = ['plain', 'geotagged'];
const DEFAULT_MAX_SEARCHES = 30;

function list(value, name, required = false) {
  if (value === undefined && !required) return [];
  if (!Array.isArray(value)) throw new Error(`The plan needs a ${name} list.`);
  const items = [...new Set(value.map(item => (typeof item === 'string' ? item.trim().replace(/\s+/g, ' ') : '')).filter(Boolean))];
  if (required && !items.length) throw new Error(`The plan needs at least one entry in ${name}.`);
  return items;
}

export function readPlan(plan) {
  if (!plan || typeof plan !== 'object' || Array.isArray(plan)) throw new Error('The plan must be a JSON object.');
  const runs = plan.runs ?? 3;
  if (!Number.isInteger(runs) || runs < 1 || runs > 10) throw new Error('runs must be a whole number from 1 to 10.');
  const geotagTemplate = plan.geotagTemplate ?? '{question} in {city}';
  if (typeof geotagTemplate !== 'string' || !geotagTemplate.includes('{question}') || !geotagTemplate.includes('{city}')) {
    throw new Error('geotagTemplate must contain {question} and {city}.');
  }
  const variants = list(plan.variants ?? VARIANTS, 'variants', true);
  const unknown = variants.filter(variant => !VARIANTS.includes(variant));
  if (unknown.length) throw new Error(`Unknown variants: ${unknown.join(', ')}. Use plain and/or geotagged.`);
  const maxSearches = plan.maxSearches ?? DEFAULT_MAX_SEARCHES;
  if (!Number.isInteger(maxSearches) || maxSearches < 1) throw new Error('maxSearches must be a positive whole number.');
  return {
    questions: list(plan.questions, 'questions', true), cities: list(plan.cities, 'cities', true),
    brands: list(plan.brands, 'brands'), domains: [...new Set(list(plan.domains, 'domains').map(normalizeDomain))],
    runs, variants, geotagTemplate, maxSearches,
  };
}

/** Every search the plan implies, in a stable order. Both variants search from the city's location. */
export function expandPlan(plan) {
  const jobs = [];
  for (const question of plan.questions) {
    for (const city of plan.cities) {
      for (const variant of plan.variants) {
        const query = variant === 'plain' ? question
          : plan.geotagTemplate.replace(/\{(question|city)\}/g, (_, field) => (field === 'question' ? question : city));
        for (let run = 1; run <= plan.runs; run += 1) jobs.push({ question, city, variant, query, run });
      }
    }
  }
  return jobs;
}

/** Runs searches one at a time. A failed search is recorded as failed, never as a missing overview. */
export async function captureBatch(plan, { search, save } = {}) {
  const captures = [];
  for (const job of expandPlan(plan)) {
    const capturedAt = new Date().toISOString();
    try {
      captures.push({ ...job, capturedAt, raw: await search(job.query, job.city) });
    } catch (error) {
      captures.push({ ...job, capturedAt, error: error.message });
    }
    if (save) await save({ plan, captures });
  }
  return captures;
}

const tally = (counts, keys) => keys.forEach(key => counts.set(key, (counts.get(key) || 0) + 1));
const ranked = counts => [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));

function group(capture, plan) {
  return {
    question: capture.question, city: capture.city, variant: capture.variant, query: capture.query,
    runs: 0, failed: 0, errors: new Set(), providers: new Set(), overviewShown: 0,
    named: new Map(plan.brands.map(brand => [brand, 0])), cited: new Map(plan.domains.map(domain => [domain, 0])),
    organicRuns: 0, organic: new Map(plan.domains.map(domain => [domain, { ranked: 0, bestPosition: null }])),
    citationUrls: new Map(), relatedQuestions: new Map(),
  };
}

/**
 * Counts each query's runs. Named, cited and organic are separate measures with their own
 * denominators; nothing is combined into a score.
 */
export function summarizeBatch(plan, captures) {
  const groups = new Map();
  const asked = new Map();
  const times = [];
  for (const capture of captures) {
    const key = JSON.stringify([capture.question, capture.city, capture.variant, capture.query]);
    if (!groups.has(key)) groups.set(key, group(capture, plan));
    const entry = groups.get(key);
    if (capture.capturedAt) times.push(capture.capturedAt);
    let report;
    try {
      if (capture.error) throw new Error(capture.error);
      report = reportVisibility(capture.raw, { keyword: capture.query, city: capture.city, brands: plan.brands, domains: plan.domains });
    } catch (error) {
      entry.failed += 1;
      entry.errors.add(error.message);
      continue;
    }
    entry.runs += 1;
    entry.providers.add(report.provider);
    if (report.overviewReported) entry.overviewShown += 1;
    tally(entry.named, report.matchedBrands);
    tally(entry.cited, report.citedDomains);
    tally(entry.citationUrls, report.citationUrls);
    tally(entry.relatedQuestions, report.relatedQuestions);
    tally(asked, report.relatedQuestions);
    if (report.organicPositions) {
      entry.organicRuns += 1;
      for (const [domain, position] of Object.entries(report.organicPositions)) {
        if (position === null) continue;
        const seen = entry.organic.get(domain);
        seen.ranked += 1;
        seen.bestPosition = seen.bestPosition === null ? position : Math.min(seen.bestPosition, position);
      }
    }
  }

  const results = [...groups.values()].map(entry => ({
    question: entry.question, city: entry.city, variant: entry.variant, query: entry.query,
    runs: entry.runs, failed: entry.failed, ...(entry.errors.size ? { errors: [...entry.errors] } : {}),
    providers: [...entry.providers],
    overviewShown: entry.overviewShown,
    named: Object.fromEntries(entry.named),
    cited: Object.fromEntries(entry.cited),
    // Null means the provider returned no organic results to check, not that the site was absent.
    organic: entry.organicRuns ? Object.fromEntries([...entry.organic].map(([domain, seen]) => [domain, { ...seen, of: entry.organicRuns }])) : null,
    citationUrls: ranked(entry.citationUrls).map(([url, runs]) => ({ url, runs })),
    relatedQuestions: ranked(entry.relatedQuestions).map(([question, runs]) => ({ question, runs })),
  }));
  const failed = results.reduce((sum, row) => sum + row.failed, 0);
  times.sort();
  return {
    kind: 'ai-visibility-batch',
    measures: 'Each count is the number of successful runs out of runs. named = brand appears in the overview text; cited = the overview links to the domain; organic = the domain appears in organic results (out of runs that returned organic results).',
    brands: plan.brands, domains: plan.domains,
    searches: { recorded: captures.length, succeeded: captures.length - failed, failed },
    capturedFrom: times[0] || null, capturedTo: times.at(-1) || null,
    results,
    // Questions searchers also asked, across every run: candidates for a brief's customerQuestions.
    relatedQuestions: ranked(asked).map(([question, runs]) => ({ question, runs })),
  };
}

async function readJson(file) {
  return JSON.parse((await readFile(file, 'utf8')).replace(/^\uFEFF/, ''));
}

const print = value => console.log(JSON.stringify(value, null, 2));
// Provider responses are saved as returned; drop any echoed credential before writing them.
export const withoutKeys = (key, value) => (key === 'api_key' ? undefined : value);

export async function batchMain(values) {
  const saved = values.from ? await readJson(values.from) : null;
  if (saved && !Array.isArray(saved.captures)) throw new Error(`${values.from} contains no saved captures.`);
  const plan = readPlan(values.plan ? await readJson(values.plan) : saved?.plan);
  if (saved) return print(summarizeBatch(plan, saved.captures));

  const jobs = expandPlan(plan);
  const limit = values['max-searches'] === undefined ? plan.maxSearches : Number(values['max-searches']);
  if (!Number.isInteger(limit) || limit < 1) throw new Error('--max-searches must be a positive whole number.');
  if (values['dry-run']) {
    return print({
      kind: 'ai-visibility-batch-plan', searches: jobs.length, maxSearches: limit, withinLimit: jobs.length <= limit,
      note: 'A deferred overview makes one more provider request for that search.',
      queries: jobs.filter(job => job.run === 1).map(({ question, city, variant, query }) => ({ question, city, variant, query })),
    });
  }
  if (jobs.length > limit) {
    throw new Error(`This plan needs ${jobs.length} searches, above the limit of ${limit}. Check provider quota, then raise it with --max-searches.`);
  }
  if (!values.save) throw new Error('Live batches need --save so the provider responses can be reported again without searching.');
  if (!process.env.SERPAPI_KEY) throw new Error('Set SERPAPI_KEY for live searches, or rebuild a report from saved captures with --from.');
  const captures = await captureBatch(plan, {
    search: (query, city) => liveSearch(query, city, fetch, { fresh: true }),
    save: data => writeFile(values.save, JSON.stringify(data, withoutKeys, 2)),
  });
  print(summarizeBatch(plan, captures));
}
