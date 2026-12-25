import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';

export const serverFile = fileURLToPath(new URL('../src/mcp/server.mjs',import.meta.url));
export async function connect(command = process.execPath, args = [serverFile], env = {}, options = {}) {
  const client = new Client({name:'writer-setup',version:'1.0.0'},options);
  const transport = new StdioClientTransport({command,args,env,stderr:'inherit'});
  try {
    await client.connect(transport);
    return client;
  } catch(error) { await client.close(); throw error; }
}
export async function verify(command,args) {
  const client = await connect(command,args);
  try {
    const {tools} = await client.listTools();
    const names = tools.map(t=>t.name);
    for (const name of [
      'operation_status','writer_demo','check_copy','prepare_brief','research_neighborhood','read_webpage',
      'plan_links','overview_report','visibility_to_brief','cited_bundle','prepare_echo_pack','verify_echo_draft',
      'studio_start','studio_library','studio_memory','studio_readiness','create_brand','read_page',
      'write_page','audit_page','save_page','save_plan','plan_video','video_status','export_storyboard',
      'render_preview_view','render_video',
    ]) assert(names.includes(name),'Missing '+name);
    const reply = await client.callTool({name:'writer_demo',arguments:{}});
    assert(!reply.isError,'The Dallas example failed.');
    const data = JSON.parse(reply.content[0].text);
    assert.equal(data.opening.characters,518);
    assert.equal(data.article.matchesRoot,true);
    assert.equal(data.withNavigation.placement,'nav');
    assert.equal(data.withNavigation.matchesRoot,false);
    assert(data.sameOpening);
    console.log(names.length+' tools connected. Dallas sample passed. The menu changed the first link, keeping the 518-character opening.');
  } finally { await client.close(); }
}

if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) await verify();
