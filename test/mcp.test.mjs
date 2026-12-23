import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { createApp } from '../src/server.mjs';
import { connect } from '../scripts/check-mcp.mjs';
import { operations } from '../src/mcp/operations.mjs';
import { ElicitRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { readWebpage } from '../src/mcp/studio.mjs';

test('URL intake retains menu anchor evidence outside extracted article text',async()=>{
  const url='https://example.org/guide/';
  const brief={siblingPages:[{topic:'Dallas roofing',role:'service',url:'https://example.org/dallas/'}]};
  const html='<nav><a href="/dallas/">Roofing Dallas</a></nav><main>Compare <a href="/dallas/">Dallas roofing</a> estimates.</main>';
  const page=await readWebpage({url,brief},async()=>({url,html}));
  assert.equal(page.content,'Compare Dallas roofing estimates.');
  assert.equal(page.firstLinks[0].placement,'nav');
  assert.equal(page.firstLinks[0].mentions,2);
  assert.equal(page.firstLinks[0].matchesRoot,false);
});

test('slow calls use the original operation and return its result once',async()=>{
  const work=operations(5);
  const result=Promise.withResolvers();
  let calls=0;
  const ticket=await work.start(()=>{calls++;return result.promise;});
  assert.equal(ticket.status,'running');
  assert.equal((await work.poll(ticket)).operationId,ticket.operationId);
  result.resolve('ready');
  assert.equal(await work.poll(ticket),'ready');
  await assert.rejects(work.poll(ticket),/expired/);
  assert.equal(calls,1);
});

async function session(t,port,confirm) {
  const client = await connect(undefined,undefined,port ? {WRITER_STUDIO_PORT:String(port)} : {},
    confirm ? {capabilities:{elicitation:{form:{}}}} : {});
  if(confirm) client.setRequestHandler(ElicitRequestSchema,confirm);
  t.after(()=>client.close());
  const {tools} = await client.listTools();
  assert(!tools.some(t=>/publish|embed|settings|shell|token/.test(t.name)));
  assert(tools.find(t=>t.name==='check_copy').annotations.readOnlyHint);
  assert.equal(tools.find(t=>t.name==='render_video').annotations.readOnlyHint,false);
  return async(name,args={},reject=false)=>{
    const reply = await client.callTool({name,arguments:args});
    const text = reply.content[0].text;
    assert.equal(Boolean(reply.isError),reject,text.slice(0,300));
    assert.doesNotMatch(text,/csrfToken|private-receipt|secret-setting/);
    return reject ? text : JSON.parse(text);
  };
}

test('MCP over stdio runs offline without Studio, checks facts, renders a linked copy and separates citations',async t=>{
  const call=await session(t);
  const demo=await call('writer_demo');
  assert.equal(demo.opening.characters,518);
  assert.equal(demo.withNavigation.placement,'nav');
  const result=await call('check_copy',{content:'<nav>Conditions apply.</nav><p>Booking is open.</p>',brief:{protectedText:['Conditions apply.']}});
  assert.equal(result.validation.ok,false);
  await call('read_webpage',{url:'http://127.0.0.1/'},true);
  await call('research_neighborhood',{city:'other',name:'sample'},true);
  await call('check_copy',{content:'Hello',path:'file.txt'},true);
  const html='<main>Guide</main>';
  const report=await call('plan_links',{origin:'https://example.org',focus:'/',pages:[
    {path:'/',root:'Home',kind:'hub',html,related:['/dallas/']},
    {path:'/dallas/',root:'Dallas roofing',kind:'guide',html,parent:'/'},
  ]});
  assert.equal(report.before.reachable,1);
  assert.equal(report.after.reachable,2);
  assert.equal(report.after.returnable,2);
  assert.match(report.updatedHtml,/href="\/dallas\/">Dallas roofing/);
  const params={keyword:'storm damage',city:'Allen'};
  const captureJson=JSON.stringify({...params,has_overview:true,overview_snippet:'Acme offers inspections',sources:[{url:'https://other.org/'}]});
  const vis=await call('overview_report',{...params,captureJson,brands:['Acme'],domains:['example.org']});
  assert.deepEqual(vis.matchedBrands,['Acme']);
  assert.deepEqual(vis.citedDomains,[]);
  assert.equal(vis.organicPositions,null);
});

test('MCP shares the Studio library, protects revisions and checks the reviewed script at enqueue',async t=>{
  const dataRoot=await mkdtemp(path.join(tmpdir(),'writer-mcp-'));
  const content='Compare the flashing on the same photo before accepting either estimate.';
  let storageCalls=0;
  const scene={id:'one',narration:content,sourceQuote:content,visualPrompt:'A pair of estimates.',durationSeconds:10,mode:'still-motion'};
  const app=await createApp({dataRoot,providers:{
    readiness:async()=>({ready:true,dispatch:{planning:true,images:true,narration:true}}),
    writeText:async()=>content,
    planPage:async()=>({title:'Example',scenes:[scene],narration:content,mode:'still-motion'}),
  },renderer:{rendererReadiness:async()=>({ready:true})},publisher:{},
  storage:async()=>{storageCalls++;throw Error('Test storage unavailable');}});
  app.server.listen(0,'127.0.0.1');
  await once(app.server,'listening');
  t.after(async()=>{await app.close();await rm(dataRoot,{recursive:true,force:true});});
  let confirm=()=>({action:'decline'});
  const call=await session(t,app.server.address().port,req=>confirm(req));
  assert.equal((await call('studio_start')).started,false);
  const brand=await call('create_brand',{name:'Fixture Roofing'});
  const input={topic:'Estimate guide',brandId:brand.id,brandRevision:brand.revision};
  assert.equal((await call('write_page',input)).content,content);
  const saved=await call('save_page',{...input,content});
  assert.equal((await call('studio_library')).pages.items[0].id,saved.page.id);
  const opened=await call('read_page',{pageId:saved.page.id});
  assert.equal(opened.content,content);
  assert.equal(opened.revision,1);
  const unchanged=await call('save_page',{...opened,brandRevision:brand.revision});
  assert.equal(unchanged.page.revision,1);
  const page={...input,content,pageId:saved.page.id,revision:1};
  await call('save_page',{...page,revision:2},true);
  await call('plan_video',{...page,brief:{protectedText:['Missing text']}},true);
  assert.equal(app.store.list('jobs').length,0);
  const {job}=await call('plan_video',page);
  const jobId=job.id;
  const idle=async()=>{for(let i=0;i<100 && app.queue.busy;i++) await sleep(10);};
  await idle();
  const get=()=>app.store.get('jobs',jobId);
  const first=await call('video_status',{jobId});
  assert.equal(first.scenes[0].sourceQuote,content);
  const reviewed={jobId,reviewId:first.reviewId};
  await call('render_video',{...reviewed,approved:true},true);
  assert.match(await call('render_video',reviewed,true),/declined/);
  const unattended=await session(t,app.server.address().port);
  assert.match(await unattended('render_video',reviewed,true),/cannot ask/);
  confirm=()=>{
    app.store.put('jobs',{...get(),publication:{sessionUrl:'private-receipt'},plan:{...get().plan,scenes:[{...scene,narration:'Compare two estimates.'}]}});
    return {action:'accept',content:{render:true}};
  };
  assert.match(await call('render_video',reviewed,true),/Inspect it again/);
  assert.equal(storageCalls,0);
  const current=await call('video_status',{jobId});
  assert.notEqual(current.reviewId,first.reviewId);
  confirm=()=>({action:'accept',content:{render:true}});
  const accepted=await call('render_video',{...reviewed,reviewId:current.reviewId});
  assert.equal(accepted.status,'queued');
  await idle();
  assert.equal(storageCalls,1);
  assert.equal((await call('video_status',{jobId})).status,'failed');
  await call('render_video',{...reviewed,reviewId:current.reviewId},true);
  assert.equal(storageCalls,1);
});
