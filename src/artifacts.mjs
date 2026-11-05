import fs from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { hash } from './store.mjs';
import { contained } from './storage.mjs';
export const jobIdentity=job=>hash({id:job.id,page:job.page,brand:job.brand,mode:job.mode,plan:job.plan});
export function invalidate(job,plan){return {...job,plan,priorMediaDirectories:[...new Set([...(job.priorMediaDirectories||[]),job.outputDir].filter(Boolean))],outputDir:null,history:job.package?[...(job.history||[]),{package:job.package,publication:job.publication,plan:job.plan,packageBinding:job.packageBinding}]:job.history,package:null,packageBinding:null,artifacts:null,publication:null,siteReceipt:null,destination:null,code:null,error:null,status:'planned',stage:'review'};}
export async function fileEvidence(root,target){
  if(!contained(root,target))throw new Error('Artifact escapes its owned directory.');
  const realRoot=await fs.realpath(root),realTarget=await fs.realpath(target);if(!contained(realRoot,realTarget))throw new Error('Artifact resolves outside its owned directory.');
  let current=path.resolve(target);while(current!==path.resolve(root)){if((await fs.lstat(current)).isSymbolicLink())throw new Error('Artifact links cannot be used.');current=path.dirname(current);}
  const stat=await fs.stat(realTarget);if(!stat.isFile())throw new Error('Artifact must be a regular file.');const digest=createHash('sha256');for await(const chunk of createReadStream(realTarget))digest.update(chunk);return {path:target,bytes:stat.size,sha256:digest.digest('hex')};
}
export async function bindPackage(job,pkg,outputDir){
  if(!contained(outputDir,pkg.directory))throw new Error('Package directory is outside this job.');
  const files={};for(const key of ['videoPath','thumbnailPath','captionsPath','manifestPath'])files[key]=await fileEvidence(pkg.directory,pkg[key]);return {identity:jobIdentity(job),files};
}
export async function verifyPackage(job){
  if(!job.packageBinding||job.packageBinding.identity!==jobIdentity(job))throw new Error('The package does not match the current source, brand and plan.');
  for(const [key,expected]of Object.entries(job.packageBinding.files)){if(job.package[key]!==expected.path)throw new Error('Package path changed.');const actual=await fileEvidence(job.package.directory,expected.path);if(actual.sha256!==expected.sha256||actual.bytes!==expected.bytes)throw new Error('Package content changed after validation.');}return true;
}
export async function verifyMedia(media,outputDir){for(const scene of media.scenes||[]){const evidence=await fileEvidence(outputDir,scene.path);if(evidence.sha256!==scene.sha256)throw new Error('Saved scene bytes changed after generation.');}if(!media.narration?.path)throw new Error('Narration is missing.');await fileEvidence(outputDir,media.narration.path);}
