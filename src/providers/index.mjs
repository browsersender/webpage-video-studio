import { codexCapabilityStatus } from './codex.mjs';
import { generateMediaImpl } from './generate.mjs';
import { createMotionRuntimeReceipt, motionReadiness } from './motion.mjs';
import { narrationReadiness } from './narration.mjs';
import { planPageImpl, reconcilePlanImpl } from './planning.mjs';
import { evaluateQuota, readQuota } from './quota.mjs';
import { reconcileMediaImpl } from './reconcile.mjs';
import { assertDispatchFreeSpace } from './util.mjs';

export async function readiness(settings = {}) {
  const issues = [];
  const planningStatus = codexCapabilityStatus(settings, 'planning');
  const imageStatus = codexCapabilityStatus(settings, 'image');
  const quota = evaluateQuota(await readQuota(settings), { reservePercent: settings.reservePercent ?? 10 });
  const motion = motionReadiness(settings);
  const narration = await narrationReadiness(settings);
  const planning = Boolean(planningStatus.ready && quota.allowed);
  const images = Boolean(imageStatus.ready && quota.allowed);
  if (!planningStatus.ready) issues.push(planningStatus.issue);
  if (!imageStatus.ready) issues.push(imageStatus.issue);
  if (!quota.allowed) issues.push(quota.reason);
  issues.push(...motion.issues, ...narration.issues);
  const capabilities = { planning, images, narration: narration.ready && quota.allowed, motion: motion.ready };
  const capabilityIssues={planning:[planningStatus.issue,...(!quota.allowed?[quota.reason]:[])].filter(Boolean),images:[imageStatus.issue,...(!quota.allowed?[quota.reason]:[])].filter(Boolean),narration:[...narration.issues,...(!quota.allowed?[quota.reason]:[])],motion:motion.issues};
  const dispatch={...capabilities};
  for(const [key,bytes] of [['planning',64*1024*1024],['images',256*1024*1024],['narration',256*1024*1024]])try{assertDispatchFreeSpace(bytes,`${key} dispatch`);}catch(error){dispatch[key]=false;issues.push(error.message);capabilityIssues[key].push(error.message);}
  return { ready: Object.values(dispatch).every(Boolean), capabilities, dispatch, capabilityIssues, issues: [...new Set(issues.filter(Boolean))] };
}

export async function planPage(input) {
  return planPageImpl(input);
}

export async function generateMedia(input) {
  return generateMediaImpl(input);
}

export async function reconcileMedia(input) {
  return reconcileMediaImpl(input);
}

export async function reconcilePlan(input) {
  return reconcilePlanImpl(input);
}

export async function qualifyMotionRuntime(settings) {
  return createMotionRuntimeReceipt(settings);
}

export { ProviderError } from './errors.mjs';
