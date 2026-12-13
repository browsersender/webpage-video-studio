import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { spawn } from 'node:child_process';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Fake model throughout: these check that rules and flags reach the prompt, not output quality.
const temporary = mkdtempSync(path.join(os.tmpdir(), 'uw-plat-'));
process.env.UW_DATA_DIR = temporary;
after(() => rmSync(temporary, { recursive: true, force: true }));

const { setLLM } = await import('../core/llm.mjs');
const { generate, resolveProfile } = await import('../index.mjs');

const REPLY = 'Roof repair in Dallas starts with a free inspection. Most leaks are fixed in one visit.';

async function firstPrompt(req) {
  const prompts = [];
  setLLM(async (_provider, prompt) => { prompts.push(prompt); return REPLY; });
  try {
    await generate({ topic: 'roof repair dallas', model: 'fake', ...req });
  } finally {
    setLLM(null);
  }
  return prompts[0];
}

test('SEO link-building platforms put their own rules in the prompt', async () => {
  const cases = [
    ['gbp', 'Google Business Profile', 'No links in the first line'],
    ['pbn', 'PBN Domain', 'Money link with the given anchor text'],
    ['quora', 'Quora', 'Answer the question directly'],
    ['google-doc', 'Google Doc', 'Include NAP prominently'],
    ['pinterest', 'Pinterest', 'Pin title is critical'],
  ];
  for (const [platform, label, rule] of cases) {
    const prompt = await firstPrompt({ type: 'article', config: { platform } });
    assert.ok(prompt.includes(`TARGET PLATFORM: ${label}`), `${platform}: missing platform block`);
    assert.ok(prompt.includes(rule), `${platform}: missing rule "${rule}"`);
  }
});

test('gmb and gdoc aliases resolve to the new profiles', () => {
  assert.equal(resolveProfile('gmb').id, 'gbp');
  assert.equal(resolveProfile('GBP').id, 'gbp');
  assert.equal(resolveProfile('gdoc').id, 'google_doc');
});

test('general and unknown platforms get no platform rules block', async () => {
  const general = await firstPrompt({ type: 'article', config: {} });
  assert.ok(!general.includes('TARGET PLATFORM:'));
  assert.ok(!general.includes('PLATFORM RULES:'));
  const unknown = await firstPrompt({ type: 'article', config: { platform: 'myspace' } });
  assert.ok(unknown.includes('Target platform: myspace.'));
  assert.ok(!unknown.includes('PLATFORM RULES:'));
});

test('brand voice, CTA and style rules reach the article prompt only when given', async () => {
  const withVoice = await firstPrompt({
    type: 'article',
    config: { brandVoice: 'plain-spoken Texan', cta: 'Call for a free roof check', styleRules: ['no exclamation marks'] },
  });
  assert.ok(withVoice.includes('Brand voice: plain-spoken Texan'));
  assert.ok(withVoice.includes('Include this call to action: Call for a free roof check'));
  assert.ok(withVoice.includes('- no exclamation marks'));
  const plain = await firstPrompt({ type: 'article', config: {} });
  assert.ok(!plain.includes('Brand voice:'));
  assert.ok(!plain.includes('call to action:'));
});

test('CLI flags reach the model over a real HTTP call', async () => {
  const prompts = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', c => { body += c; });
    req.on('end', () => {
      prompts.push(JSON.parse(body).prompt);
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ response: REPLY }));
    });
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  const cli = fileURLToPath(new URL('../cli.mjs', import.meta.url));
  const args = [cli, '--type', 'pbn', '--topic', 'roof repair dallas', '--platform', 'pbn',
    '--url', 'https://example.com/roofing', '--anchor', 'roof repair dallas',
    '--persona', 'a Dallas roofer', '--brand-voice', 'plain-spoken', '--cta', 'Book an inspection',
    '--source', 'We have fixed roofs since 1998.', '--model', 'ollama', '--json'];
  const env = { ...process.env, OLLAMA_URL: `http://127.0.0.1:${port}` };
  const { code, stdout } = await new Promise((resolve) => {
    const child = spawn(process.execPath, args, { env });
    let out = '';
    child.stdout.on('data', d => { out += d; });
    child.on('close', c => resolve({ code: c, stdout: out }));
  });
  server.close();
  assert.equal(code, 0);
  assert.ok(JSON.parse(stdout).content.includes('Roof repair in Dallas'));
  const p = prompts[0];
  for (const expected of ['TARGET PLATFORM: PBN Domain', 'anchor: "roof repair dallas"', 'https://example.com/roofing',
    'a Dallas roofer', 'Brand voice: plain-spoken', 'Book an inspection', 'We have fixed roofs since 1998.']) {
    assert.ok(p.includes(expected), `CLI prompt missing: ${expected}`);
  }
});
