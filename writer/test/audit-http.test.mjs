import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../../src/server.mjs';
import { callLLM } from '../core/llm.mjs';
import { contentHash } from '../lib/content-audit.mjs';

// Real HTTP server and provider transport with synthetic responses; no live model.
test('HTTP audit preserves content, returns exact evidence, and rejects invalid brief before provider access', async () => {
  let calls = 0;
  const provider = http.createServer((req, res) => {
    let body = '';
    req.on('data', c => { body += c; });
    req.on('end', () => {
      calls++;
      assert.match(JSON.parse(body).prompt, /supplied/);
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ response: JSON.stringify({ findings: [], sections: [{ id: 's1', disposition: 'KEEP_IN_PLACE', reason: 'Answers booking question.' }], questionCoverage: [{ question: 'How can I book?', status: 'covered', sectionId: 's1', recommendedHome: 'body', reason: 'Describes booking.' }], claimChecks: [{ id: 'protected-1', consistency: 'consistent', sectionId: 's1', excerpt: 'Appointments depend on availability.', reason: 'Condition remains explicit.' }], factRequests: [] }) }));
    });
  });
  await new Promise(resolve => provider.listen(0, '127.0.0.1', resolve));
  const dataRoot = await mkdtemp(path.join(os.tmpdir(), 'writer-http-'));
  const prior = process.env.OLLAMA_URL;
  process.env.OLLAMA_URL = `http://127.0.0.1:${provider.address().port}`;
  const app = await createApp({
    dataRoot,
    providers: { readiness: async () => ({}), writeText: ({ prompt }) => callLLM('ollama', prompt, '') },
    renderer: { rendererReadiness: async () => ({}) },
  });
  try {
    await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
    const port = app.server.address().port;
    const { csrfToken } = await (await fetch(`http://127.0.0.1:${port}/api/state`)).json();
    const headers = { 'Content-Type': 'application/json', 'X-Studio-Token': csrfToken };
    const brand = await (await fetch(`http://127.0.0.1:${port}/api/brands`, {
      method: 'POST', headers, body: JSON.stringify({ name: 'Booking fixture' }),
    })).json();
    const content = '# Booking\n\nRequest a time. Appointments depend on availability.';
    const body = { brandId: brand.id, brandRevision: brand.revision, topic: 'Booking', content, config: { brief: { primaryQuestion: 'How can I book?', protectedText: ['Appointments depend on availability.'] } } };
    const response = await fetch(`http://127.0.0.1:${port}/api/universal-writer/audit`, { method: 'POST', headers, body: JSON.stringify(body) });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.success, true);
    assert.equal(result.data.content, content);
    assert.equal(result.data.audit.status, 'PASS');
    assert.equal(result.data.audit.contentHash, contentHash(content));
    assert.equal(calls, 1);
    const bad = await fetch(`http://127.0.0.1:${port}/api/universal-writer/audit`, { method: 'POST', headers, body: JSON.stringify({ ...body, config: { brief: { customerQuestions: [{ question: 'Price?', provenance: 'observed' }] } } }) });
    assert.equal(bad.status, 400);
    assert.match((await bad.json()).error, /source/);
    assert.equal(calls, 1);
  } finally {
    if (prior === undefined) delete process.env.OLLAMA_URL;
    else process.env.OLLAMA_URL = prior;
    await app.close();
    await rm(dataRoot, { recursive: true, force: true });
    await new Promise(resolve => provider.close(resolve));
  }
});
