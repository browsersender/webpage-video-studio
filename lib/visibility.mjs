import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';

const help = `AI Overview visibility
  visibility --keyword "roof repair" --city "Dallas, TX" [--brand "Name"]... [--capture report.json]

Print a JSON visibility report. Live US English desktop searches use SERPAPI_KEY.
Import a saved SerpApi Google Search response or White Label SEO Firm checker response with --capture.
Supply the location used for the capture. --brand checks names in the displayed overview text.`;

function blockText(blocks = []) {
  return blocks.flatMap(block => [
    block.title, block.snippet, ...blockText(block.list), ...blockText(block.text_blocks),
  ]).filter(text => typeof text === 'string' && text.trim());
}

function citationUrls(rows) {
  const urls = new Set();
  for (const row of rows || []) {
    const link = row?.link || row?.url;
    if (typeof link !== 'string') continue;
    try {
      const url = new URL(link);
      if (['http:', 'https:'].includes(url.protocol)) urls.add(url.href);
    } catch { /* A source without a usable URL cannot identify a cited page. */ }
  }
  return [...urls];
}

const fold = value => value.trim().replace(/\s+/g, ' ').toLowerCase();

export function reportVisibility(raw, { keyword, city, brands = [] }) {
  if (!raw || typeof raw !== 'object' || raw.error) throw new Error('The capture contains no successful search response.');
  const checker = typeof raw.has_overview === 'boolean';
  const params = raw.search_parameters || {};
  if (!checker && (params.engine !== 'google' || raw.search_metadata?.status !== 'Success')) {
    throw new Error('Expected a successful SerpApi Google Search or checker response.');
  }
  const query = checker ? raw.keyword : params.q;
  if (typeof query !== 'string' || fold(query) !== fold(keyword)) throw new Error('Capture keyword differs from --keyword.');
  const capturedCity = checker ? raw.city : params.location_requested || params.location;
  if (capturedCity && fold(capturedCity) !== fold(city)) throw new Error('Capture location differs from --city.');
  const overview = raw.ai_overview;
  if (!checker && (overview?.error || (overview?.page_token && !overview.text_blocks?.length && !overview.references?.length))) {
    throw new Error('The captured overview is incomplete. Resolve the provider response before reporting visibility.');
  }

  const present = checker ? raw.has_overview : Boolean(overview?.text_blocks?.length || overview?.references?.length);
  const excerpt = present ? (checker ? raw.overview_snippet || '' : blockText(overview.text_blocks).join('\n')) : '';
  const citations = present ? citationUrls(checker ? raw.sources : overview.references) : [];
  const text = fold(excerpt);
  const matches = [...new Set(brands)].filter(brand => {
    const escaped = fold(brand).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'u').test(text);
  });
  return {
    kind: 'ai-overview-visibility', provider: checker ? 'White Label SEO Firm' : 'SerpApi',
    keyword, city, locationSource: capturedCity ? 'provider' : 'operator',
    searchTime: raw.search_metadata?.processed_at || null,
    overviewReported: present, overviewText: excerpt, matchedBrands: matches, citationUrls: citations,
    citationScope: checker ? 'visible checker results' : 'returned overview references',
    relatedQuestions: [...new Set((checker ? raw.questions || [] : raw.related_questions || []).map(q => q.question).filter(Boolean))],
  };
}

async function search(params, request) {
  const url = new URL('https://serpapi.com/search.json');
  url.search = new URLSearchParams({ ...params, api_key: process.env.SERPAPI_KEY });
  const response = await request(url, { signal: AbortSignal.timeout(60000) });
  if (!response.ok) throw new Error(`SerpApi returned HTTP ${response.status}`);
  const result = await response.json();
  if (result.error) throw new Error('SerpApi could not complete this search.');
  return result;
}

export async function liveSearch(keyword, city, request = fetch) {
  if (!process.env.SERPAPI_KEY) throw new Error('Set SERPAPI_KEY for live searches or import a saved result with --capture.');
  const raw = await search({ engine: 'google', q: keyword, location: city, hl: 'en', gl: 'us', device: 'desktop' }, request);
  const overview = raw.ai_overview;
  if (overview?.page_token && !overview.text_blocks?.length && !overview.references?.length) {
    const detail = await search({ engine: 'google_ai_overview', page_token: overview.page_token }, request);
    if (!detail.ai_overview) throw new Error('SerpApi returned no detail for the overview.');
    raw.ai_overview = detail.ai_overview;
  }
  return raw;
}

export async function visibilityMain(argv) {
  const { values } = parseArgs({ args: argv, options: {
    keyword: { type: 'string' }, city: { type: 'string' }, brand: { type: 'string', multiple: true },
    capture: { type: 'string' }, help: { type: 'boolean', short: 'h' },
  } });
  if (values.help) return console.log(help);
  const keyword = values.keyword?.trim();
  const city = values.city?.trim();
  if (!keyword || !city) throw new Error('visibility requires --keyword and --city');
  const raw = values.capture ? JSON.parse((await readFile(values.capture, 'utf8')).replace(/^\uFEFF/, '')) : await liveSearch(keyword, city);
  const brands = (values.brand || []).map(b => b.trim()).filter(Boolean);
  console.log(JSON.stringify(reportVisibility(raw, { keyword, city, brands }), null, 2));
}
