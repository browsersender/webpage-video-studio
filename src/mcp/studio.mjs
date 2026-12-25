import path from 'node:path';
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import { hash } from '../store.mjs';
import { jobIdentity } from '../artifacts.mjs';
import { safeError } from '../config.mjs';
import { fetchPage } from '../intake.mjs';
import { analyzeZones } from '../../writer/lib/zones.mjs';
import { normalizeBrief } from '../../writer/lib/content-audit.mjs';
import { checkSiblingOverlap } from '../../writer/lib/site-memory.mjs';

const root = path.resolve(import.meta.dirname, '../..');
const port = Number(process.env.WRITER_STUDIO_PORT || 3720);
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw Error('Invalid Studio port');
export const base = 'http://127.0.0.1:' + port;

export async function readWebpage({url,brief}, load=fetchPage) {
  const page = await load(url);
  const zones = analyzeZones(page.html,{html:true,pageUrl:page.url,brief:normalizeBrief(brief)});
  return {url:page.url,title:zones.title,content:zones.text.slice(0,60000),truncated:zones.text.length>60000,
    firstLinks:zones.links.slice(0,300),totalDestinations:zones.links.length};
}

// Never accept a host, request path, environment or command from the assistant.
async function request(route, payload, headers = {}, timeout = 10000, methodOverride = null) {
  const method = methodOverride || (payload ? 'POST' : 'GET');
  let response;
  try {
    response = await fetch(base + '/api/' + route, {
      method, redirect: 'error',
      signal: AbortSignal.timeout(timeout),
      headers: { 'content-type': 'application/json', ...headers },
      body: payload ? JSON.stringify(payload) : undefined,
    });
  } catch (error) {
    if (error.cause?.code === 'ECONNREFUSED' && !payload) throw Error('Studio is offline. Call studio_start.', { cause: error.cause });
    throw Error(payload ? 'Outcome unknown. Inspect Studio before repeating the action.' : 'Studio did not respond. Check the local app.');
  }
  const result = await response.json().catch(() => { throw Error('Unexpected Studio response. Inspect the app before retrying.'); });
  if (!response.ok) throw Error(safeError(result.error));
  return result;
}

async function health() {
  const app = await request('health');
  if (app.product !== 'webpage-video-studio' || app.installation !== hash(root)) {
    throw Error('A different app or Studio installation occupies ' + base + '. Leave it intact and check the selected installation.');
  }
  return app;
}

let launching;
async function launch() {
  try { await health(); return { url: base, started: false }; }
  catch (error) { if (error.cause?.code !== 'ECONNREFUSED') throw error; }
  if (port !== 3720) throw Error('Start the custom-port instance separately.');
  const state = path.join(root, '.local');
  await mkdir(state, {recursive:true});
  const child = spawn(process.execPath, [path.join(root,'src','server.mjs')], {
    cwd: root, detached:true, windowsHide:true, stdio:'ignore',
    env: { ...process.env, PORT: String(port) },
  });
  let failed = false;
  child.on('error', () => { failed = true; });
  child.unref();
  for (let i=0; i<50 && !failed && child.exitCode === null; i++) {
    await sleep(200);
    try {
      const app = await health();
      if (app.pid === child.pid) await writeFile(path.join(state,'server.pid'), String(child.pid));
      return {url:base, started:app.pid === child.pid};
    } catch (error) { if (error.cause?.code !== 'ECONNREFUSED') throw error; }
  }
  throw Error('Could not confirm startup. Check Studio before trying again.');
}
export function start() {
  return launching ??= launch().finally(() => { launching = null; });
}

async function session() {
  await health();
  const data = await request('assistant');
  if (!data.summary || !data.csrfToken) throw Error('Update Studio and restart it.');
  return data;
}
export async function library({offset,limit}) {
  const {summary} = await session();
  const result = {url:base};
  for (const key of ['brands','pages','jobs']) {
    result[key] = {total:summary[key].length, items:summary[key].slice(offset,offset+limit)};
  }
  return result;
}
export async function readiness() {
  await health();
  const {readiness:r} = await request('state',undefined,{},90000);
  return {url:base, planning:r.providers.dispatch?.planning === true,
    images:r.providers.dispatch?.images === true, narration:r.providers.dispatch?.narration === true,
    storage:r.storage.ready === true, renderer:r.renderer.ready === true,
    providers:r.providers.providers,
    issues:Object.values(r).flatMap(item => item.issues || []).map(safeError)};
}
async function post(route, payload, headers = {}) {
  const {csrfToken} = await session();
  return request(route, payload, {'x-studio-token':csrfToken,...headers}, 15*60*1000, 'POST');
}
async function put(route, payload, headers = {}) {
  const {csrfToken} = await session();
  return request(route, payload, {'x-studio-token':csrfToken,...headers}, 60*1000, 'PUT');
}
export async function createBrand(input) {
  const {id,name,revision} = await post('brands',input);
  return {id,name,revision};
}
export async function readPage({pageId}) {
  await health();
  const {id,title,config={},...page} = await request('assistant/pages/'+pageId);
  const {pipeline,...fields} = config;
  return JSON.parse(JSON.stringify({pageId:id,topic:title,...page,...fields},
    (_,value)=>value === null || value === '' ? undefined : value));
}
export async function memory({brandId, excludePageId, candidateContent, pageUrl}) {
  await health();
  const qs = excludePageId ? `?excludePageId=${encodeURIComponent(excludePageId)}` : '';
  const data = await request('assistant/memory/' + brandId + qs);
  const { pages = [], ...summary } = data;
  const overlap = candidateContent
    ? checkSiblingOverlap(candidateContent, pages, { pageUrl: pageUrl || '', excludePageId })
    : undefined;
  return { ...summary, ...(overlap ? { overlap } : {}) };
}
function jobInfo(job) {
  const {id,pageId,status,stage,code,plan} = job;
  return {id,pageId,status,stage,code,error:job.error ? safeError(job.error) : undefined,
    title: plan?.title, style: plan?.style, aspectRatio: plan?.aspectRatio,
    scenes:plan?.scenes?.map(({id,narration,sourceQuote,visualPrompt,durationSeconds,cameraMove,sourceCitation,headline}) =>
      ({id,narration,sourceQuote,visualPrompt,durationSeconds,...(cameraMove?{cameraMove}:{}),...(sourceCitation?{sourceCitation}:{}),...(headline?{headline}:{})})),
    reviewId: status === 'planned' && plan ? jobIdentity(job) : undefined,
    storyboardUrl: plan?.scenes?.length ? `${base}/api/jobs/${id}/storyboard` : undefined,
    downloads:job.package ? Object.fromEntries(['video','captions','thumbnail'].map(k=>
      [k,base+'/api/jobs/'+id+'/files/'+k])) : undefined};
}
export async function inspect({jobId}) {
  await health();
  return jobInfo(await request('jobs/'+jobId));
}
export async function savePlan({pageId, plan}) {
  const created = await post('jobs', { pageIds: [pageId], mode: 'still-motion' });
  const job = created.jobs?.[0];
  if (!job?.id) throw Error('Could not create or find a Studio job for this page.');
  const updated = await put(`jobs/${job.id}/plan`, { plan: { ...plan, mode: 'still-motion' } });
  return jobInfo(updated);
}
export async function storyboard({jobId}) {
  await health();
  const response = await fetch(`${base}/api/jobs/${jobId}/storyboard`, {
    method: 'GET', redirect: 'error', signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw Error(safeError(err.error || 'Could not export storyboard.'));
  }
  const html = await response.text();
  return { jobId, url: `${base}/api/jobs/${jobId}/storyboard`, bytes: Buffer.byteLength(html, 'utf8'), html };
}
export async function render({jobId,reviewId}, client) {
  const job = await inspect({jobId});
  if (job.reviewId !== reviewId) throw Error('The reviewed script is no longer current. Inspect it again.');
  if (!client.getClientCapabilities()?.elicitation?.form) {
    throw Error('This client cannot ask for render confirmation. Review and render this script in Studio at '+base);
  }
  const reply = await client.elicitInput({
    mode:'form',
    message:'Render the reviewed video in Studio? This uses media generation and local storage. No publishing. Job '+jobId+', '+job.scenes.length+' scenes, review '+reviewId.slice(0,12)+'.',
    requestedSchema:{type:'object',properties:{render:{type:'boolean',title:'Render this version',default:false}},required:['render']},
  });
  if (reply.action!=='accept' || reply.content?.render!==true) throw Error('Render declined. Nothing queued.');
  return jobInfo(await post('jobs/'+jobId+'/run',{}, {'x-reviewed-plan': reviewId}));
}
export async function writer(action, {brandId,brandRevision,pageId,revision,topic,type,content,url,...config}) {
  if (!!pageId !== !!revision) throw Error('Supply both pageId and revision for an existing page.');
  const {data} = await post('universal-writer/'+action,{brandId,brandRevision,pageId,revision,topic,type,content,url,config});
  const {page,job,validation,requiresReview} = data;
  if (page) return {page:{id:page.id,title:page.title,revision:page.revision},validation,
    queued:data.queued,job:job && jobInfo(job)};
  const audit = data.audit || data.simon?.audit;
  return {content:data.content,quality:data.quality,validation,requiresReview,
    ...(data.siteMemory ? { siteMemory: data.siteMemory } : {}),
    audit:audit && {status:audit.status,findings:audit.findings,claimChecks:audit.claimChecks,
      questions:audit.questionCoverage,missingFacts:audit.factRequests,warnings:audit.validationWarnings}};
}
