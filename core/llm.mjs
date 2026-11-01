/**
 * Model caller (replaces Ghost Engine core/llm-router.mjs).
 * Plain API-key providers only; keys come from environment variables.
 *
 *   gemini     GEMINI_API_KEY        (model: UW_GEMINI_MODEL, default gemini-2.5-flash)
 *   openai     OPENAI_API_KEY        (OPENAI_BASE_URL, UW_OPENAI_MODEL)
 *   anthropic  ANTHROPIC_API_KEY     (UW_ANTHROPIC_MODEL)
 *   ollama     local, no key         (OLLAMA_URL, UW_OLLAMA_MODEL)
 *
 * Default provider: UW_MODEL, else gemini when GEMINI_API_KEY is set, else ollama.
 * Tests or host apps can replace the caller with setLLM(fn).
 */

let override = null;

/** Replace the model caller: fn(provider, prompt, system, opts) => Promise<string>. Pass null to reset. */
export function setLLM(fn) {
  override = typeof fn === 'function' ? fn : null;
}

export const PROVIDERS = ['gemini', 'openai', 'anthropic', 'ollama'];

export async function getDefaultModel() {
  if (process.env.UW_MODEL) return process.env.UW_MODEL.toLowerCase();
  if (process.env.GEMINI_API_KEY || process.env.GOOGLE_AI_KEY) return 'gemini';
  return 'ollama';
}

async function readJson(response, label) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const msg = data && data.error && (data.error.message || data.error);
    throw new Error(typeof msg === 'string' ? msg : `${label} HTTP ${response.status}`);
  }
  return data;
}

function requireKey(name) {
  const key = process.env[name];
  if (!key) throw new Error(`${name} is not set`);
  return key;
}

async function callGemini(prompt, system, opts) {
  const key = process.env.GEMINI_API_KEY || process.env.GOOGLE_AI_KEY;
  if (!key) throw new Error('GEMINI_API_KEY is not set');
  const model = opts.geminiModel || process.env.UW_GEMINI_MODEL || 'gemini-2.5-flash';
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: system ? { parts: [{ text: system }] } : undefined,
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { temperature: opts.temperature ?? 0.9, maxOutputTokens: opts.maxTokens || 8192 },
    }),
  });
  const data = await readJson(response, 'Gemini');
  const parts = data.candidates?.[0]?.content?.parts || [];
  return parts.map((p) => p.text || '').join('');
}

async function callOpenAI(prompt, system, opts) {
  const key = requireKey('OPENAI_API_KEY');
  const base = (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
  const messages = [];
  if (system) messages.push({ role: 'system', content: system });
  messages.push({ role: 'user', content: prompt });
  const response = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model: opts.openaiModel || process.env.UW_OPENAI_MODEL || 'gpt-4o-mini',
      messages,
      ...(opts.maxTokens ? { max_tokens: opts.maxTokens } : {}),
    }),
  });
  const data = await readJson(response, 'OpenAI');
  return data.choices?.[0]?.message?.content || '';
}

async function callAnthropic(prompt, system, opts) {
  const key = requireKey('ANTHROPIC_API_KEY');
  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({
      model: opts.anthropicModel || process.env.UW_ANTHROPIC_MODEL || 'claude-sonnet-4-6',
      max_tokens: opts.maxTokens || 8192,
      system: system || undefined,
      messages: [{ role: 'user', content: prompt }],
    }),
  });
  const data = await readJson(response, 'Anthropic');
  return (data.content || []).map((c) => c.text || '').join('');
}

async function callOllama(prompt, system, opts) {
  const url = (process.env.OLLAMA_URL || 'http://localhost:11434').replace(/\/$/, '') + '/api/generate';
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: opts.ollamaModel || process.env.UW_OLLAMA_MODEL || 'llama3',
      prompt,
      system,
      stream: false,
    }),
  });
  const data = await readJson(response, 'Ollama');
  return data.response || '';
}

export async function callLLM(provider, prompt, system, opts = {}) {
  if (override) return override(provider, prompt, system, opts);
  const id = String(provider || (await getDefaultModel())).toLowerCase();
  switch (id) {
    case 'gemini': return callGemini(prompt, system, opts);
    case 'openai':
    case 'gpt': return callOpenAI(prompt, system, opts);
    case 'anthropic':
    case 'claude': return callAnthropic(prompt, system, opts);
    case 'ollama': return callOllama(prompt, system, opts);
    default: throw new Error(`Unknown model provider: ${provider} (use ${PROVIDERS.join(', ')})`);
  }
}

export default { callLLM, getDefaultModel, setLLM, PROVIDERS };
