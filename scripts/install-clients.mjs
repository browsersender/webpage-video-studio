import { spawnSync } from 'node:child_process';
import {
  existsSync, lstatSync, mkdirSync, readFileSync, renameSync, rmdirSync, unlinkSync, writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { resolveCodex } from '../src/providers/codex.mjs';
import { resolveExecutable } from '../src/providers/util.mjs';

export const SERVER_NAME = 'universal-writer';
export const SUPPORTED_TARGETS = ['antigravity', 'claude-desktop', 'claude-code', 'codex'];
const SKILL_MARKER = '.writer-installed';

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function writeJsonAtomic(filePath, data) {
  mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${randomUUID()}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  renameSync(tmp, filePath);
}

function readJsonConfig(filePath) {
  if (!existsSync(filePath)) return {};
  const raw = readFileSync(filePath, 'utf8').trim();
  if (!raw) return {};
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw new Error(`Invalid JSON in ${filePath}: ${error.message}`);
  }
  if (!isPlainObject(parsed)) throw new Error(`Expected a JSON object in ${filePath}.`);
  return parsed;
}

function sameEntry(row, command, entry) {
  if (!isPlainObject(row)) return false;
  return row.command === command && Array.isArray(row.args) && row.args.length === 1 && row.args[0] === entry;
}

function validateExistingSkill(dest, src, files) {
  if (!existsSync(dest)) return false;
  const checkDirs = new Set(['.']);
  for (const file of files) {
    const dir = path.dirname(file);
    if (dir !== '.') checkDirs.add(dir);
  }
  for (const item of [...checkDirs, ...files]) {
    const target = path.join(dest, item);
    if (!existsSync(target) || lstatSync(target).isSymbolicLink()) {
      throw new Error(`An existing ${SERVER_NAME} skill differs. Preserve your changes and review it in ${dest}`);
    }
    if (files.includes(item) && !readFileSync(target).equals(readFileSync(path.join(src, item)))) {
      throw new Error(`An existing ${SERVER_NAME} skill differs. Preserve your changes and review it in ${dest}`);
    }
  }
  return true;
}

function installSkillFiles({ dest, src, files, entry }) {
  if (validateExistingSkill(dest, src, files)) return { installed: false, existed: true };
  mkdirSync(dest, { recursive: true });
  for (const file of files) {
    const target = path.join(dest, file);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, readFileSync(path.join(src, file)), { flag: 'wx' });
  }
  writeFileSync(path.join(dest, SKILL_MARKER), entry, { flag: 'wx' });
  return { installed: true, existed: false };
}

function removeSkillFiles({ dest, files, entry }) {
  if (!existsSync(dest)) return false;
  const markerPath = path.join(dest, SKILL_MARKER);
  if (!existsSync(markerPath) || readFileSync(markerPath, 'utf8') !== entry) return false;
  for (const file of [...files, SKILL_MARKER]) {
    const target = path.join(dest, file);
    if (existsSync(target)) unlinkSync(target);
  }
  const subdirs = [...new Set(files.map(file => path.dirname(file)).filter(dir => dir !== '.'))]
    .sort((a, b) => b.length - a.length);
  for (const dir of [...subdirs.map(d => path.join(dest, d)), dest]) {
    try { rmdirSync(dir); } catch (error) { if (error.code !== 'ENOTEMPTY' && error.code !== 'ENOENT') throw error; }
  }
  return true;
}

export function defaultPaths({ env = process.env, platform = process.platform, homedir = os.homedir() } = {}) {
  const antigravityConfigDir = path.resolve(env.ANTIGRAVITY_CONFIG_DIR || path.join(homedir, '.gemini', 'config'));
  let claudeDesktopConfig;
  if (env.CLAUDE_DESKTOP_CONFIG) {
    claudeDesktopConfig = path.resolve(env.CLAUDE_DESKTOP_CONFIG);
  } else if (platform === 'win32') {
    claudeDesktopConfig = path.join(env.APPDATA || path.join(homedir, 'AppData', 'Roaming'), 'Claude', 'claude_desktop_config.json');
  } else if (platform === 'darwin') {
    claudeDesktopConfig = path.join(homedir, 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json');
  } else {
    claudeDesktopConfig = path.join(env.XDG_CONFIG_HOME || path.join(homedir, '.config'), 'Claude', 'claude_desktop_config.json');
  }
  const claudeCodeConfig = path.resolve(env.CLAUDE_CODE_CONFIG || path.join(homedir, '.claude.json'));
  const claudeSkillsDir = path.resolve(env.CLAUDE_SKILLS_DIR || path.join(homedir, '.claude', 'skills'));
  return {
    antigravityConfigDir,
    antigravityMcpConfig: path.join(antigravityConfigDir, 'mcp_config.json'),
    antigravitySkillsDir: path.join(antigravityConfigDir, 'skills'),
    claudeDesktopConfig,
    claudeCodeConfig,
    claudeSkillsDir,
  };
}

export function detectClients({ env = process.env, platform = process.platform, homedir = os.homedir() } = {}) {
  const paths = defaultPaths({ env, platform, homedir });
  const codexRuntime = resolveCodex();
  const codexDetected = Boolean(codexRuntime && codexRuntime.launcher.command.toLowerCase() !== 'cmd.exe');
  const antigravityDetected = Boolean(
    existsSync(paths.antigravityConfigDir) ||
    existsSync(path.join(homedir, '.gemini')) ||
    resolveExecutable(null, 'agy'),
  );
  const claudeDesktopDetected = Boolean(
    existsSync(paths.claudeDesktopConfig) || existsSync(path.dirname(paths.claudeDesktopConfig)),
  );
  const claudeCodeDetected = Boolean(
    existsSync(paths.claudeCodeConfig) ||
    existsSync(path.dirname(paths.claudeSkillsDir)) ||
    resolveExecutable(null, 'claude'),
  );
  return {
    antigravity: { detected: antigravityDetected, configPath: paths.antigravityMcpConfig, skillDir: path.join(paths.antigravitySkillsDir, SERVER_NAME) },
    'claude-desktop': { detected: claudeDesktopDetected, configPath: paths.claudeDesktopConfig, skillDir: null },
    'claude-code': { detected: claudeCodeDetected, configPath: paths.claudeCodeConfig, skillDir: path.join(paths.claudeSkillsDir, SERVER_NAME) },
    codex: { detected: codexDetected, runtime: codexRuntime, skillDir: codexRuntime ? path.join(codexRuntime.home, 'skills', SERVER_NAME) : null },
  };
}

export function parseTargetSpec(spec = 'auto', detected = null) {
  const raw = String(spec || 'auto').trim().toLowerCase();
  if (!raw || raw === 'auto') {
    const found = detected || detectClients();
    return SUPPORTED_TARGETS.filter(target => found[target]?.detected);
  }
  if (raw === 'all') return [...SUPPORTED_TARGETS];
  const out = [];
  for (const token of raw.split(',').map(part => part.trim()).filter(Boolean)) {
    if (token === 'claude') {
      const found = detected || detectClients();
      const matched = ['claude-desktop', 'claude-code'].filter(item => found[item]?.detected);
      out.push(...(matched.length ? matched : ['claude-desktop', 'claude-code']));
    } else if (token === 'agy') {
      out.push('antigravity');
    } else if (SUPPORTED_TARGETS.includes(token)) {
      out.push(token);
    } else {
      throw new Error(`Unknown target "${token}". Use auto, all, antigravity, claude, claude-desktop, claude-code, or codex.`);
    }
  }
  return [...new Set(out)];
}

function configureJsonMcpClient({ label, configPath, skillDir, skillSrc, skillFiles, command, entry, extraServerFields = {}, remove = false, dryRun = false }) {
  const config = readJsonConfig(configPath);
  const servers = isPlainObject(config.mcpServers) ? { ...config.mcpServers } : {};
  const existing = servers[SERVER_NAME];
  if (existing && !sameEntry(existing, command, entry)) {
    throw new Error(`${label}: a different ${SERVER_NAME} server already exists in ${configPath}. Remove it from its original installation first.`);
  }
  if (existing && existing.disabled === true && !remove) {
    throw new Error(`${label}: the existing ${SERVER_NAME} server is disabled in ${configPath}. Review it before retrying.`);
  }
  if (skillDir) validateExistingSkill(skillDir, skillSrc, skillFiles);

  if (remove) {
    if (!existing) {
      return { target: label, status: 'skipped', reason: `No matching ${SERVER_NAME} registration in ${configPath}.` };
    }
    if (!dryRun) {
      delete servers[SERVER_NAME];
      const next = { ...config, mcpServers: servers };
      writeJsonAtomic(configPath, next);
      if (skillDir) removeSkillFiles({ dest: skillDir, files: skillFiles, entry });
    }
    return { target: label, status: dryRun ? 'would-remove' : 'removed', configPath, skillDir };
  }

  if (!dryRun) {
    if (skillDir) installSkillFiles({ dest: skillDir, src: skillSrc, files: skillFiles, entry });
    servers[SERVER_NAME] = { command, args: [entry], ...extraServerFields };
    writeJsonAtomic(configPath, { ...config, mcpServers: servers });
  }
  return {
    target: label,
    status: dryRun ? 'would-install' : (existing ? 'verified' : 'installed'),
    configPath,
    skillDir,
    command,
    args: [entry],
  };
}

export function installAntigravity({ root, entry, command = process.execPath, configDir, remove = false, dryRun = false } = {}) {
  const paths = configDir
    ? { antigravityMcpConfig: path.join(path.resolve(configDir), 'mcp_config.json'), antigravitySkillsDir: path.join(path.resolve(configDir), 'skills') }
    : defaultPaths();
  return configureJsonMcpClient({
    label: 'Antigravity',
    configPath: paths.antigravityMcpConfig,
    skillDir: path.join(paths.antigravitySkillsDir, SERVER_NAME),
    skillSrc: path.join(root, 'skills', SERVER_NAME),
    skillFiles: ['SKILL.md'],
    command,
    entry,
    extraServerFields: { timeoutSeconds: 600 },
    remove,
    dryRun,
  });
}

export function installClaudeDesktop({ entry, command = process.execPath, configPath, remove = false, dryRun = false } = {}) {
  const targetConfig = configPath ? path.resolve(configPath) : defaultPaths().claudeDesktopConfig;
  return configureJsonMcpClient({
    label: 'Claude Desktop',
    configPath: targetConfig,
    skillDir: null,
    skillSrc: null,
    skillFiles: [],
    command,
    entry,
    remove,
    dryRun,
  });
}

export function installClaudeCode({ root, entry, command = process.execPath, configPath, skillsDir, remove = false, dryRun = false } = {}) {
  const paths = defaultPaths();
  const targetConfig = configPath ? path.resolve(configPath) : paths.claudeCodeConfig;
  const targetSkillsDir = skillsDir ? path.resolve(skillsDir) : paths.claudeSkillsDir;
  return configureJsonMcpClient({
    label: 'Claude Code',
    configPath: targetConfig,
    skillDir: path.join(targetSkillsDir, SERVER_NAME),
    skillSrc: path.join(root, 'skills', SERVER_NAME),
    skillFiles: ['SKILL.md'],
    command,
    entry,
    extraServerFields: { type: 'stdio' },
    remove,
    dryRun,
  });
}

export function installCodex({ root, entry, command = process.execPath, remove = false, dryRun = false, runtime: providedRuntime = null } = {}) {
  const runtime = providedRuntime || resolveCodex();
  if (!runtime || runtime.launcher.command.toLowerCase() === 'cmd.exe') {
    throw new Error('Install and open Codex first, then run this installer again. https://developers.openai.com/codex/app/');
  }
  const src = path.join(root, 'skills', SERVER_NAME);
  const dest = path.join(runtime.home, 'skills', SERVER_NAME);
  const files = ['SKILL.md', 'agents/openai.yaml'];

  function codex(...args) {
    const result = spawnSync(runtime.launcher.command, [...runtime.launcher.args, 'mcp', ...args], {
      cwd: root, encoding: 'utf8', timeout: 30000, windowsHide: true, maxBuffer: 8 * 1024 * 1024,
    });
    if (result.status !== 0) throw new Error(`Codex MCP ${args[0]} did not complete. Check Codex settings before retrying.`);
    return result.stdout;
  }

  const read = () => JSON.parse(codex('list', '--json')).find(item => item.name === SERVER_NAME);
  const ours = row => row?.transport?.type === 'stdio' && row.transport.command === command &&
    row.transport.args?.length === 1 && row.transport.args[0] === entry;

  const existing = read();
  if (existing && !ours(existing)) {
    throw new Error(`Codex: a different ${SERVER_NAME} server already exists. Remove it from its original installation first. No changes made.`);
  }
  if (existing && !existing.enabled && !remove) {
    throw new Error('Codex: the existing server is disabled. Review it in Codex settings.');
  }
  validateExistingSkill(dest, src, files);

  if (remove) {
    if (!existing) {
      return { target: 'Codex', status: 'skipped', reason: 'No matching server registration. Left any existing skill untouched.' };
    }
    if (!dryRun) {
      codex('remove', SERVER_NAME);
      if (read()) throw new Error('Codex still lists the server. Skill preserved.');
      removeSkillFiles({ dest, files, entry });
    }
    return { target: 'Codex', status: dryRun ? 'would-remove' : 'removed', skillDir: dest };
  }

  if (!dryRun) {
    installSkillFiles({ dest, src, files, entry });
    if (!existing) codex('add', SERVER_NAME, '--', command, entry);
    const installed = read();
    if (!ours(installed) || !installed.enabled) {
      throw new Error('Could not confirm the Codex registration. Check Codex MCP settings.');
    }
    return {
      target: 'Codex',
      status: existing ? 'verified' : 'installed',
      skillDir: dest,
      command: installed.transport.command,
      args: installed.transport.args,
    };
  }
  return { target: 'Codex', status: 'would-install', skillDir: dest, command, args: [entry] };
}

export function clientStatus({ command = process.execPath, entry, env = process.env, platform = process.platform, homedir = os.homedir() } = {}) {
  const detected = detectClients({ env, platform, homedir });
  const inspectJson = (configPath, skillDir) => {
    let registered = false;
    let matchesThisInstall = false;
    let disabled = false;
    try {
      const cfg = readJsonConfig(configPath);
      const row = cfg.mcpServers?.[SERVER_NAME];
      registered = Boolean(row);
      matchesThisInstall = sameEntry(row, command, entry);
      disabled = row?.disabled === true;
    } catch { /* unreadable config reported as not registered */ }
    return { registered, matchesThisInstall, disabled, skillInstalled: Boolean(skillDir && existsSync(path.join(skillDir, 'SKILL.md'))) };
  };
  return {
    antigravity: { ...detected.antigravity, ...inspectJson(detected.antigravity.configPath, detected.antigravity.skillDir) },
    'claude-desktop': { ...detected['claude-desktop'], ...inspectJson(detected['claude-desktop'].configPath, null) },
    'claude-code': { ...detected['claude-code'], ...inspectJson(detected['claude-code'].configPath, detected['claude-code'].skillDir) },
    codex: { detected: detected.codex.detected, skillDir: detected.codex.skillDir, skillInstalled: Boolean(detected.codex.skillDir && existsSync(path.join(detected.codex.skillDir, 'SKILL.md'))) },
  };
}
