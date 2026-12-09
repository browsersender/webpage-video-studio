/**
 * Local evidence layer for researched neighborhood guides.
 * Entry shape matches the Wildlife Roofing place modules:
 *   { summary, facts: [{ text, label, url, page? }], services: { slug: { summary, steps: [], sources: [{ label, url }] } } }
 * A ledger maps each cited URL to { url, sha256, pages | date, proof }. Nothing here touches the network.
 */
import { createHash } from 'node:crypto';
import { PLAN_RELATIONSHIPS, REVIEW_RELATIONSHIPS } from './seo-playbook.mjs';

const ROOFING = ['roof-inspections', 'roof-repair', 'roof-replacement', 'storm-damage', 'gutter-services', 'siding-installation', 'general-roofing',
  'metal-roofing', 'tile-roofing', 'shingle-roofing', 'flat-roof-repair'];
// Matches the Wildlife Roofing service catalog; rodent-removal/wildlife-exclusion/attic-restoration cover rodent sites.
const WILDLIFE = ['raccoon-removal', 'squirrel-removal', 'flying-squirrel-removal', 'bat-removal', 'bird-removal', 'rat-removal', 'mouse-removal', 'rodent-removal',
  'opossum-removal', 'skunk-removal', 'snake-removal', 'armadillo-removal', 'beaver-removal', 'chipmunk-removal', 'coyote-removal', 'deer-control',
  'feral-hog-removal', 'fox-removal', 'gopher-removal', 'groundhog-removal', 'mole-removal', 'muskrat-removal', 'nutria-removal', 'prairie-dog-removal',
  'rabbit-removal', 'stray-cat-removal', 'stray-dog-removal', 'vole-removal', 'weasel-removal', 'dead-animal-removal', 'wildlife-removal',
  'wildlife-exclusion', 'attic-restoration'];

/** Business profiles. Combine with a comma ("roofing,wildlife"). services: valid slugs; gated: slugs that need habitat evidence. */
export const PROFILES = {
  roofing: { services: ROOFING, gated: [] },
  wildlife: { services: WILDLIFE, gated: WILDLIFE },
};

export function resolveProfile(spec = 'roofing,wildlife') {
  if (spec && typeof spec === 'object') return { services: spec.services || [], gated: spec.gated || [] };
  const parts = String(spec).split(',').map((s) => s.trim()).filter(Boolean);
  for (const p of parts) if (!PROFILES[p]) throw new Error(`unknown profile "${p}" (have ${Object.keys(PROFILES).join(', ')})`);
  return { services: parts.flatMap((p) => PROFILES[p].services), gated: parts.flatMap((p) => PROFILES[p].gated) };
}

// Claims a public record cannot support on a place page (from the neighborhood research brief).
// negatable: skipped in a negated clause ("rather than assumed to be pre-approved").
// attributable: skipped when the sentence attributes it to a cited document ("section 1.5.3 says the Association is responsible").
export const BANNED = [
  { id: 'own-work', why: 'claims jobs or results by the business', re: /\b(we|our (?:crews?|team|technicians?|company))\b[^.]{0,40}\b(?:have |has )?(repaired|replaced|installed|inspected|removed|serviced|completed|handled|worked)\b/i },
  { id: 'reviews', why: 'invents reviews or ratings', re: /\b(customer reviews?|testimonials?|five-star|5-star)\b/i },
  { id: 'credentials', why: 'asserts credentials the record does not show', negatable: true, attributable: true, re: /\b(licensed|insured|bonded|certified installer|accredited)\b/i },
  { id: 'roof-condition', why: 'asserts the condition of roofs', negatable: true, re: /\broofs?\b[^.]{0,60}\b(?:are|is|were)\b[^.]{0,30}\b(aging|old|failing|damaged|worn|deteriorat\w*|leaking|due for)\b/i },
  { id: 'wildlife-presence', why: 'asserts animals are present', negatable: true, re: /\b(raccoons?|squirrels?|rats?|mice|bats?|opossums?|skunks?|snakes?|rodents?|wildlife|pests?)\b[^.]{0,40}\b(?:are|is|have been|were)\b[^.]{0,20}\b(common|present|active|seen|spotted|reported|known|frequent|prevalent|abundant|a problem)\b/i },
  { id: 'hoa-duty', why: 'states a current HOA duty or decision', negatable: true, attributable: true, re: /\b(hoa|association|board)\b[^.]{0,40}\b(will (?:approve|deny|enforce|require)|currently (?:requires|enforces|manages|approves)|is responsible for)\b/i },
  { id: 'permission', why: 'grants address-specific permission', negatable: true, attributable: true, re: /\b(no permit (?:is )?(?:needed|required)|pre-?approved|already approved)\b/i },
  { id: 'contact-details', why: 'copies contact details; keep only a published business contact', severity: 'warn', re: /[\w.+-]+@[\w-]+\.[\w.]+|\(?\b\d{3}\)?[-. ]\d{3}[-. ]\d{4}\b/ },
];

const NEGATION = /\b(not|never|no|without|rather than|instead of|nor|cannot|can't|don't|do not|does not|isn't|aren't|neither)\b[^.;]{0,50}$/i;
const ATTRIBUTION = /\b(sections?|items?|pages?|sheets?|article|exhibit|appendix|declaration|covenants?|cc&?rs|bylaws|guidelines|policy|ordinance|plat|certificate|deed|says|say|states|provides|lists?|labels|marks|carries|shows|records?|according to)\b|\(§|\bsec\.\s*\d/i;
const sentenceAt = (text, i) => text.slice(Math.max(text.lastIndexOf('. ', i) + 1, 0), (text.indexOf('. ', i) + 1 || text.length + 1) - 1);
// Conditional or advisory phrasing: tells the reader what to check rather than asserting a result.
const CONDITIONAL = /\b(if|when|where|whether|may|might|could|can|check|confirm|ask|verify|before|depending|unless|should|plan|document|treat|compare|review|record|note|request|consult|from the (?:recorded|actual|ordinance|plat))\b/i;
const ASSERTED_NEED = /\b(needs? (?:a )?(?:new|replac\w*|repair\w*)|will need|must be (?:replaced|repaired)|requires? (?:replacement|repair))\b/i;
const HABITAT = /\b(creeks?|branch|greenbelts?|open space|parks?|ponds?|lakes?|retention|detention|drainage|easements?|flood ?plain|floodway|wooded|trees?|tree preservation|animals?|pets?|wildlife|trails?|channels?|wetlands?)\b/i;
const SHA = /^[a-f0-9]{64}$/;

export const entrySha = (record) => createHash('sha256').update(JSON.stringify(record)).digest('hex');
const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Visible text of an entry, in reading order. */
export function entryText(entry) {
  const out = [entry.summary, ...(entry.facts || []).map((f) => f.text)];
  for (const s of Object.values(entry.services || {})) out.push(s.summary, ...(s.steps || []));
  return out.filter(Boolean).map(clean);
}

/** Accept a claims ledger entry ({ sources: [...] }), an evidence pack, or a plain array of source records. */
export function ledgerIndex(...ledgers) {
  const map = new Map();
  for (const l of ledgers) {
    for (const s of (Array.isArray(l) ? l : l?.sources) || []) {
      if (!s?.url) continue;
      // Captured records keep page text in `pages`; ledgers keep cited pages there (numbers or "PDF pp. 2-3"). Index only citations.
      const { pages, ...rest } = s;
      const cited = (Array.isArray(pages) && pages.length && pages.every((p) => typeof p === 'number')) || (typeof pages === 'string' && pages.trim()) ? { pages } : {};
      map.set(s.url, { ...map.get(s.url), ...rest, ...cited });
    }
  }
  return map;
}

/** url -> captured page text, from an evidence pack, for the place-name check. */
export const packText = (pack) => new Map((pack?.sources || []).map((s) => [s.url, (s.pages || []).filter((p) => typeof p === 'string').join(' ')]));

/** Tokens that distinguish a place from its siblings: record numbers, ordinances, instruments, PD/lot counts. */
function marks(text) {
  return new Set((text.match(/\b(?:[A-Z]{1,4}-)?\d[\d,./-]{2,}\b|\bPD[- ]?\d+\b/gi) || []).map((t) => t.toUpperCase().replace(/[.,]$/, '')));
}

/**
 * Validate one entry. Returns findings [{ id, severity: 'error'|'warn', where, detail }]; errors block publication.
 * opts: { name, city, aliases, sources: Map (ledgerIndex), profile, siblings: [{ name, entry }], cities: [], sourceText: Map (packText) }
 */
export function checkEntry(entry, { name = '', city = '', aliases = [], sources = new Map(), profile = 'roofing,wildlife', siblings = [], cities = [], sourceText = null } = {}) {
  const prof = resolveProfile(profile);
  const findings = [];
  const add = (id, severity, where, detail) => findings.push({ id, severity, where, detail });
  if (!clean(entry?.summary)) add('no-summary', 'error', 'summary', 'a researched guide needs a place-specific summary');
  if (!entry?.facts?.length) add('no-facts', 'error', 'facts', 'a researched guide needs at least one cited fact');

  const cite = (url, where) => {
    if (!/^https?:\/\//i.test(url || '')) return add('bad-url', 'error', where, `not an http(s) source: ${url}`);
    const s = sources.get(url);
    if (!s) return add('unledgered-source', 'error', where, `no captured record for ${url}`);
    if (!SHA.test(s.sha256 || '')) add('unhashed-source', 'error', where, `no sha256 for ${url}`);
    if (!(s.pages?.length || s.date || s.pageCount)) add('unlocated-source', 'warn', where, `no pages or date recorded for ${url}`);
  };
  (entry?.facts || []).forEach((f, i) => {
    if (!clean(f.text)) add('empty-fact', 'error', `facts[${i}]`, 'empty fact text');
    cite(f.url, `facts[${i}]`);
  });
  const factText = (entry?.facts || []).map((f) => f.text).join(' ');
  for (const [slug, s] of Object.entries(entry?.services || {})) {
    const where = `services.${slug}`;
    if (prof.services.length && !prof.services.includes(slug)) add('unknown-service', 'error', where, `"${slug}" is not a service in this profile`);
    if (!clean(s.summary)) add('empty-service', 'error', where, 'service note needs a summary');
    else if (!CONDITIONAL.test(s.summary)) add(ASSERTED_NEED.test(s.summary) ? 'asserted-need' : 'unconditional', ASSERTED_NEED.test(s.summary) ? 'error' : 'warn', where,
      'phrase the service implication as a conditional or a check (if/when/ask/confirm...)');
    if (!s.sources?.length) add('uncited-service', 'error', where, 'service note cites no source');
    (s.sources || []).forEach((src, i) => cite(src.url, `${where}.sources[${i}]`));
    if (prof.gated.includes(slug) && !HABITAT.test(factText)) add('wildlife-unsupported', 'error', where, 'wildlife services need a cited creek, greenbelt, pond, drainage easement, open space or animal rule');
  }
  for (const text of entryText(entry || {})) {
    for (const b of BANNED) {
      const m = b.re.exec(text);
      if (!m || (b.negatable && NEGATION.test(text.slice(0, m.index)))) continue;
      if (b.attributable && ATTRIBUTION.test(sentenceAt(text, m.index))) continue;
      add(`banned:${b.id}`, b.severity || 'error', 'text', `${b.why}: "${m[0]}"`);
    }
  }

  // Wrong-place control: copied siblings, other place names, swapped cities, and no distinguishing mark.
  const all = entryText(entry || {}).join(' ');
  const own = normalizeName(name);
  const ownMarks = marks(all);
  const siblingMarks = new Set();
  const strip = (t) => clean(t).toLowerCase().replace(new RegExp(escapeRe(name.toLowerCase()), 'g'), '#');
  const myFacts = new Set((entry?.facts || []).map((f) => strip(f.text)));
  for (const sib of siblings) {
    if (!sib?.entry || normalizeName(sib.name) === own) continue;
    const sibText = entryText(sib.entry).join(' ');
    for (const m of marks(sibText)) siblingMarks.add(m);
    if (sib.name.length >= 5 && !own.includes(normalizeName(sib.name)) && new RegExp(`\\b${escapeRe(sib.name)}\\b`, 'i').test(all)) add('other-place-name', 'warn', 'text', `mentions sibling place "${sib.name}"; fine for a cited neighbor, wrong if it is a name swap`);
    const sibStrip = (t) => clean(t).toLowerCase().replace(new RegExp(escapeRe(sib.name.toLowerCase()), 'g'), '#');
    // Templated record facts ("the city lookup lists X under Y") are legitimate when each record names its place,
    // so this is a review flag; requirePlaceInSources is the hard check when source text is available.
    for (const f of sib.entry.facts || []) if (myFacts.has(sibStrip(f.text))) add('copied-fact', 'warn', 'facts', `same fact text as "${sib.name}"; confirm the cited record names this place`);
  }
  for (const c of cities) if (c && c.toLowerCase() !== city.toLowerCase() && new RegExp(`\\b${escapeRe(c)}\\b`, 'i').test(all)) add('other-city', 'warn', 'text', `mentions another city "${c}"; confirm it is not a city-name swap`);
  if (siblings.length && ![...ownMarks].some((m) => !siblingMarks.has(m))) add('not-distinct', 'warn', 'facts', 'no record number, ordinance or count distinguishes this place from its siblings');
  if (sourceText) {
    const names = [name, ...aliases].map(normalizeName).filter(Boolean);
    const cited = [...new Set((entry?.facts || []).map((f) => f.url))];
    const hit = cited.some((u) => { const t = normalizeName(sourceText.get(u) || ''); return names.some((n) => t.includes(n) || t.includes(n.replace(/^the /, ''))); });
    if (cited.length && !hit) add('place-not-in-sources', 'error', 'facts', `no cited source text names "${name}"${aliases.length ? ' or its aliases' : ''}; check for a wrong-place record`);
  }
  return findings;
}

const normalizeName = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// ---------- rendering with external source links ----------

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function sourceHref(url, page, rec) {
  const pdf = rec?.kind === 'pdf' || /\.pdf(?:$|\?)/i.test(url);
  const p = page || (Array.isArray(rec?.pages) && rec.pages.length === 1 ? rec.pages[0] : null);
  return pdf && p && !url.includes('#') && Number.isInteger(Number(p)) ? `${url}#page=${p}` : url;
}

/**
 * Render an entry as an HTML fragment. Every fact gets a numbered external citation; PDF citations deep-link to the page.
 * Returns { html, citations } where citations suit a JSON-LD `citation` array.
 */
export function renderLocalGuide(entry, { name = '', sources = new Map(), serviceLabels = {}, rel = 'noopener', target = '_blank', headingLevel = 2 } = {}) {
  const order = [];
  const num = (url, label) => {
    let i = order.findIndex((o) => o.url === url);
    if (i < 0) { order.push({ url, label: label || sources.get(url)?.label || url }); i = order.length - 1; }
    return i + 1;
  };
  const link = (url, page, text) => `<a href="${esc(sourceHref(url, page, sources.get(url)))}" rel="${esc(rel)}"${target ? ` target="${esc(target)}"` : ''}>${text}</a>`;
  const h = (lvl, text) => `<h${lvl}>${esc(text)}</h${lvl}>`;
  const parts = [`<section class="local-guide">`];
  if (name) parts.push(h(headingLevel, `Local records for ${name}`));
  parts.push(`<p>${esc(entry.summary)}</p>`, '<ul class="local-facts">');
  for (const f of entry.facts || []) {
    const n = num(f.url, f.label);
    parts.push(`<li>${esc(f.text)} <sup class="source-cite">${link(f.url, f.page, `[${n}]`)}</sup></li>`);
  }
  parts.push('</ul>');
  for (const [slug, s] of Object.entries(entry.services || {})) {
    const cites = (s.sources || []).map((src) => `<sup class="source-cite">${link(src.url, src.page, `[${num(src.url, src.label)}]`)}</sup>`).join('');
    parts.push(`<div class="local-service" data-service="${esc(slug)}">`, h(headingLevel + 1, serviceLabels[slug] || slug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())),
      `<p>${esc(s.summary)} ${cites}</p>`);
    if (s.steps?.length) parts.push(`<ol>${s.steps.map((st) => `<li>${esc(st)}</li>`).join('')}</ol>`);
    parts.push('</div>');
  }
  parts.push(h(headingLevel + 1, 'Sources'), '<ol class="local-sources">');
  for (const o of order) {
    const rec = sources.get(o.url);
    const where = typeof rec?.pages === 'string' ? ` (${rec.pages})` : rec?.pages?.length ? ` (page${rec.pages.length > 1 ? 's' : ''} ${rec.pages.join(', ')})` : rec?.date ? ` (retrieved ${rec.date})` : '';
    parts.push(`<li>${link(o.url, null, esc(o.label))}${esc(where)}</li>`);
  }
  parts.push('</ol>', '</section>');
  return { html: parts.join('\n'), citations: order.map((o) => ({ '@type': 'CreativeWork', url: o.url, name: o.label })) };
}

// ---------- drafting from an evidence pack ----------

export const DRAFT_SYSTEM = `You write place-specific service guidance for one neighborhood page using ONLY the supplied public records.
${PLAN_RELATIONSHIPS}
Before returning the copy, check each fact against its cited page. ${REVIEW_RELATIONSHIPS} A plat year dates the subdivision plat. A claim about the age of a roof needs its own evidence.
Rules: every fact must come from a supplied source and cite its exact URL and page; never invent roof condition, animal presence,
jobs or reviews by the business, credentials, current HOA duties, adopted proposals, or address-specific permission; phrase every
service implication as a conditional and give practical steps (what to ask, what to document, who authorizes, what the record does
NOT establish); attach wildlife services only where a source shows a creek, greenbelt, pond, drainage easement, open space or animal rule;
no generic citywide text, no padding, no contact details. Return JSON only.`;

/** Build the drafting prompt. Source page text is truncated per page and in total to stay inside a model context. */
export function draftPrompt(pack, { profile = 'roofing,wildlife', perPage = 1800, total = 60000 } = {}) {
  const prof = resolveProfile(profile);
  let budget = total;
  const blocks = [];
  for (const s of pack.sources) {
    const pages = (s.pages || []).map((t, i) => {
      const take = Math.max(0, Math.min(perPage, budget));
      budget -= take;
      return take && t ? `  [page ${i + 1}] ${t.slice(0, take)}` : '';
    }).filter(Boolean);
    if (pages.length) blocks.push(`SOURCE ${s.url}\n  label: ${s.label}\n  kind: ${s.kind}\n${pages.join('\n')}`);
  }
  const prompt = `Place: ${pack.name} (${pack.city})${pack.aliases?.length ? `, also called ${pack.aliases.join(', ')}` : ''}
Allowed service slugs: ${prof.services.join(', ')}
Known research gaps: ${pack.gaps?.length ? pack.gaps.join('; ') : 'none'}

${blocks.join('\n\n')}

Return exactly this JSON shape:
{"summary": "...", "facts": [{"text": "...", "url": "<source url>", "page": 1}],
 "services": {"<slug>": {"summary": "If ... ", "steps": ["..."], "sources": ["<source url>"]}},
 "proofs": [{"url": "<source url>", "pages": [1], "proof": "one line: what those pages say"}],
 "mustFire": "a correct-place behaviour this entry drives", "mustStaySilent": "a wrong-place or unsupported claim it must not make",
 "gaps": ["what the records do not establish"]}
If the sources support nothing place-specific, return {"summary": "", "facts": [], "services": {}, "gaps": ["why"]}.`;
  return { system: DRAFT_SYSTEM, prompt };
}

function extractJson(text) {
  const t = String(text);
  const start = t.indexOf('{');
  const end = t.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('model returned no JSON object');
  return JSON.parse(t.slice(start, end + 1));
}

/**
 * Turn a model draft into a site entry plus a claims-ledger entry built from the pack's captured hashes.
 * URLs the pack never captured are kept as-is so checkEntry reports them instead of silently dropping them.
 */
export function parseDraft(text, pack, { route } = {}) {
  const d = typeof text === 'string' ? extractJson(text) : text;
  const byUrl = new Map(pack.sources.map((s) => [s.url, s]));
  const label = (url) => byUrl.get(url)?.label || url;
  const entry = {
    summary: clean(d.summary),
    facts: (d.facts || []).map((f) => ({ text: clean(f.text), label: label(f.url), url: f.url, ...(f.page ? { page: Number(f.page) } : {}) })),
    services: Object.fromEntries(Object.entries(d.services || {}).map(([slug, s]) => [slug, {
      summary: clean(s.summary), steps: (s.steps || []).map(clean).filter(Boolean),
      sources: (s.sources || []).map((u) => (typeof u === 'string' ? { label: label(u), url: u } : { label: label(u.url), url: u.url })),
    }])),
  };
  const used = [...new Set([...entry.facts.map((f) => f.url), ...Object.values(entry.services).flatMap((s) => s.sources.map((x) => x.url))])];
  const proofs = new Map((d.proofs || []).map((p) => [p.url, p]));
  const pagesFor = (url) => [...new Set([...(proofs.get(url)?.pages || []), ...entry.facts.filter((f) => f.url === url && f.page).map((f) => f.page)])].map(Number).sort((a, b) => a - b);
  const ledger = {
    city: pack.city, name: pack.name, ...(route ? { route } : {}), entrySha256: entrySha(entry),
    sources: used.map((url) => {
      const s = byUrl.get(url);
      const pages = pagesFor(url);
      return { url, sha256: s?.sha256, ...(s?.kind === 'pdf' && pages.length ? { pages } : { date: s?.date || s?.fetchedAt?.slice(0, 10) }),
        proof: clean(proofs.get(url)?.proof), ...(s?.proofPng?.length ? { proofPng: s.proofPng } : {}) };
    }),
    mustFire: clean(d.mustFire), mustStaySilent: clean(d.mustStaySilent), gaps: [...(pack.gaps || []), ...(d.gaps || [])],
  };
  return { entry, ledger };
}

/** Draft with the Writer's model caller, validate, and give the model one pass to repair errors. */
export async function draftEntry(pack, { callLLM, model, profile = 'roofing,wildlife', siblings = [], cities = [], route } = {}) {
  const { system, prompt } = draftPrompt(pack, { profile });
  const opts = { temperature: 0.2, maxTokens: 6000 };
  let raw = await callLLM(model, prompt, system, opts);
  let out = parseDraft(raw, pack, { route });
  const sourceText = packText(pack);
  const check = () => checkEntry(out.entry, { name: pack.name, city: pack.city, aliases: pack.aliases || [], sources: ledgerIndex(pack, out.ledger), profile, siblings, cities, sourceText });
  let findings = check();
  const errors = findings.filter((f) => f.severity === 'error' && f.id !== 'no-facts' && f.id !== 'no-summary');
  if (errors.length && out.entry.facts.length) {
    raw = await callLLM(model, `${prompt}\n\nYour previous draft:\n${raw}\n\nFix these validator errors and return the full JSON again:\n${errors.map((e) => `- ${e.where}: ${e.detail}`).join('\n')}`, system, opts);
    out = parseDraft(raw, pack, { route });
    findings = check();
  }
  return { ...out, findings };
}
