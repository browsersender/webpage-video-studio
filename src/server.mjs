import http from 'node:http';
import fs from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { createStore,id,hash,now } from './store.mjs';
import { importSource } from './intake.mjs';
import { createWriter } from './writer.mjs';
import { pendingWrites, reviewWrite } from './providers/writing.mjs';
import { ASPECT_RATIOS, CAMERA_MOVES, RENDER_STYLES } from './providers/planning.mjs';
import { buildInteractiveStoryboard } from './render/storyboard.mjs';
import { summarizeSiteMemory } from '../writer/lib/site-memory.mjs';
import pkg from '../package.json' with { type: 'json' };
import { defaults,contained,qualifyStorage,directoryBytes } from './storage.mjs';
import { createQueue } from './queue.mjs';
import { invalidate,verifyPackage,bindPackage,fileEvidence,jobIdentity } from './artifacts.mjs';
import { validateConfig,settingsSchema,brandSchema,safeError,unavailableVideoMessage } from './config.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const json=(res,status,data)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data));};
async function body(req,limit=2*1024*1024,raw=false){let count=0;const chunks=[];for await(const chunk of req){count+=chunk.length;if(count>limit)throw new Error('Request exceeds the size limit.');chunks.push(chunk);}const bytes=Buffer.concat(chunks);return raw?bytes:JSON.parse(bytes.toString('utf8')||'{}');}
function required(value,label,limit=1000){
  if(typeof value!=='string'||!value.trim()||value.length>limit)throw new Error(`${label} is required (maximum ${limit.toLocaleString('en-US')} characters).`);
  return value.trim();
}
export async function createApp({dataRoot=process.env.STUDIO_DATA_ROOT||path.join(root,'.local'),providers,renderer,publisher,storage}={}) {
  providers??=await import('./providers/index.mjs');renderer??=await import('./render/index.mjs');publisher??=await import('./publish/index.mjs');
  const store=createStore(dataRoot); const token=randomBytes(32).toString('hex');
  const settings=()=>{const {motionRuntime,...saved}=store.get('settings','local')||{};return {...defaults,...saved};};
  async function reserveLocal(bytes){if(await directoryBytes(dataRoot)+bytes>64*1024*1024)throw new Error('Local app state has reached its 64 MiB ceiling. Preserve and archive completed work before adding more.');}
  const queue=createQueue({store,settings,providers,renderer,publisher,...(storage?{storage}:{})});
  function jobForPage(page) {
    // Source notes, structured briefs and unprocessed HTML stay in Writer.
    const { writer, ...snapshot } = page;
    const brand = store.get('brands', page.brandId);
    const mode = 'still-motion';
    const fingerprint = hash({source: page.sourceHash, brand, mode});
    const existing = store.list('jobs').find(job => job.fingerprint === fingerprint && job.pageId === page.id);
    if (existing) return existing;
    return store.put('jobs', {
      id: id(), pageId: page.id, brandId: brand.id, page: snapshot, brand, mode, fingerprint,
      status: 'draft', stage: 'script', attempts: 0, createdAt: now(), updatedAt: now(),
    });
  }
  const writer = createWriter({store, queue, providers, settings, reserveLocal, jobForPage});
  const attemptsDir = path.join(store.root, 'writer-attempts');
  const getJob=key=>{const job=store.get('jobs',key);if(!job)throw new Error('Job not found.');return job;};
  const editable=job=>{if(job.code==='UNKNOWN_OUTCOME')throw new Error('Reconcile the uncertain attempt before editing its plan.');if(['running','queued','reconciling'].includes(job.status))throw new Error('Cancel the active job before editing.');};
  let readinessCache=null;
  async function readiness(){if(readinessCache&&Date.now()-readinessCache.at<60000)return readinessCache.value;const config=settings();const values=await Promise.allSettled([providers.readiness(config),renderer.rendererReadiness(config),(storage||qualifyStorage)(config)]);const value=Object.fromEntries(values.map((v,i)=>[['providers','renderer','storage'][i],v.status==='fulfilled'?v.value:{ready:false,issues:[v.reason.message]}]));readinessCache={at:Date.now(),value};return value;}
  const server=http.createServer(async(req,res)=>{
    res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; media-src 'self'; connect-src 'self'; frame-src https://www.youtube-nocookie.com https://www.youtube.com; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
    try{
      const host=req.headers.host||'';if(!/^127\.0\.0\.1:\d+$/.test(host)&&!/^localhost:\d+$/.test(host)){json(res,403,{error:'Local host required.'});return;}
      if(!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress)){json(res,403,{error:'Loopback connection required.'});return;}
      const url=new URL(req.url,`http://${host}`);const route=decodeURIComponent(url.pathname);
      if(req.headers.origin&&req.headers.origin!==`http://${host}`){json(res,403,{error:'Cross-origin requests are not accepted.'});return;}
      if(!['GET','HEAD'].includes(req.method)&&req.headers['x-studio-token']!==token){json(res,403,{error:'Refresh the app before making changes.'});return;}
      if(route==='/api/health'&&req.method==='GET'){json(res,200,{product:pkg.name,version:pkg.version,pid:process.pid,installation:hash(root)});return;}
      if(route==='/api/assistant'&&req.method==='GET'){
        // Keep provider settings, publication receipts and full drafts out of the tool catalog.
        const summary = {
          brands: store.list('brands').map(({id,name,revision})=>({id,name,revision})),
          pages: store.list('pages').map(({id,brandId,title,revision})=>({id,brandId,title,revision})),
          jobs: store.list('jobs').map(({id,pageId,status,stage})=>({id,pageId,status,stage})),
        };
        json(res,200,{summary,csrfToken:token});return;
      }
      const memoryRead = route.match(/^\/api\/assistant\/memory\/([\da-f-]{36})$/i);
      if (memoryRead && req.method==='GET') {
        const brand = store.get('brands', memoryRead[1]);
        if (!brand) throw Error('Brand not found.');
        const excludePageId = url.searchParams.get('excludePageId') || null;
        const brandPages = store.list('pages').filter(p => p.brandId === brand.id);
        json(res, 200, { brandId: brand.id, brandName: brand.name, ...summarizeSiteMemory(brandPages, { excludePageId }), pages: brandPages.map(p => ({ id: p.id, title: p.title, url: p.url, content: p.writer?.content ?? p.content })) });
        return;
      }
      const pageRead = route.match(/^\/api\/assistant\/pages\/([\da-f-]{36})$/i);
      if (pageRead && req.method==='GET') {
        const page = store.get('pages',pageRead[1]);
        if (!page) throw Error('Page not found.');
        const {id,brandId,title,url,revision,writer} = page;
        json(res,200,{id,brandId,title,url,revision,content:writer?.content ?? page.content,
          type:writer?.type,config:writer?.config});
        return;
      }
      if(route==='/api/state'&&req.method==='GET'){json(res,200,{product:pkg.name,version:pkg.version,brands:store.list('brands'),pages:store.list('pages'),jobs:store.list('jobs'),settings:settings(),readiness:await readiness(),writerAttempts:queue.busy?[]:await pendingWrites(attemptsDir),csrfToken:token});return;}
      if (route === '/api/universal-writer/reconcile' && req.method === 'POST') {
        const input = await body(req, 1024);
        const data = await queue.withWriter(() => reviewWrite(attemptsDir, input));
        json(res, 200, { success: true, data });
        return;
      }
      const writerRoute = route.match(/^\/api\/universal-writer\/(generate|audit|zones|save|video)$/);
      if (writerRoute && req.method === 'POST') {
        const data = await writer(writerRoute[1], await body(req, 1024 * 1024));
        json(res, 200, { success: true, data });
        return;
      }
      if(route==='/api/settings'&&req.method==='PUT'){
        const input=validateConfig(await body(req),settingsSchema,'settings');const next={...settings(),...input,id:'local'};
        function checkSecrets(value){for(const [key,v] of Object.entries(value||{})){if(/token|secret|password|apiKey/i.test(key)&&!/Env$/.test(key))throw new Error('Store credentials in environment variables and provide only their variable names.');if(/Env$/.test(key)&&v&&!/^[A-Za-z_][A-Za-z0-9_]*$/.test(v))throw new Error('Use a valid environment variable name.');if(v&&typeof v==='object')checkSecrets(v);}}checkSecrets(input);
        for(const [key,min,max]of [['maxMediaBytes',1048576,1099511627776],['maxJobBytes',1048576,10737418240],['reservePercent',10,90],['retentionDays',1,365]])if(!Number.isFinite(Number(next[key]))||next[key]<min||next[key]>max)throw new Error(`Invalid ${key}.`);else next[key]=Number(next[key]);
        next.concurrency=1;if(next.maxJobBytes>next.maxMediaBytes)throw new Error('Job budget must fit the total media budget.');
        store.put('settings',next);readinessCache=null;json(res,200,next);return;
      }
      if(route==='/api/assets'&&req.method==='POST'){
        const bytes=await body(req,5*1024*1024,true);const png=bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));const jpg=bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
        if(!png&&!jpg)throw new Error('Upload a PNG or JPEG image.');
        await reserveLocal(bytes.length);
        const dir=path.join(dataRoot,'assets');await fs.mkdir(dir,{recursive:true});const filename=hash(bytes)+(png?'.png':'.jpg');const full=path.join(dir,filename);await fs.writeFile(full,bytes,{flag:'wx'}).catch(e=>{if(e.code!=='EEXIST')throw e;});json(res,201,{path:full,sha256:hash(bytes),url:`/assets/${filename}`});return;
      }
      if((route==='/api/brands'&&req.method==='POST')||(/^\/api\/brands\/[^/]+$/.test(route)&&req.method==='PUT')){
        const input=validateConfig(await body(req),brandSchema,'brand');const previous=req.method==='PUT'?store.get('brands',route.split('/').pop()):null;
        if(req.method==='PUT'&&!previous)throw new Error('Brand not found.');
        const brand={colors:{primary:'#126a61',accent:'#d88b28'},durationSeconds:60,cta:'',...previous,...input,id:previous?.id||id(),name:required(input.name??previous?.name,'Brand name'),revision:(previous?.revision||0)+1,updatedAt:now()};
        if(brand.logoPath&&!contained(path.join(dataRoot,'assets'),brand.logoPath))throw new Error('Upload the brand logo through this app.');
        if(brand.referenceAssets?.length>5)throw new Error('Use at most five brand reference photos.');
        for(const reference of brand.referenceAssets||[]){const evidence=await fileEvidence(path.join(dataRoot,'assets'),reference.path);if(reference.sha256!==evidence.sha256)throw new Error('Reference photo changed. Upload it again.');}
        if(brand.visibility&&!['private','unlisted','public'].includes(brand.visibility))throw new Error('Choose private, unlisted or public.');
        if(brand.durationSeconds!==undefined&&(!Number.isFinite(Number(brand.durationSeconds))||brand.durationSeconds<10||brand.durationSeconds>300))throw new Error('Video duration must be between 10 and 300 seconds.');
        for(const color of Object.values(brand.colors||{}))if(!/^#[\da-f]{6}$/i.test(color))throw new Error('Use six-digit hex brand colors.');
        if(previous&&input.revision!==undefined&&input.revision!==previous.revision)throw new Error('Brand changed in another window. Refresh before saving.');await reserveLocal(Buffer.byteLength(JSON.stringify(brand))*2);store.version('brands',brand);json(res,200,brand);return;
      }
      if(route==='/api/pages'&&req.method==='POST'){
        const input=await body(req);if(!store.get('brands',input.brandId))throw new Error('Choose a saved brand.');
        const source=await importSource(input);const old=store.list('pages').find(p=>p.brandId===input.brandId&&(source.url?p.url===source.url:p.sourceHash===source.sourceHash));
        if(old?.sourceHash===source.sourceHash){json(res,200,old);return;}
        await reserveLocal(Buffer.byteLength(JSON.stringify(source))*3);
        const page={...source,id:old?.id||id(),brandId:input.brandId,revision:(old?.revision||0)+1,updatedAt:now()};store.version('pages',page);json(res,201,page);return;
      }
      if(route==='/api/jobs'&&req.method==='POST'){
        const input=await body(req);if(!Array.isArray(input.pageIds)||!input.pageIds.length||input.pageIds.length>100)throw new Error('Select between 1 and 100 pages.');const mode=input.mode||'still-motion';if(mode!=='still-motion')throw new Error(unavailableVideoMessage);
        const pages=input.pageIds.map(key=>{const p=store.get('pages',key);if(!p)throw new Error('Page not found.');return p;});
        await reserveLocal(Buffer.byteLength(JSON.stringify(pages))*3);
        const jobs=pages.map(jobForPage);json(res,201,{jobs});return;
      }
      const match=route.match(/^\/api\/jobs\/([^/]+)(?:\/(.*))?$/);
      if(match){let job=getJob(match[1]);const action=match[2];
        if(!action&&req.method==='GET'){json(res,200,job);return;}
        if(action==='destination'&&req.method==='POST'){
          editable(job);
          if(job.siteReceipt&&!['unsupported','stale','exported'].includes(job.siteReceipt.status))throw new Error('The existing site attempt must retain its destination. Reconcile it before another placement.');
          const current=store.get('brands',job.brandId);const destination=Object.fromEntries(Object.entries(current).filter(([k])=>['channelId','visibility','site','youtube'].includes(k)||/Env$/.test(k)));
          const youtubeStarted=Boolean(job.publication?.video?.id||job.publication?.upload?.sessionUrl||job.publication?.upload?.transferAttempts);
          if(youtubeStarted)for(const key of ['channelId','visibility','youtube','youtubeCredentialEnv','credentialEnv']){delete destination[key];if(job.destination?.[key]!==undefined)destination[key]=job.destination[key];}
          job=store.put('jobs',{...job,destination,publication:youtubeStarted?job.publication:null,siteReceipt:null,deliveryHistory:[...(job.deliveryHistory||[]),{publication:job.publication,siteReceipt:job.siteReceipt,destination:job.destination,at:now()}],code:null,error:null,status:job.package?'complete':job.status,updatedAt:now()});json(res,200,job);return;
        }
        if(action==='reconcile'&&req.method==='POST'){
          if(['running','queued','reconciling'].includes(job.status))throw new Error('Wait for the active operation before reconciling.');
          store.put('jobs',{...job,status:'reconciling'});
          try{
            let result,safe=false,finished=false;
            const bound={...job,brand:{...job.brand,...job.destination}};
            if(job.action==='publish'){
              await verifyPackage(job);result=await publisher.reconcilePublication({job:bound,settings:settings(),onCheckpoint:r=>store.put('jobs',{...store.get('jobs',job.id),publication:r})});safe=result.reconciliation?.resumeAllowed===true;
            }else if(job.action==='embed'){
              result=await publisher.reconcileSite({job:bound,publication:job.publication,settings:settings(),onCheckpoint:r=>store.put('jobs',{...store.get('jobs',job.id),siteReceipt:r})});safe=result.reconciliation?.resumeAllowed===true;finished=result.status==='applied';
            }else if(job.action==='plan'&&job.planOutputDir&&providers.reconcilePlan){
              result=await providers.reconcilePlan({job,outputDir:job.planOutputDir,settings:settings()});safe=result.safeToResume===true;if(result.plan){store.put('jobs',invalidate(store.get('jobs',job.id),result.plan));finished=true;}
            }else if(job.outputDir){
              const recovered=renderer.recoverPackage?await renderer.recoverPackage({job,outputDir:path.join(job.outputDir,'package'),settings:settings()}):null;
              if(recovered){const packageBinding=await bindPackage(job,recovered,job.outputDir);store.put('jobs',{...store.get('jobs',job.id),package:recovered,packageBinding});finished=true;result={safeToResume:false,recoveredPackage:true};}
              else {result=await providers.reconcileMedia({job,outputDir:job.outputDir,settings:settings()});safe=result.safeToResume===true&&result.stages?.length>0;}
            }else result={safeToResume:false,issues:['No persisted attempt directory or publication receipt is available.']};
            job=store.put('jobs',{...store.get('jobs',job.id),reconciliation:result,status:finished?(job.action==='plan'?'planned':'complete'):safe?'paused':'needs-attention',code:safe||finished?null:'UNKNOWN_OUTCOME',error:safe||finished?null:'The saved attempt could not yet be reconciled.',updatedAt:now()});json(res,200,job);return;
          }catch(e){store.put('jobs',{...store.get('jobs',job.id),status:'needs-attention',code:'UNKNOWN_OUTCOME',error:safeError(e.message)});throw e;}
        }
        if(action==='plan'&&req.method==='PUT'){
          editable(job);if(job.mode!=='still-motion')throw new Error(unavailableVideoMessage);const {plan}=await body(req);if(!plan||!Array.isArray(plan.scenes)||plan.scenes.length<1||plan.scenes.length>30)throw new Error('A plan needs 1–30 scenes.');
          plan.mode=job.mode;const narration=plan.scenes.map(s=>required(s.narration,'Scene narration')).join(' ');
          for(const scene of plan.scenes){
            if(!['still-motion','moving-scene'].includes(scene.mode))throw new Error('Choose a mode for every scene.');
            required(scene.visualPrompt,'Scene visual',3000);
            if(!scene.sourceQuote||!job.page.content.includes(scene.sourceQuote))throw new Error('Each scene needs an exact supporting quote from the imported page.');
            if(!Number.isFinite(Number(scene.durationSeconds))||scene.durationSeconds<=0||scene.durationSeconds>120)throw new Error('Scene duration must be 1–120 seconds.');
            if(scene.cameraMove!==undefined&&scene.cameraMove!==''&&!CAMERA_MOVES.has(String(scene.cameraMove).toLowerCase()))throw new Error('Unsupported scene cameraMove.');
            if(scene.sourceCitation!==undefined&&String(scene.sourceCitation).length>180)throw new Error('Scene sourceCitation must be 180 characters or fewer.');
            if(scene.headline!==undefined&&String(scene.headline).length>120)throw new Error('Scene headline must be 120 characters or fewer.');
          }
          if(plan.style!==undefined&&plan.style!==''&&!RENDER_STYLES.has(String(plan.style).toLowerCase()))throw new Error('Unsupported render style.');
          if(plan.aspectRatio!==undefined&&plan.aspectRatio!==''&&!ASPECT_RATIOS.has(String(plan.aspectRatio)))throw new Error('Unsupported aspect ratio.');
          if(plan.scenes.some(s=>s.mode!=='still-motion'))throw new Error(unavailableVideoMessage);
          const unique=new Set(plan.scenes.map(s=>s.id));if(unique.size!==plan.scenes.length||plan.scenes.some(s=>!/^[-\w]{1,80}$/.test(s.id)))throw new Error('Scene IDs must be unique simple names.');
          if(hash(job.plan||{})===hash({...plan,narration})){json(res,200,job);return;}
          const revised={...invalidate(job,{...plan,narration}),updatedAt:now()};await reserveLocal(Buffer.byteLength(JSON.stringify(revised)));job=store.put('jobs',revised);json(res,200,job);return;
        }
        if(action==='storyboard'&&req.method==='GET'){
          if(!job.plan?.scenes?.length)throw new Error('Create or save a script plan before exporting a storyboard.');
          const images={};
          for(const s of job.artifacts?.scenes||[]){if(s.kind==='image'&&s.path&&job.outputDir&&contained(job.outputDir,s.path))images[s.id]=s.path;}
          const html=await buildInteractiveStoryboard({job,images});
          res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});
          res.end(html);return;
        }
        if(['plan','run','publish','embed','cancel'].includes(action)&&req.method==='POST'){
          if(action==='cancel'){json(res,200,queue.cancel(job));return;}
          if(['plan','run'].includes(action)&&job.mode!=='still-motion')throw new Error(unavailableVideoMessage);
          if(action==='embed'){const input=await body(req);if(!input.apply){json(res,200,await publisher.buildEmbed({job,publication:job.publication}));return;}}
          if(['publish','embed'].includes(action)){
            editable(job);
            if(!job.publication&&!job.siteReceipt){const current=store.get('brands',job.brandId);const destination=Object.fromEntries(Object.entries(current).filter(([k])=>['channelId','visibility','site','youtube'].includes(k)||/Env$/.test(k)));job=store.put('jobs',{...job,destination});}
          }
          if(action==='run'&&!job.plan)throw new Error('Create or save the script first.');
          // Compare at the enqueue boundary, after any edits from the browser.
          if(action==='run' && 'x-reviewed-plan' in req.headers &&
             (job.status!=='planned' || req.headers['x-reviewed-plan']!==jobIdentity(job))){
            throw new Error('This job is no longer awaiting review with that script. Inspect it again.');
          }
          json(res,202,queue.enqueue(job,action));return;
        }
        if(action==='embed'&&req.method==='GET'){json(res,200,await publisher.buildEmbed({job,publication:job.publication}));return;}
        if(action?.startsWith('files/')&&req.method==='GET'){
          const kind=action.split('/')[1];const field={video:'videoPath',thumbnail:'thumbnailPath',captions:'captionsPath','captions.vtt':'captionsPath',manifest:'manifestPath'}[kind];const target=field&&job.package?.[field];
          if(!target||!job.package.directory||!contained(job.package.directory,target))throw new Error('This file is not available.');
          await verifyPackage(job);
          res.setHeader('Content-Disposition',`inline; filename*=UTF-8''${encodeURIComponent(path.basename(target))}`);
          if(kind==='captions.vtt'){const srt=await fs.readFile(target,'utf8');res.writeHead(200,{'Content-Type':'text/vtt; charset=utf-8'});res.end('WEBVTT\n\n'+srt.replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g,'$1.$2'));return;}
          const stat=await fs.stat(target);const mime={video:'video/mp4',thumbnail:/\.jpe?g$/i.test(target)?'image/jpeg':'image/png',captions:'application/x-subrip',manifest:'application/json'}[kind];
          let start=0,end=stat.size-1;const range=req.headers.range?.match(/^bytes=(\d+)-(\d*)$/);if(range){start=Number(range[1]);end=range[2]?Number(range[2]):end;if(start>end||end>=stat.size){res.writeHead(416,{'Content-Range':`bytes */${stat.size}`});res.end();return;}}
          res.writeHead(range?206:200,{'Content-Type':mime,'Content-Length':end-start+1,'Accept-Ranges':'bytes',...(range?{'Content-Range':`bytes ${start}-${end}/${stat.size}`}:{})});createReadStream(target,{start,end}).on('error',()=>res.destroy()).pipe(res);return;
        }
      }
      if(req.method!=='GET'){json(res,404,{error:'Unknown action.'});return;}
      const isAsset=route.startsWith('/assets/');const base=isAsset?path.join(dataRoot,'assets'):path.join(root,'public');const target=path.resolve(base,isAsset?route.slice(8):route==='/'?'index.html':route.slice(1));
      if(!contained(base,target))throw new Error('Invalid path.');const ext=path.extname(target);const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.jpg':'image/jpeg'}[ext];if(!mime){json(res,404,{error:'Not found.'});return;}
      const bytes=await fs.readFile(target);res.writeHead(200,{'Content-Type':mime,'Cache-Control':'no-cache'});res.end(bytes);
    }catch(error){if(!res.headersSent)json(res,error.code==='ENOENT'?404:400,{error:safeError(error.message),code:error.code||'INVALID_REQUEST'});else res.destroy();}
  });
  queue.start();return {server,store,queue,async close(){await queue.close();await new Promise(resolve=>server.close(resolve));store.close();}};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const app=await createApp();const port=Number(process.env.PORT||3720);app.server.listen(port,'127.0.0.1',()=>console.log(`Webpage Video Studio: http://127.0.0.1:${port}`));
  for(const signal of ['SIGINT','SIGTERM'])process.once(signal,async()=>{await app.close();process.exit(0);});
}
