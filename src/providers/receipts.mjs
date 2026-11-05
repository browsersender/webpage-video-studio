import fs from 'node:fs/promises';
import path from 'node:path';
import { ProviderError, unknownOutcome } from './errors.mjs';
import { PROVIDER_VERSION, SOURCE_REVISION, copyVerified, fileIdentity, fingerprint, jobBudget, readJson, requireContained, simpleId, writeJsonDurable } from './util.mjs';

export const RECEIPT_FORMAT = 'webpage-video-provider-stage-v1';

export function receiptDirectory(outputDir) {
  return requireContained(outputDir, path.join(outputDir, 'provider-receipts'), 'Receipt directory');
}

export function mediaDirectory(outputDir) {
  return requireContained(outputDir, path.join(outputDir, 'media'), 'Media directory');
}

export function receiptPath(outputDir, stage, id) {
  return requireContained(outputDir, path.join(receiptDirectory(outputDir), `${simpleId(stage, 'stage')}-${simpleId(id)}.json`), 'Receipt path');
}

export function stageFingerprint({ job, stage, scene = null, extra = null }) {
  return fingerprint({
    providerVersion: PROVIDER_VERSION,
    stage,
    jobId: job.id,
    pageId: job.pageId || job.page?.id,
    pageRevision: job.page?.revision,
    sourceHash: job.page?.sourceHash,
    brandId: job.brandId || job.brand?.id,
    brandRevision: job.brand?.revision,
    ...(scene ? { scene } : { plan: job.plan }),
    extra,
  });
}

async function assertNoLinks(root, target, { requireFile = false } = {}) {
  const base = path.resolve(root);
  const resolved = requireContained(base, target, 'Reusable stage path');
  const relative = path.relative(base, resolved);
  const segments = relative ? relative.split(path.sep) : [];
  let current = base;
  for (let index = -1; index < segments.length; index += 1) {
    if (index >= 0) current = path.join(current, segments[index]);
    let stat;
    try { stat = await fs.lstat(current); } catch (error) {
      if (error.code === 'ENOENT' && !requireFile) return resolved;
      throw error;
    }
    if (stat.isSymbolicLink()) throw new ProviderError('INVALID_ASSET', `Reusable stage path contains a symbolic link: ${current}`);
    if (index < segments.length - 1 && !stat.isDirectory()) throw new ProviderError('INVALID_ASSET', `Reusable stage parent is not a directory: ${current}`);
    if (index === segments.length - 1 && requireFile && !stat.isFile()) throw new ProviderError('INVALID_ASSET', `Reusable stage asset is not a regular file: ${current}`);
  }
  return resolved;
}

export async function importPriorStage({ job, outputDir, settings = {}, stage, id, requestFingerprint, destination, allowKinds }) {
  const currentReceiptPath = receiptPath(outputDir, stage, id);
  await assertNoLinks(outputDir, currentReceiptPath);
  const priorDirectories = Array.isArray(job?.priorMediaDirectories) ? [...new Set(job.priorMediaDirectories)] : [];
  for (const candidate of priorDirectories) {
    if (typeof candidate !== 'string' || !path.isAbsolute(candidate) || path.resolve(candidate) === path.resolve(outputDir)) continue;
    const priorRoot = path.resolve(candidate);
    let priorReceiptPath;
    try {
      priorReceiptPath = receiptPath(priorRoot, stage, id);
      await assertNoLinks(priorRoot, priorReceiptPath, { requireFile: true });
    } catch (error) {
      if (error.code === 'ENOENT') continue;
      throw error;
    }
    const receipt = await readJson(priorReceiptPath);
    if (!receipt || receipt.format !== RECEIPT_FORMAT || receipt.version !== 1 || receipt.requestFingerprint !== requestFingerprint) continue;
    if (receipt.state !== 'complete') {
      if (receipt.state === 'unknown' || receipt.state === 'running') {
        const carried = { ...receipt, reusedFrom: { outputDir: priorRoot, receiptPath: priorReceiptPath }, updatedAt: new Date().toISOString() };
        await writeJsonDurable(currentReceiptPath, carried);
        throw unknownOutcome(`Matching prior ${stage}/${id} attempt is unresolved; it was carried forward for reconciliation instead of duplicated.`, { receiptId: id, stage });
      }
      continue;
    }
    const source = receipt.asset?.path;
    if (!source) throw new ProviderError('INVALID_RECEIPT', `Reusable ${stage}/${id} receipt has no asset path.`);
    await assertNoLinks(priorRoot, source, { requireFile: true });
    await assertNoLinks(outputDir, destination);
    const verified = await verifyReceiptAsset(priorRoot, receipt, { allowKinds });
    await jobBudget(outputDir, settings, { destination, newBytes: verified.bytes, label: `Reusable ${stage}/${id} asset` });
    const admitted = await copyVerified(verified.path, destination, verified.sha256);
    const imported = {
      ...receipt,
      asset: { ...receipt.asset, ...admitted },
      reusedFrom: { outputDir: priorRoot, receiptPath: priorReceiptPath, assetPath: verified.path, assetSha256: verified.sha256 },
      updatedAt: new Date().toISOString(),
    };
    await writeJsonDurable(currentReceiptPath, imported);
    return { asset: imported.asset, receipt: imported };
  }
  return null;
}

export function newReceipt({ id, stage, requestFingerprint, provider, state = 'intent', details = {} }) {
  const at = new Date().toISOString();
  return {
    format: RECEIPT_FORMAT,
    version: 1,
    id,
    stage,
    requestFingerprint,
    provider,
    state,
    createdAt: at,
    updatedAt: at,
    sourceRevision: SOURCE_REVISION,
    ...details,
  };
}

export async function saveReceipt(file, receipt, patch = {}) {
  return writeJsonDurable(file, { ...receipt, ...patch, updatedAt: new Date().toISOString() });
}

export async function loadReceipt(file, requestFingerprint = null) {
  const receipt = await readJson(file);
  if (!receipt) return null;
  if (receipt.format !== RECEIPT_FORMAT || receipt.version !== 1) throw new ProviderError('INVALID_RECEIPT', `Unsupported provider receipt: ${file}`);
  if (requestFingerprint && receipt.requestFingerprint !== requestFingerprint) throw new ProviderError('STALE_RECEIPT', `Provider receipt is pinned to different inputs: ${file}`);
  return receipt;
}

export async function verifyReceiptAsset(outputDir, receipt, { allowKinds = ['image', 'video', 'audio'] } = {}) {
  const asset = receipt?.asset;
  if (!asset || !allowKinds.includes(asset.kind)) throw new ProviderError('INVALID_RECEIPT', `Completed ${receipt?.stage || 'provider'} receipt has no supported asset.`);
  const target = requireContained(outputDir, asset.path, 'Receipt asset');
  const identity = await fileIdentity(target);
  if (identity.sha256 !== asset.sha256 || identity.bytes !== asset.bytes) throw new ProviderError('INVALID_ASSET', `Provider asset identity changed: ${target}`);
  return { ...asset, ...identity };
}

export function refuseUnknown(receipt) {
  throw unknownOutcome(`Provider stage ${receipt.stage}/${receipt.id} has an unresolved prior attempt. Run media reconciliation; it will not be repeated automatically.`, { receiptId: receipt.id, stage: receipt.stage });
}

export async function listReceipts(outputDir) {
  const directory = receiptDirectory(outputDir);
  let names;
  try { names = await fs.readdir(directory); } catch (error) { if (error.code === 'ENOENT') return []; throw error; }
  const receipts = [];
  for (const name of names.filter(name => name.endsWith('.json')).sort()) {
    const file = path.join(directory, name);
    const receipt = await readJson(file);
    receipts.push({ file, receipt });
  }
  return receipts;
}
