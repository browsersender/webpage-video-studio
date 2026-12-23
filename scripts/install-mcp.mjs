import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync, lstatSync, unlinkSync, rmdirSync } from 'node:fs';
import path from 'node:path';
import { resolveCodex } from '../src/providers/codex.mjs';

const root = path.resolve(import.meta.dirname,'..');
const name = 'universal-writer';
const src = path.join(root,'skills',name);
const files = ['SKILL.md','agents/openai.yaml'];
const message = 'Use $universal-writer to show me the Dallas demo. What changes when the menu links first?';

function installPackages() {
  // Avoid removing a working project's dependencies on a repeat install.
  if (existsSync(path.join(root,'node_modules','@modelcontextprotocol','sdk','package.json')) &&
      existsSync(path.join(root,'node_modules','zod','package.json'))) return;
  const npm = path.join(path.dirname(process.execPath),'node_modules','npm','bin','npm-cli.js');
  const bundled = existsSync(npm);
  const args = [existsSync(path.join(root,'node_modules')) ? 'install' : 'ci','--ignore-scripts','--no-audit','--no-fund'];
  if (!bundled && process.platform==='win32') throw Error('Install Node.js 24 LTS with npm, then run setup again.');
  console.log('Installing locked dependencies. This can take a minute.');
  const result = spawnSync(bundled ? process.execPath : 'npm',bundled ? [npm,...args] : args,
    {cwd:root,stdio:'inherit',windowsHide:true});
  if (result.status!==0) throw Error('Dependency installation failed. Check npm connectivity. Your Codex settings were left alone.');
}
async function main() {
  if (+process.versions.node.split('.')[0]<24) throw Error('Use Node.js 24 or newer.');
  const runtime = resolveCodex();
  if (!runtime || runtime.launcher.command.toLowerCase()==='cmd.exe') {
    throw Error('Install and open Codex first, then run this installer again. https://developers.openai.com/codex/app/');
  }
  const dest = path.join(runtime.home,'skills',name);
  const entry = path.join(root,'src','mcp','server.mjs');
  const remove = process.argv.includes('--remove');
  function codex(...args) {
    const result = spawnSync(runtime.launcher.command,[...runtime.launcher.args,'mcp',...args],{
      cwd:root,encoding:'utf8',timeout:30000,windowsHide:true,maxBuffer:8*1024*1024,
    });
    if (result.status!==0) throw Error('Codex MCP '+args[0]+' did not complete. Check Codex settings before retrying.');
    return result.stdout;
  }
  const read = () => JSON.parse(codex('list','--json')).find(item=>item.name===name);
  const ours = row => row?.transport?.type==='stdio' && row.transport.command===process.execPath &&
    row.transport.args?.length===1 && row.transport.args[0]===entry;
  const existing = read();
  if (existing && !ours(existing)) throw Error('A different universal-writer server already exists. Remove it from its original installation first. No changes made.');
  if (existing && !existing.enabled && !remove) throw Error('The existing server is disabled. Review it in Codex settings.');
  const skillExists = existsSync(dest);
  if (skillExists) {
    for (const file of ['.', 'agents', ...files]) {
      const p = path.join(dest,file);
      if (!existsSync(p) || lstatSync(p).isSymbolicLink() ||
          (files.includes(file) && !readFileSync(p).equals(readFileSync(path.join(src,file))))) {
        throw Error('An existing universal-writer skill differs. Preserve your changes and review it in '+dest);
      }
    }
  }
  if (remove) {
    if (!existing) throw Error('No matching server registration. Left any existing skill untouched.');
    codex('remove',name);
    if (read()) throw Error('Codex still lists the server. Skill preserved.');
    if (skillExists && existsSync(path.join(dest,'.writer-installed')) &&
        readFileSync(path.join(dest,'.writer-installed'),'utf8')===entry) {
      for (const file of [...files,'.writer-installed']) unlinkSync(path.join(dest,file));
      for (const dir of [path.join(dest,'agents'),dest]) {
        try { rmdirSync(dir); } catch(error) { if(error.code!=='ENOTEMPTY') throw error; }
      }
    }
    console.log('Disconnected this installation. Your Studio library and media are unchanged.');
    return;
  }
  installPackages();
  const {verify} = await import('./check-mcp.mjs');
  await verify();
  if (!skillExists) {
    mkdirSync(path.dirname(dest),{recursive:true});
    mkdirSync(dest);
    mkdirSync(path.join(dest,'agents'));
    for (const file of files) writeFileSync(path.join(dest,file),readFileSync(path.join(src,file)),{flag:'wx'});
    writeFileSync(path.join(dest,'.writer-installed'),entry,{flag:'wx'});
  }
  if (!existing) codex('add',name,'--',process.execPath,entry);
  const installed = read();
  if (!ours(installed) || !installed.enabled) throw Error('Could not confirm the registration. Check Codex MCP settings.');
  await verify(installed.transport.command, installed.transport.args);
  console.log('\nUniversal Writer is connected to Codex. Keep this folder in place.');
  console.log('Reopen Codex, start a new chat and paste:\n\n'+message+'\n');
}
main().catch(error=>{console.error('Setup stopped. '+error.message); process.exitCode=1;});
