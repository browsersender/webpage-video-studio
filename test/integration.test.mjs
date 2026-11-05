import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { promisify } from 'node:util';
import { execFile } from 'node:child_process';
import { createApp } from '../src/server.mjs';
import { hash } from '../src/store.mjs';
import * as renderer from '../src/render/index.mjs';
const exec=promisify(execFile);
test('HTTP-to-queue-to-real-FFmpeg package and range downloads; synthetic provider, no external calls',{timeout:120000},async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'wvs-integrated-'));let app;let generated=0;
 const providers={readiness:async()=>({ready:false,issues:['Synthetic test provider']}),generateMedia:async({job,outputDir})=>{
  generated++;const image=path.join(outputDir,'synthetic.png'),audio=path.join(outputDir,'synthetic.wav');
  await exec('ffmpeg',['-v','error','-nostdin','-n','-f','lavfi','-i','color=c=teal:s=1920x1080:d=0.1','-frames:v','1',image],{windowsHide:true,timeout:30000});
  await exec('ffmpeg',['-v','error','-nostdin','-n','-f','lavfi','-i','sine=frequency=440:sample_rate=48000:duration=2','-c:a','pcm_s16le',audio],{windowsHide:true,timeout:30000});
  return {scenes:[{id:job.plan.scenes[0].id,kind:'image',path:image,durationSeconds:2,sha256:hash(await fs.readFile(image))}],narration:{path:audio,durationSeconds:2,cues:[{start:0,end:2,text:'Synthetic integration caption.'}]},receipts:[]};
 }};
 try{
  app=await createApp({dataRoot:path.join(root,'state'),providers,renderer,publisher:{},storage:async()=>({root:path.join(root,'media')})});await new Promise(r=>app.server.listen(0,'127.0.0.1',r));const origin=`http://127.0.0.1:${app.server.address().port}`;const state=await(await fetch(origin+'/api/state')).json();
  const post=async(route,data,method='POST')=>{const response=await fetch(origin+route,{method,headers:{'Content-Type':'application/json','X-Studio-Token':state.csrfToken},body:JSON.stringify(data)});const result=await response.json();assert.ok(response.ok,JSON.stringify(result));return result;};
  const brand=await post('/api/brands',{name:'Synthetic test brand',cta:'Read the guide.'});const page=await post('/api/pages',{brandId:brand.id,type:'html',html:'<h1>Fixture guide</h1><p>This is a synthetic integration fixture for the local app.</p>'});const job=(await post('/api/jobs',{pageIds:[page.id]})).jobs[0];
  await post(`/api/jobs/${job.id}/plan`,{plan:{title:'Synthetic integration',scenes:[{id:'scene1',mode:'still-motion',durationSeconds:8,narration:'Synthetic integration caption.',visualPrompt:'Synthetic teal field',sourceQuote:'This is a synthetic integration fixture for the local app.'}]}},'PUT');
  await post(`/api/jobs/${job.id}/run`,{});let current;
  for(let i=0;i<300;i++){current=await(await fetch(origin+`/api/jobs/${job.id}`)).json();if(!['running','queued'].includes(current.status))break;await new Promise(r=>setTimeout(r,100));}
  assert.equal(current.status,'complete',current.error);assert.equal(generated,1);assert.ok(current.packageBinding);
  const video=await fetch(origin+`/api/jobs/${job.id}/files/video`,{headers:{Range:'bytes=0-31'}});assert.equal(video.status,206);assert.match(video.headers.get('content-disposition'),/video\.mp4/);assert.match(Buffer.from(await video.arrayBuffer()).toString('ascii'),/ftyp/);
  const thumbnail=await fetch(origin+`/api/jobs/${job.id}/files/thumbnail`);assert.equal(thumbnail.headers.get('content-type'),'image/jpeg');await thumbnail.arrayBuffer();
  const captions=await(await fetch(origin+`/api/jobs/${job.id}/files/captions`)).text();assert.match(captions,/Synthetic integration caption/);
  const vttResponse=await fetch(origin+`/api/jobs/${job.id}/files/captions.vtt`);assert.match(vttResponse.headers.get('content-type'),/text\/vtt/);const vtt=await vttResponse.text();assert.match(vtt,/^WEBVTT/);assert.match(vtt,/00:00:00\.000 --> 00:00:02\.000/);
  await post(`/api/jobs/${job.id}/run`,{});assert.equal(generated,1,'unchanged finals do not generate again');
  assert.ok((await fs.stat(current.package.videoPath)).size<20*1024*1024,'bounded synthetic output');
 }finally{if(app)await app.close();assert.ok(path.resolve(root).startsWith(path.resolve(os.tmpdir())+path.sep));await fs.rm(root,{recursive:true,force:true});}
});
