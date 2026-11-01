/**
 * uw-rewrite.mjs — canonical shim the cascade runners speak to.
 *
 * Same signature/behavior as the legacy contract, but wired to the Ghost Engine
 * Universal Writer by importing generate() DIRECTLY IN-PROCESS from ./index.mjs
 * (no self-HTTP). generate() itself calls Ghost callLLM, so this honors the
 * global model picker with zero API keys of its own.
 *
 * Contract (must be preserved exactly):
 *   rewriteViaUniversalWriter({
 *     title, body, platform,
 *     styleRules=[], clientName='', clientId='default', clientIndustry='general',
 *     targetUrl='', linkAnchor='', brandVoice='', timeoutMs=60000
 *   }) → { title, body: variant }  |  null
 *
 * Rules enforced:
 *   - SOCIAL_WRITER_LEGACY=1  → return null (kill switch; caller uses inline Gemini fallback)
 *   - !platform || !body      → return null
 *   - any failure / empty out → return null (NEVER throw)
 *   - targetUrl set but variant lacks it → append "\n\n"+targetUrl (backlink must survive)
 *   - returns the ORIGINAL title unchanged
 *
 * No better-sqlite3 / assets.db dependency — brandVoice comes only from opts.
 */

import { generate } from './index.mjs';

export async function rewriteViaUniversalWriter({
  title,
  body,
  platform,
  styleRules = [],
  clientName = '',
  clientId = 'default',
  clientIndustry = 'general',
  targetUrl = '',
  linkAnchor = '',
  brandVoice = '',
  timeoutMs = 60000,
} = {}) {
  // Kill switch → caller falls back to inline Gemini.
  if (process.env.SOCIAL_WRITER_LEGACY === '1') return null;

  // Required inputs.
  if (!platform || !body) return null;

  const req = {
    type: 'social',
    topic: title || '',
    clientId,
    config: {
      platforms: [platform],
      sourceContent: String(body).slice(0, 4000),
      styleRules,
      clientName,
      clientIndustry,
      targetUrl,
      linkAnchor,
      brandVoice,
    },
  };

  let result;
  try {
    // In-process call, bounded by a timeout so a hung model never blocks the cascade.
    result = await withTimeout(generate(req), timeoutMs);
  } catch (e) {
    return null; // never throw — caller falls back
  }

  if (!result) return null;

  // variants are keyed by lowercased platform name (postProcess contract).
  const key = String(platform).toLowerCase();
  let variant =
    (result.variants && (result.variants[platform] || result.variants[key])) ||
    result.content ||
    '';
  variant = typeof variant === 'string' ? variant.trim() : '';

  if (!variant) return null; // empty output → fall back

  // Backlink must survive: append the targetUrl if the writer dropped it.
  if (targetUrl && !variant.includes(targetUrl)) {
    variant = `${variant}\n\n${targetUrl}`;
  }

  // Keep the ORIGINAL title unchanged.
  return { title, body: variant };
}

function withTimeout(promise, ms) {
  if (!Number.isFinite(ms) || ms <= 0) return promise;
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('universal-writer timeout')), ms);
    Promise.resolve(promise).then(
      (v) => { clearTimeout(t); resolve(v); },
      (e) => { clearTimeout(t); reject(e); },
    );
  });
}

export default { rewriteViaUniversalWriter };
