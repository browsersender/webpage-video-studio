import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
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
  const reservation = http.createServer();
  await new Promise(resolve => reservation.listen(0, '127.0.0.1', resolve));
  const port = reservation.address().port;
  await new Promise(resolve => reservation.close(resolve));
  const child = spawn(process.execPath, [fileURLToPath(new URL('../server.mjs', import.meta.url))], {
    env: { ...process.env, UW_HOST: '127.0.0.1', UW_PORT: String(port), UW_MODEL: 'ollama', OLLAMA_URL: `http://127.0.0.1:${provider.address().port}` }, windowsHide: true,
  });
  const closed = once(child, 'close');
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Test server did not start')), 10000);
      child.stdout.on('data', chunk => { if (String(chunk).includes('listening on')) { clearTimeout(timer); resolve(); } });
      child.on('error', error => { clearTimeout(timer); reject(error); });
      child.once('close', code => { clearTimeout(timer); reject(new Error(`Test server exited ${code}`)); });
    });
    const content = '# Booking\n\nRequest a time. Appointments depend on availability.';
    const body = { topic: 'Booking', content, config: { brief: { primaryQuestion: 'How can I book?', protectedText: ['Appointments depend on availability.'] } } };
    const response = await fetch(`http://127.0.0.1:${port}/api/universal-writer/audit`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.success, true);
    assert.equal(result.data.content, content);
    assert.equal(result.data.audit.status, 'PASS');
    assert.equal(result.data.audit.contentHash, contentHash(content));
    assert.equal(calls, 1);
    const bad = await fetch(`http://127.0.0.1:${port}/api/universal-writer/audit`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, config: { brief: { customerQuestions: [{ question: 'Price?', provenance: 'observed' }] } } }) });
    assert.equal(bad.status, 400);
    assert.match((await bad.json()).error, /source/);
    assert.equal(calls, 1);
  } finally {
    child.kill();
    await closed;
    await new Promise(resolve => provider.close(resolve));
  }
});
