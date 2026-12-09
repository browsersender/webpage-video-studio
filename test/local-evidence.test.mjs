import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkEntry, draftEntry, entrySha, ledgerIndex, packText, parseDraft, renderLocalGuide } from '../lib/local-evidence.mjs';

const ORD = 'https://records.example.gov/ord-3546.pdf';
const CERT = 'https://www.hoa.texas.gov/sites/default/files/certificates/1/enclave.pdf';
const GIS = 'https://gis.example.gov/arcgis/rest/services/Neighborhoods/FeatureServer/0';
const hash = (c) => c.repeat(64);
const ledger = { sources: [
  { url: ORD, sha256: hash('a'), pages: [2, 9], proof: 'Page 9: Plan 325 tile roofing at 8/12.' },
  { url: CERT, sha256: hash('b'), pages: [1], proof: 'Page 1: declaration recorded 2018.' },
  { url: GIS, sha256: hash('c'), date: '2026-11-07', proof: 'Retention pond within the outline.' },
] };

const enclave = () => ({
  summary: 'The Enclave is PD-133 under Ordinance 3546-01-18, with recorded elevation and roofing rules.',
  facts: [
    { text: 'Ordinance 3546-01-18 shows Plan 325 elevations with tile roofing at an 8/12 pitch.', label: 'Allen Ordinance 3546', url: ORD, page: 9 },
    { text: 'The management certificate lists declaration No. 20180730000945450.', label: 'HOA certificate', url: CERT },
    { text: 'A retention pond with a 15-ft access strip sits inside the neighborhood outline.', label: 'Allen GIS', url: GIS },
  ],
  services: {
    'tile-roofing': { summary: 'If a tile elevation needs repair, check whether the recorded plan sets the material before choosing a replacement.', steps: ['Ask the association which plan applies to the lot.'], sources: [{ label: 'Ordinance', url: ORD }] },
    'raccoon-removal': { summary: 'Where a home backs onto the pond strip, ask before adding exclusion work on shared fencing.', steps: ['Document entry points with photos.'], sources: [{ label: 'GIS', url: GIS }] },
  },
});

const ids = (findings) => findings.filter((f) => f.severity === 'error').map((f) => f.id).sort();
const warns = (findings) => findings.filter((f) => f.severity === 'warn').map((f) => f.id).sort();

test('MUST STAY SILENT: a cited, hashed, conditional entry passes', () => {
  const findings = checkEntry(enclave(), { name: 'The Enclave', city: 'allen', sources: ledgerIndex(ledger) });
  assert.deepEqual(findings, []);
});

test('MUST FIRE: unledgered sources, banned claims, unconditional notes and unsupported wildlife services', () => {
  const e = enclave();
  e.facts.push({ text: 'Our crew has repaired roofs here and raccoons are common in the alleys.', url: 'https://invented.example/x' });
  e.facts.splice(2, 1); // remove the pond fact so the raccoon note loses its habitat evidence
  e.services['roof-repair'] = { summary: 'The roof needs replacement and the HOA will approve any shingle. Call 972-555-0100.', steps: [], sources: [{ url: ORD }] };
  e.services['laser-tag'] = { summary: 'If wanted.', sources: [{ url: ORD }] };
  const findings = checkEntry(e, { name: 'The Enclave', city: 'allen', sources: ledgerIndex(ledger) });
  const got = ids(findings);
  for (const id of ['unledgered-source', 'banned:own-work', 'banned:wildlife-presence', 'banned:hoa-duty', 'asserted-need', 'wildlife-unsupported', 'unknown-service']) {
    assert.ok(got.includes(id), `expected ${id} in ${got}`);
  }
  assert.ok(warns(findings).includes('banned:contact-details'), 'contact details are flagged for review');
});

test('MUST STAY SILENT: negated cautions and advisory steps are not banned claims', () => {
  const e = enclave();
  e.services['metal-roofing'] = { summary: 'Metal appears only as an accent, so check the association rules rather than assuming it is pre-approved.', steps: [], sources: [{ url: ORD }] };
  e.services['roof-inspections'] = { summary: 'Document what is visible from the ground and treat the ordinance only as context for the house type.', steps: [], sources: [{ url: ORD }] };
  e.summary += ' The records do not show that raccoons are present.';
  e.facts.push({ text: 'Declaration section 4.2 says the Association is responsible for the pond strip.', url: CERT });
  assert.deepEqual(checkEntry(e, { name: 'The Enclave', city: 'allen', sources: ledgerIndex(ledger) }), []);
});

test('permission: MUST FIRE on a bare grant; MUST STAY SILENT on a cited preapproved list', () => {
  const e = enclave();
  e.facts.push({ text: 'Page 68 of the guidelines carries the Preapproved Roofing Selection List dated 2019.', url: ORD });
  assert.deepEqual(ids(checkEntry(e, { name: 'The Enclave', city: 'allen', sources: ledgerIndex(ledger) })), []);
  e.services['shingle-roofing'] = { summary: 'If you pick a dimensional shingle, it is pre-approved here.', steps: [], sources: [{ url: ORD }] };
  assert.deepEqual(ids(checkEntry(e, { name: 'The Enclave', city: 'allen', sources: ledgerIndex(ledger) })), ['banned:permission']);
});

test('wrong-place source: MUST FIRE when no cited text names the place; MUST STAY SILENT when one does', () => {
  const named = new Map([[ORD, 'PD-133 for The Enclave'], [CERT, 'certificate'], [GIS, 'Subdivisio THE ENCLAVE']]);
  assert.deepEqual(ids(checkEntry(enclave(), { name: 'The Enclave', city: 'allen', sources: ledgerIndex(ledger), sourceText: named })), []);
  const other = new Map([[ORD, 'PD-56 for Custer Hill'], [CERT, 'Custer Hill HOA'], [GIS, 'Subdivisio CUSTER HILL']]);
  assert.deepEqual(ids(checkEntry(enclave(), { name: 'The Enclave', city: 'allen', sources: ledgerIndex(ledger), sourceText: other })), ['place-not-in-sources']);
  assert.deepEqual(ids(checkEntry(enclave(), { name: 'The Enclave', city: 'allen', aliases: ['Custer Hill'], sources: ledgerIndex(ledger), sourceText: other })), []);
  assert.equal(packText({ sources: [{ url: ORD, pages: ['a', 'b'] }] }).get(ORD), 'a b');
});

test('wrong-place control: a name-swapped copy and a sibling name are errors; distinct siblings stay silent', () => {
  const sib = { name: 'Custer Hill', entry: { summary: 'Custer Hill is PD-56.', facts: [{ text: 'Ordinance 1281 sets Custer Hill lots at R-5.', url: ORD }], services: {} } };
  assert.deepEqual(ids(checkEntry(enclave(), { name: 'The Enclave', city: 'allen', sources: ledgerIndex(ledger), siblings: [sib] })), []);

  const swapped = enclave();
  swapped.facts.push({ text: 'Ordinance 1281 sets The Enclave lots at R-5.', url: ORD });
  swapped.summary += ' It borders Custer Hill.';
  const got = ids(checkEntry(swapped, { name: 'The Enclave', city: 'allen', sources: ledgerIndex(ledger), siblings: [sib] }));
  const w = warns(checkEntry(swapped, { name: 'The Enclave', city: 'allen', sources: ledgerIndex(ledger), siblings: [sib] }));
  assert.deepEqual(got, []);
  assert.ok(w.includes('copied-fact') && w.includes('other-place-name'), w.join(','));
});

test('render: numbered external citations, PDF page deep links, one sources list, escaped text', () => {
  const e = enclave();
  e.summary = 'Tom & Jerry <b>';
  const { html, citations } = renderLocalGuide(e, { name: 'The Enclave', sources: ledgerIndex(ledger) });
  assert.match(html, /<a href="https:\/\/records\.example\.gov\/ord-3546\.pdf#page=9" rel="noopener" target="_blank">\[1\]<\/a>/);
  assert.match(html, /certificates\/1\/enclave\.pdf#page=1"/, 'single cited page deep-links');
  assert.match(html, new RegExp(`href="${GIS}" rel`), 'non-PDF sources keep the plain URL');
  assert.match(html, /Tom &amp; Jerry &lt;b&gt;/);
  assert.equal(citations.length, 3);
  assert.equal((html.match(/class="local-sources"/g) || []).length, 1);
  assert.match(html, /\(pages 2, 9\)/);
});

const pack = { name: 'The Enclave', city: 'allen', gaps: ['gis: no alley rows'], sources: [
  { url: ORD, kind: 'pdf', sha256: hash('a'), label: 'Allen Ordinance 3546', pages: ['PD-133 for The Enclave', 'p2 text'] },
  { url: GIS, kind: 'arcgis', sha256: hash('c'), date: '2026-11-07', label: 'Allen GIS', pages: ['summary'] },
] };

test('parseDraft builds a ledger from captured hashes and keeps invented URLs visible to the validator', () => {
  const draft = { summary: 'The Enclave is PD-133.', facts: [{ text: 'Ordinance 3546 shows tile at 8/12.', url: ORD, page: 9 }, { text: 'Made up.', url: 'https://nowhere.example/a' }],
    services: { 'tile-roofing': { summary: 'If tile is cracked, check the plan first.', steps: ['Ask which plan applies.'], sources: [ORD] } },
    proofs: [{ url: ORD, pages: [2, 9], proof: 'tile elevations' }], mustFire: 'tile guidance', mustStaySilent: 'no roof condition', gaps: ['no lot map'] };
  const { entry, ledger: l } = parseDraft('Here you go:\n```json\n' + JSON.stringify(draft) + '\n```', pack, { route: '/allen/the-enclave/' });
  assert.equal(l.entrySha256, entrySha(entry));
  assert.deepEqual(l.sources.find((s) => s.url === ORD), { url: ORD, sha256: hash('a'), pages: [2, 9], proof: 'tile elevations' });
  assert.deepEqual(l.gaps, ['gis: no alley rows', 'no lot map']);
  assert.equal(entry.services['tile-roofing'].sources[0].label, 'Allen Ordinance 3546');
  const got = ids(checkEntry(entry, { name: 'The Enclave', city: 'allen', sources: ledgerIndex(pack, l) }));
  assert.ok(got.includes('unhashed-source'), got.join(','));
});

test('draftEntry repairs validator errors once and returns clean findings', async () => {
  const bad = { summary: 'The Enclave is PD-133.', facts: [{ text: 'Ordinance 3546 shows tile at 8/12.', url: ORD, page: 9 }],
    services: { 'tile-roofing': { summary: 'The tile needs replacement.', steps: [], sources: [ORD] } } };
  const good = { ...bad, services: { 'tile-roofing': { summary: 'If tile is cracked, check the plan first.', steps: ['Ask which plan applies.'], sources: [ORD] } } };
  const calls = [];
  const callLLM = async (model, prompt, system) => {
    assert.match(system, /the subject, the precise verb and its object/);
    assert.match(system, /age of a roof needs its own evidence/);
    calls.push(prompt);
    return JSON.stringify(calls.length === 1 ? bad : good);
  };
  const res = await draftEntry(pack, { callLLM, profile: 'roofing' });
  assert.equal(calls.length, 2);
  assert.match(calls[1], /conditional or a check/);
  assert.match(calls[0], /SOURCE https:\/\/records\.example\.gov\/ord-3546\.pdf/);
  assert.deepEqual(ids(res.findings), []);
});
