import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { buildDossier, captureSource, contentSha, grepSource, nameVariants, parseHoaRows, proofPng, setFetch, weblinkRef } from '../lib/local-sources.mjs';

after(() => setFetch(null));

function minimalPdf(lines, { id = '', date = '' } = {}) {
  const content = lines.map((t, i) => `BT /F1 14 Tf 40 ${740 - i * 22} Td (${t}) Tj ET`).join('\n');
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  let out = '%PDF-1.4\n';
  const off = [];
  objs.forEach((o, i) => { off.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const x = out.length;
  const info = date ? ` /Info << /CreationDate(D:${date}) /ModDate(D:${date}) >>` : '';
  const ids = id ? ` /ID [<${id}><${id}>]` : '';
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${off.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R${info}${ids} >>\nstartxref\n${x}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

const filler = 'Ordinance 3546-01-18 establishes PD-133 for The Enclave with masonry facades and composite roofing at a 12/12 pitch. '.repeat(3);
const PDF = minimalPdf([filler.slice(0, 90), filler.slice(90, 180), filler.slice(180, 270)]);
const ORD = 'https://records.example.gov/ord-3546.pdf';

function response(body, type, status = 200) {
  const bytes = Buffer.isBuffer(body) ? body : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
  return new Response(bytes, { status, headers: { 'content-type': type } });
}

test('captureSource hashes the bytes and extracts PDF page text; grep finds it by page', async () => {
  setFetch(async () => response(PDF, 'application/pdf'));
  const rec = await captureSource(ORD, { ocr: false });
  assert.equal(rec.kind, 'pdf');
  assert.equal(rec.pageCount, 1);
  assert.match(rec.sha256, /^[a-f0-9]{64}$/);
  assert.match(rec.pages[0], /PD-133/);
  assert.equal(grepSource(rec, '12/12 pitch')[0].page, 1);
  assert.deepEqual(grepSource(rec, 'tile roofing'), []);
});

test('MUST FIRE: proofPng refuses a source whose bytes changed; MUST STAY SILENT: matching bytes render a small PNG', async () => {
  setFetch(async () => response(PDF, 'application/pdf'));
  const rec = await captureSource(ORD, { ocr: false });
  const p = await proofPng(rec, 1, { clip: [0, 0, 1, 0.3] });
  assert.equal(p.png.subarray(1, 4).toString('latin1'), 'PNG');
  assert.ok(p.bytes <= 300 * 1024);
  setFetch(async () => response(minimalPdf(['different document']), 'application/pdf'));
  await assert.rejects(proofPng(rec, 1), /source changed since capture/);
});

test('contentSha matches regenerated exports (new dates and /ID) but not different content', () => {
  const lines = ['Ordinance 3546'];
  const a = minimalPdf(lines, { id: 'aa'.repeat(16), date: '20261109204307' });
  const b = minimalPdf(lines, { id: 'bb'.repeat(16), date: '20261110081500' });
  assert.notEqual(a.toString('hex'), b.toString('hex'));
  assert.equal(contentSha(a), contentSha(b));
  assert.notEqual(contentSha(a), contentSha(minimalPdf(['Ordinance 3547'], { id: 'aa'.repeat(16), date: '20261109204307' })));
});

test('proofPng accepts a regenerated export of the same document', async () => {
  setFetch(async () => response(minimalPdf([filler.slice(0, 90)], { id: 'aa'.repeat(16), date: '20261109204307' }), 'application/pdf'));
  const rec = await captureSource(ORD, { ocr: false });
  setFetch(async () => response(minimalPdf([filler.slice(0, 90)], { id: 'cc'.repeat(16), date: '20261110101010' }), 'application/pdf'));
  assert.ok((await proofPng(rec, 1)).bytes > 0);
});

test('weblinkRef cleans viewer links and ignores other URLs', () => {
  assert.deepEqual(weblinkRef('https://publicrecords.cityofallen.org/WebLink/DocView.aspx?id=12872&dbid=0&repo=Allen&searchid=f971&cr=1'), {
    base: 'https://publicrecords.cityofallen.org/WebLink/', id: 12872, repo: 'Allen',
    url: 'https://publicrecords.cityofallen.org/WebLink/DocView.aspx?id=12872&dbid=0&repo=Allen' });
  assert.equal(weblinkRef('https://publicrecords.cityofallen.org/WebLink/Browse.aspx?id=1&repo=Allen'), null);
  assert.equal(weblinkRef(ORD), null);
});

test('nameVariants strips trailing phase and section tokens, most specific first', () => {
  assert.deepEqual(nameVariants('Hillcrest Estates Phase 6', ['Hillcrest Estates Sec II']),
    ['HILLCREST ESTATES PHASE 6', 'HILLCREST ESTATES PHASE', 'HILLCREST ESTATES', 'HILLCREST ESTATES SEC II', 'HILLCREST ESTATES SEC']);
});

test('parseHoaRows reads registry rows and absolute certificate links', () => {
  const html = '<table><tr class="search-result-row"><td>Enclave at Allen <!-- x --> Community Association</td><td>Collin</td><td>Allen</td><td>75013</td><td>HOA</td>'
    + '<td><a href="/sites/default/files/certificates/1/a.pdf">cert</a></td></tr></table>';
  assert.deepEqual(parseHoaRows(html), [{ name: 'Enclave at Allen Community Association', county: 'Collin', city: 'Allen', zip: '75013', type: 'HOA',
    urls: ['https://www.hoa.texas.gov/sites/default/files/certificates/1/a.pdf'] }]);
});

test('buildDossier: outline overlays at each buffer, follows GIS document links, filters HOA rows to the city', async () => {
  const LAYER = 'https://gis.example.gov/Neighborhoods/FeatureServer/0';
  const CREEK = 'https://gis.example.gov/Creek/MapServer/0';
  const ZONE = 'https://gis.example.gov/Zoning/MapServer/9';
  const seen = [];
  setFetch(async (url, init = {}) => {
    const body = init.body ? Object.fromEntries(new URLSearchParams(String(init.body))) : {};
    seen.push({ url: String(url), body });
    if (String(url).startsWith(LAYER)) {
      if (!/THE ENCLAVE/.test(body.where)) return response({ features: [] }, 'application/json');
      return response({ features: [{ attributes: { Subdivisio: 'THE ENCLAVE', Associatio: 'Enclave at Allen' }, geometry: { rings: [[[0, 0], [1, 0], [1, 1], [0, 0]]] } }] }, 'application/json');
    }
    if (String(url).startsWith(CREEK)) return response({ features: body.distance === '500' ? [{ attributes: { NAME: 'Rowlett Creek' } }] : [] }, 'application/json');
    if (String(url).startsWith(ZONE)) return response({ features: [{ attributes: { Zoning: 'PD-133', OrdURL: ORD } }] }, 'application/json');
    if (String(url).includes('hoa.texas.gov/management')) {
      return response('<tr class="search-result-row"><td>Enclave at Allen CA</td><td>Collin</td><td>Allen</td><td>75013</td><td>HOA</td></tr>'
        + '<tr class="search-result-row"><td>Enclave Plano</td><td>Collin</td><td>Plano</td><td>75024</td><td>HOA</td><td><a href="/certificates/plano.pdf">c</a></td></tr>', 'text/html');
    }
    if (String(url) === ORD) return response(PDF, 'application/pdf');
    return response('missing', 'text/plain', 404);
  });
  const config = { cities: { allen: { name: 'Allen', texasHoa: { city: 'Allen' }, gis: {
    locate: { mode: 'polygon', layer: LAYER, field: 'Subdivisio', termFields: ['Associatio'] },
    overlays: [{ key: 'creeks', layer: CREEK, buffers: [0, 150, 500] }, { key: 'zoning', layer: ZONE, buffers: [0], follow: ['OrdURL'] }] } } } };
  const pack = await buildDossier({ name: 'The Enclave', city: 'allen', config, ocr: false });

  const gis = pack.sources.find((s) => s.kind === 'arcgis');
  assert.equal(gis.locatedCount, 1);
  assert.deepEqual(gis.overlays.creeks[0], []);
  assert.deepEqual(gis.overlays.creeks[500], [{ NAME: 'Rowlett Creek' }]);
  assert.match(gis.pages[0], /creeks within 500 ft: \[\{"NAME":"Rowlett Creek"\}\]/);
  const creekCalls = seen.filter((s) => s.url.startsWith(CREEK));
  assert.deepEqual(creekCalls.map((c) => c.body.distance ?? '0'), ['0', '150', '500']);
  assert.ok(creekCalls.every((c) => c.body.geometryType === 'esriGeometryPolygon'));

  const ord = pack.sources.find((s) => s.url === ORD);
  assert.equal(ord?.via, 'gis link');
  const registry = pack.sources.filter((s) => s.kind === 'registry');
  assert.deepEqual(registry.map((r) => r.label).sort(), ['Texas HOA management certificate search: Enclave at Allen', 'Texas HOA management certificate search: The Enclave']);
  assert.ok(registry.every((r) => r.rows.every((row) => row.city === 'Allen')), 'Plano rows are dropped');
  assert.ok(!seen.some((s) => s.url.includes('plano.pdf')), 'other-city certificates are not fetched');
  assert.deepEqual(pack.gaps, []);
});
