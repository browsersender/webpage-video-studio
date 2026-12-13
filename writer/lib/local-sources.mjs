/**
 * Local source capture for neighborhood pages: hashed fetches, PDF page text (Windows OCR fallback),
 * verified page proofs, ArcGIS outline/parcel overlays and the Texas HOA certificate registry.
 * Downloaded bytes are hashed and read in memory; nothing is retained except text and small proof PNGs.
 */
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const UA = 'Mozilla/5.0';
const MiB = 1024 * 1024;

export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
export const slugify = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 90);
const squash = (t) => String(t ?? '').replace(/\s+/g, ' ').trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let fetchImpl = (...args) => fetch(...args);
/** Replace the network layer (tests). Pass null to restore global fetch. */
export function setFetch(fn) { fetchImpl = fn || ((...args) => fetch(...args)); }

/** Minimal cookie jar for session-bound document exports. */
export const cookieJar = () => new Map();

export async function fetchBytes(url, { method = 'GET', body, headers = {}, maxBytes = 512 * MiB, retries = 2, jar } = {}) {
  let last;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const cookie = jar?.size ? { Cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') } : {};
      const res = await fetchImpl(url, { method, body, redirect: 'follow', headers: { 'User-Agent': UA, ...cookie, ...headers }, signal: AbortSignal.timeout(300000) });
      if (jar) for (const c of res.headers.getSetCookie?.() || []) { const kv = c.split(';')[0]; const i = kv.indexOf('='); if (i > 0) jar.set(kv.slice(0, i).trim(), kv.slice(i + 1)); }
      if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status} for ${url}`), { status: res.status });
      const chunks = [];
      let n = 0;
      for await (const chunk of res.body) {
        n += chunk.length;
        if (n > maxBytes) throw Object.assign(new Error(`source exceeds ${maxBytes} bytes: ${url}`), { status: 413 });
        chunks.push(chunk);
      }
      const bytes = Buffer.concat(chunks);
      return { url, finalUrl: res.url || url, status: res.status, contentType: res.headers.get('content-type') || '', bytes, sha256: sha256(bytes) };
    } catch (error) {
      last = error;
      if (error.status && error.status < 500) break;
      if (attempt < retries) await sleep(1500 * (attempt + 1));
    }
  }
  throw last;
}

// ---------- Laserfiche WebLink (city document repositories) ----------

/** Recognize a WebLink document viewer link and return its clean public URL. */
export function weblinkRef(url) {
  try {
    const u = new URL(url);
    const m = /^(.*\/WebLink\/)DocView\.aspx$/i.exec(u.pathname);
    const id = u.searchParams.get('id');
    const repo = u.searchParams.get('repo');
    if (!m || !/^\d+$/.test(id || '') || !repo) return null;
    const base = `${u.origin}${m[1]}`;
    return { base, id: Number(id), repo, url: `${base}DocView.aspx?id=${id}&dbid=${u.searchParams.get('dbid') || '0'}&repo=${encodeURIComponent(repo)}` };
  } catch { return null; }
}

/** Export a WebLink document as the city's generated PDF (session cookie, generate, poll, download). */
export async function weblinkExport(ref, { pageRange } = {}) {
  const jar = cookieJar();
  const json = { 'Content-Type': 'application/json; charset=utf-8' };
  await fetchBytes(ref.url, { jar });
  const info = JSON.parse((await fetchBytes(`${ref.base}DocumentService.aspx/GetBasicDocumentInfo`, { method: 'POST', jar, headers: json, body: JSON.stringify({ repoName: ref.repo, entryId: ref.id }) })).bytes.toString('utf8')).data;
  if (!info?.pageCount) throw new Error(`WebLink ${ref.id}: no document info (not public or not a document)`);
  const range = pageRange || `1-${info.pageCount}`;
  const key = (await fetchBytes(`${ref.base}GeneratePDF10.aspx?key=${ref.id}&PageRange=${range}&Watermark=&repo=${encodeURIComponent(ref.repo)}`, { method: 'POST', jar, headers: { 'Content-Type': 'application/json' }, body: '{}' })).bytes.toString('utf8').trim().split(/\s+/)[0];
  let state = '';
  for (let i = 0; i < 90; i++) {
    state = (await fetchBytes(`${ref.base}DocumentService.aspx/PDFTransition`, { method: 'POST', jar, headers: json, body: JSON.stringify({ Key: key }) })).bytes.toString('utf8');
    if (/"finished"\s*:\s*true/.test(state)) break;
    await sleep(2000);
  }
  if (!/"success"\s*:\s*true/.test(state)) throw new Error(`WebLink ${ref.id}: PDF export failed ${state.slice(0, 160)}`);
  const got = await fetchBytes(`${ref.base}PDF10/${key}/${ref.id}`, { jar });
  if (!isPdf(got.bytes)) throw new Error(`WebLink ${ref.id}: export did not return a PDF`);
  const metadata = Object.fromEntries((info.metadata?.fInfo || []).map((f) => [f.name, f.values]));
  return { ...got, url: ref.url, finalUrl: ref.url, contentType: 'application/pdf', weblink: { id: ref.id, repo: ref.repo, name: info.name, path: info.metadata?.path, pageCount: info.pageCount, pageRange: range, metadata } };
}

/**
 * Hash of a PDF with only per-export stamps blanked (XMP/Info dates and trailer /ID), so a regenerated
 * export of the same document matches. Raw `sha256` stays the hash of the exact bytes read.
 */
export function contentSha(bytes) {
  const blank = (m) => m.replace(/[^<>()\/\[\] ]/g, '0');
  const s = Buffer.from(bytes).toString('latin1')
    .replace(/<xmp:(?:CreateDate|ModifyDate|MetadataDate)>[^<]*<\/xmp:\w+>/g, blank)
    .replace(/\/(?:CreationDate|ModDate)\s*\([^)]*\)/g, blank)
    .replace(/\/ID\s*\[\s*<[0-9a-fA-F]*>\s*<[0-9a-fA-F]*>\s*\]/g, blank);
  return sha256(Buffer.from(s, 'latin1'));
}

/** Fetch the bytes behind a source URL, using the WebLink export where the URL is a viewer link. */
async function sourceBytes(url) {
  const ref = weblinkRef(url);
  return ref ? weblinkExport(ref) : fetchBytes(url);
}

// ---------- PDF ----------

async function openPdf(bytes) {
  let pdfjs;
  try { pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs'); } catch {
    throw new Error('PDF support needs the optional dependency pdfjs-dist (run npm ci at the Studio repository root)');
  }
  // Untrusted input: no eval, no embedded font loading. wasmUrl lets scanned (CCITT/JBIG2/JPX) pages decode.
  const wasmUrl = pathToFileURL(path.join(path.dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json')), 'wasm') + path.sep).href;
  return pdfjs.getDocument({ data: new Uint8Array(bytes), wasmUrl, isEvalSupported: false, disableFontFace: true, useSystemFonts: false, verbosity: 0 }).promise;
}

export const isPdf = (bytes, contentType = '') => /pdf/i.test(contentType) || bytes.subarray(0, 5).toString('latin1') === '%PDF-';
const closePdf = (doc) => doc.loadingTask.destroy();

/** Render one page (1-based) or a normalized clip [x0,y0,x1,y1] of it to PNG, longest side = width px. */
async function renderPage(doc, n, { width = 2000, clip = [0, 0, 1, 1] } = {}) {
  const page = await doc.getPage(n);
  const base = page.getViewport({ scale: 1 });
  const [x0, y0, x1, y1] = clip;
  const cw = (x1 - x0) * base.width;
  const ch = (y1 - y0) * base.height;
  const scale = width / Math.max(cw, ch);
  const viewport = page.getViewport({ scale, offsetX: -x0 * base.width * scale, offsetY: -y0 * base.height * scale });
  const { canvas, context } = doc.canvasFactory.create(Math.ceil(cw * scale), Math.ceil(ch * scale));
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: context, viewport, canvas }).promise;
  return canvas.toBuffer('image/png');
}

function run(cmd, args, input) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { windowsHide: true });
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    child.on('error', reject);
    child.on('close', (code) => (code === 0 ? resolve(out) : reject(new Error(`${cmd} exited ${code}: ${err.slice(0, 300)}`))));
    child.stdin.end(input);
  });
}

/** OCR PNG buffers with the built-in Windows engine. Returns '' per image elsewhere or on failure. */
export async function ocrImages(pngs) {
  if (process.platform !== 'win32' || !pngs.length) return pngs.map(() => '');
  const dir = mkdtempSync(path.join(tmpdir(), 'uw-ocr-'));
  try {
    const files = pngs.map((png, i) => { const f = path.join(dir, `p${i}.png`); writeFileSync(f, png); return f; });
    const out = await run('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(HERE, '..', 'tools', 'winocr.ps1')],
      files.map((f) => JSON.stringify({ path: f })).join('\n') + '\n');
    const lines = out.split(/\r?\n/).filter(Boolean);
    return files.map((_, i) => { try { return JSON.parse(lines[i]).text || ''; } catch { return ''; } });
  } catch {
    return pngs.map(() => '');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

async function pdfPages(bytes, { ocr = true } = {}) {
  const doc = await openPdf(bytes);
  try {
    const pages = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      pages.push(squash((await page.getTextContent()).items.map((i) => i.str).join(' ')));
    }
    // Scanned pages carry little native text; OCR those (cap keeps a 300-page scan from stalling a dossier).
    const thin = pages.map((t, i) => (t.length < 200 ? i + 1 : 0)).filter(Boolean).slice(0, ocr ? 40 : 0);
    const ocrPages = [];
    if (thin.length) {
      const texts = await ocrImages(await Promise.all(thin.map((n) => renderPage(doc, n, { width: 3000 }))));
      thin.forEach((n, i) => { if (squash(texts[i]).length > pages[n - 1].length) { pages[n - 1] = squash(texts[i]); ocrPages.push(n); } });
    }
    return { pages, ocrPages };
  } finally {
    await closePdf(doc);
  }
}

// ---------- generic capture ----------

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };
export function htmlText(html) {
  return squash(String(html)
    .replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(#?\w+);/g, (m, e) => ENTITIES[e.toLowerCase()] ?? (e[0] === '#' ? String.fromCharCode(Number(e.slice(1).replace(/^x/i, '0x'))) : m)));
}

/** Fetch a source and return a hashed text record: { url, sha256, bytes, kind, pages[], fetchedAt, ... }. */
export async function captureSource(url, { ocr = true, label } = {}) {
  const got = await sourceBytes(url);
  const rec = { url: got.url, finalUrl: got.finalUrl, label, fetchedAt: new Date().toISOString(), bytes: got.bytes.length, sha256: got.sha256, contentType: got.contentType };
  if (got.weblink) {
    rec.weblink = got.weblink;
    rec.note = 'sha256 is of the PDF generated by the city WebLink export; contentSha256 ignores its per-export dates and /ID';
  }
  if (isPdf(got.bytes, got.contentType)) {
    const { pages, ocrPages } = await pdfPages(got.bytes, { ocr });
    Object.assign(rec, { kind: 'pdf', contentSha256: contentSha(got.bytes), pageCount: pages.length, pages, ocrPages });
  } else {
    const text = got.bytes.toString('utf8');
    const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(text)?.[1];
    Object.assign(rec, { kind: /json/i.test(got.contentType) ? 'json' : 'html', title: title ? htmlText(title) : undefined, pageCount: 1, pages: [/json/i.test(got.contentType) ? squash(text) : htmlText(text)] });
  }
  if (!rec.label) rec.label = got.weblink?.name ? `${labelFor(rec.url).split(':')[0]}: ${got.weblink.name}` : rec.title || labelFor(url);
  return rec;
}

export function labelFor(url) {
  try {
    const u = new URL(url);
    const file = decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() || '');
    return [u.hostname.replace(/^www\./, ''), file].filter(Boolean).join(': ');
  } catch { return String(url); }
}

export function grepSource(rec, pattern, { context = 200, max = 40 } = {}) {
  const re = new RegExp(pattern, 'gi');
  const hits = [];
  (rec.pages || []).forEach((text, i) => {
    for (const m of text.matchAll(re)) {
      if (hits.length >= max) return;
      hits.push({ page: i + 1, excerpt: text.slice(Math.max(0, m.index - context), m.index + m[0].length + context) });
    }
  });
  return hits;
}

/** Re-fetch, verify the recorded sha256 (or contentSha256 for regenerated exports), render a page proof PNG <= maxBytes. */
export async function proofPng(rec, page, { clip = [0, 0, 1, 1], maxBytes = 300 * 1024 } = {}) {
  const got = await sourceBytes(rec.url);
  const same = got.sha256 === rec.sha256 || (rec.contentSha256 && isPdf(got.bytes) && contentSha(got.bytes) === rec.contentSha256);
  if (!same) throw new Error(`source changed since capture: ${rec.url} (${rec.sha256.slice(0, 12)} -> ${got.sha256.slice(0, 12)})`);
  if (!isPdf(got.bytes, got.contentType)) throw new Error('page proofs are only rendered for PDF sources');
  const doc = await openPdf(got.bytes);
  try {
    if (page < 1 || page > doc.numPages) throw new Error(`page ${page} outside 1-${doc.numPages}`);
    let png;
    for (const width of [2200, 1800, 1500, 1200, 1000, 800, 600]) {
      png = await renderPage(doc, page, { width, clip });
      if (png.length <= maxBytes) break;
    }
    return { png, page, bytes: png.length, sha256: sha256(png) };
  } finally {
    await closePdf(doc);
  }
}

// ---------- ArcGIS ----------

const SUFFIX = new Set(['INST', 'INSTALL', 'INSTALLMENT', 'INSTL', 'ADDN', 'ADDITION', 'SUBD', 'SUBDIVISION', 'SEC', 'SECTION', 'REVISED', 'REV', 'RESUB', 'RESUBDIVISION', 'AMENDED', 'AMEND', 'NO', 'NUMBER', 'PHASE', 'UNIT', '&', 'AND']);
export const normName = (s) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();

/** Name, aliases, then each with trailing phase/section/ordinal tokens stripped (most specific first). */
export function nameVariants(name, aliases = []) {
  const out = [];
  for (const n of [name, ...aliases]) {
    const t = normName(n).split(' ').filter(Boolean);
    if (t.length) out.push(t.join(' '));
    while (t.length > 1 && (SUFFIX.has(t.at(-1)) || /^\d+$|^[IVX]+$|^\d+(ST|ND|RD|TH)$/.test(t.at(-1)))) { t.pop(); out.push(t.join(' ')); }
  }
  return [...new Set(out)];
}

const sqlString = (s) => s.replace(/'/g, "''");
const asParam = (v) => (typeof v === 'object' ? JSON.stringify(v) : String(v));

/** POST one ArcGIS layer query; follows exceededTransferLimit pages. Raw responses feed `digest`. */
export async function arcgisQuery(layer, params, digest) {
  const features = [];
  let offset = 0;
  for (;;) {
    const body = new URLSearchParams({ f: 'json', ...Object.fromEntries(Object.entries(params).map(([k, v]) => [k, asParam(v)])), ...(offset ? { resultOffset: offset } : {}) });
    const got = await fetchBytes(`${layer.replace(/\/$/, '')}/query`, { method: 'POST', body, headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
    digest?.update(got.bytes);
    const json = JSON.parse(got.bytes.toString('utf8'));
    if (json.error) throw new Error(`ArcGIS ${layer}: ${json.error.message || JSON.stringify(json.error)}`);
    features.push(...(json.features || []));
    if (!json.exceededTransferLimit || !json.features?.length) return features;
    offset = features.length;
  }
}

function centroid(geometry) {
  const ring = (geometry?.rings || []).reduce((a, b) => (b.length > a.length ? b : a), []);
  if (!ring.length) return null;
  return [ring.reduce((s, p) => s + p[0], 0) / ring.length, ring.reduce((s, p) => s + p[1], 0) / ring.length];
}

const uniqueRows = (rows) => [...new Map(rows.map((r) => [JSON.stringify(r), r])).values()];

/**
 * Locate a place on a city GIS layer and intersect overlay layers at each buffer (feet).
 * locate.mode 'polygon': the layer holds the neighborhood outline. 'parcels': match parcel legal text, test centroids.
 */
export async function gisDossier(gis, name, aliases = []) {
  const digest = createHash('sha256');
  const loc = gis.locate;
  let located = [];
  let match = null;
  for (const v of nameVariants(name, aliases)) {
    const where = `UPPER(${loc.field}) LIKE '${sqlString(loc.mode === 'parcels' ? v.replace(/ /g, '%') : v)}%'`;
    const feats = await arcgisQuery(loc.layer, { where, outFields: loc.outFields || loc.field, returnGeometry: true, outSR: 4326,
      ...(loc.mode === 'parcels' ? { maxAllowableOffset: 0.0002, orderByFields: 'OBJECTID', resultRecordCount: 2000 } : {}) }, digest);
    located = feats.filter((f) => { const t = normName(f.attributes?.[loc.field]); return t === v || t.startsWith(`${v} `); });
    if (located.length) { match = { variant: v, where, level: v === normName(name) ? 'exact' : 'variant' }; break; }
  }
  const rec = { kind: 'arcgis', url: loc.layer, label: gis.label || labelFor(loc.layer), fetchedAt: new Date().toISOString(), date: new Date().toISOString().slice(0, 10), match, overlays: {} };
  rec.located = uniqueRows(located.map((f) => f.attributes)).slice(0, 25);
  rec.locatedCount = located.length;
  const follow = new Set();
  if (located.length) {
    const geometries = loc.mode === 'parcels'
      ? chunk(located.map((f) => centroid(f.geometry)).filter(Boolean), 400).map((points) => ({ geometryType: 'esriGeometryMultipoint', geometry: { points, spatialReference: { wkid: 4326 } } }))
      : [{ geometryType: 'esriGeometryPolygon', geometry: { rings: located.flatMap((f) => f.geometry?.rings || []), spatialReference: { wkid: 4326 } } }];
    for (const o of gis.overlays || []) {
      rec.overlays[o.key] = {};
      for (const feet of o.buffers || [0]) {
        const rows = [];
        for (const g of geometries) {
          const feats = await arcgisQuery(o.layer, { ...g, inSR: 4326, spatialRel: 'esriSpatialRelIntersects', outFields: o.outFields || '*', returnGeometry: false,
            ...(feet ? { distance: feet, units: 'esriSRUnit_Foot' } : {}) }, digest);
          rows.push(...feats.map((f) => f.attributes));
        }
        rec.overlays[o.key][feet] = uniqueRows(rows).slice(0, 50);
        for (const field of o.follow || []) for (const r of rec.overlays[o.key][feet]) if (/^https?:\/\//i.test(r[field] || '')) follow.add(r[field].trim());
      }
    }
  }
  rec.sha256 = digest.digest('hex');
  rec.follow = [...follow];
  rec.pages = [arcgisSummary(rec)];
  return rec;
}

function chunk(list, size) { const out = []; for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size)); return out.length ? out : [[]]; }

function arcgisSummary(rec) {
  const parts = [`Located ${rec.locatedCount} feature(s) on ${rec.label}${rec.match ? ` matching "${rec.match.variant}"` : ''}: ${JSON.stringify(rec.located.slice(0, 5))}`];
  for (const [key, byFeet] of Object.entries(rec.overlays)) {
    for (const [feet, rows] of Object.entries(byFeet)) parts.push(`${key} within ${feet} ft: ${rows.length ? JSON.stringify(rows.slice(0, 8)) : 'no records'}`);
  }
  return parts.join(' | ');
}

// ---------- Texas HOA management certificates ----------

export function parseHoaRows(html) {
  return String(html).split('class="search-result-row').slice(1).map((chunk) => {
    const first = chunk.split('</tr>')[0];
    const cells = [...first.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => htmlText(m[1]));
    const urls = [...new Set([...chunk.matchAll(/href="([^"]*certificates\/[^"]*)"/g)].map((m) => new URL(m[1].replace(/&amp;/g, '&'), 'https://www.hoa.texas.gov').href))];
    return { name: cells[0] || '', county: cells[1] || '', city: cells[2] || '', zip: cells[3] || '', type: cells[4] || '', urls };
  });
}

export async function texasHoaSearch(term) {
  const url = `https://www.hoa.texas.gov/management-certificates-search?${new URLSearchParams({ combine: term, hoa_city: '', hoa_county: '', zip: '', association_type: 'All' })}`;
  const got = await fetchBytes(url);
  return { url, sha256: got.sha256, rows: parseHoaRows(got.bytes.toString('utf8')) };
}

// ---------- one-command dossier ----------

/**
 * Gather every configured source for one place into an evidence pack:
 * GIS outline + overlays, documents linked from GIS rows, HOA registry hits and certificates, extra URLs.
 */
export async function buildDossier({ name, city, aliases = [], config, urls = [], ocr = true, log = () => {} }) {
  const cfg = config?.cities?.[city];
  if (!cfg) throw new Error(`no city "${city}" in place config (have: ${Object.keys(config?.cities || {}).join(', ')})`);
  const pack = { name, city, aliases, createdAt: new Date().toISOString(), sources: [], gaps: [] };
  const docs = new Map();
  const addDoc = (u, why) => { const key = weblinkRef(u)?.url || u; if (!docs.has(key)) docs.set(key, why); };
  for (const u of urls) addDoc(u, 'supplied');
  const terms = new Set([name, ...aliases]);
  if (cfg.gis) {
    try {
      const g = await gisDossier(cfg.gis, name, aliases);
      pack.sources.push(g);
      log(`gis: ${g.locatedCount} located, sha ${g.sha256.slice(0, 12)}`);
      if (!g.locatedCount) pack.gaps.push(`gis: no ${cfg.gis.locate.field} match on ${cfg.gis.locate.layer}`);
      for (const f of cfg.gis.locate.termFields || []) for (const r of g.located) if (r[f]) terms.add(String(r[f]).trim());
      for (const u of g.follow.slice(0, cfg.gis.maxFollow ?? 6)) addDoc(u, 'gis link');
    } catch (error) { pack.gaps.push(`gis: ${error.message}`); }
  }
  if (cfg.texasHoa) {
    const want = String(cfg.texasHoa.city || cfg.name || city).toLowerCase();
    for (const term of terms) {
      try {
        const s = await texasHoaSearch(term);
        const rows = s.rows.filter((r) => r.city.toLowerCase() === want);
        pack.sources.push({ kind: 'registry', url: s.url, label: `Texas HOA management certificate search: ${term}`, sha256: s.sha256, fetchedAt: new Date().toISOString(), date: new Date().toISOString().slice(0, 10), rows, pages: [rows.length ? JSON.stringify(rows.map(({ urls: _, ...r }) => r)) : `no ${want} rows for "${term}"`] });
        for (const u of rows.flatMap((r) => r.urls).slice(0, cfg.texasHoa.maxCertificates ?? 4)) addDoc(u, 'hoa certificate');
        log(`hoa "${term}": ${rows.length} ${want} rows`);
      } catch (error) { pack.gaps.push(`hoa registry "${term}": ${error.message}`); }
    }
  }
  for (const [u, why] of docs) {
    try {
      const rec = await captureSource(u, { ocr });
      rec.via = why;
      pack.sources.push(rec);
      log(`source (${why}): ${rec.kind} ${rec.pageCount}p ${rec.sha256.slice(0, 12)} ${u}`);
    } catch (error) { pack.gaps.push(`${why} ${u}: ${error.message}`); }
  }
  return pack;
}
