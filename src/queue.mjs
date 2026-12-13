import fs from 'node:fs/promises';
import path from 'node:path';
import { hash, now } from './store.mjs';
import { qualifyStorage, directoryBytes } from './storage.mjs';
import { invalidate, jobIdentity, bindPackage, verifyPackage, verifyMedia, fileEvidence } from './artifacts.mjs';
import { safeError } from './config.mjs';
export function deliveryState(receipt,kind){
  if(receipt.status===(kind==='site'?'applied':'complete'))return {status:'complete',error:null,code:null};
  if(receipt.status==='unknown')return {status:'needs-attention',code:'UNKNOWN_OUTCOME',error:'Delivery has an uncertain outcome. Check the saved attempt before resuming.'};
  if(receipt.status==='processing')return {status:'paused',code:null,error:null,progress:'YouTube is processing the uploaded video. Resume publication to check it and attach remaining assets.'};
  return {status:receipt.status==='failed'?'failed':'needs-attention',code:'DELIVERY_INCOMPLETE',error:receipt.limitation||`Delivery status: ${receipt.status}. The local media package remains available.`};
}
export function createQueue({store,settings,providers,renderer,publisher,storage=qualifyStorage}) {
  let busy=false,closing=false;let active=null;
  const update=(job,patch)=>store.put('jobs',{...store.get('jobs',job.id),...patch,updatedAt:now()});
  for(const job of store.list('jobs'))if(job.status==='running')update(job,{status:'needs-attention',error:'The app stopped during an operation. Reconcile its saved receipts before resuming.',code:'UNKNOWN_OUTCOME'});
  else if(job.status==='queued')update(job,{status:'paused',progress:'Saved queue is paused. Resume explicitly when ready.'});
  async function execute(job){
    const signal=active.controller.signal; const config=settings();
    const progress=message=>update(job,{progress:typeof message==='string'?message:JSON.stringify(message)});
    const checkpoint=receipt=>update(job,{publication:receipt});
    if(job.action==='plan'){
      const outputDir=path.join(store.root,'plans',job.id);await fs.mkdir(outputDir,{recursive:true});update(job,{planOutputDir:outputDir});
      const plan=await providers.planPage({job,page:job.page,brand:job.brand,mode:job.mode,outputDir,settings:config,signal});
      update(job,{...invalidate(job,plan),status:'planned',stage:'review',error:null});return;
    }
    if(job.action==='run'){
      if(!job.plan)throw new Error('Create and review a script before generating media.');
      const qualification=await storage(config);
      if(job.storageVolume&&JSON.stringify(job.storageVolume)!==JSON.stringify(qualification.volume))throw new Error('This job belongs to a different media volume. Reconnect its original volume before resuming.');
      if(qualification.volume)update(job,{storageVolume:qualification.volume});
      const outputDir=path.join(qualification.root,job.id,hash(job.plan).slice(0,16));await fs.mkdir(outputDir,{recursive:true});
      const mediaPath=path.join(outputDir,'media-receipt.json');let media;
      try{const receipt=JSON.parse(await fs.readFile(mediaPath,'utf8'));if(receipt.identity!==jobIdentity(job))throw new Error('Media receipt belongs to another job snapshot.');media=receipt.media;await verifyMedia(media,outputDir);const audio=await fileEvidence(outputDir,media.narration.path);if(audio.sha256!==receipt.audio.sha256)throw new Error('Narration changed after generation.');}catch(error){if(error.code!=='ENOENT')throw error;}
      if(!media){update(job,{stage:'media',outputDir});media=await providers.generateMedia({job,outputDir,settings:config,signal,onProgress:progress});await verifyMedia(media,outputDir);const audio=await fileEvidence(outputDir,media.narration.path);const temporary=mediaPath+'.tmp';await fs.writeFile(temporary,JSON.stringify({identity:jobIdentity(job),media,audio},null,2),{flag:'wx'});await fs.rename(temporary,mediaPath);}
      if(await directoryBytes(outputDir)>config.maxJobBytes)throw new Error('The job exceeded its media budget. Existing files were preserved.');
      update(job,{stage:'render',artifacts:media});
      const renderInput={job,media,outputDir:path.join(outputDir,'package'),settings:config,signal,onProgress:progress};
      const recovered=renderer.recoverPackage?await renderer.recoverPackage(renderInput):null;
      const pkg=recovered||await renderer.renderPackage(renderInput);
      if(await directoryBytes(outputDir)>config.maxJobBytes)throw new Error('The completed output exceeds the job budget. Raise the explicit ceiling before release.');
      const packageBinding=await bindPackage(job,pkg,outputDir);update(job,{package:pkg,packageBinding,status:'complete',stage:'package',error:null});return;
    }
    if(job.action==='publish'){
      if(!job.package)throw new Error('Create a complete package before publishing.');
      await verifyPackage(job);
      const receipt=await publisher.publishYouTube({job:{...job,brand:{...job.brand,...job.destination}},package:job.package,settings:config,signal,onCheckpoint:checkpoint});
      update(job,{publication:receipt,stage:'publication',...deliveryState(receipt,'youtube')});return;
    }
    if(job.action==='embed'){
      const receipt=await publisher.publishSite({job:{...job,brand:{...job.brand,...job.destination}},publication:job.publication,settings:config,signal,onCheckpoint:r=>update(job,{siteReceipt:r})});
      update(job,{siteReceipt:receipt,stage:'site',...deliveryState(receipt,'site')});return;
    }
    throw new Error('Unknown job action.');
  }
  async function drain(){if(busy||closing)return;busy=true;try{
    let next;while(!closing&&(next=store.list('jobs').reverse().find(j=>j.status==='queued'))){active={id:next.id,controller:new AbortController()};update(next,{status:'running',attempts:(next.attempts||0)+1,error:null});try{await execute(next);}catch(e){const latest=store.get('jobs',next.id);const uncertain=e.code==='UNKNOWN_OUTCOME'||(active.controller.signal.aborted&&(['publish','embed'].includes(next.action)||latest.stage==='media'));update(next,{status:uncertain?'needs-attention':active.controller.signal.aborted?'cancelled':'failed',error:safeError(e.message),code:uncertain?'UNKNOWN_OUTCOME':e.code||'FAILED'});}finally{active=null;}}
  }finally{busy=false;}}
  return {
    // Interactive writing uses the same single provider slot as the video queue.
    async withWriter(work) {
      if (busy || closing) throw new Error('Studio is busy. Wait for the current operation to finish before writing or auditing.');
      busy = true;
      active = { controller: new AbortController() };
      try { return await work(active.controller.signal); }
      finally { active = null; busy = false; queueMicrotask(drain); }
    },
    enqueue(job,action){if(['running','queued','reconciling'].includes(job.status))throw new Error('This job is already queued or running.');if(job.code==='UNKNOWN_OUTCOME')throw new Error('This attempt has an unknown outcome. Inspect and reconcile its receipt before repeating it.');if(action==='run'&&job.package&&job.packageBinding?.identity===jobIdentity(job))return job;const result=update(job,{action,status:'queued',error:null,code:null});queueMicrotask(drain);return result;},
    cancel(job){if(active?.id===job.id){active.controller.abort();return update(job,{progress:'Cancelling at the next safe boundary.'});}return update(job,{status:'cancelled'});},
    start:()=>queueMicrotask(drain),
    async close(){closing=true;active?.controller.abort();while(busy)await new Promise(r=>setTimeout(r,25));},
    get busy(){return busy;}
  };
}
