import { callLLM } from '../../writer/core/llm.mjs';
import { ProviderError } from './errors.mjs';
import { codexCapabilityStatus, DEFAULT_CODEX_MODEL } from './codex.mjs';

export const TEXT_PROVIDERS = ['codex', 'gemini', 'anthropic', 'claude', 'openai', 'ollama'];

export function normalizeProviderName(value, fallback = 'codex') {
  const raw = String(value || '').trim().toLowerCase();
  if (!raw || raw === 'chatgpt') return 'codex';
  if (raw === 'claude') return 'anthropic';
  if (raw === 'gpt') return 'openai';
  if (['codex', 'gemini', 'anthropic', 'openai', 'ollama'].includes(raw)) return raw;
  return fallback;
}

export function resolveRoleProvider(settings = {}, role = 'write') {
  if (role === 'audit' && settings.auditProvider) return normalizeProviderName(settings.auditProvider, 'codex');
  if (role === 'plan' && settings.planningProvider) return normalizeProviderName(settings.planningProvider, 'codex');
  if (settings.textProvider) return normalizeProviderName(settings.textProvider, 'codex');
  return 'codex';
}

export function modelForProvider(provider, settings = {}) {
  switch (provider) {
    case 'gemini': return settings.geminiModel || process.env.UW_GEMINI_MODEL || 'gemini-2.5-flash';
    case 'anthropic': return settings.anthropicModel || process.env.UW_ANTHROPIC_MODEL || 'claude-sonnet-4-6';
    case 'openai': return settings.openaiModel || process.env.UW_OPENAI_MODEL || 'gpt-4o-mini';
    case 'ollama': return settings.ollamaModel || process.env.UW_OLLAMA_MODEL || 'llama3';
    default: return settings.codexModel || DEFAULT_CODEX_MODEL;
  }
}

export function checkExternalTextProvider(provider, env = process.env) {
  if (provider === 'gemini') {
    const ready = Boolean(env.GEMINI_API_KEY || env.GOOGLE_AI_KEY);
    return { ready, provider, issue: ready ? null : 'Set GEMINI_API_KEY (or GOOGLE_AI_KEY) in the environment to use Gemini.' };
  }
  if (provider === 'anthropic') {
    const ready = Boolean(env.ANTHROPIC_API_KEY);
    return { ready, provider, issue: ready ? null : 'Set ANTHROPIC_API_KEY in the environment to use Claude.' };
  }
  if (provider === 'openai') {
    const ready = Boolean(env.OPENAI_API_KEY);
    return { ready, provider, issue: ready ? null : 'Set OPENAI_API_KEY in the environment to use OpenAI.' };
  }
  if (provider === 'ollama') {
    return { ready: true, provider, issue: null };
  }
  return { ready: false, provider, issue: `Unsupported external text provider: ${provider}.` };
}

export function textRoleReadiness(settings = {}, role = 'plan', { env = process.env } = {}) {
  const provider = resolveRoleProvider(settings, role);
  if (provider === 'codex') {
    const status = codexCapabilityStatus(settings, 'planning');
    return { ready: status.ready, provider: 'codex', model: modelForProvider('codex', settings), issue: status.issue };
  }
  const external = checkExternalTextProvider(provider, env);
  return { ready: external.ready, provider, model: modelForProvider(provider, settings), issue: external.issue };
}

export async function runExternalText({ provider, prompt, system = '', settings = {}, signal, caller = callLLM }) {
  if (signal?.aborted) throw new ProviderError('ABORTED', `${provider} request cancelled.`);
  const normalized = normalizeProviderName(provider, '');
  if (!normalized || normalized === 'codex') {
    throw new ProviderError('INVALID_INPUT', `Invalid external text provider: ${provider}`);
  }
  const status = checkExternalTextProvider(normalized);
  if (!status.ready) throw new ProviderError('PROVIDER_UNAVAILABLE', status.issue);
  const model = modelForProvider(normalized, settings);
  const opts = {
    geminiModel: normalized === 'gemini' ? model : undefined,
    anthropicModel: normalized === 'anthropic' ? model : undefined,
    openaiModel: normalized === 'openai' ? model : undefined,
    ollamaModel: normalized === 'ollama' ? model : undefined,
    temperature: 0.4,
    maxTokens: 8192,
  };
  try {
    const text = String(await caller(normalized, prompt, system, opts) || '').trim();
    if (!text) throw new ProviderError('INVALID_PROVIDER_OUTPUT', `${normalized} returned an empty response.`);
    return { text, provider: normalized, model };
  } catch (error) {
    if (error instanceof ProviderError) throw error;
    throw new ProviderError('PROVIDER_FAILED', `${normalized} request failed: ${error.message || error}`);
  }
}
