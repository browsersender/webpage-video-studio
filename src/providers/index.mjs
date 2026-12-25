import { codexCapabilityStatus } from './codex.mjs';
import { generateMediaImpl } from './generate.mjs';
import { motionReadiness } from './motion.mjs';
import { narrationReadiness } from './narration.mjs';
import { planPageImpl, reconcilePlanImpl } from './planning.mjs';
import { evaluateQuota, readQuota } from './quota.mjs';
import { reconcileMediaImpl } from './reconcile.mjs';
import { resolveRoleProvider, textRoleReadiness } from './text-router.mjs';
import { assertDispatchFreeSpace } from './util.mjs';

export async function readiness(settings = {}) {
  const issues = [];
  const planProvider = resolveRoleProvider(settings, 'plan');
  const planningStatus = planProvider === 'codex'
    ? codexCapabilityStatus(settings, 'planning')
    : textRoleReadiness(settings, 'plan');
  const imageStatus = codexCapabilityStatus(settings, 'image');
  const needCodexQuota = planProvider === 'codex' || !settings.imageProvider || settings.imageProvider === 'codex' || !settings.narrationProvider || settings.narrationProvider === 'codex';
  const quota = needCodexQuota ? evaluateQuota(await readQuota(settings), { reservePercent: settings.reservePercent ?? 10 }) : { allowed: true, reason: null };
  const motion = motionReadiness(settings);
  const narration = await narrationReadiness(settings);
  const planning = Boolean(planningStatus.ready && (planProvider !== 'codex' || quota.allowed));
  const images = Boolean(imageStatus.ready && quota.allowed);
  if (!planningStatus.ready) issues.push(planningStatus.issue);
  if (!imageStatus.ready) issues.push(imageStatus.issue);
  if (needCodexQuota && !quota.allowed) issues.push(quota.reason);
  issues.push(...narration.issues);
  const capabilities = { planning, images, narration: narration.ready && (settings.narrationProvider && settings.narrationProvider !== 'codex' ? true : quota.allowed), motion: motion.ready };
  const capabilityIssues={planning:[planningStatus.issue,...(planProvider === 'codex' && !quota.allowed?[quota.reason]:[])].filter(Boolean),images:[imageStatus.issue,...(!quota.allowed?[quota.reason]:[])].filter(Boolean),narration:[...narration.issues,...((!settings.narrationProvider || settings.narrationProvider === 'codex') && !quota.allowed?[quota.reason]:[])],motion:motion.issues};
  const dispatch={...capabilities};
  for(const [key,bytes] of [['planning',64*1024*1024],['images',256*1024*1024],['narration',256*1024*1024]])try{assertDispatchFreeSpace(bytes,`${key} dispatch`);}catch(error){dispatch[key]=false;issues.push(error.message);capabilityIssues[key].push(error.message);}
  const ready = ['planning', 'images', 'narration'].every(capability => dispatch[capability]);
  return { ready, capabilities, dispatch, capabilityIssues, providers: { text: resolveRoleProvider(settings, 'write'), audit: resolveRoleProvider(settings, 'audit'), planning: planProvider, images: settings.imageProvider || 'codex', narration: settings.narrationProvider || 'codex' }, issues: [...new Set(issues.filter(Boolean))] };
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

export { ProviderError } from './errors.mjs';
export { writeText } from './writing.mjs';
