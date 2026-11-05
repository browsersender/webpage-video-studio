import { ProviderError } from './errors.mjs';

export const MOTION_UNSUPPORTED_REASON = 'Generated moving footage is unavailable through the verified ChatGPT workflow. Use ChatGPT images with pan and zoom.';

export function motionReadiness() {
  return {
    ready: false,
    issues: [MOTION_UNSUPPORTED_REASON],
    provider: null,
    receiptPath: null,
  };
}

export function assertSupportedMediaRequest({ mode, scenes = [] } = {}) {
  const sceneModes = Array.isArray(scenes) ? scenes.map(scene => scene?.mode) : [];
  if (mode === 'moving-scene' || mode === 'mixed' || sceneModes.some(value => value === 'moving-scene' || value === 'mixed')) {
    throw new ProviderError('UNSUPPORTED_MEDIA_MODE', MOTION_UNSUPPORTED_REASON, {
      requestedMode: mode || null,
      supportedModes: ['still-motion'],
      capability: 'motion',
    });
  }
  if (mode !== 'still-motion' || sceneModes.some(value => value !== 'still-motion')) {
    throw new ProviderError('INVALID_INPUT', 'Media requests must use still-motion for the job, plan, and every scene.');
  }
}
