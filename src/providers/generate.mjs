import fsp from 'node:fs/promises';
import path from 'node:path';
import { ProviderError } from './errors.mjs';
import { generateSceneImage } from './image.mjs';
import { assertSupportedMediaRequest } from './motion.mjs';
import { generateNarration } from './narration.mjs';
import { fingerprint, requireContained } from './util.mjs';

export async function generateMediaImpl({ job, outputDir, settings = {}, signal, onProgress }) {
  if (!job?.id || !job?.page || !job?.brand || !job?.plan || !Array.isArray(job.plan.scenes) || !job.plan.scenes.length) throw new ProviderError('INVALID_INPUT', 'Media generation requires a pinned job, page, brand, and reviewed scene plan.');
  if (job.plan.mode && job.plan.mode !== job.mode) throw new ProviderError('INVALID_INPUT', 'Reviewed plan mode does not match the immutable job mode.');
  assertSupportedMediaRequest({ mode: job.mode, scenes: job.plan.scenes });
  if (typeof outputDir !== 'string' || !path.isAbsolute(outputDir)) throw new ProviderError('INVALID_PATH', 'outputDir must be absolute.');
  const root = path.resolve(outputDir);
  await fsp.mkdir(requireContained(root, path.join(root, 'provider-receipts')), { recursive: true });
  await fsp.mkdir(requireContained(root, path.join(root, 'media')), { recursive: true });

  const narration = await generateNarration({ job, outputDir: root, settings, signal, onProgress });
  const windows = new Map(narration.sceneWindows.map(window => [window.id, window]));
  const scenes = [];
  const receipts = [narration.receipt, ...narration.chunkReceipts];
  let continuityReference = null;
  for (const scene of job.plan.scenes) {
    const window = windows.get(scene.id);
    if (!window || !Number.isFinite(window.durationSeconds) || window.durationSeconds <= 0) throw new ProviderError('INVALID_AUDIO', `Measured narration has no edit window for scene ${scene.id}.`);
    const image = await generateSceneImage({ job, scene, outputDir: root, settings, signal, onProgress, continuityReference });
    if (!continuityReference && image?.asset?.path) continuityReference = { path: image.asset.path, sha256: image.asset.sha256 };
    receipts.push(image.receipt);
    scenes.push({ id: scene.id, kind: 'image', path: image.asset.path, durationSeconds: window.durationSeconds, sha256: image.asset.sha256 });
  }
  const editScenes = narration.sceneWindows.map(window => ({ ...window, mode: job.plan.scenes.find(scene => scene.id === window.id).mode }));
  return {
    scenes,
    narration: {
      path: narration.asset.path,
      sha256: narration.asset.sha256,
      bytes: narration.asset.bytes,
      durationSeconds: narration.asset.durationSeconds,
      sampleRate: narration.asset.sampleRate,
      cues: narration.cues,
      sceneWindows: narration.sceneWindows,
      voice: narration.receipt.voice,
    },
    editPlan: {
      sourcePlanFingerprint: fingerprint(job.plan),
      mode: job.mode,
      durationSeconds: narration.asset.durationSeconds,
      scenes: editScenes,
    },
    receipts,
  };
}
