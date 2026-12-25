import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  SERVER_NAME, clientStatus, detectClients, installAntigravity, installClaudeCode, installClaudeDesktop,
  parseTargetSpec,
} from '../scripts/install-clients.mjs';

const repoRoot = path.resolve(import.meta.dirname, '..');
const entry = path.join(repoRoot, 'src', 'mcp', 'server.mjs');

async function tempDir(t, prefix = 'wvs-install-') {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), prefix));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  return dir;
}

test('Antigravity installer writes mcp_config.json and skill, guards collisions, and removes cleanly', async t => {
  const dir = await tempDir(t);
  const configDir = path.join(dir, '.gemini', 'config');
  const mcpPath = path.join(configDir, 'mcp_config.json');
  await fsp.mkdir(configDir, { recursive: true });
  await fsp.writeFile(mcpPath, JSON.stringify({ mcpServers: { existing: { command: 'echo', args: ['hi'] } } }, null, 2));

  const dry = installAntigravity({ root: repoRoot, entry, command: '/usr/bin/node', configDir, dryRun: true });
  assert.equal(dry.status, 'would-install');
  assert.equal(JSON.parse(fs.readFileSync(mcpPath, 'utf8')).mcpServers[SERVER_NAME], undefined);

  const first = installAntigravity({ root: repoRoot, entry, command: '/usr/bin/node', configDir });
  assert.equal(first.status, 'installed');
  const config = JSON.parse(fs.readFileSync(mcpPath, 'utf8'));
  assert.deepEqual(config.mcpServers.existing, { command: 'echo', args: ['hi'] });
  assert.equal(config.mcpServers[SERVER_NAME].command, '/usr/bin/node');
  assert.deepEqual(config.mcpServers[SERVER_NAME].args, [entry]);
  assert.equal(config.mcpServers[SERVER_NAME].timeoutSeconds, 600);
  const skillPath = path.join(configDir, 'skills', SERVER_NAME, 'SKILL.md');
  assert.equal(fs.readFileSync(skillPath, 'utf8'), fs.readFileSync(path.join(repoRoot, 'skills', SERVER_NAME, 'SKILL.md'), 'utf8'));

  // Repeat install is idempotent.
  const repeat = installAntigravity({ root: repoRoot, entry, command: '/usr/bin/node', configDir });
  assert.equal(repeat.status, 'verified');

  // Collision guard refuses a different command/entry.
  assert.throws(() => installAntigravity({ root: repoRoot, entry: '/other/server.mjs', command: '/usr/bin/node', configDir }), /different universal-writer server/i);

  // Modified skill guard refuses silent overwrite.
  await fsp.writeFile(skillPath, '# customized by user\n');
  assert.throws(() => installAntigravity({ root: repoRoot, entry, command: '/usr/bin/node', configDir }), /skill differs/i);

  // Restore original skill and verify clean removal preserves other servers.
  await fsp.writeFile(skillPath, fs.readFileSync(path.join(repoRoot, 'skills', SERVER_NAME, 'SKILL.md')));
  const removed = installAntigravity({ root: repoRoot, entry, command: '/usr/bin/node', configDir, remove: true });
  assert.equal(removed.status, 'removed');
  const after = JSON.parse(fs.readFileSync(mcpPath, 'utf8'));
  assert.equal(after.mcpServers[SERVER_NAME], undefined);
  assert.deepEqual(after.mcpServers.existing, { command: 'echo', args: ['hi'] });
  assert.equal(fs.existsSync(skillPath), false);
});

test('Claude Desktop and Claude Code installers preserve existing servers and remove cleanly', async t => {
  const dir = await tempDir(t);
  const desktopCfg = path.join(dir, 'Claude', 'claude_desktop_config.json');
  const codeCfg = path.join(dir, '.claude.json');
  const codeSkills = path.join(dir, '.claude', 'skills');

  const d1 = installClaudeDesktop({ entry, command: '/usr/bin/node', configPath: desktopCfg });
  assert.equal(d1.status, 'installed');
  assert.equal(JSON.parse(fs.readFileSync(desktopCfg, 'utf8')).mcpServers[SERVER_NAME].command, '/usr/bin/node');

  const c1 = installClaudeCode({ root: repoRoot, entry, command: '/usr/bin/node', configPath: codeCfg, skillsDir: codeSkills });
  assert.equal(c1.status, 'installed');
  const codeJson = JSON.parse(fs.readFileSync(codeCfg, 'utf8'));
  assert.equal(codeJson.mcpServers[SERVER_NAME].type, 'stdio');
  assert.equal(fs.existsSync(path.join(codeSkills, SERVER_NAME, 'SKILL.md')), true);

  assert.equal(installClaudeDesktop({ entry, command: '/usr/bin/node', configPath: desktopCfg, remove: true }).status, 'removed');
  assert.equal(installClaudeCode({ root: repoRoot, entry, command: '/usr/bin/node', configPath: codeCfg, skillsDir: codeSkills, remove: true }).status, 'removed');
  assert.equal(fs.existsSync(path.join(codeSkills, SERVER_NAME, 'SKILL.md')), false);
});

test('target parsing and status detect installed clients accurately', async t => {
  const dir = await tempDir(t);
  await fsp.mkdir(path.join(dir, '.gemini', 'config'), { recursive: true });
  await fsp.mkdir(path.join(dir, 'AppData', 'Roaming', 'Claude'), { recursive: true });
  const env = {
    ANTIGRAVITY_CONFIG_DIR: path.join(dir, '.gemini', 'config'),
    APPDATA: path.join(dir, 'AppData', 'Roaming'),
    CLAUDE_CODE_CONFIG: path.join(dir, '.claude.json'),
    CLAUDE_SKILLS_DIR: path.join(dir, '.claude', 'skills'),
  };
  const detected = detectClients({ env, platform: 'win32', homedir: dir });
  assert.equal(detected.antigravity.detected, true);
  assert.equal(detected['claude-desktop'].detected, true);
  assert.deepEqual(parseTargetSpec('agy,claude-desktop', detected), ['antigravity', 'claude-desktop']);
  assert.throws(() => parseTargetSpec('unknown-client', detected), /Unknown target/i);

  const status = clientStatus({ command: '/usr/bin/node', entry, env, platform: 'win32', homedir: dir });
  assert.equal(status.antigravity.registered, false);
  assert.equal(status['claude-desktop'].registered, false);
});
