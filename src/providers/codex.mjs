import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ProviderError, unknownOutcome } from './errors.mjs';
import { launcherFor, minimalChildEnv, probeExecutable, redactError, resolveExecutable, runProcess } from './util.mjs';

const DEFAULT_TIMEOUT_MS = 10 * 60 * 1000;
export const DEFAULT_CODEX_MODEL = 'gpt-5.6-sol';
export const DEFAULT_CODEX_EFFORT = 'xhigh';
export const CHATGPT_CODEX_ENDPOINT = 'https://chatgpt.com/backend-api/codex';

function desktopCodex() {
  if (process.platform !== 'win32') return null;
  const local = process.env.LOCALAPPDATA;
  if (!local) return null;
  const bin = path.join(local, 'OpenAI', 'Codex', 'bin');
  try {
    return fs.readdirSync(bin, { withFileTypes: true })
      .filter(entry => entry.isDirectory())
      .map(entry => path.join(bin, entry.name, 'codex.exe'))
      .filter(file => fs.existsSync(file))
      .map(file => ({ file, mtimeMs: fs.statSync(file).mtimeMs }))
      .sort((a, b) => b.mtimeMs - a.mtimeMs)[0]?.file || null;
  } catch {
    return null;
  }
}

export function codexHome(settings = {}) {
  return path.resolve(settings.codexHome || process.env.CODEX_HOME || path.join(os.homedir(), '.codex'));
}

export function resolveCodex(settings = {}) {
  const executable = settings.codexPath ? resolveExecutable(settings.codexPath, null) : (resolveExecutable(null, 'codex') || desktopCodex());
  const launcher = executable ? launcherFor(executable) : null;
  if (!launcher) return null;
  const version = probeExecutable(executable, ['--version'], 10000, minimalChildEnv());
  return version ? { executable, launcher, version, home: codexHome(settings) } : null;
}

export function codexSubscriptionStatus(settings = {}, { checkLogin = true } = {}) {
  const runtime = resolveCodex(settings);
  if (!runtime) return { ready: false, issue: 'Codex CLI is not installed or does not answer --version.', runtime: null };
  if (!fs.existsSync(path.join(runtime.home, 'auth.json'))) return { ready: false, issue: 'Codex has no local login record in the selected codexHome.', runtime };
  if (!checkLogin) return { ready: true, issue: null, runtime };
  const env = minimalChildEnv(process.env, { CODEX_HOME: runtime.home });
  try {
    const result = probeExecutable(runtime.executable, ['-c', 'forced_login_method=chatgpt', '-c', 'model_provider=openai', 'login', 'status'], 20000, env);
    if (!result || !/chatgpt/iu.test(result)) return { ready: false, issue: 'Codex login status is not a ChatGPT subscription login; API fallback is prohibited.', runtime };
    return { ready: true, issue: null, runtime, login: 'chatgpt' };
  } catch {
    return { ready: false, issue: 'Codex ChatGPT login status could not be verified.', runtime };
  } finally { /* status is read-only; the scrubbed child environment owns no API credential route */ }
}

export function codexExecEnvironment(runtime, source = process.env) {
  return minimalChildEnv(source, { CODEX_HOME: runtime.home });
}

const TOOL_FEATURES = [
  'agent_message_board', 'apply_patch_freeform', 'apps', 'apps_mcp_path_override', 'artifact', 'auth_elicitation',
  'browser_use', 'browser_use_external', 'browser_use_full_cdp_access', 'code_mode', 'code_mode_host',
  'codex_apps_mcp_2026_07_28', 'computer_use', 'default_mode_request_user_input', 'enable_mcp_apps', 'goals',
  'hooks', 'image_generation', 'in_app_browser', 'in_app_local_automation', 'js_repl', 'memories', 'mcp_2026_07_28',
  'multi_agent', 'multi_agent_v2', 'network_proxy', 'plugins', 'plugin_sharing', 'realtime_conversation',
  'remote_control', 'remote_plugin', 'request_permissions_tool', 'request_rule', 'search_tool', 'shell_snapshot',
  'shell_snapshot_v2', 'shell_tool', 'skill_mcp_dependency_install', 'skill_search', 'sleep_tool',
  'standalone_web_search', 'tool_call_mcp_elicitation', 'tool_search', 'tool_suggest', 'unified_exec',
  'unavailable_dummy_tools', 'view_image', 'web_search_cached', 'web_search_request', 'workspace_dependencies',
  'write_stdin_approval',
];
const PROFILE_ALLOWED = {
  planning: new Set(),
  image: new Set(['image_generation', 'code_mode_host']),
  narration: new Set(['realtime_conversation']),
};
const featureCache = new Map();
const commandSurfaceCache = new Map();
const narrationProtocolCache = new Map();
const NARRATION_METHODS = ['thread/realtime/start', 'thread/realtime/appendText', 'thread/realtime/stop'];

function codexExecSurface(runtime) {
  const key = `${runtime.launcher.label}|${runtime.version}`;
  if (commandSurfaceCache.has(key)) return commandSurfaceCache.get(key);
  const help = probeExecutable(runtime.executable, ['exec', '--help'], 20000, codexExecEnvironment(runtime));
  const required = ['--strict-config', '--ignore-user-config', '--ignore-rules', '--disable', '--enable', '--sandbox', '--json', '--output-last-message'];
  const missing = required.filter(flag => !String(help || '').includes(flag));
  const result = missing.length ? { ready: false, issue: `Codex ${runtime.version} exec lacks required containment options: ${missing.join(', ')}.` } : { ready: true, issue: null };
  commandSurfaceCache.set(key, result);
  return result;
}

function codexFeatures(runtime) {
  const key = `${runtime.launcher.label}|${runtime.version}`;
  if (featureCache.has(key)) return featureCache.get(key);
  const output = probeExecutable(runtime.executable, ['-c', 'mcp_servers={}', '-c', 'shell_environment_policy.inherit=none', 'features', 'list'], 20000, codexExecEnvironment(runtime));
  const features = new Map();
  for (const line of String(output || '').split(/\r?\n/u)) {
    const match = line.trim().match(/^(\S+)\s+(.+?)\s+(true|false)$/u);
    if (match) features.set(match[1], { stage: match[2].trim(), enabled: match[3] === 'true' });
  }
  featureCache.set(key, features);
  return features;
}

export function codexCapabilityStatus(settings = {}, capability = 'planning', { checkLogin = true } = {}) {
  const subscription = codexSubscriptionStatus(settings, { checkLogin });
  if (!subscription.ready) return { ready: false, issue: subscription.issue, runtime: subscription.runtime, args: [] };
  const allowed = PROFILE_ALLOWED[capability];
  if (!allowed) return { ready: false, issue: `Unknown Codex capability profile ${capability}.`, runtime: subscription.runtime, args: [] };
  const commandSurface = codexExecSurface(subscription.runtime);
  if (!commandSurface.ready) return { ready: false, issue: commandSurface.issue, runtime: subscription.runtime, args: [] };
  const features = codexFeatures(subscription.runtime);
  if (!features.size) return { ready: false, issue: `Codex ${subscription.runtime.version} did not return a parseable feature inventory under the empty-MCP/no-shell-environment config.`, runtime: subscription.runtime, args: [] };
  for (const required of [...allowed]) {
    if (!features.has(required)) return { ready: false, issue: `Codex ${subscription.runtime.version} does not provide required capability ${required}.`, runtime: subscription.runtime, args: [] };
  }
  const disabled = TOOL_FEATURES.filter(name => features.has(name) && !allowed.has(name));
  const args = disabled.flatMap(name => ['--disable', name]);
  for (const name of allowed) args.push('--enable', name);
  if (features.has('skip_host_skill_discovery')) args.push('--enable', 'skip_host_skill_discovery');
  return {
    ready: true,
    issue: null,
    runtime: subscription.runtime,
    args,
    profile: {
      capability,
      disabled,
      enabled: [...allowed],
      config: capability === 'narration'
        ? { mcpServers: 'discovered-and-disabled-per-thread', shellEnvironmentInheritance: 'none', userConfig: 'process-loaded-thread-overridden' }
        : { mcpServers: 'empty', shellEnvironmentInheritance: 'none', userConfig: 'ignored-for-exec' },
    },
  };
}

function schemaText(directory) {
  const chunks = [];
  const visit = current => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const file = path.join(current, entry.name);
      if (entry.isDirectory()) visit(file);
      else if (entry.isFile() && entry.name.endsWith('.json')) chunks.push(fs.readFileSync(file, 'utf8'));
    }
  };
  visit(directory);
  return chunks.join('\n');
}

export async function codexNarrationProtocolStatus(settings = {}) {
  const containment = codexCapabilityStatus(settings, 'narration');
  if (!containment.ready) return { ready: false, issue: containment.issue, runtime: containment.runtime, profile: null };
  const key = `${containment.runtime.launcher.label}|${containment.runtime.version}`;
  if (narrationProtocolCache.has(key)) return narrationProtocolCache.get(key);
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'wvs-protocol-'));
  let result;
  try {
    const command = await runProcess({
      launcher: containment.runtime.launcher,
      args: [
        'app-server', 'generate-json-schema', '--experimental', '--out', directory,
      ],
      cwd: directory,
      env: codexExecEnvironment(containment.runtime),
      timeoutMs: 30000,
    });
    if (command.code !== 0 || command.timedOut || command.cancelled) {
      result = { ready: false, issue: `Codex narration protocol schema probe failed: ${redactError(command.stderr) || command.code}.`, runtime: containment.runtime, profile: containment.profile };
    } else {
      const schema = schemaText(directory);
      const missing = NARRATION_METHODS.filter(method => !schema.includes(`\"${method}\"`));
      result = missing.length
        ? { ready: false, issue: `Codex ${containment.runtime.version} lacks required narration RPC methods: ${missing.join(', ')}.`, runtime: containment.runtime, profile: containment.profile }
        : { ready: true, issue: null, runtime: containment.runtime, profile: containment.profile, protocol: 'realtime-v3-webrtc' };
    }
  } catch (error) {
    result = { ready: false, issue: `Codex narration protocol schema probe failed: ${redactError(error.message)}.`, runtime: containment.runtime, profile: containment.profile };
  } finally {
    const resolved = path.resolve(directory);
    if (path.dirname(resolved) === path.resolve(os.tmpdir()) && path.basename(resolved).startsWith('wvs-protocol-')) fs.rmSync(resolved, { recursive: true, force: true });
  }
  narrationProtocolCache.set(key, result);
  return result;
}

export async function runCodexExec({ settings = {}, prompt, cwd, images = [], signal, onThread, capability = 'planning' }) {
  const containment = codexCapabilityStatus(settings, capability);
  if (!containment.ready) throw new ProviderError('PROVIDER_UNAVAILABLE', containment.issue);
  const runtime = containment.runtime;
  const model = String(settings.codexModel || DEFAULT_CODEX_MODEL);
  const effort = String(settings.codexEffort || DEFAULT_CODEX_EFFORT);
  const configuredTimeout = Number(settings.codexTimeoutMs);
  const timeoutMs = Number.isFinite(configuredTimeout) && configuredTimeout >= 30000 ? Math.min(configuredTimeout, 30 * 60 * 1000) : DEFAULT_TIMEOUT_MS;
  const finalPath = path.join(cwd, 'last-response.txt');
  const args = [
    'exec', '-m', model, '-c', `model_reasoning_effort=${effort}`,
    '-c', 'forced_login_method=chatgpt', '-c', 'model_provider=openai',
    ...(capability === 'image' ? ['-c', `openai_base_url=${JSON.stringify(CHATGPT_CODEX_ENDPOINT)}`] : []),
    '-c', 'mcp_servers={}', '-c', 'shell_environment_policy.inherit=none',
    '-s', 'read-only', '--strict-config', '--skip-git-repo-check', '--ignore-user-config', '--ignore-rules',
    ...containment.args,
    ...images.flatMap(file => ['--image', file]), '-C', cwd, '--json', '-o', finalPath, '-',
  ];
  const state = { threadId: null, finalText: '', failure: null, usage: null };
  const result = await runProcess({
    launcher: runtime.launcher,
    args,
    cwd,
    env: codexExecEnvironment(runtime),
    input: prompt,
    signal,
    timeoutMs,
    onStdoutLine(line) {
      if (!line.trim().startsWith('{')) return;
      let event;
      try { event = JSON.parse(line); } catch { return; }
      if (event.type === 'thread.started' && typeof event.thread_id === 'string') {
        state.threadId = event.thread_id;
        onThread?.(state.threadId);
      } else if (event.type === 'turn.failed') state.failure = String(event.error?.message || 'Codex turn failed');
      else if (event.type === 'error' && !state.failure) state.failure = String(event.message || 'Codex error');
      else if (event.type === 'turn.completed' && event.usage && typeof event.usage === 'object') state.usage = event.usage;
      else if (event.type === 'item.completed' && event.item?.type === 'agent_message' && typeof event.item.text === 'string') state.finalText = event.item.text;
    },
  });
  if (!state.finalText) {
    try { state.finalText = fs.readFileSync(finalPath, 'utf8'); } catch { /* final text remains absent */ }
  }
  const suffix = state.threadId ? ` (Codex thread ${state.threadId})` : '';
  if (result.timedOut || result.cancelled) {
    const reason = result.cancelled ? 'cancelled' : `timed out after ${Math.round(timeoutMs / 1000)} seconds`;
    if (state.threadId) throw unknownOutcome(`Codex ${reason}${suffix}; reconcile the retained thread before retrying.`, { threadId: state.threadId });
    throw new ProviderError(result.cancelled ? 'ABORTED' : 'PROVIDER_FAILED', `Codex ${reason} before a thread was observed.`);
  }
  if (state.failure) {
    if (state.threadId) throw unknownOutcome(`Codex reported a failure after starting${suffix}: ${redactError(state.failure)}`, { threadId: state.threadId });
    throw new ProviderError('PROVIDER_FAILED', `Codex reported a failure: ${redactError(state.failure)}`);
  }
  if (result.code !== 0) {
    const message = `Codex exited ${result.code ?? '?'}${suffix}: ${redactError(result.stderr) || '(no diagnostic)'}`;
    if (state.threadId) throw unknownOutcome(`${message}. Reconcile before retrying.`, { threadId: state.threadId });
    throw new ProviderError('PROVIDER_FAILED', message);
  }
  if (!state.threadId) throw new ProviderError('PROVIDER_FAILED', `Codex completed without a thread identity: ${redactError(result.stderr) || '(no diagnostic)'}`);
  return { ...state, runtime: { version: runtime.version, executable: runtime.launcher.label }, model, effort, capabilityProfile: containment.profile };
}

export function parseJsonReply(text) {
  const raw = String(text || '').trim().replace(/^```(?:json)?\s*/iu, '').replace(/\s*```$/u, '');
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start < 0 || end <= start) throw new ProviderError('INVALID_PROVIDER_OUTPUT', 'Codex did not return a JSON object.');
  try { return JSON.parse(raw.slice(start, end + 1)); }
  catch (error) { throw new ProviderError('INVALID_PROVIDER_OUTPUT', `Codex returned invalid JSON: ${error.message}`); }
}
