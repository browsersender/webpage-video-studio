import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createStore } from '../src/store.mjs';
import { createQueue } from '../src/queue.mjs';
import { bindPackage,verifyPackage,invalidate } from '../src/artifacts.mjs';
async function fixture(fn){const root=await fs.mkdtemp(path.join(os.tmpdir(),'wvs-recovery-'));const store=createStore(root);try{await fn(root,store);}finally{store.close();await fs.rm(root,{recursive:true,force:true});}}
test('versions cannot be overwritten and stale current revisions fail atomically',()=>fixture(async(_root,store)=>{
 store.version('brands',{id:'brand',revision:1,name:'Original'});
 assert.throws(()=>store.version('brands',{id:'brand',revision:1,name:'Overwrite'}),/Version conflict/);
 assert.throws(()=>store.put('brandVersions',{id:'brand:1',name:'Overwrite'}));
 assert.equal(store.get('brands','brand').name,'Original');assert.equal(store.get('brandVersions','brand:1').name,'Original');
}));
test('startup pauses queued work; replanning invalidates and archives old package',()=>fixture(async(_root,store)=>{
 let calls=0;store.put('jobs',{id:'saved',status:'queued',action:'plan'});
 const job=store.put('jobs',{id:'replan',status:'complete',plan:{title:'Old'},package:{videoPath:'old.mp4'},publication:{video:{id:'old'}},packageBinding:{identity:'old'}});
 const queue=createQueue({store,settings:()=>({}),providers:{planPage:async()=>{calls++;return {title:'New'};}},renderer:{},publisher:{}});
 try{queue.start();await new Promise(r=>setTimeout(r,20));assert.equal(calls,0);assert.equal(store.get('jobs','saved').status,'paused');queue.enqueue(job,'plan');await new Promise(r=>setTimeout(r,20));const after=store.get('jobs','replan');assert.equal(after.plan.title,'New');assert.equal(after.package,null);assert.equal(after.publication,null);assert.equal(after.history[0].package.videoPath,'old.mp4');}finally{await queue.close();}
}));
test('package hashes and snapshot binding detect changed files before reuse',()=>fixture(async(root)=>{
 const pkg={directory:root};for(const [key,name]of Object.entries({videoPath:'video.mp4',thumbnailPath:'thumbnail.jpg',captionsPath:'captions.srt',manifestPath:'manifest.json'})){pkg[key]=path.join(root,name);await fs.writeFile(pkg[key],'synthetic fixture');}
 const job={id:'job',page:{sourceHash:'a'},brand:{name:'brand'},plan:{title:'plan'},package:pkg};job.packageBinding=await bindPackage(job,pkg,root);assert.equal(await verifyPackage(job),true);
 await fs.writeFile(pkg.videoPath,'corrupted file');await assert.rejects(verifyPackage(job),/content changed/);
 job.plan.title='edited';await assert.rejects(verifyPackage(job),/does not match/);
}));
test('an uncertain attempt cannot be reset by changing actions',()=>fixture(async(_root,store)=>{
 const job=store.put('jobs',{id:'unknown',status:'needs-attention',action:'publish',code:'UNKNOWN_OUTCOME'});const queue=createQueue({store,settings:()=>({}),providers:{},renderer:{},publisher:{}});
 try{for(const action of ['plan','run','publish','embed'])assert.throws(()=>queue.enqueue(job,action),/unknown outcome/);assert.equal(store.get('jobs','unknown').code,'UNKNOWN_OUTCOME');}finally{await queue.close();}
}));
test('scene revision retains prior media directories for verified selective reuse',()=>{
 const job={id:'job',outputDir:'C:/owned/job/first',priorMediaDirectories:['C:/owned/job/older'],plan:{title:'Old'}};
 const revised=invalidate(job,{title:'New'});
 assert.equal(revised.outputDir,null);assert.deepEqual(revised.priorMediaDirectories,['C:/owned/job/older','C:/owned/job/first']);
 assert.equal(job.outputDir,'C:/owned/job/first');assert.equal(revised.package,null);
});
