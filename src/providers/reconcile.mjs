import path from 'node:path';
import { inspectUnknownImage } from './image.mjs';
import { listReceipts, RECEIPT_FORMAT, verifyReceiptAsset } from './receipts.mjs';
import { contained } from './util.mjs';

function processAlive(pid) {
  if (!Number.isInteger(Number(pid)) || Number(pid) <= 0) return false;
  try { process.kill(Number(pid), 0); return true; } catch { return false; }
}

export async function reconcileMediaImpl({ job, outputDir, settings = {} }) {
  const resolved = typeof outputDir === 'string' && path.isAbsolute(outputDir) ? path.resolve(outputDir) : null;
  const issues = [];
  const stages = [];
  const recovered = [];
  if (!job || !job.id || !job.plan) issues.push('A pinned job with a reviewed plan is required.');
  if (!resolved) issues.push('An explicit absolute persisted outputDir is required for media reconciliation.');
  let entries = [];
  if (!issues.length) {
    try { entries = await listReceipts(resolved); }
    catch (error) { issues.push(error.message); }
  }
  if (!issues.length && entries.length === 0) issues.push('No durable provider stage receipts exist at this outputDir; an unknown attempt cannot be cleared from empty state.');
  for (const { file, receipt } of entries) {
    const item = { receiptPath: file, id: receipt?.id || null, stage: receipt?.stage || null, state: receipt?.state || 'invalid', safe: false };
    if (!receipt || receipt.format !== RECEIPT_FORMAT || receipt.version !== 1) {
      item.issue = 'Receipt format is invalid.';
      issues.push(`${path.basename(file)} has an invalid receipt format.`);
      stages.push(item);
      continue;
    }
    if (receipt.state === 'complete') {
      try {
        const asset = await verifyReceiptAsset(resolved, receipt);
        item.safe = true;
        item.asset = { path: asset.path, sha256: asset.sha256, bytes: asset.bytes, kind: asset.kind };
        recovered.push(item.asset);
      } catch (error) {
        item.issue = error.message;
        issues.push(`${receipt.stage}/${receipt.id}: ${error.message}`);
      }
    } else if (receipt.state === 'intent' && !receipt.externalStarted) {
      item.safe = true;
      item.resume = 'dispatch-not-started';
    } else if (receipt.stage === 'image' && receipt.state === 'unknown') {
      const image = await inspectUnknownImage(receipt, settings);
      if (image) {
        item.safe = true;
        item.resume = 'admit-retained-codex-image';
        item.recoverable = image;
        recovered.push({ kind: 'image-candidate', ...image });
      } else {
        item.issue = 'The Codex image thread has no single validated retained PNG.';
        issues.push(`${receipt.stage}/${receipt.id}: unresolved external image attempt.`);
      }
    } else if (receipt.stage === 'motion' && ['running', 'unknown'].includes(receipt.state)) {
      if (processAlive(receipt.childPid)) {
        item.issue = `Local motion process ${receipt.childPid} is still active.`;
        issues.push(`${receipt.stage}/${receipt.id}: active local process.`);
      } else {
        item.safe = true;
        item.resume = 'local-process-ended';
      }
    } else if (receipt.state === 'failed' && !receipt.externalStarted) {
      item.safe = true;
      item.resume = 'known-pre-dispatch-failure';
    } else if (receipt.stage === 'motion' && receipt.state === 'failed') {
      item.safe = true;
      item.resume = 'known-local-failure';
    } else {
      item.issue = 'External outcome is unresolved and cannot be repeated automatically.';
      issues.push(`${receipt.stage}/${receipt.id}: unresolved external outcome.`);
    }
    if (receipt.asset?.path && !contained(resolved, receipt.asset.path)) {
      item.safe = false;
      item.issue = 'Receipt asset escapes outputDir.';
      issues.push(`${receipt.stage}/${receipt.id}: asset path escapes the persisted job directory.`);
    }
    stages.push(item);
  }
  return {
    safeToResume: issues.length === 0,
    outputDir: resolved,
    receiptDirectory: resolved ? path.join(resolved, 'provider-receipts') : null,
    mediaDirectory: resolved ? path.join(resolved, 'media') : null,
    issues,
    stages,
    recovered,
    generated: false,
  };
}
