// Generate a self-contained, offline exhibit from real Writer functions and synthetic inputs.
import { readFile, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { analyzeZones } from '../writer/lib/zones.mjs';
import { normalizeBrief, validateContent, questionsFor } from '../writer/lib/content-audit.mjs';
import { reportVisibility } from '../writer/lib/visibility.mjs';
import links from '../writer/lib/internal-links.cjs';

const read = name => readFile(new URL('../writer/docs/' + name, import.meta.url), 'utf8');
const html = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const article = await read('dallas-zone-example.md');
const origin = 'https://example.org';
const sibling = { topic: 'Dallas Roofing', url: origin + '/dallas-roofing/', role: 'service' };
const brief = normalizeBrief({
  primaryQuestion: 'How can I compare two roof repair estimates?',
  customerQuestions: [{ question: 'Do both bids include flashing?', provenance: 'observed', source: 'Sample call log' }],
  siblingPages: [sibling],
  verifiedFacts: [{id:'access', text:'An attic check depends on safe access.', source:'Example service policy', required:true}],
  requiredLinks: [sibling.url],
});
const questionRows = questionsFor({customer_questions:['Is cleanup included?']}, brief);
const analyze = nav => analyzeZones(nav + article, {pageUrl:origin+'/estimates/', brief});
const base = analyze('');
const changed = analyze('<nav><a href="/dallas-roofing/">Roofing Dallas</a></nav>\n\n');
const link = z => z.links.find(l => l.target === '/dallas-roofing/');
assert.equal(link(base).matchesRoot, true);
assert.equal(link(changed).matchesRoot, false);
assert.equal(base.zone1.text, changed.zone1.text);

function checkCopy(copy) {
  const checked = validateContent(copy, brief);
  const missing = checked.checks.filter(c => !c.passed).map(c =>
    c.kind === 'required_fact' ? 'Missing condition — ' + c.expected : 'Missing destination — ' + c.expected);
  return [copy.replace(/\[Dallas Roofing\]\(([^)]+)\)/, 'Dallas Roofing → $1'),
    checked.ok ? 'Required text and URL present' : missing.join('  /  ')];
}
function first(z) {
  const a = link(z);
  return [`“${a.anchor}” · ${a.placement === 'nav' ? 'Navigation' : 'Article'}`, `First of ${a.mentions} links. ${a.matchesRoot ? 'Matches' : 'Review against'} the root phrase “${a.expected}”.`];
}
function search(cited) {
  const keyword = 'roof repair', city = 'Dallas, TX', brand = 'Sample Roof Notes';
  const raw = { keyword, city, has_overview:true, overview_snippet:`${brand} explains how to compare estimates.`,
    sources:[{url:cited ? sibling.url : 'https://other.example.com/'}] };
  const result = reportVisibility(raw, { keyword, city, brands:[brand], domains:['example.org'] });
  return [`${result.matchedBrands.join(', ')} appears by name.`, `Cited domain · ${result.citedDomains.join(', ') || 'another site'}   /   Organic position · ${result.organicPositions?.['example.org'] ?? 'unknown'}`];
}

// Same topology as the 34-page regression case in writer/test/internal-links.test.mjs.
const page = (path, root, kind) => ({path,root,kind});
const guides = Array.from({length:31}, (_,i)=>page('/guides/example-'+i+'/', 'Seed '+i, 'guide'));
const pages = [page('/','Home','hub'),page('/topics/a/','Roofing','topic'),page('/topics/b/','Roof Damage','topic'),...guides];
const sets = pages.slice(1,3).map((hub,i)=>({hub:hub.path,category:'roofing',members:i?[]:guides.map(p=>p.path),services:[]}));
const inventory = {origin,pages,sets};
const docs = new Map(pages.map(p => [p.path, '<nav><a href="/">Home</a></nav><main>' +
  (p.path==='/' ? '<a href="/topics/a/">Roofing</a>' : '') + '</main>']));
const get = id => docs.get(id);
const reports = links.planInternalLinks(inventory, get);
const before = links.verifyInternalLinks(inventory,reports,get);
for(const [id, report] of reports) docs.set(id,links.renderInternalLinks(get(id),report));
const after = links.verifyInternalLinks(inventory,reports,get);
assert.deepEqual(after.errors, []);
assert.equal(after.reachable, 34);
assert.equal(after.returnable, 34);
const routes = r => [`${r.reachable} of ${r.pages} pages reachable from home`, `${r.returnable} with a return path · ${r.setBridges} links between topic hubs`];

function compare(key, labels, pairs) {
  return `<fieldset><legend>Compare the two versions</legend>${pairs.map(([title,detail],i) =>
    `<input type="radio" name="${key}" id="${key}${i}" ${i?'':'checked'}><label for="${key}${i}">${html(labels[i])}</label>
    <div class="result"><strong>${html(title)}</strong><p>${html(detail)}</p></div>`).join('')}</fieldset>`;
}
const panels = [
  ['Who asked the question?', 'A customer question and a model suggestion can both help shape a page. Only one came from the call log.',
    questionRows.map(q => `<div class="row"><span>${html(q.question)}</span><b>${html(q.provenance)}</b></div>`).join('')],
  ['Did an edit create a promise?', 'The brief requires a safety condition and a link to the service page. Switch versions to see what a shorter rewrite loses.',
    compare('promise',['Short rewrite','Restore details'],[
      checkCopy('We always check the attic. [Dallas Roofing](https://example.org/other/)'),
      checkCopy('An attic check depends on safe access. [Dallas Roofing]('+sibling.url+')')])],
  ['Where does the answer begin?', `Writer measured ${base.characters} characters in a Dallas guide. Its opening target was ${base.target}. Finishing the sentence brought the opening to ${base.zone1.characters} characters.`,
    `<blockquote>${html(base.zone1.text)}</blockquote><p>${base.sections.length} sections · ${base.excludedCtas} standalone call to action excluded.</p>`],
  ['Which link came first?', 'The same article appears in both versions. The navigation adds an earlier link to the same destination. The opening above stays identical.',
    compare('anchor',['Article alone','Add navigation'],[first(base),first(changed)])],
  ['Which pages can readers reach?', 'Try a 34-page site with two related topic hubs and 31 guides. Each page already links home. The planner proposes missing connections and the renderer adds them to an in-memory copy.',
    compare('network',['Original HTML','Rendered plan'],[routes(before),routes(after)])],
  ['Did the overview link to us?', 'Two sample captures mention the same business. Only the destination of the cited URL changes. Neither capture includes organic results.',
    compare('visibility',['Other site cited','Our site cited'],[search(false),search(true)])],
];
const css = await readFile(new URL('./writer-tour.css', import.meta.url), 'utf8');
const output = `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Universal Writer · Inside a Dallas roofing page</title>
<style>${css}</style>
<header><small>WEBPAGE VIDEO STUDIO &nbsp; / &nbsp; UNIVERSAL WRITER</small>
<h1>Inside a Dallas<br>roofing page.</h1>
<p>Six editorial decisions, from the first question to the search result. Switch between examples to see what changes.</p>
<small>OFFLINE TOUR &nbsp; · &nbsp; SAMPLE DATA</small></header>
<main>${panels.map(([title,description,body],i)=>`<section><span class="number">0${i+1}</span><div><h2>${title}</h2><p>${description}</p>${body}</div></section>`).join('\n')}</main>
<footer>These examples use the Writer’s local checks with synthetic inputs. Search captures are illustrative. The tour makes no network requests.</footer></html>
`;
const target = new URL('../docs/writer-tour.html', import.meta.url);
if (process.argv.includes('--check')) {
  assert.equal((await readFile(target,'utf8')).replaceAll('\r\n','\n'),output.replaceAll('\r\n','\n'),'Rebuild with node scripts/writer-tour.mjs');
} else await writeFile(target,output);
console.log('Verified six Writer examples, including',after.reachable,'reachable pages.');
