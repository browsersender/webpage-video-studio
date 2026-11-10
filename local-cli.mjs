/** `node cli.mjs local <command>`: research, draft, validate and render neighborhood guides from public records. */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { callLLM } from './core/llm.mjs';
import { checkEntry, draftEntry, ledgerIndex, renderLocalGuide } from './lib/local-evidence.mjs';
import { buildDossier, captureSource, grepSource, proofPng, slugify } from './lib/local-sources.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));

export const LOCAL_HELP = `Local research (neighborhood guides from public records)

  local dossier --name "<place>" --city <slug> [--alias <name>]... [--url <doc>]... [--config <places.json>] [--out <dir>] [--no-ocr]
      GIS outline + overlays (0/150/500 ft), documents linked from GIS rows, Texas HOA certificates, extra URLs.
      Writes <out>/<city>/<place>/pack.json (text + sha256 only; no PDFs kept).
  local draft <pack.json> [--profile roofing,wildlife] [--model gemini] [--siblings <entries>] [--route /path/]
      Model drafts only from the pack; validator runs; writes entry.json + ledger.json beside the pack.
  local check <entries> [--ledger <claims.json>]... [--profile ...] [--json]
      Cited and hashed facts, banned claims, conditionals, wildlife gating, wrong-place control. Exit 2 on errors.
  local render <entries> --ledger <claims.json> [--out <dir>] [--rel noopener]
      HTML fragments with numbered external source links (PDF citations open at the cited page).
  local fetch <url> [--out <dir>]                 Capture one source (sha256, page text, OCR for scans).
  local grep <source.json|pack.json> <regex>      Search captured page text.
  local proof <source.json|pack.json> <page> --label <slug> [--url <in pack>] [--clip x0,y0,x1,y1] [--out <dir>]
      Re-fetch, verify sha256, save a <=300 KB page proof PNG and record it.

  <entries> is a place module (.cjs, { city: { Name: entry } }), the same shape as JSON, or a draft entry.json.`;

function parse(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { args._.push(a); continue; }
    const key = a.slice(2);
    const next = argv[i + 1];
    const value = next === undefined || next.startsWith('--') ? true : (i++, next);
    if (key === 'alias' || key === 'url' || key === 'ledger') (args[key] ||= []).push(value);
    else args[key] = value;
  }
  return args;
}

const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));
const writeJson = (file, value) => { mkdirSync(path.dirname(file), { recursive: true }); writeFileSync(file, JSON.stringify(value, null, 1) + '\n'); };

/** Load [{ city, name, entry }] from a place module, its JSON twin, or a single drafted entry. */
export function loadEntries(file) {
  const abs = path.resolve(file);
  const data = /\.c?js$/i.test(abs) ? createRequire(import.meta.url)(abs) : readJson(abs);
  if (data?.entry && data?.name) return [{ city: data.city, name: data.name, entry: data.entry }];
  return Object.entries(data).flatMap(([city, places]) => (places && typeof places === 'object'
    ? Object.entries(places).filter(([, e]) => e && typeof e === 'object' && 'summary' in e).map(([name, entry]) => ({ city, name, entry }))
    : []));
}

/** Ledger lookup per place, falling back to every source in the supplied ledgers. */
function ledgers(files = []) {
  const per = new Map();
  const all = [];
  for (const f of files) {
    const data = readJson(f);
    const list = data.entries || (data.sources && data.name ? [data] : []);
    if (data.sources && !data.name) all.push(data);
    for (const e of list) { per.set(`${e.city}/${e.name}`, e); all.push(e); }
  }
  const global = ledgerIndex(...all);
  return (city, name) => (per.has(`${city}/${name}`) ? ledgerIndex(per.get(`${city}/${name}`)) : global);
}

function report(rows, asJson) {
  if (asJson) return console.log(JSON.stringify(rows, null, 2));
  for (const r of rows) {
    const errs = r.findings.filter((f) => f.severity === 'error').length;
    console.log(`${errs ? 'FAIL' : 'ok  '} ${r.city}/${r.name}  errors=${errs} warnings=${r.findings.length - errs}`);
    for (const f of r.findings) console.log(`     ${f.severity === 'error' ? '!' : '-'} [${f.id}] ${f.where}: ${f.detail}`);
  }
}

function siblingsFor(list, city, name) { return list.filter((e) => e.city === city && e.name !== name).map(({ name: n, entry }) => ({ name: n, entry })); }

function pickSource(file, url) {
  const data = readJson(file);
  if (!data.sources) return { data, rec: data };
  const rec = url ? data.sources.find((s) => s.url === url) : data.sources.length === 1 ? data.sources[0] : null;
  if (!rec) throw new Error(`pick a source with --url; pack has: \n${data.sources.map((s) => `  ${s.kind} ${s.url}`).join('\n')}`);
  return { data, rec };
}

export async function localMain(argv) {
  const args = parse(argv);
  const [cmd, a1, a2] = args._;
  const out = args.out ? path.resolve(args.out) : path.resolve('local-evidence');
  switch (cmd) {
    case 'dossier': {
      if (!args.name || !args.city) throw new Error('local dossier needs --name and --city');
      const config = readJson(args.config || path.join(HERE, 'config', 'places.json'));
      const pack = await buildDossier({ name: args.name, city: args.city, aliases: args.alias || [], urls: args.url || [], config, ocr: !args['no-ocr'], log: (m) => console.error(`  ${m}`) });
      const file = path.join(out, args.city, slugify(args.name), 'pack.json');
      writeJson(file, pack);
      console.log(`${pack.sources.length} sources, ${pack.gaps.length} gaps -> ${file}`);
      for (const g of pack.gaps) console.log(`  gap: ${g}`);
      return;
    }
    case 'draft': {
      if (!a1) throw new Error('local draft <pack.json>');
      const pack = readJson(a1);
      const list = args.siblings ? loadEntries(args.siblings) : [];
      const res = await draftEntry(pack, { callLLM, model: args.model, profile: args.profile, siblings: siblingsFor(list, pack.city, pack.name), cities: [...new Set(list.map((e) => e.city))], route: args.route });
      const dir = path.dirname(path.resolve(a1));
      writeJson(path.join(dir, 'entry.json'), { city: pack.city, name: pack.name, entry: res.entry });
      writeJson(path.join(dir, 'ledger.json'), res.ledger);
      report([{ city: pack.city, name: pack.name, findings: res.findings }], args.json);
      console.error(`wrote ${path.join(dir, 'entry.json')} and ledger.json`);
      if (res.findings.some((f) => f.severity === 'error')) process.exitCode = 2;
      return;
    }
    case 'check': {
      if (!a1) throw new Error('local check <entries> [--ledger <claims.json>]');
      const list = loadEntries(a1);
      const lookup = ledgers(args.ledger);
      const cities = [...new Set(list.map((e) => e.city))];
      const rows = list.map(({ city, name, entry }) => ({ city, name,
        findings: checkEntry(entry, { name, city, sources: lookup(city, name), profile: args.profile, siblings: siblingsFor(list, city, name), cities }) }));
      report(rows, args.json);
      if (rows.some((r) => r.findings.some((f) => f.severity === 'error'))) process.exitCode = 2;
      return;
    }
    case 'render': {
      if (!a1) throw new Error('local render <entries> --ledger <claims.json>');
      const lookup = ledgers(args.ledger);
      for (const { city, name, entry } of loadEntries(a1)) {
        const { html, citations } = renderLocalGuide(entry, { name, sources: lookup(city, name), rel: args.rel || 'noopener' });
        const file = path.join(out, `${city}-${slugify(name)}.html`);
        mkdirSync(out, { recursive: true });
        writeFileSync(file, html + '\n');
        writeJson(file.replace(/\.html$/, '.citations.json'), citations);
        console.log(`${file} (${citations.length} sources)`);
      }
      return;
    }
    case 'fetch': {
      if (!a1) throw new Error('local fetch <url>');
      const rec = await captureSource(a1, { ocr: !args['no-ocr'] });
      const file = path.join(out, `${slugify(rec.label || a1)}.source.json`);
      writeJson(file, rec);
      console.log(`${rec.kind} ${rec.pageCount}p sha256=${rec.sha256} -> ${file}${rec.ocrPages?.length ? ` (OCR pages ${rec.ocrPages.join(',')})` : ''}`);
      return;
    }
    case 'grep': {
      if (!a1 || !a2) throw new Error('local grep <source.json|pack.json> <regex>');
      const data = readJson(a1);
      for (const rec of data.sources || [data]) for (const h of grepSource(rec, a2)) console.log(`${rec.url} p${h.page}: ${h.excerpt}\n--`);
      return;
    }
    case 'proof': {
      if (!a1 || !a2 || !args.label) throw new Error('local proof <source.json|pack.json> <page> --label <slug>');
      const { data, rec } = pickSource(a1, args.url);
      const clip = args.clip ? String(args.clip).split(',').map(Number) : undefined;
      const p = await proofPng(rec, Number(a2), { clip });
      const name = `proof-${slugify(rec.label || rec.url).slice(0, 40)}-page${String(p.page).padStart(2, '0')}-${slugify(args.label)}.png`;
      const dir = args.out ? out : path.dirname(path.resolve(a1));
      mkdirSync(dir, { recursive: true });
      writeFileSync(path.join(dir, name), p.png);
      rec.proofPng = [...new Set([...(rec.proofPng || []), name])];
      (rec.proofs ||= []).push({ file: name, page: p.page, bytes: p.bytes, sha256: p.sha256 });
      writeJson(path.resolve(a1), data);
      console.log(`${path.join(dir, name)} ${p.bytes} bytes`);
      return;
    }
    default:
      console.log(LOCAL_HELP);
      if (cmd && cmd !== 'help') process.exitCode = 1;
  }
}
