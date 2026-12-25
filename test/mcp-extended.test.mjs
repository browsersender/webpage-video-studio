import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/server.mjs';
import { connect, verify } from '../scripts/check-mcp.mjs';

const sha = text => createHash('sha256').update(text).digest('hex');

async function mcpSession(t, port) {
  const client = await connect(undefined, undefined, port ? { WRITER_STUDIO_PORT: String(port) } : {});
  t.after(() => client.close());
  return async (name, args = {}, expectError = false) => {
    const reply = await client.callTool({ name, arguments: args });
    const text = reply.content[0].text;
    assert.equal(Boolean(reply.isError), expectError, text.slice(0, 300));
    return expectError ? text : JSON.parse(text);
  };
}

test('check-mcp verify passes with all 27 tools and workspace skill mirror matches canonical skill', async () => {
  await verify();
  const root = path.resolve(import.meta.dirname, '..');
  const canonical = await fs.readFile(path.join(root, 'skills', 'universal-writer', 'SKILL.md'), 'utf8');
  const mirror = await fs.readFile(path.join(root, '.agents', 'skills', 'universal-writer', 'SKILL.md'), 'utf8');
  assert.equal(mirror, canonical);
});

test('Host-native MCP workflow: prepare_brief, Site Memory, save_plan, Echo Packs, Cited HTML/JSON-LD, Visibility-to-Brief, Storyboard, and Preview Views', async t => {
  const dataRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'wvs-mcp-ext-'));
  const app = await createApp({
    dataRoot,
    providers: { readiness: async () => ({ ready: true, dispatch: { planning: true, images: true, narration: true }, providers: { text: 'gemini', audit: 'anthropic', planning: 'gemini' } }) },
    renderer: { rendererReadiness: async () => ({ ready: true }) },
    publisher: {},
    storage: async () => ({ ready: true, issues: [], root: dataRoot }),
  });
  app.server.listen(0, '127.0.0.1');
  await once(app.server, 'listening');
  t.after(async () => { await app.close(); await fs.rm(dataRoot, { recursive: true, force: true }); });

  const call = await mcpSession(t, app.server.address().port);

  // 1. Create brand and first sibling page
  const brand = await call('create_brand', { name: 'North Texas Roof Notes', cta: 'Compare two written scopes.' });
  const page1Content = '# Oak Creek Roofing Guide\n\nHomeowners comparing roof estimates in Oak Creek should verify plat PD-104 before replacing shingles. Compare two written scopes.';
  const page1 = await call('save_page', { brandId: brand.id, brandRevision: brand.revision, topic: 'Oak Creek Roofing Guide', content: page1Content, url: 'https://example.org/oak-creek/' });

  // 2. Host-native prepare_brief includes rules + Site Memory
  const prep = await call('prepare_brief', { topic: 'The Enclave Roofing Guide', type: 'article', platform: 'wordpress', brandId: brand.id });
  assert.match(prep.coreRules, /ZONE 1/);
  assert.equal(prep.platform.id, 'wordpress');
  assert.equal(prep.siteMemory.totalPages, 1);

  // 3. Site Memory detects cloned opening vs distinct neighborhood page
  const memClone = await call('studio_memory', { brandId: brand.id, candidateContent: page1Content });
  assert.equal(memClone.overlap.distinct, false);
  const enclaveContent = '# The Enclave\n\nThe recorded plat 2018-7741 dates The Enclave subdivision to 2018 along Rowlett Creek. Compare two written scopes before hiring.';
  const memDistinct = await call('studio_memory', { brandId: brand.id, candidateContent: enclaveContent });
  assert.equal(memDistinct.overlap.distinct, true);
  assert.ok(memDistinct.overlap.uniqueMarks.includes('2018-7741'));

  // 4. Save page and host-native save_plan (no Codex subprocess!)
  const page2 = await call('save_page', { brandId: brand.id, brandRevision: brand.revision, topic: 'The Enclave Roofing Guide', content: enclaveContent, url: 'https://example.org/enclave/' });
  const savedPlan = await call('save_plan', {
    pageId: page2.page.id,
    plan: {
      title: 'The Enclave Roofing Guide',
      style: 'cinema',
      aspectRatio: '9:16',
      scenes: [
        {
          id: 'scene-1',
          narration: 'The recorded plat dates The Enclave subdivision to 2018. Compare two written scopes before hiring.',
          visualPrompt: 'Morning light across suburban roof pitches near a wooded creek.',
          sourceQuote: 'The recorded plat 2018-7741 dates The Enclave subdivision to 2018 along Rowlett Creek.',
          mode: 'still-motion',
          durationSeconds: 7,
          cameraMove: 'push-in',
          sourceCitation: 'City of Allen Plat · 2018',
          headline: 'Check the 2018 plat record',
        },
      ],
    },
  });
  assert.equal(savedPlan.status, 'planned');
  assert.equal(savedPlan.style, 'cinema');
  assert.equal(savedPlan.aspectRatio, '9:16');
  assert.equal(savedPlan.scenes[0].cameraMove, 'push-in');
  assert.ok(savedPlan.reviewId);
  assert.match(savedPlan.storyboardUrl, /\/storyboard$/);

  // 5. Export self-contained Porchlight-style interactive storyboard
  const sb = await call('export_storyboard', { jobId: savedPlan.id });
  assert.match(sb.html, /City of Allen Plat · 2018/);
  assert.match(sb.html, /push-in/);
  assert.doesNotMatch(sb.html, /\b(?:src|href)="(?!data:)/);

  // 6. Cited HTML + JSON-LD bundle
  const docUrl = 'https://gismaps.cityofallen.org/plats/enclave-2018.pdf';
  const cited = await call('cited_bundle', {
    name: 'The Enclave',
    city: 'Allen',
    entry: {
      summary: 'Plat 2018-7741 dates The Enclave subdivision to 2018.',
      facts: [{ text: 'Plat 2018-7741 dates The Enclave to 2018.', url: docUrl, page: 1 }],
    },
    sources: [{ url: docUrl, label: 'Allen Plat PDF', sha256: sha('plat'), pages: [1], kind: 'pdf' }],
    brandName: 'North Texas Roof Notes',
  });
  assert.equal(cited.ok, true);
  assert.match(cited.html, /enclave-2018\.pdf#page=1/);
  assert.match(cited.scriptTag, /application\/ld\+json/);

  // 7. Echo Pack prepare + verify catches ungrounded numbers
  const echoPack = await call('prepare_echo_pack', { content: enclaveContent, topic: 'The Enclave', platforms: ['gbp', 'twitter'] });
  assert.equal(echoPack.channels.length, 2);
  const badEcho = await call('verify_echo_draft', { platform: 'twitter', text: 'Over 99% of roofs in The Enclave were installed in 2018!', masterContent: enclaveContent });
  assert.equal(badEcho.ok, false);
  assert.ok(badEcho.issues.some(i => i.code === 'ungrounded-number'));

  // 8. Visibility-to-Brief loop
  const gap = await call('visibility_to_brief', {
    captureJson: JSON.stringify({
      keyword: 'Allen roof estimate', city: 'Allen', has_overview: true,
      overview_snippet: 'Compare written flashing scopes.',
      sources: [{ url: 'https://other-roofer.example/guide/' }],
      related_questions: [{ question: 'What should a written roof estimate include?' }],
    }),
    keyword: 'Allen roof estimate', city: 'Allen', brands: ['North Texas Roof Notes'], domains: ['example.org'],
  });
  assert.equal(gap.brief.customerQuestions[0].provenance, 'observed');
  assert.deepEqual(gap.competitorDomains, ['other-roofer.example']);

  // 9. Interactive HTML preview view
  const view = await call('render_preview_view', { kind: 'audit', title: 'The Enclave Audit', content: enclaveContent });
  assert.match(view.html, /Zone 1 Opening/);
  assert.match(view.html, /2018-7741/);
  assert.ok(page1.page.id);
});
