import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { setTimeout as delay } from 'node:timers/promises';
import { createApp } from '../src/server.mjs';
import { DEFAULT_CODEX_MODEL } from '../src/providers/codex.mjs';
import { writerReport } from '../public/writer.js';

const content = '<p>Organize the photos by date and keep a copy of the originals.</p>';

async function fixture(t, overrides = {}) {
  const dataRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'studio-writer-'));
  const calls = [];
  const providers = {
    readiness: async () => ({}),
    writeText: async ({ prompt }) => { calls.push(prompt); return content; },
    planPage: async ({ page }) => { calls.push('plan'); return { title: page.title, scenes: [] }; },
    ...overrides,
  };
  const app = await createApp({
    dataRoot, providers, renderer: { rendererReadiness: async () => ({}) }, publisher: {},
  });
  t.after(async () => {
    await app.close();
    await fs.rm(dataRoot, { recursive: true, force: true });
  });
  await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${app.server.address().port}/api/`;
  const state = async () => (await fetch(base + 'state')).json();
  const { csrfToken } = await state();
  async function post(route, body, expected = 200, options = {}) {
    const response = await fetch(base + route, {
      method: options.method || 'POST', body: JSON.stringify(body),
      headers: { 'Content-Type':'application/json', 'X-Studio-Token':csrfToken, ...options.headers },
    });
    const result = await response.json();
    assert.equal(response.status, expected, result.error || route);
    return result.data ?? result;
  }
  const brand = await post('brands', {name: 'Sample Roof Notes', cta:'Read this guide.'});
  const input = {
    brandId: brand.id, brandRevision: brand.revision, topic: 'Dallas photos',
    config: { keywords: 'roofing', city: 'Dallas', sourceContent: 'Private brief note', brief: {pageRole: 'service'} },
  };
  const write = (action, body, ...args) => post('universal-writer/' + action, body, ...args);
  const idle = async () => {
    for (let i = 0; i < 300 && app.queue.busy; i++) await delay(10);
    assert.equal(app.queue.busy, false);
  };
  return { state, post, write, calls, input, idle, dataRoot };
}

test('Writer shares the Studio token, brand, evidence and ChatGPT route, independent of CLI model settings', async t => {
  const { write, input, calls, state } = await fixture(t);
  await write('generate', input, 403, {headers: {'X-Studio-Token': ''}});
  await write('generate', input, 403, {headers: {Origin: 'https://example.invalid'}});
  await write('generate', {...input, brandRevision: 0}, 400);
  await write('generate', {...input, brandId: 'missing'}, 400);
  await write('generate', {...input, config: {pipeline: 'yes'}}, 400);
  await write('generate', {...input, url: 'file:///bad'}, 400);
  await write('generate', {...input, pageId: 'missing', revision: 1}, 400);
  await write('generate', {...input, config: {brief: {requiredLinks: ['file:///bad']}}}, 400);
  await write('video', {...input, content: 'tiny'}, 400);
  await write('video', {...input, content, url: 'file:///bad'}, 400);
  assert.equal(calls.length, 0);
  const result = await write('generate', {
    ...input, model: 'gemini', config: {...input.config, clientName: 'Other brand', cta: 'Other CTA'},
  });
  assert.equal(calls.length, 1);
  assert.match(calls[0], /Sample Roof Notes in Dallas/);
  assert.match(calls[0], /ZONE 1/);
  assert.equal(result.zones.zone1.text, 'Organize the photos by date and keep a copy of the originals.');
  assert.match(calls[0], /Read this guide/);
  assert.match(calls[0], /Private brief note/);
  assert.doesNotMatch(calls[0], /Other brand|Other CTA/);
  assert.equal(result.content, content);
  assert.equal(result.provider, 'chatgpt');
  assert.equal(result.model, DEFAULT_CODEX_MODEL);
  assert.equal(result.trainingId, undefined);
  const saved = await state();
  assert.deepEqual(saved.pages, []);
  assert.deepEqual(saved.jobs, []);
});

test('Writer keeps editable markup, preserves old video snapshots, and reuses a script across both entry points', async t => {
  const { write, input, calls, state, post, idle } = await fixture(t);
  const first = {...input, content, url:'https://example.com/photos/#test'};
  const {page} = await write('save', first);
  assert.equal(page.writer.content, content);
  assert.equal(page.url, 'https://example.com/photos/');
  assert.equal(page.writer.config.brief.pageRole, 'service');
  assert.equal(calls.length, 0);
  const current = {...first, pageId:page.id, revision:page.revision};
  const {job,queued} = await write('video',current);
  assert.equal(queued, true);
  await idle();
  assert.equal(job.page.writer, undefined);
  assert.doesNotMatch(JSON.stringify(job), /Private brief note|<p>/);
  assert.equal(job.page.content, 'Organize the photos by date and keep a copy of the originals.');
  const again = await write('video',current);
  assert.equal(again.job.id,job.id);
  assert.equal(again.queued,false);
  const fromLibrary = await post('jobs',{pageIds:[page.id]},201);
  assert.equal(fromLibrary.jobs[0].id,job.id);
  assert.deepEqual(calls,['plan']);
  const updated = await write('video',{...current,content:content + '<p>Also note the room.</p>'});
  assert.equal(updated.page.id,page.id);
  assert.equal(updated.page.revision,2);
  assert.notEqual(updated.job.id,job.id);
  await idle();
  const data = await state();
  assert.equal(data.pages.length,1);
  assert.equal(data.jobs.length,2);
  assert.equal(data.jobs.find(j=>j.id===job.id).page.content,job.page.content);
  assert.match(updated.job.page.content,/note the room/);
  assert.deepEqual(calls,['plan','plan']);
  await write('save',current,400);
  await write('video',first,400);
  const other = await post('brands',{name:'Second brand'});
  await write('save',{...current,revision:2,brandId:other.id},400);
  assert.equal((await state()).pages[0].revision,2);
});

test('Concurrent saves without a URL keep one page and one script, and reject stale edits', async t => {
  const { write, input, calls, idle, state } = await fixture(t);
  const [first,second] = await Promise.all([write('video',{...input,content}),write('video',{...input,content})]);
  await idle();
  assert.equal(first.job.id, second.job.id);
  assert.deepEqual(calls, ['plan']);
  const edit = {...input,pageId:first.page.id,revision:1,content:content+' New copy.'};
  assert.equal((await write('save', edit)).page.revision,2);
  await write('save', edit,400);
  assert.equal((await state()).pages.length,1);
});

test('Changes to tags and research notes preserve the original source-linked script', async t => {
  const {write, input, state, idle, calls} = await fixture(t);
  const first = await write('video', {...input, content});
  await idle();
  const edit = {...input, pageId:first.page.id, revision:1,
    content: content.replaceAll('<p>', '<div>').replaceAll('</p>', '</div>'),
    config: {...input.config, sourceContent:'New brief notes'}};
  const second = await write('video', edit);
  await idle();
  assert.equal(second.page.revision, 2);
  assert.equal(second.page.writer.content, edit.content);
  assert.equal(second.page.content, first.page.content);
  assert.equal(second.page.sourceHash, first.page.sourceHash);
  assert.equal(second.job.id, first.job.id);
  assert.equal(second.job.page.revision, 1);
  assert.equal(second.queued, false);
  assert.equal((await state()).jobs.length, 1);
  assert.deepEqual(calls, ['plan']);
});

test('Interrupted Writer replies can be inspected and closed without a model call or lost evidence', async t => {
  const {write, state, calls, dataRoot} = await fixture(t);
  const parent = path.join(dataRoot, 'writer-attempts');
  const pending = path.join(parent, 'a'.repeat(64));
  await fs.mkdir(pending, {recursive:true});
  await fs.mkdir(path.join(parent, 'b'.repeat(64))); // Interrupted before intent.
  await fs.writeFile(path.join(pending, 'intent.json'), JSON.stringify({action:'generate',topic:'Photo guide',requestId:'first'}));
  await fs.writeFile(path.join(pending, 'attempt.json'), JSON.stringify({threadId:'private-test-value'}));
  await fs.writeFile(path.join(pending, 'last-response.txt'), content);
  const before = await state();
  assert.equal(before.writerAttempts.length, 1);
  assert.doesNotMatch(JSON.stringify(before), /private-test-value|Organize the photos/);
  const {key,title} = before.writerAttempts[0];
  assert.match(title,/Photo guide/);
  await write('reconcile',{key:'..'},400);
  assert.equal((await write('reconcile',{key})).text,content);
  assert.equal((await write('reconcile',{key,acknowledge:true})).closed,true);
  assert.deepEqual((await state()).writerAttempts,[]);
  const retained = (await fs.readdir(parent)).find(name=>name.startsWith('reviewed-'));
  assert.equal(await fs.readFile(path.join(parent,retained,'last-response.txt'),'utf8'),content);
  await fs.mkdir(pending);
  await fs.writeFile(path.join(pending, 'intent.json'), JSON.stringify({action:'generate',topic:'Photo guide',requestId:'second'}));
  await write('reconcile',{key,acknowledge:true},400);
  assert.notEqual((await state()).writerAttempts[0].key,key);
  assert.deepEqual(calls,[]);
});

test('An edit cannot take over another page URL even if the resulting copy matches', async t => {
  const {write, input, state} = await fixture(t);
  const first = {...input, content, url:'https://example.com/a/'};
  const {page} = await write('save', first);
  const other = {...first, url:'https://example.com/b/'};
  await write('save',other);
  await write('video',{...other,pageId:page.id,revision:1},400);
  const data = await state();
  assert.deepEqual(data.pages.map(p=>p.url).sort(),[first.url,other.url]);
  assert.deepEqual(data.jobs,[]);
});

test('A busy or uncertain Writer call cannot start another model or lose a queued plan', async t => {
  const started = Promise.withResolvers();
  const release = Promise.withResolvers();
  let attempts = 0;
  const { write, input, idle, calls } = await fixture(t, {
    writeText: async () => {
      attempts++;
      started.resolve();
      await release.promise;
      throw Object.assign(new Error('Uncertain draft'),{code:'UNKNOWN_OUTCOME'});
    },
  });
  const pending = write('generate',{...input,config:{pipeline:true}},400);
  try {
    await started.promise;
    assert.match((await write('audit',{...input,content},400)).error,/busy/);
    await write('video',{...input,content});
    assert.deepEqual(calls,[]);
  } finally { release.resolve(); }
  assert.equal((await pending).code,'UNKNOWN_OUTCOME');
  await idle();
  assert.equal(attempts,1);
  assert.deepEqual(calls,['plan']);
});

test('The editor shows incomplete audits, missing evidence and actionable corrections', () => {
  const report = writerReport({simon:{audit:{
    status:'REVIEW_REQUIRED', counts:{total:1},
    findings:[{severity:'major',problem:'Unsupported year',fix:'Remove the year.'}],
    factRequests:[{question:'What year?', reason:'No source'}], claimChecks:[],
    questionCoverage:[], validationWarnings:['Invalid section'],
  }}});
  for (const phrase of ['REVIEW REQUIRED','Remove the year','What year?', 'Invalid section']) assert.ok(report.includes(phrase));
});

test('local zones need no model or brand and only visible passages travel to the video script', async t => {
  const { write, input, calls, state, idle } = await fixture(t);
  const intro = 'Dallas homeowners can compare two estimates by matching the listed materials.';
  const later = 'The second estimate lists flashing as a separate cost.';
  const content = '<nav><a href="/roof/">Roofing Dallas</a></nav><main><h1>Dallas roof estimates</h1><p>' +
    intro + ' Compare <a href="/roof/">Dallas Roofing</a> quotes. ' + 'Read the scope for each estimate. '.repeat(72) +
    '</p><h2>Line items</h2><p>' + later + '</p><p>Request a quote.</p></main>';
  await write('zones', {content}, 403, {headers:{'X-Studio-Token':''}});
  await write('zones', {content:' '}, 400);
  const {zones} = await write('zones', {content});
  assert.equal(calls.length, 0);
  assert.deepEqual((await state()).pages, []);
  assert.equal(zones.links[0].placement, 'nav');
  assert.equal(zones.links[0].mentions, 2);
  assert.equal(zones.sections[0].quote, intro);
  assert.equal(zones.sections[1].quote, later);
  assert.equal(zones.sections[1].zone, 'body');
  const {job, page, zones:saved} = await write('video', {...input, content});
  await idle();
  assert.deepEqual(calls, ['plan']);
  assert.equal(page.writer.content, content);
  assert.equal(saved.text, zones.text);
  assert.equal(job.page.content, zones.text);
  assert.equal(job.page.zoneMap.end, zones.zone1.end);
  assert.deepEqual(job.page.zoneMap.sections, zones.sections);
  assert.doesNotMatch(JSON.stringify(job.page), /Private brief note|Request a quote|Roofing Dallas|<main>/);
  const {buildPlanningPrompt} = await import('../src/providers/planning.mjs');
  const prompt = buildPlanningPrompt(job);
  assert.match(prompt,/Zone 1/);
  assert.ok(prompt.split('SOURCE CONTENT START')[0].includes(JSON.stringify(saved.zone1.text)));
  assert.ok(prompt.includes(later));
  assert.doesNotMatch(prompt,/Private brief note|Request a quote|Roofing Dallas/);
});

test('zone cards escape untrusted copy and distinguish repeated scene quotes', async () => {
  const {zonePanel} = await import('../public/writer.js');
  const {sceneOrigin} = await import('../public/ui-core.js');
  const {analyzeZones} = await import('../writer/index.mjs');
  const zones = analyzeZones('# Dallas\n\nQuotes vary. Quotes vary. &lt;script&gt; Visit [Roofing Dallas](/roof/).', {
    pageUrl: 'https://example.org/', brief: {siblingPages:[{topic:'Dallas Roofing', url:'https://example.org/roof/'}]}
  });
  const html = zonePanel(zones);
  assert.match(html, /Zone 1/);
  assert.match(html, /Dallas Roofing/);
  assert.match(html, /Roofing Dallas/);
  assert.match(html, /&lt;script&gt;/);
  assert.doesNotMatch(html, /<script>/);
  const page = { content:zones.text, zoneMap:{end:zones.zone1.end, sections:zones.sections} };
  assert.match(sceneOrigin(page,'Quotes vary.'),/more than once/);
  assert.match(sceneOrigin(page,'Visit Roofing Dallas.'),/Zone 1.*Dallas/);
  assert.match(sceneOrigin(page,'Missing.'),/not found/i);
  assert.match(sceneOrigin({content:'Legacy'},'Legacy'),/pinned page/);
});
