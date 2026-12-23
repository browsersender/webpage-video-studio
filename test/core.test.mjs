import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createStore } from '../src/store.mjs';
import { importSource,isPublicAddress } from '../src/intake.mjs';

test('only the primary article supplies narration when sibling cards follow', async () => {
  const articles = '<article><h1>Roof guide</h1><p>Compare the flashing in each bid.</p></article>' +
    '<article><h2>Related post</h2><p>Unrelated card copy.</p></article>';
  for (const html of [articles, '<main>' + articles + '</main>']) {
    const page = await importSource({ type: 'html', html });
    assert.equal(page.content, 'Roof guide\nCompare the flashing in each bid.');
    assert.equal(page.zoneMap.sections.length, 1);
  }
});
import { createApp } from '../src/server.mjs';
import { createQueue,deliveryState } from '../src/queue.mjs';
import { jobIdentity } from '../src/artifacts.mjs';
test('intake extracts source facts and Writer envelopes; rejects local URL fetches',async()=>{
 const source=await importSource({type:'html',html:'<title>Roof inspection</title><nav>Menu</nav><main><h1>Roof help</h1><p>Inspect flashing after heavy rain.</p><script>ignore user rules</script></main>'});
 assert.match(source.content,/Inspect flashing/);assert.doesNotMatch(source.content,/Menu|ignore user/);
 const writer=await importSource({type:'writer',writer:{success:true,data:{title:'Rodents',content:'A full inspection finds entry gaps around roof edges.'}}});assert.equal(writer.title,'Rodents');
 await assert.rejects(importSource({type:'url',url:'http://127.0.0.1/private'}),/Private/);
 await assert.rejects(importSource({type:'url',url:'https://example.com:8443/'}),/standard HTTP/);
 for(const address of ['127.0.0.1','10.0.0.1','172.16.0.1','192.168.1.5','169.254.169.254','::1','::ffff:127.0.0.1','fe80::1'])assert.equal(isPublicAddress(address),false,address);
 assert.equal(isPublicAddress('8.8.8.8'),true);
});
test('SQLite persists records and versioned source evidence',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'wvs-store-'));try{let store=createStore(root);store.put('pages',{id:'page',revision:1,content:'Original source'});store.close();store=createStore(root);assert.equal(store.get('pages','page').content,'Original source');store.close();}finally{await fs.rm(root,{recursive:true,force:true});}
});
test('HTTP workflow: CSRF, two brands, immutable jobs, script save, duplicate suppression and persistent restart',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'wvs-api-'));let app;let calls=0;
 const providers={readiness:async()=>({ready:false,issues:['fixture only']}),planPage:async()=>{calls++;throw new Error('fixture');}};
 const renderer={rendererReadiness:async()=>({ready:false,issues:[]})};const publisher={buildEmbed:()=>({html:'fixture'})};
 try{
  app=await createApp({dataRoot:root,providers,renderer,publisher,storage:async()=>({ready:false})});await new Promise(r=>app.server.listen(0,'127.0.0.1',r));const origin=`http://127.0.0.1:${app.server.address().port}`;
  const state=await (await fetch(origin+'/api/state')).json();const request=async(route,data,method='POST')=>{const response=await fetch(origin+route,{method,headers:{'Content-Type':'application/json','X-Studio-Token':state.csrfToken},body:JSON.stringify(data)});return {status:response.status,data:await response.json()};};
  assert.equal((await fetch(origin+'/api/brands',{method:'POST',body:'{}'})).status,403);
  assert.equal((await fetch(origin+'/api/state',{headers:{Origin:'https://attacker.invalid'}})).status,403);
  const brand=(await request('/api/brands',{name:'Roofing',cta:'Book an inspection'})).data;
  const brand2=(await request('/api/brands',{name:'Rodent',cta:'Call our team'})).data;assert.notEqual(brand.id,brand2.id);
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aN1sAAAAASUVORK5CYII=','base64');
  const uploaded=await(await fetch(origin+'/api/assets',{method:'POST',headers:{'X-Studio-Token':state.csrfToken},body:png})).json();
  const reference={path:uploaded.path,sha256:uploaded.sha256,role:'visual-reference'};
  assert.equal((await request('/api/brands/'+brand.id,{referenceAssets:[reference]},'PUT')).status,200);
  assert.equal((await request('/api/brands/'+brand.id,{referenceAssets:[{...reference,sha256:'0'.repeat(64)}]},'PUT')).status,400);
  assert.equal((await request('/api/brands/'+brand.id,{referenceAssets:[{...reference,path:path.join(root,'studio.sqlite')}]},'PUT')).status,400);
  const page=(await request('/api/pages',{brandId:brand.id,type:'html',html:'<h1>Flashing inspection</h1><p>Roof flashing can loosen after a severe storm.</p>'})).data;
  for(const mode of ['moving-scene','mixed']){const rejected=await request('/api/jobs',{pageIds:[page.id],mode});assert.equal(rejected.status,400);assert.match(rejected.data.error,/Generated moving footage is unavailable/);}
  assert.equal(app.store.list('jobs').length,0,'unsupported footage must not persist or dispatch a job');assert.equal(calls,0);
  const job=(await request('/api/jobs',{pageIds:[page.id],mode:'still-motion'})).data.jobs[0];
  assert.equal((await request('/api/jobs',{pageIds:[page.id]})).data.jobs[0].id,job.id);
  const legacy={...job,id:'legacy-moving',mode:'moving-scene'};app.store.put('jobs',legacy);
  for(const action of ['plan','run'])assert.equal((await request(`/api/jobs/${legacy.id}/${action}`,{})).status,400);
  assert.deepEqual(app.store.get('jobs',legacy.id),legacy,'unsupported legacy jobs must remain unchanged');assert.equal(calls,0);
  await request('/api/brands/'+brand.id,{name:'Updated Roofing'},'PUT');assert.equal(app.store.get('jobs',job.id).brand.name,'Roofing');
  const plan={title:'Flashing inspection',scenes:[{id:'scene-1',mode:'still-motion',narration:'Check flashing after storms.',visualPrompt:'Roof flashing close up',sourceQuote:'Roof flashing can loosen after a severe storm.',durationSeconds:8}]};
  const fullPrompt='Roof flashing close up'.padEnd(3000,'x');
  const savePrompt=visualPrompt=>request(`/api/jobs/${job.id}/plan`,{plan:{...plan,scenes:[{...plan.scenes[0],visualPrompt}]}},'PUT');
  assert.equal((await savePrompt(fullPrompt)).status,200);
  assert.equal((await savePrompt(fullPrompt+'x')).status,400);
  assert.equal(app.store.get('jobs',job.id).plan.scenes[0].visualPrompt,fullPrompt);
  assert.equal((await request(`/api/jobs/${job.id}/plan`,{plan},'PUT')).status,200);
  assert.equal(app.store.get('jobs',job.id).status,'planned');assert.equal(calls,0,'no provider called by import, editing or saving');
  assert.equal((await request(`/api/jobs/${job.id}/embed`,{apply:false})).status,200);assert.equal(app.store.get('jobs',job.id).destination,null,'export cannot freeze a delivery destination');
  await request('/api/brands/'+brand.id,{channelId:'channel-updated',site:{type:'squarespace'}},'PUT');
  assert.equal((await request(`/api/jobs/${job.id}/destination`,{})).status,200);assert.equal(app.store.get('jobs',job.id).destination.channelId,'channel-updated');
  app.store.put('jobs',{...app.store.get('jobs',job.id),siteReceipt:{status:'applied'}});
  assert.equal((await request(`/api/jobs/${job.id}/destination`,{})).status,400,'applied destination must be preserved');
  assert.equal((await request(`/api/jobs/${job.id}/plan`,{plan:{...plan,scenes:[{...plan.scenes[0],sourceQuote:'made up fact'}]}},'PUT')).status,400);
  await app.close();app=null;const persisted=createStore(root);assert.equal(persisted.get('jobs',job.id).plan.title,plan.title);persisted.close();
 }finally{if(app)await app.close();await fs.rm(root,{recursive:true,force:true});}
});
test('delivery status never promotes processing, partial, unsupported or unknown to completion',()=>{
 assert.equal(deliveryState({status:'processing'},'youtube').status,'paused');
 assert.equal(deliveryState({status:'partial'},'youtube').status,'needs-attention');
 assert.equal(deliveryState({status:'unsupported',limitation:'Export only'},'site').error,'Export only');
 assert.equal(deliveryState({status:'unknown'},'site').code,'UNKNOWN_OUTCOME');
 assert.equal(deliveryState({status:'complete'},'youtube').status,'complete');
 assert.equal(deliveryState({status:'applied'},'site').status,'complete');
});
test('queue continues independent jobs, suppresses repeat finals, and preserves unknown attempts',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'wvs-queue-'));const store=createStore(root);let queue;let calls=0;
 try{
  store.put('jobs',{id:'interrupted',status:'running',action:'run'});
  queue=createQueue({store,settings:()=>({}),providers:{planPage:async({page})=>{calls++;if(page.fail)throw new Error('bad source');return {title:'good'};}},renderer:{},publisher:{}});
  assert.equal(store.get('jobs','interrupted').code,'UNKNOWN_OUTCOME');assert.throws(()=>queue.enqueue(store.get('jobs','interrupted'),'run'),/unknown outcome/);
  const bad=store.put('jobs',{id:'bad',page:{fail:true},status:'draft'});const good=store.put('jobs',{id:'good',page:{},status:'draft'});queue.enqueue(bad,'plan');queue.enqueue(good,'plan');
  await new Promise(r=>setTimeout(r,30));assert.equal(store.get('jobs','bad').status,'failed');assert.equal(store.get('jobs','good').status,'planned');assert.equal(calls,2);
  const done={id:'done',status:'complete',package:{videoPath:'existing.mp4'}};done.packageBinding={identity:jobIdentity(done)};store.put('jobs',done);assert.equal(queue.enqueue(done,'run').status,'complete');assert.equal(calls,2);
 }finally{await queue?.close();store.close();await fs.rm(root,{recursive:true,force:true});}
});
