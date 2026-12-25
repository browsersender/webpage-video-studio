import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { ProviderError } from './errors.mjs';
import { DEFAULT_CODEX_EFFORT, DEFAULT_CODEX_MODEL, codexHome, runCodexExec } from './codex.mjs';
import { creditsDropped, evaluateQuota, readQuota } from './quota.mjs';
import { importPriorStage, listReceipts, loadReceipt, mediaDirectory, newReceipt, receiptPath, refuseUnknown, saveReceipt, stageFingerprint, verifyReceiptAsset } from './receipts.mjs';
import { assertDispatchFreeSpace, assertPng, copyVerified, fileIdentity, fingerprint, jobBudget, sha256, temporaryDirectory, writeJsonSyncDurable } from './util.mjs';

const SIZE = { width: 1280, height: 720 };
const MAX_RETAINED_PNG_BYTES = 32 * 1024 * 1024;
const MIN_IMAGE_SYSTEM_FREE_BYTES = 256 * 1024 * 1024;

function threadInventory(home, threadId) {
  if (!/^[a-zA-Z0-9-]{1,100}$/u.test(threadId || '')) return { directory: null, files: [], totalBytes: 0, withinBounds: false };
  const directory = path.join(home, 'generated_images', threadId);
  try {
    const files = fs.readdirSync(directory)
      .filter(name => name.toLowerCase().endsWith('.png'))
      .map(name => path.join(directory, name))
      .map(file => ({ file, stat: fs.lstatSync(file) }))
      .filter(value => value.stat.isFile() && !value.stat.isSymbolicLink())
      .sort((a, b) => a.stat.mtimeMs - b.stat.mtimeMs || a.file.localeCompare(b.file));
    const totalBytes = files.reduce((sum, value) => sum + value.stat.size, 0);
    return { directory, files: files.map(value => value.file), totalBytes, withinBounds: files.length <= 1 && totalBytes <= MAX_RETAINED_PNG_BYTES };
  } catch {
    return { directory, files: [], totalBytes: 0, withinBounds: true };
  }
}

export async function imageRequestContext({ job, scene, settings = {}, continuityReference = null }) {
  const configured = job.brand.referenceAssets == null ? [] : job.brand.referenceAssets;
  if (!Array.isArray(configured) || configured.length > 5) throw new ProviderError('INVALID_INPUT', 'Use at most five photographic visual references per brand.');
  const references = [];
  for (const value of configured) {
    if (!value || value.role !== 'visual-reference' || typeof value.path !== 'string' || !path.isAbsolute(value.path) || !/^[a-f0-9]{64}$/u.test(value.sha256 || '')) throw new ProviderError('INVALID_INPUT', 'Every image reference must be an absolute visual-reference path with a SHA-256 identity.');
    let stat;
    try { stat = await fsp.lstat(value.path); } catch (error) { throw new ProviderError('INVALID_ASSET', `Visual reference is unavailable: ${value.path}`, undefined, { cause: error }); }
    if (!stat.isFile() || stat.isSymbolicLink()) throw new ProviderError('INVALID_ASSET', `Visual reference must be a regular non-link file: ${value.path}`);
    const identity = await fileIdentity(value.path);
    if (identity.sha256 !== value.sha256) throw new ProviderError('INVALID_ASSET', `Visual reference bytes changed: ${value.path}`);
    references.push({ role: 'visual-reference', path: identity.path, sha256: identity.sha256, bytes: identity.bytes });
  }
  if (settings.sceneContinuity === true && continuityReference?.path && references.length < 5) {
    const stat = await fsp.lstat(continuityReference.path).catch(() => null);
    if (stat?.isFile() && !stat.isSymbolicLink()) {
      const identity = await fileIdentity(continuityReference.path);
      if (!continuityReference.sha256 || identity.sha256 === continuityReference.sha256) {
        references.push({ role: 'continuity-anchor', path: identity.path, sha256: identity.sha256, bytes: identity.bytes });
      }
    }
  }
  const requestFingerprint = stageFingerprint({
    job,
    stage: 'image',
    scene,
    extra: {
      ...SIZE,
      model: settings.codexModel || DEFAULT_CODEX_MODEL,
      effort: settings.codexEffort || DEFAULT_CODEX_EFFORT,
      capability: 'native-imagegen-only',
      references: references.map(value => ({ role: value.role, sha256: value.sha256 })),
    },
  });
  return { requestFingerprint, references };
}

export function buildImagePrompt({ scene, brand, hasContinuityAnchor = false }) {
  const requirement = `landscape format, ${SIZE.width} pixels wide by ${SIZE.height} pixels tall, PNG`;
  return [
    'You are the non-interactive native image renderer inside standalone Webpage Video Studio. Do exactly this and nothing else.',
    `Call your built-in image_gen tool exactly once. Use the complete prompt below followed by this exact requirement: ${JSON.stringify(requirement)}.`,
    'Do not use a shell, create text files, browse, modify project files, or call any other provider. Generated image bytes must remain where image_gen saves them. Stop without retrying if the image tool fails.',
    'Do not draw words, logos, phone numbers, URLs, signs, captions, watermarks, user interfaces, or letter-like marks. Branding is added deterministically later.',
    'When photographic visual-reference images are attached, use them only for consistent real-world appearance, materials, palette, and atmosphere. Never copy or generate a logo, signature, sign, or text from a reference.',
    ...(hasContinuityAnchor ? ['An earlier scene frame is attached as a visual continuity anchor. Match its lighting temperature, color grading, lens character, and architectural/art style so consecutive scenes feel like one cohesive production.'] : []),
    'If the tool succeeds, reply with one JSON line: {"calls":1,"model":"reported image model or UNKNOWN"}. If the tool fails, return its short diagnostic and do not retry. The saved PNG is the authoritative result.',
    `BRAND VISUAL CONTEXT: ${JSON.stringify({ name: brand.name, colors: brand.colors || {}, visualStyle: brand.visualStyle || '' })}`,
    'PROMPT START',
    scene.visualPrompt,
    'PROMPT END',
    `RENDER_SPEC ${JSON.stringify({ count: 1, ...SIZE, sceneId: scene.id })}`,
  ].join('\n');
}

function parseImageModel(reply) {
  const start = String(reply || '').indexOf('{');
  const end = String(reply || '').lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    const value = JSON.parse(String(reply).slice(start, end + 1));
    return typeof value.model === 'string' && value.model.trim().toUpperCase() !== 'UNKNOWN' ? value.model.trim() : null;
  } catch { return null; }
}

async function cleanupAdmittedOriginal({ receipt, receiptFile, custodyRoot }) {
  const disposition = receipt.sourceDisposition;
  if (!disposition || disposition.state === 'deleted-after-admission') return receipt;
  try {
    const threadId = receipt.threadId || receipt.provider?.threadId;
    if (!/^[a-zA-Z0-9-]{1,100}$/u.test(threadId || '')) throw new Error('missing retained thread identity');
    const expectedDirectory = path.resolve(custodyRoot, 'generated_images', threadId);
    const source = path.resolve(disposition.sourcePath);
    if (path.dirname(source) !== expectedDirectory) throw new Error('retained PNG is outside the exact generated-image thread directory');
    let sourceStat;
    try { sourceStat = await fsp.lstat(source); }
    catch (error) {
      if (error.code !== 'ENOENT') throw error;
      const admittedIdentity = await fileIdentity(receipt.asset.path);
      if (admittedIdentity.sha256 !== receipt.asset.sha256) throw new Error('admitted image identity changed while original deletion was being reconciled');
      return saveReceipt(receiptFile, receipt, { sourceDisposition: { ...disposition, state: 'deleted-after-admission', deletionObservedAt: new Date().toISOString() } });
    }
    if (!sourceStat.isFile() || sourceStat.isSymbolicLink()) throw new Error('retained PNG is not a regular non-link file');
    const sourceIdentity = await fileIdentity(source);
    const admittedIdentity = await fileIdentity(receipt.asset.path);
    if (sourceIdentity.sha256 !== disposition.sourceSha256 || admittedIdentity.sha256 !== receipt.asset.sha256 || sourceIdentity.sha256 !== admittedIdentity.sha256) throw new Error('retained and admitted image identities do not match');
    await fsp.unlink(source);
    try { await fsp.lstat(source); throw new Error('retained PNG still exists after cleanup'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    return saveReceipt(receiptFile, receipt, { sourceDisposition: { ...disposition, state: 'deleted-after-admission', deletedAt: new Date().toISOString() } });
  } catch (error) {
    const inventory = threadInventory(custodyRoot, receipt.threadId || receipt.provider?.threadId);
    return saveReceipt(receiptFile, receipt, { sourceDisposition: { ...disposition, state: 'retained-cleanup-failed', issue: error.message, retainedFiles: inventory.files.length, retainedBytes: inventory.totalBytes, withinBounds: inventory.withinBounds } });
  }
}

async function admitImage({ source, destination, outputDir, settings, receipt, receiptFile, requestFingerprint, provider, custodyRoot }) {
  const bytes = await fsp.readFile(source);
  const dimensions = assertPng(bytes, SIZE);
  await jobBudget(outputDir, settings, { destination, newBytes: bytes.length, label: `Image ${receipt.id}` });
  const admitted = await copyVerified(source, destination, sha256(bytes));
  let complete = await saveReceipt(receiptFile, receipt, {
    state: 'complete',
    provider,
    asset: { kind: 'image', ...admitted, contentType: 'image/png', dimensions },
    requestFingerprint,
    resolvedAt: new Date().toISOString(),
    sourceDisposition: { state: 'retained-pending-cleanup', sourcePath: path.resolve(source), sourceSha256: admitted.sha256 },
  });
  complete = await cleanupAdmittedOriginal({ receipt: complete, receiptFile, custodyRoot });
  return { asset: complete.asset, receipt: complete };
}

export async function reconcileUnknownImage({ receipt, receiptFile, outputDir, settings, destination }) {
  if (receipt.state !== 'unknown' || !receipt.threadId) return null;
  const home = codexHome(settings);
  const inventory = threadInventory(home, receipt.threadId);
  if (!inventory.withinBounds || inventory.files.length !== 1) return null;
  try {
    return await admitImage({ source: inventory.files[0], destination, outputDir, settings, receipt, receiptFile, requestFingerprint: receipt.requestFingerprint, provider: receipt.provider, custodyRoot: home });
  } catch {
    return null;
  }
}

export async function inspectUnknownImage(receipt, settings) {
  if (receipt?.state !== 'unknown' || !receipt.threadId) return null;
  const inventory = threadInventory(codexHome(settings), receipt.threadId);
  if (!inventory.withinBounds || inventory.files.length !== 1) return null;
  try {
    const bytes = await fsp.readFile(inventory.files[0]);
    const dimensions = assertPng(bytes, SIZE);
    return { recoverable: true, sourceSha256: sha256(bytes), bytes: bytes.length, dimensions, threadId: receipt.threadId };
  } catch { return null; }
}

async function assertImageCustodyReady(outputDir) {
  for (const { receipt } of await listReceipts(outputDir)) {
    if (receipt?.stage !== 'image') continue;
    if (receipt.state === 'unknown') throw new ProviderError('UNKNOWN_OUTCOME', `Image stage ${receipt.id} retains an unresolved generated-image thread; reconcile it before another image dispatch.`);
    if (receipt.state === 'complete' && ['retained-pending-cleanup', 'retained-cleanup-failed'].includes(receipt.sourceDisposition?.state)) throw new ProviderError('PROVIDER_UNAVAILABLE', `Image stage ${receipt.id} retains a completed original that must be reconciled before another image dispatch.`);
  }
}

export async function generateSceneImage({ job, scene, outputDir, settings = {}, signal, onProgress, continuityReference = null }) {
  const { requestFingerprint, references } = await imageRequestContext({ job, scene, settings, continuityReference });
  const hasContinuityAnchor = references.some(ref => ref.role === 'continuity-anchor');
  const file = receiptPath(outputDir, 'image', scene.id);
  const destination = path.join(mediaDirectory(outputDir), 'images', `${scene.id}.png`);
  let receipt = await loadReceipt(file, requestFingerprint);
  if (receipt?.state === 'complete') {
    receipt = await cleanupAdmittedOriginal({ receipt, receiptFile: file, custodyRoot: codexHome(settings) });
    return { asset: await verifyReceiptAsset(outputDir, receipt, { allowKinds: ['image'] }), receipt };
  }
  if (!receipt) {
    const reused = await importPriorStage({ job, outputDir, settings, stage: 'image', id: scene.id, requestFingerprint, destination, allowKinds: ['image'] });
    if (reused) return reused;
  }
  if (receipt?.state === 'unknown') {
    const recovered = await reconcileUnknownImage({ receipt, receiptFile: file, outputDir, settings, destination });
    if (recovered) return recovered;
    refuseUnknown(receipt);
  }
  if (receipt && receipt.state !== 'intent' && receipt.state !== 'failed') throw new ProviderError('INVALID_RECEIPT', `Image receipt ${receipt.id} is not resumable.`);
  const before = await readQuota(settings);
  const verdict = evaluateQuota(before, { reservePercent: settings.reservePercent ?? 10 });
  if (!verdict.allowed) throw new ProviderError('PROVIDER_UNAVAILABLE', verdict.reason, { quotaCode: verdict.code });
  await assertImageCustodyReady(outputDir);
  await jobBudget(outputDir, settings, { newBytes: 64 * 1024, label: 'Native image dispatch reserve' });
  const systemCapacity = assertDispatchFreeSpace(MIN_IMAGE_SYSTEM_FREE_BYTES, 'Native image generation');
  receipt ||= newReceipt({ id: scene.id, stage: 'image', requestFingerprint, provider: 'codex-native-image-gen', details: { externalStarted: false, systemCapacity } });
  await saveReceipt(file, receipt);
  onProgress?.({ stage: 'image', sceneId: scene.id, state: 'starting' });
  const cwd = temporaryDirectory('wvs-image-');
  try {
    const run = await runCodexExec({
      settings,
      prompt: buildImagePrompt({ scene, brand: job.brand, hasContinuityAnchor }),
      cwd,
      signal,
      capability: 'image',
      images: references.map(value => value.path),
      onThread(threadId) {
        receipt = { ...receipt, state: 'unknown', externalStarted: true, threadId, updatedAt: new Date().toISOString() };
        writeJsonSyncDurable(file, receipt);
      },
    });
    const after = await readQuota(settings);
    if (creditsDropped(before, after)) throw new ProviderError('PAID_CREDITS_CONSUMED', 'A purchased-credit balance decreased; generated bytes are held in Codex custody and not admitted.', { threadId: run.threadId });
    const home = codexHome(settings);
    const inventory = threadInventory(home, run.threadId);
    if (!inventory.withinBounds || inventory.files.length !== 1) throw new ProviderError('PROVIDER_FAILED', `Native image generation retained ${inventory.files.length} PNG files / ${inventory.totalBytes} bytes for one requested scene; no padding, fallback, or automatic retry is allowed.`, { threadId: run.threadId });
    const provider = {
      id: 'codex-native-image-gen',
      clientVersion: run.runtime.version,
      orchestratorModel: run.model,
      imageModel: parseImageModel(run.finalText) || 'UNKNOWN',
      threadId: run.threadId,
      usage: run.usage,
      capabilityProfile: run.capabilityProfile,
      promptFingerprint: fingerprint(buildImagePrompt({ scene, brand: job.brand })),
      references: references.map(value => ({ role: value.role, sha256: value.sha256, bytes: value.bytes })),
      quota: { reservePercent: settings.reservePercent ?? 10, before, after },
      paidApiFallback: false,
    };
    const result = await admitImage({ source: inventory.files[0], destination, outputDir, settings, receipt, receiptFile: file, requestFingerprint, provider, custodyRoot: home });
    onProgress?.({ stage: 'image', sceneId: scene.id, state: 'complete', path: result.asset.path });
    return result;
  } catch (error) {
    const retention = receipt?.threadId ? threadInventory(codexHome(settings), receipt.threadId) : null;
    if (error.code === 'UNKNOWN_OUTCOME' && receipt?.threadId) {
      await saveReceipt(file, receipt, { state: 'unknown', error: error.message, retention: retention ? { directory: retention.directory, files: retention.files.length, bytes: retention.totalBytes, withinBounds: retention.withinBounds, maxFiles: 1, maxBytes: MAX_RETAINED_PNG_BYTES } : null });
    } else if (error.code !== 'ABORTED' || receipt?.externalStarted) {
      await saveReceipt(file, receipt, { state: receipt?.externalStarted ? 'unknown' : 'failed', error: error.message, ...(retention ? { retention: { directory: retention.directory, files: retention.files.length, bytes: retention.totalBytes, withinBounds: retention.withinBounds, maxFiles: 1, maxBytes: MAX_RETAINED_PNG_BYTES } } : {}) });
    }
    throw error;
  } finally {
    await fsp.rm(cwd, { recursive: true, force: true });
  }
}
