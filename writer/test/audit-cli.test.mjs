import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const cli = fileURLToPath(new URL('../cli.mjs', import.meta.url));
const exampleBrief = fileURLToPath(new URL('../docs/audit-brief.example.json', import.meta.url));
const tempBase = path.resolve(os.tmpdir());

const CONTENT = `# Synthetic roof leak inspection

Synthetic Roof Co. offers example inspections Monday through Friday, 8:00 a.m. to 5:00 p.m.

## What the example inspection includes

The example inspection covers visible roof surfaces and an attic moisture check when the attic is safely accessible.

How soon should a small roof leak be inspected? The synthetic page recommends requesting an inspection after noticing a leak.

Will the inspection include an attic moisture check? Yes, in this synthetic fixture, when the attic is safely accessible.

Synthetic example only. No real services, prices, warranties, or availability are represented.

[https://example.com/synthetic-roof-inspection](https://example.com/synthetic-roof-inspection)`;

const MODEL_AUDIT = {
  findings: [],
  sections: [
    { id: 's1', disposition: 'KEEP_IN_PLACE', reason: 'Directly introduces the synthetic service.', targetSectionId: null },
    { id: 's2', disposition: 'KEEP_IN_PLACE', reason: 'Answers both supplied synthetic questions.', targetSectionId: null },
  ],
  questionCoverage: [
    {
      question: 'What should a homeowner know before scheduling a synthetic roof leak inspection?',
      status: 'covered',
      sectionId: 's1',
      recommendedHome: 'body',
      reason: 'The page introduces the synthetic inspection and the following section supplies the details.',
    },
    {
      question: 'How soon should a small roof leak be inspected?',
      status: 'covered',
      sectionId: 's2',
      recommendedHome: 'body',
      reason: 'The second section answers it directly.',
    },
    {
      question: 'Will the inspection include an attic moisture check?',
      status: 'covered',
      sectionId: 's2',
      recommendedHome: 'body',
      reason: 'The second section states the supplied condition.',
    },
  ],
  claimChecks: [
    {
      id: 'fact-synthetic-hours',
      consistency: 'consistent',
      sectionId: 's1',
      excerpt: 'Synthetic Roof Co. offers example inspections Monday through Friday, 8:00 a.m. to 5:00 p.m.',
      reason: 'The supplied synthetic schedule is used without changing its meaning.',
    },
    {
      id: 'fact-synthetic-scope',
      consistency: 'consistent',
      sectionId: 's2',
      excerpt: 'The example inspection covers visible roof surfaces and an attic moisture check when the attic is safely accessible.',
      reason: 'The accessibility condition remains attached to the inspection scope.',
    },
    {
      id: 'fact-synthetic-follow-up',
      consistency: 'not_used',
      sectionId: null,
      excerpt: '',
      reason: 'This optional synthetic fact is not used in the page.',
    },
    {
      id: 'protected-1',
      consistency: 'consistent',
      sectionId: 's2',
      excerpt: 'Synthetic example only. No real services, prices, warranties, or availability are represented.',
      reason: 'The protected synthetic disclaimer keeps its supplied meaning.',
    },
  ],
  factRequests: [],
};

function runCli(args, env = process.env) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [cli, ...args], { cwd: root, env, windowsHide: true });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

function verifiedTempDir(prefix) {
  const created = path.resolve(mkdtempSync(path.join(tempBase, prefix)));
  assert.equal(path.dirname(created), tempBase, `temporary root escaped ${tempBase}`);
  return created;
}

function removeVerifiedTempDir(directory) {
  const resolved = path.resolve(directory);
  assert.equal(path.dirname(resolved), tempBase, `refusing to remove non-test path: ${resolved}`);
  rmSync(resolved, { recursive: true, force: true });
}

async function withFixtureProvider(run, { statusCode = 200, response = JSON.stringify(MODEL_AUDIT) } = {}) {
  const prompts = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', () => {
      const parsed = JSON.parse(body);
      prompts.push(parsed.prompt);
      res.statusCode = statusCode;
      res.setHeader('Content-Type', 'application/json');
      res.end(statusCode >= 400
        ? JSON.stringify({ error: 'synthetic provider unavailable' })
        : JSON.stringify({ response }));
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const dataDir = verifiedTempDir('uw-audit-cli-data-');
  const env = {
    ...process.env,
    UW_MODEL: 'ollama',
    OLLAMA_URL: `http://127.0.0.1:${port}`,
    UW_DATA_DIR: dataDir,
  };
  delete env.GEMINI_API_KEY;
  delete env.GOOGLE_AI_KEY;
  delete env.OPENAI_API_KEY;
  delete env.ANTHROPIC_API_KEY;
  try {
    return await run({ env, prompts });
  } finally {
    try {
      await new Promise((resolve) => server.close(resolve));
    } finally {
      removeVerifiedTempDir(dataDir);
    }
  }
}

test('help documents audit, brief, pipeline, JSON, and source flags without requiring a topic', async () => {
  const result = await runCli(['--help']);
  assert.equal(result.code, 0, result.stderr);
  for (const flag of ['--audit', '--brief-file', '--pipeline', '--json', '--source', '--source-file']) {
    assert.match(result.stdout, new RegExp(flag.replace('--', '\\-\\-')));
  }
});

test('--topic must be a non-empty string rather than a bare boolean flag', async () => {
  for (const args of [['--topic'], ['--topic', '   ']]) {
    const result = await runCli(args);
    assert.equal(result.code, 1);
    assert.match(result.stderr, /missing required --topic/i);
  }
});

test('audit CLI reads --brief-file and --source-file and uses only the loopback fixture provider', async () => {
  const temp = verifiedTempDir('uw-audit-cli-input-');
  const sourceFile = path.join(temp, 'synthetic-page.md');
  writeFileSync(sourceFile, CONTENT, 'utf8');

  try {
    await withFixtureProvider(async ({ env, prompts }) => {
      const result = await runCli([
        '--audit',
        '--type', 'article',
        '--topic', 'synthetic roof leak inspection',
        '--brief-file', exampleBrief,
        '--source-file', sourceFile,
        '--model', 'ollama',
        '--json',
      ], env);

      assert.equal(result.code, 0, result.stderr);
      const parsed = JSON.parse(result.stdout);
      assert.equal(parsed.content, CONTENT);
      assert.equal(parsed.scope, null);
      assert.equal(parsed.audit.status, 'PASS');
      assert.equal(parsed.audit.score, null);
      assert.equal(parsed.audit.counts.total, 0);
      assert.equal(parsed.audit.claimChecks.length, 4);
      assert.equal(parsed.audit.claimChecks.find((check) => check.id === 'fact-synthetic-follow-up').consistency, 'not_used');
      assert.equal(parsed.audit.factualVerification, 'supplied_sources_not_independently_verified');
      assert.equal(prompts.length, 1, 'standalone audit should make one provider request');
      for (const expected of [
        'What should a homeowner know before scheduling a synthetic roof leak inspection?',
        'Synthetic Roof Co. offers example inspections Monday through Friday, 8:00 a.m. to 5:00 p.m.',
        'Synthetic example only. No real services, prices, warranties, or availability are represented.',
        'https://example.com/synthetic-roof-inspection',
        'Synthetic roof leak inspection',
        'fact-synthetic-hours',
        'protected-1',
      ]) {
        assert.ok(prompts[0].includes(expected), `audit prompt missing: ${expected}`);
      }
    });
  } finally {
    removeVerifiedTempDir(temp);
  }
});

test('plain audit prints a report instead of the audited article', async () => {
  await withFixtureProvider(async ({ env, prompts }) => {
    const result = await runCli([
      '--audit',
      '--topic', 'synthetic roof leak inspection',
      '--brief-file', exampleBrief,
      '--source', CONTENT,
      '--model', 'ollama',
    ], env);

    assert.equal(result.code, 0, result.stderr);
    assert.match(result.stdout, /Audit status: PASS/);
    assert.match(result.stdout, /Counts: total=0/);
    assert.match(result.stdout, /Sections:/);
    assert.match(result.stdout, /Synthetic roof leak inspection — KEEP_IN_PLACE/);
    assert.match(result.stdout, /Findings:\s+- none/);
    assert.match(result.stdout, /Missing facts:\s+- none/);
    assert.ok(!result.stdout.includes('Synthetic Roof Co. offers example inspections'), 'plain audit must not print article body');
    assert.equal(prompts.length, 1);
  });
});

test('invalid --brief-file JSON exits nonzero before any provider call', async () => {
  const temp = verifiedTempDir('uw-audit-cli-invalid-');
  const invalidBrief = path.join(temp, 'invalid.json');
  writeFileSync(invalidBrief, '{"pageRole":', 'utf8');
  try {
    const result = await runCli([
      '--audit',
      '--topic', 'synthetic roof leak inspection',
      '--brief-file', invalidBrief,
      '--source', CONTENT,
      '--model', 'ollama',
    ]);
    assert.equal(result.code, 1);
    assert.match(result.stderr, /cannot parse --brief-file as JSON/i);
  } finally {
    removeVerifiedTempDir(temp);
  }
});

test('valid audits with findings still exit zero', async () => {
  const response = JSON.stringify({
    findings: [{
      sectionId: 's1',
      criterion: 'clarity',
      severity: 'minor',
      excerpt: 'Synthetic content',
      problem: 'The fixture needs one local clarification.',
      fix: 'Add the bounded clarification.',
    }],
    sections: [{ id: 's1', disposition: 'KEEP_IN_PLACE', reason: 'The section remains useful.', targetSectionId: null }],
    questionCoverage: [{
      question: 'synthetic finding',
      status: 'covered',
      sectionId: 's1',
      recommendedHome: 'body',
      reason: 'The synthetic section supplies the fixture answer.',
    }],
    claimChecks: [],
    factRequests: [],
  });
  await withFixtureProvider(async ({ env }) => {
    const result = await runCli([
      '--audit',
      '--topic', 'synthetic finding',
      '--source', '# Synthetic content',
      '--model', 'ollama',
      '--json',
    ], env);
    assert.equal(result.code, 0, result.stderr);
    assert.equal(JSON.parse(result.stdout).audit.status, 'MINOR_FIXES');
  }, { response });
});

test('malformed provider output exits two with a diagnostic REVIEW_REQUIRED report', async () => {
  await withFixtureProvider(async ({ env }) => {
    const result = await runCli([
      '--audit',
      '--topic', 'synthetic malformed output',
      '--source', '# Synthetic content',
      '--model', 'ollama',
      '--json',
    ], env);
    assert.equal(result.code, 2);
    assert.match(result.stderr, /REVIEW_REQUIRED/);
    const parsed = JSON.parse(result.stdout);
    assert.equal(parsed.audit.status, 'REVIEW_REQUIRED');
    assert.ok(parsed.audit.validationWarnings.length > 0);
  }, { response: 'not a JSON audit' });
});

test('unavailable fixture provider HTTP 503 exits two with a diagnostic REVIEW_REQUIRED report', async () => {
  await withFixtureProvider(async ({ env }) => {
    const result = await runCli([
      '--audit',
      '--topic', 'synthetic provider failure',
      '--source', '# Synthetic content',
      '--model', 'ollama',
      '--json',
    ], env);
    assert.equal(result.code, 2);
    assert.match(result.stderr, /REVIEW_REQUIRED/);
    const parsed = JSON.parse(result.stdout);
    assert.equal(parsed.audit.status, 'REVIEW_REQUIRED');
    assert.ok(parsed.audit.validationWarnings.some((warning) => /provider failed/i.test(warning)));
  }, { statusCode: 503 });
});
