import assert from 'node:assert/strict';
import test from 'node:test';
import * as writer from '../index.mjs';

test('Zone 1 counts the visible article, excludes surrounding UI and finishes the sentence', () => {
  const first = 'Dallas roof repair starts with a leak inspection. ';
  const second = 'The inspector checks the flashing and nearby shingles for signs of water entry. ';
  const intro = first.repeat(8) + second.repeat(3);
  const tail = 'A dated photo helps the homeowner track the leak. '.repeat(41).trim();
  const html = `<head><title>Ignore</title></head><nav>Menu</nav><main><h1>Dallas &amp; roofs</h1>
    <aside>Sidebar</aside><section class="cta"><p>Call today for an estimate.</p></section>
    <div hidden>Hidden</div><p>${intro.trim()}</p><h2>Photos</h2><p>${tail}</p></main><footer>Phone</footer>`;
  const z = writer.analyzeZones(html);
  const text = ['Dallas & roofs', intro.trim(), 'Photos', tail].join('\n');
  assert.equal(z.text, text);
  assert.equal(z.characters, text.length);
  assert.equal(z.target, Math.ceil(text.length * .2));
  assert.equal(z.zone1.text, text.slice(0, text.indexOf('.', z.target - 1) + 1));
  assert.equal(z.zone1.characters + z.body.characters, z.characters);
  assert.deepEqual([z.zone1.weight, z.body.weight], [2, 1]);
  assert.equal(z.sections.at(-1).heading, 'Photos');
  assert.equal(z.sections.at(-1).zone, 'body');
});

test('the first internal link keeps its real position even outside the measured copy', () => {
  const z = writer.analyzeZones(`<nav><a href="/dallas/#nav">Roofing Dallas</a></nav>
<main><p>Ask <a href="https://example.org/dallas/">Dallas Roofing</a> about a leak.</p>
<p>Call today for a free estimate.</p><p>Compare <a href="/repair">repair estimates</a> side by side.</p>
<a href="https://outside.example/">Source</a></main>`, { pageUrl: 'https://example.org/roof/', brief: { pageRole: 'service', siblingPages: [{topic:'Dallas Roofing',url:'https://example.org/dallas/'}] } });
  assert.equal(z.text, 'Ask Dallas Roofing about a leak.\nCompare repair estimates side by side.\nSource');
  assert.equal(z.underBuilt, true);
  assert.equal(z.zone1.text,z.text);
  assert.equal(z.body.characters,0);
  assert.equal(z.excludedCtas,1);
  assert.deepEqual(z.links.map(x=>[x.target,x.anchor,x.placement,x.mentions]), [
    ['/dallas/', 'Roofing Dallas', 'nav', 2], ['/repair/', 'repair estimates', 'opening', 1]
  ]);
  assert.equal(z.links[0].expected,'Dallas Roofing');
  assert.equal(z.links[0].matchesRoot,false);
});

test('a structural boundary backs up to prose and a long page rounds forward at the cap', () => {
  const lead = 'Dallas homeowners can compare the written scope.';
  const structural = writer.analyzeZones(lead+'\n\n- '+ 'item '.repeat(110) + '\n\n' + 'The roof inspection covers the attic. '.repeat(45));
  assert.equal(structural.zone1.text,lead);
  const intro = 'A reliable photo shows the entire roofline. '.repeat(290);
  const large = writer.analyzeZones(intro+'\n\n## Water entry\nSee [roof repair](/repair/).');
  assert.equal(large.target,2000);
  assert.equal(large.zone1.characters, intro.indexOf('.',1999)+1);
  assert.equal(large.links[0].placement,'body');
  assert.equal(large.links[0].anchor, 'roof repair');
  assert.equal(large.sections.at(-1).quote, 'See roof repair.');
});

test('auditing prioritizes opening findings and accepts only source-grounded relationships and opening evidence',async()=>{
  const intro='Dallas Roofing helps homeowners compare repair estimates.';
  const later='A written estimate lists the repair materials.';
  const content=intro+'\n\n## Scope\n'+'Compare the quantities before signing. '.repeat(68)+later;
  const {audit,zones}=await writer.auditContent({content,topic:'Roof estimates',model:'fixture'}, {callModel: async (_,prompt)=>{
    assert.match(prompt,/ZONE 1/);
    return JSON.stringify({
      findings:[later,intro].map((excerpt,i)=>({sectionId:i?'s1':'s2',severity:'minor',criterion:'clarity',excerpt,problem:'Clarify',fix:'Add a comparison'})),
      sections:['s1','s2'].map(id=>({id,disposition:'KEEP_IN_PLACE',reason:'Useful'})),
      factRequests:[],claimChecks:[],questionCoverage:[{question:'Roof estimates',status:'covered',sectionId:'s1',recommendedHome:'body',reason:'Answered'}],
      opening:{entity:'Dallas Roofing',audience:'homeowners',offering:'invented',statement:later},
      relationships:[{excerpt:intro,subject:'Dallas Roofing',predicate:'helps',object:'homeowners compare repair estimates'},
        {excerpt:later,subject:'A written estimate',predicate:'guarantees',object:'the repair materials'}]
    });
  }});
  assert.equal(audit.status,'MINOR_FIXES');
  assert.equal(audit.counts.total,2);
  assert.equal(audit.score,null);
  assert.deepEqual(zones.reviewOrder.map(f=>[f.id,f.weight]),[['F2',2],['F1',1]]);
  assert.equal(zones.opening.entity,'Dallas Roofing');
  assert.equal(zones.opening.offering,null);
  assert.equal(zones.opening.statement,null);
  assert.deepEqual(zones.relationships.map(r=>[r.zone,r.predicate]),[['opening','helps']]);
});

test('offline CLI checks a draft without a title, model or saved brand', async () => {
  const { execFileSync } = await import('node:child_process');
  const { fileURLToPath } = await import('node:url');
  const cli = fileURLToPath(new URL('../cli.mjs', import.meta.url));
  const raw = execFileSync(process.execPath, [cli, '--zones', '--source', 'See [roof repair](https://example.org/repair).', '--page-url', 'https://example.org/', '--json'], {encoding:'utf8'});
  const { zones } = JSON.parse(raw);
  assert.equal(zones.zone1.text, 'See roof repair.');
  assert.equal(zones.links[0].anchor, 'roof repair');
});

test('a long unbroken section offers an exact passage on each side of the opening', () => {
  const text = '# Comparing estimates\n\n' + Array.from({length:100}, (_,i) => 'Estimate number ' + i + ' includes flashing.').join(' ');
  const z = writer.analyzeZones(text);
  assert.equal(z.sections[0].zone, 'both');
  assert.ok(z.zone1.text.includes(z.sections[0].quote));
  assert.ok(z.sections[0].bodyQuote);
  assert.ok(z.text.slice(z.zone1.end).trimStart().startsWith(z.sections[0].bodyQuote));
});

test('review keeps critical issues first, rejects dropped negation and leaves ambiguous excerpts unassigned', async () => {
  const { reviewZones } = await import('../lib/zones.mjs');
  const first = 'The bid does not cover flashing.';
  const last = 'The written scope excludes decking.';
  const middle = 'The scope can change. ';
  const z = writer.analyzeZones(first+' '+middle.repeat(100)+last);
  const review = reviewZones(z, {relationships:[{subject:'The bid',predicate:'cover',object:'flashing',excerpt:first}]}, [
    {id:'F1',excerpt:first,severity:'minor'}, {id:'F2',excerpt:last,severity:'critical'}, {id:'F3',excerpt:middle,severity:'major'}
  ]);
  assert.equal(review.relationships.length, 0);
  assert.deepEqual(review.reviewOrder.map(f=>f.id), ['F2','F3','F1']);
  assert.equal(review.weightedFindings, 3);
  assert.equal(review.unmapped, 1);
});
