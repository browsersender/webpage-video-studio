import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import {
  clientStatus, detectClients, installAntigravity, installClaudeCode, installClaudeDesktop, installCodex,
  parseTargetSpec,
} from './install-clients.mjs';

const root = path.resolve(import.meta.dirname, '..');
const entry = path.join(root, 'src', 'mcp', 'server.mjs');
const DEMO_PROMPT = 'Use Universal Writer to show me the Dallas demo. What changes when the menu links first?';

function installPackages() {
  // Avoid removing a working project's dependencies on a repeat install.
  if (existsSync(path.join(root, 'node_modules', '@modelcontextprotocol', 'sdk', 'package.json')) &&
      existsSync(path.join(root, 'node_modules', 'zod', 'package.json'))) return;
  const npm = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');
  const bundled = existsSync(npm);
  const args = [existsSync(path.join(root, 'node_modules')) ? 'install' : 'ci', '--ignore-scripts', '--no-audit', '--no-fund'];
  if (!bundled && process.platform === 'win32') throw new Error('Install Node.js 24 LTS with npm, then run setup again.');
  console.log('Installing locked dependencies. This can take a minute.');
  const result = spawnSync(bundled ? process.execPath : 'npm', bundled ? [npm, ...args] : args,
    { cwd: root, stdio: 'inherit', windowsHide: true });
  if (result.status !== 0) throw new Error('Dependency installation failed. Check npm connectivity. Your AI client settings were left alone.');
}

function parseCliArgs(argv) {
  const opts = { target: 'auto', remove: false, dryRun: false, status: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--remove' || arg === '--uninstall') opts.remove = true;
    else if (arg === '--dry-run') opts.dryRun = true;
    else if (arg === '--status') opts.status = true;
    else if (arg === '--target' && argv[i + 1]) opts.target = argv[++i];
    else if (arg.startsWith('--target=')) opts.target = arg.slice('--target='.length);
    else if (arg === '--antigravity') opts.target = 'antigravity';
    else if (arg === '--claude') opts.target = 'claude';
    else if (arg === '--codex') opts.target = 'codex';
    else if (arg === '--all') opts.target = 'all';
    else if (arg === '--help' || arg === '-h') opts.help = true;
    else throw new Error(`Unknown option: ${arg}`);
  }
  return opts;
}

function printHelp() {
  console.log([
    'Usage: node scripts/install-mcp.mjs [options]',
    '',
    'Connects Universal Writer & Webpage Video Studio MCP server and skill to',
    'Antigravity Desktop/CLI, Claude Desktop/Code, and/or Codex Desktop.',
    '',
    'Options:',
    '  --target <spec>   auto (default), all, antigravity, claude, claude-desktop, claude-code, codex',
    '                    Comma-separated lists are supported (e.g. --target antigravity,claude,codex)',
    '  --remove          Disconnect this installation from the selected target(s)',
    '  --dry-run         Preview changes without writing files',
    '  --status          Show detected clients and current registration state',
  ].join('\n'));
}

async function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    return;
  }
  if (opts.status) {
    console.log(JSON.stringify(clientStatus({ command: process.execPath, entry }), null, 2));
    return;
  }
  if (+process.versions.node.split('.')[0] < 24) throw new Error('Use Node.js 24 or newer.');

  const detected = detectClients();
  const targets = parseTargetSpec(opts.target, detected);
  if (!targets.length) {
    throw new Error(
      'No supported AI client was detected automatically. Open Antigravity, Claude, or Codex once, ' +
      'or specify a target explicitly (for example: node scripts/install-mcp.mjs --target antigravity).',
    );
  }

  if (!opts.remove && !opts.dryRun) {
    installPackages();
    const { verify } = await import('./check-mcp.mjs');
    await verify();
  }

  const runners = {
    antigravity: () => installAntigravity({ root, entry, command: process.execPath, remove: opts.remove, dryRun: opts.dryRun }),
    'claude-desktop': () => installClaudeDesktop({ entry, command: process.execPath, remove: opts.remove, dryRun: opts.dryRun }),
    'claude-code': () => installClaudeCode({ root, entry, command: process.execPath, remove: opts.remove, dryRun: opts.dryRun }),
    codex: () => installCodex({ root, entry, command: process.execPath, remove: opts.remove, dryRun: opts.dryRun, runtime: detected.codex.runtime }),
  };

  const results = [];
  const errors = [];
  for (const target of targets) {
    try {
      const outcome = runners[target]();
      results.push({ key: target, ...outcome });
    } catch (error) {
      errors.push({ target, message: error.message });
    }
  }

  if (errors.length && !results.length) {
    throw new Error(errors.map(e => `${e.target}: ${e.message}`).join('\n'));
  }

  if (!opts.remove && !opts.dryRun) {
    const { verify } = await import('./check-mcp.mjs');
    const verifiedCommands = new Set();
    for (const item of results) {
      if (!item.command || !item.args) continue;
      const sig = JSON.stringify([item.command, item.args]);
      if (verifiedCommands.has(sig)) continue;
      verifiedCommands.add(sig);
      await verify(item.command, item.args);
    }
  }

  console.log('');
  for (const item of results) {
    const detail = item.configPath ? ` (${item.configPath})` : item.skillDir ? ` (${item.skillDir})` : '';
    console.log(`- ${item.target}: ${item.status}${detail}${item.reason ? ` — ${item.reason}` : ''}`);
  }
  for (const err of errors) {
    console.error(`- ${err.target}: skipped — ${err.message}`);
  }

  if (opts.remove) {
    console.log('\nDisconnected this installation from the listed client(s). Your Studio library and media are unchanged.');
  } else if (opts.dryRun) {
    console.log('\nDry run complete. No files were changed.');
  } else {
    console.log('\nUniversal Writer is connected. Keep this folder in place.');
    console.log('Reopen your client(s), start a new chat and try:\n');
    if (results.some(r => r.key === 'antigravity')) console.log('  Antigravity: /universal-writer Show me the Dallas demo. What changes when the menu links first?');
    if (results.some(r => r.key === 'codex')) console.log('  Codex:       Use $universal-writer to show me the Dallas demo. What changes when the menu links first?');
    if (results.some(r => r.key === 'claude-desktop' || r.key === 'claude-code')) console.log(`  Claude:      ${DEMO_PROMPT}`);
    console.log('');
  }
  if (errors.length) process.exitCode = 1;
}

main().catch(error => { console.error('Setup stopped. ' + error.message); process.exitCode = 1; });
