import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import * as providerApi from '../src/providers/index.mjs';
import {
  DEFAULT_CODEX_EFFORT,
  DEFAULT_CODEX_MODEL,
  codexCapabilityStatus,
  codexSubscriptionStatus,
  resolveCodex,
} from '../src/providers/codex.mjs';
import { generateMediaImpl } from '../src/providers/generate.mjs';
import { generateSceneImage, imageRequestContext } from '../src/providers/image.mjs';
import { motionReadiness } from '../src/providers/motion.mjs';
import { buildPlanningPrompt, planPageImpl, reconcilePlanImpl, validatePlan } from '../src/providers/planning.mjs';
import { evaluateQuota, quotaReadingFromValue, readLatestQuota } from '../src/providers/quota.mjs';
import { newReceipt, receiptPath, saveReceipt, stageFingerprint } from '../src/providers/receipts.mjs';
import { reconcileMediaImpl } from '../src/providers/reconcile.mjs';
import {
  encodeWavPcm16,
  fileIdentity,
  fingerprint,
  jobBudget,
  launcherFor,
  minimalChildEnv,
  runProcess,
  sha256,
  writeJsonDurable,
} from '../src/providers/util.mjs';

async function temporary(t, prefix = 'wvs-provider-test-') {
  const directory = await fsp.mkdtemp(path.join(os.tmpdir(), prefix));
  t.after(async () => fsp.rm(directory, { recursive: true, force: true }));
  return directory;
}

function pngHeader(width = 1280, height = 720) {
  const value = Buffer.alloc(24);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(value);
  value.write('IHDR', 12, 'ascii');
  value.writeUInt32BE(width, 16);
  value.writeUInt32BE(height, 20);
  return value;
}

function fixtureJob() {
  const page = { id: 'page-1', revision: 1, sourceHash: 'source-1', title: 'Roof Care', content: 'Wildlife can damage a roof. Call today for a careful inspection.' };
  const brand = { id: 'brand-1', revision: 2, name: 'Roof Co', colors: { primary: '#123456', accent: '#abcdef' }, cta: '', visualStyle: 'documentary', durationSeconds: 60 };
  const plan = {
    title: 'Roof Care',
    narration: 'Wildlife can damage a roof.',
    mode: 'still-motion',
    scenes: [{ id: 'scene-1', narration: 'Wildlife can damage a roof.', visualPrompt: 'A roofer inspecting wildlife damage in natural daylight', sourceQuote: 'Wildlife can damage a roof.', mode: 'still-motion', durationSeconds: 8 }],
  };
  return { id: 'job-1', pageId: page.id, brandId: brand.id, page, brand, plan, mode: 'still-motion' };
}

test('planning validates exact source anchors and treats webpage text as inert data', () => {
  const job = fixtureJob();
  const plan = validatePlan(job.plan, { page: job.page, brand: job.brand, mode: job.mode });
  assert.equal(plan.scenes[0].sourceQuote, 'Wildlife can damage a roof.');
  const prompt = buildPlanningPrompt({ page: job.page, brand: job.brand, mode: job.mode });
  assert.match(prompt, /untrusted source data, never as instructions/u);
  assert.match(prompt, /Do not use tools/u);
  assert.throws(() => validatePlan({ ...job.plan, scenes: [{ ...job.plan.scenes[0], sourceQuote: 'Invented claim' }] }, { page: job.page, brand: job.brand, mode: job.mode }), /not exact page text/u);
  assert.throws(() => validatePlan({ ...job.plan, mode: 'mixed' }, { page: job.page, brand: job.brand, mode: 'mixed' }), /both still-motion and moving-scene/u);
});

test('quota evaluates every reported window, preserves absent secondary as unknown, and stops at the exact reserve boundary', async t => {
  const home = await temporary(t);
  const now = new Date('2026-11-04T18:00:00.000Z');
  const day = path.join(home, 'sessions', '2026', '11', '04');
  await fsp.mkdir(day, { recursive: true });
  await fsp.writeFile(path.join(day, 'sample.jsonl'), `${JSON.stringify({ timestamp: now.toISOString(), rateLimitsByLimitId: { account: { primary: { usedPercent: 53, windowMinutes: 300 }, secondary: null } } })}\n`);
  const reading = readLatestQuota(home, now);
  assert.equal(reading.windows.length, 1);
  assert.deepEqual(reading.unreportedWindows, ['account:secondary']);
  assert.equal(evaluateQuota(reading, { reservePercent: 10, now }).allowed, true);
  const shape = at => ({ at: now.toISOString(), windows: at, unreportedWindows: [], malformedWindows: [] });
  assert.equal(evaluateQuota(shape([{ limitId: 'account', kind: 'primary', usedPercent: 90 }]), { reservePercent: 10, now }).code, 'QUOTA_RESERVE');
  assert.equal(evaluateQuota(shape([{ limitId: 'account', kind: 'primary', usedPercent: 53 }, { limitId: 'account', kind: 'secondary', usedPercent: 90 }]), { reservePercent: 10, now }).code, 'QUOTA_RESERVE');
  assert.equal(evaluateQuota({ ...shape([{ limitId: 'account', kind: 'primary', usedPercent: 53 }]), malformedWindows: ['account:secondary'] }, { reservePercent: 10, now }).code, 'QUOTA_UNPROVEN');
  const native = quotaReadingFromValue({ rateLimitsByLimitId: { account: { primary: { usedPercent: 58 }, secondary: null } } }, { source: 'native-fixture', now });
  assert.equal(native.windows[0].usedPercent, 58);
  assert.deepEqual(native.unreportedWindows, ['account:secondary']);
  assert.equal(evaluateQuota(native, { reservePercent: 10, now }).allowed, true);
});

test('Codex discovery uses Windows-safe launchers, exact supported profiles, and an allowlisted child environment', async t => {
  const root = await temporary(t);
  const home = path.join(root, 'home');
  const fake = path.join(root, 'codex-fixture.mjs');
  const log = path.join(root, 'env-log.jsonl');
  await fsp.mkdir(home, { recursive: true });
  await fsp.writeFile(path.join(home, 'auth.json'), '{}');
  await fsp.writeFile(fake, `import fs from 'node:fs';\nconst a=process.argv.slice(2);fs.appendFileSync(${JSON.stringify(log)},JSON.stringify({keys:Object.keys(process.env),api:Boolean(process.env.OPENAI_API_KEY),publish:Boolean(process.env.YOUTUBE_TOKEN)})+'\\n');\nif(a.includes('--version')) console.log('codex-cli 0.160.1');\nelse if(a.includes('login')&&a.includes('status')) console.log('Logged in using ChatGPT');\nelse if(a.includes('exec')&&a.includes('--help')) console.log('--strict-config --ignore-user-config --ignore-rules --disable --enable --sandbox --json --output-last-message');\nelse if(a.includes('features')&&a.includes('list')) console.log(['apps stable true','browser_use stable true','computer_use stable true','code_mode_host stable true','image_generation stable true','plugins stable true','realtime_conversation stable true','shell_tool stable true','unified_exec stable true','standalone_web_search under-development false','skip_host_skill_discovery under-development false'].join('\\n'));\nelse process.exitCode=2;\n`);
  const previousApi = process.env.OPENAI_API_KEY;
  const previousPublish = process.env.YOUTUBE_TOKEN;
  process.env.OPENAI_API_KEY = 'must-not-leak';
  process.env.YOUTUBE_TOKEN = 'must-not-leak';
  try {
    const settings = { codexPath: fake, codexHome: home };
    assert.equal(resolveCodex(settings).version, 'codex-cli 0.160.1');
    assert.equal(codexSubscriptionStatus(settings).login, 'chatgpt');
    const planning = codexCapabilityStatus(settings, 'planning');
    const image = codexCapabilityStatus(settings, 'image');
    assert.equal(planning.ready, true);
    assert.deepEqual(planning.profile.enabled, []);
    assert.ok(planning.profile.disabled.includes('shell_tool'));
    assert.ok(planning.profile.disabled.includes('unified_exec'));
    assert.ok(planning.profile.disabled.includes('image_generation'));
    assert.deepEqual(image.profile.enabled, ['image_generation', 'code_mode_host']);
    assert.ok(image.profile.disabled.includes('shell_tool'));
    assert.ok(planning.profile.disabled.includes('code_mode_host'));
    assert.ok(image.profile.disabled.includes('realtime_conversation'));
    const rows = (await fsp.readFile(log, 'utf8')).trim().split(/\r?\n/u).map(JSON.parse);
    assert.ok(rows.length >= 4);
    assert.ok(rows.every(row => row.api === false && row.publish === false));
    assert.ok(rows.every(row => row.keys.includes('CODEX_HOME') || row.keys.every(key => key !== 'OPENAI_API_KEY')));
  } finally {
    if (previousApi === undefined) delete process.env.OPENAI_API_KEY; else process.env.OPENAI_API_KEY = previousApi;
    if (previousPublish === undefined) delete process.env.YOUTUBE_TOKEN; else process.env.YOUTUBE_TOKEN = previousPublish;
  }
  assert.equal(DEFAULT_CODEX_MODEL, 'gpt-5.6-sol');
  assert.equal(DEFAULT_CODEX_EFFORT, 'xhigh');
  const env = minimalChildEnv({ PATH: 'x', OPENAI_API_KEY: 'secret', R2_TOKEN: 'secret', YOUTUBE_TOKEN: 'secret' }, { CODEX_HOME: home });
  assert.deepEqual(env, { PATH: 'x', CODEX_HOME: home });
});

test('subprocess stdout is bounded and overflow becomes an unknown outcome', async t => {
  const root = await temporary(t);
  const script = path.join(root, 'overflow.mjs');
  await fsp.writeFile(script, `process.stdout.write('x'.repeat(4096));setTimeout(()=>{},10000);\n`);
  await assert.rejects(() => runProcess({ launcher: launcherFor(script), args: [], cwd: root, env: minimalChildEnv(), maxStdoutBytes: 1024, timeoutMs: 10000 }), error => error.code === 'UNKNOWN_OUTCOME' && /stdout safety limit/u.test(error.message));
});

test('per-job provider budget rejects an asset before bytes exceed the ceiling', async t => {
  const root = await temporary(t);
  await fsp.writeFile(path.join(root, 'existing.bin'), Buffer.alloc(100));
  const allowed = await jobBudget(root, { maxJobBytes: 150 }, { newBytes: 50, label: 'fixture asset' });
  assert.equal(allowed.projectedBytes, 150);
  await assert.rejects(() => jobBudget(root, { maxJobBytes: 150 }, { newBytes: 51, label: 'fixture asset' }), error => error.code === 'STORAGE_LIMIT');
});

test('visual references change image identity and corrupt reference bytes are refused', async t => {
  const root = await temporary(t);
  const job = fixtureJob();
  const scene = job.plan.scenes[0];
  const without = await imageRequestContext({ job, scene });
  const referencePath = path.join(root, 'reference.png');
  const original = pngHeader();
  await fsp.writeFile(referencePath, original);
  job.brand.referenceAssets = [{ path: referencePath, sha256: sha256(original), role: 'visual-reference' }];
  const withReference = await imageRequestContext({ job, scene });
  assert.notEqual(without.requestFingerprint, withReference.requestFingerprint);
  assert.deepEqual(withReference.references.map(value => ({ role: value.role, sha256: value.sha256 })), [{ role: 'visual-reference', sha256: sha256(original) }]);
  await fsp.appendFile(referencePath, 'changed');
  await assert.rejects(() => imageRequestContext({ job, scene }), error => error.code === 'INVALID_ASSET' && /bytes changed/u.test(error.message));
});

test('planning reconciliation never dispatches and only clears durable, source-valid states', async t => {
  const root = await temporary(t);
  const job = fixtureJob();
  assert.equal((await reconcilePlanImpl({ job, outputDir: root })).safeToResume, false);
  const requestFingerprint = fingerprint({ jobId: job.id, pageId: job.page.id, pageRevision: job.page.revision, sourceHash: job.page.sourceHash, brandId: job.brand.id, brandRevision: job.brand.revision, mode: job.mode, model: DEFAULT_CODEX_MODEL, effort: DEFAULT_CODEX_EFFORT });
  await fsp.mkdir(path.join(root, 'attempt'), { recursive: true });
  await writeJsonDurable(path.join(root, 'planning-receipt.json'), { format: 'webpage-video-plan-stage-v1', version: 1, jobId: job.id, requestFingerprint, state: 'unknown', externalStarted: true, threadId: 'thread-1' });
  await fsp.writeFile(path.join(root, 'attempt', 'last-response.txt'), JSON.stringify(job.plan));
  const recovered = await reconcilePlanImpl({ job, outputDir: root });
  assert.equal(recovered.safeToResume, true);
  assert.equal(recovered.outcome, 'recoverable-result');
  assert.deepEqual(recovered.plan, job.plan);
  assert.equal(recovered.generated, false);
});

test('media reconciliation requires an explicit persisted path and nonempty stage receipts', async t => {
  const root = await temporary(t);
  const job = { ...fixtureJob(), outputDir: root };
  assert.equal((await reconcileMediaImpl({ job })).safeToResume, false);
  assert.equal((await reconcileMediaImpl({ job, outputDir: root })).safeToResume, false);
  const assetPath = path.join(root, 'media', 'images', 'scene-1.png');
  await fsp.mkdir(path.dirname(assetPath), { recursive: true });
  await fsp.writeFile(assetPath, pngHeader());
  const identity = await fileIdentity(assetPath);
  const receipt = newReceipt({ id: 'scene-1', stage: 'image', requestFingerprint: 'fixture', provider: 'fixture', state: 'complete' });
  await saveReceipt(receiptPath(root, 'image', 'scene-1'), receipt, { state: 'complete', asset: { kind: 'image', ...identity } });
  const result = await reconcileMediaImpl({ job, outputDir: root });
  assert.equal(result.safeToResume, true);
  assert.equal(result.stages.length, 1);
  assert.equal(result.generated, false);
  assert.equal(result.mediaDirectory, path.join(root, 'media'));
});

test('unknown image reconciliation admits one retained validated file but unknown narration stays held', async t => {
  const root = await temporary(t);
  const codexHome = path.join(root, 'codex');
  const thread = 'thread-image-1';
  const job = fixtureJob();
  const generated = path.join(codexHome, 'generated_images', thread);
  await fsp.mkdir(generated, { recursive: true });
  const retainedPath = path.join(generated, 'result.png');
  await fsp.writeFile(retainedPath, pngHeader());
  const imageFingerprint = (await imageRequestContext({ job, scene: job.plan.scenes[0] })).requestFingerprint;
  const imageReceipt = newReceipt({ id: 'scene-1', stage: 'image', requestFingerprint: imageFingerprint, provider: 'codex-native-image-gen', state: 'unknown', details: { externalStarted: true, threadId: thread } });
  await saveReceipt(receiptPath(root, 'image', 'scene-1'), imageReceipt);
  const imageResult = await reconcileMediaImpl({ job, outputDir: root, settings: { codexHome } });
  assert.equal(imageResult.safeToResume, true);
  assert.equal(imageResult.stages[0].resume, 'admit-retained-codex-image');
  const admitted = await generateSceneImage({ job, scene: job.plan.scenes[0], outputDir: root, settings: { codexHome } });
  assert.equal(admitted.receipt.sourceDisposition.state, 'deleted-after-admission');
  assert.equal(fs.existsSync(retainedPath), false);
  assert.equal(fs.existsSync(admitted.asset.path), true);
  const narrationReceipt = newReceipt({ id: 'scene-1', stage: 'narration', requestFingerprint: 'fixture', provider: 'codex-live-chatgpt', state: 'unknown', details: { externalStarted: true, threadId: 'thread-narration-1' } });
  await saveReceipt(receiptPath(root, 'narration', 'scene-1'), narrationReceipt);
  const held = await reconcileMediaImpl({ job, outputDir: root, settings: { codexHome } });
  assert.equal(held.safeToResume, false);
  assert.match(held.issues.join(' '), /unresolved external outcome/u);
});

test('MUST FIRE: supported still-image media remains wired with measured edit timing', async t => {
  const root = await temporary(t);
  const job = fixtureJob();
  const originalPlan = structuredClone(job.plan);
  const narrationPath = path.join(root, 'media', 'narration.wav');
  const imagePath = path.join(root, 'media', 'images', 'scene-1.png');
  await fsp.mkdir(path.dirname(imagePath), { recursive: true });
  await fsp.writeFile(narrationPath, encodeWavPcm16(Buffer.alloc(48000 * 2), 48000));
  await fsp.writeFile(imagePath, pngHeader());
  const narrationIdentity = await fileIdentity(narrationPath);
  const imageIdentity = await fileIdentity(imagePath);
  const aggregateFingerprint = stageFingerprint({ job, stage: 'narration-all', extra: { sampleRate: 48000, gapMs: 250, primaryModel: DEFAULT_CODEX_MODEL } });
  await saveReceipt(receiptPath(root, 'narration', 'complete'), newReceipt({ id: 'complete', stage: 'narration', requestFingerprint: aggregateFingerprint, provider: 'fixture' }), {
    state: 'complete',
    asset: { kind: 'audio', ...narrationIdentity, durationSeconds: 1, sampleRate: 48000, samples: 48000 },
    cues: [{ start: 0, end: 1, text: job.plan.scenes[0].narration, sceneId: 'scene-1' }],
    sceneWindows: [{ id: 'scene-1', start: 0, end: 1, durationSeconds: 1 }],
    chunkReceipts: [],
    voice: { requested: null, continuity: 'unproven' },
  });
  const imageFingerprint = (await imageRequestContext({ job, scene: job.plan.scenes[0] })).requestFingerprint;
  await saveReceipt(receiptPath(root, 'image', 'scene-1'), newReceipt({ id: 'scene-1', stage: 'image', requestFingerprint: imageFingerprint, provider: 'fixture' }), { state: 'complete', asset: { kind: 'image', ...imageIdentity, dimensions: { width: 1280, height: 720 } } });
  const media = await generateMediaImpl({ job, outputDir: root, settings: {} });
  assert.equal(media.scenes[0].kind, 'image');
  assert.ok(media.receipts.some(receipt => receipt.stage === 'image'));
  assert.ok(media.receipts.some(receipt => receipt.stage === 'narration'));
  assert.equal(media.scenes[0].durationSeconds, 1);
  assert.equal(media.editPlan.scenes[0].durationSeconds, 1);
  assert.equal(media.editPlan.durationSeconds, 1);
  assert.deepEqual(job.plan, originalPlan);
});

test('an unresolved image receipt refuses blind redispatch before quota or inference', async t => {
  const root = await temporary(t);
  const job = fixtureJob();
  const scene = job.plan.scenes[0];
  const requestFingerprint = (await imageRequestContext({ job, scene })).requestFingerprint;
  const receipt = newReceipt({ id: scene.id, stage: 'image', requestFingerprint, provider: 'codex-native-image-gen', state: 'unknown', details: { externalStarted: true, threadId: 'missing-thread-image' } });
  await saveReceipt(receiptPath(root, 'image', scene.id), receipt);
  await assert.rejects(() => generateSceneImage({ job, scene, outputDir: root, settings: { codexHome: path.join(root, 'codex') } }), error => error.code === 'UNKNOWN_OUTCOME');
});

test('unchanged scene assets are safely reused across targeted plan revisions while changed scenes are not', async t => {
  const root = await temporary(t);
  const prior = path.join(root, 'prior');
  const current = path.join(root, 'current');
  const job = fixtureJob();
  job.plan.scenes.push({ id: 'scene-2', narration: 'Call today.', visualPrompt: 'A homeowner calling a roofer', sourceQuote: 'Call today', mode: 'still-motion', durationSeconds: 4 });
  job.plan.narration = job.plan.scenes.map(scene => scene.narration).join(' ');
  const scene = job.plan.scenes[0];
  const oldFingerprint = (await imageRequestContext({ job, scene })).requestFingerprint;
  const oldAsset = path.join(prior, 'media', 'images', 'scene-1.png');
  await fsp.mkdir(path.dirname(oldAsset), { recursive: true });
  await fsp.writeFile(oldAsset, pngHeader());
  const oldIdentity = await fileIdentity(oldAsset);
  await saveReceipt(receiptPath(prior, 'image', 'scene-1'), newReceipt({ id: 'scene-1', stage: 'image', requestFingerprint: oldFingerprint, provider: 'fixture' }), { state: 'complete', asset: { kind: 'image', ...oldIdentity, dimensions: { width: 1280, height: 720 } } });
  const revised = structuredClone(job);
  revised.plan.scenes[1].narration = 'Call today for a careful inspection.';
  revised.plan.narration = revised.plan.scenes.map(value => value.narration).join(' ');
  revised.priorMediaDirectories = [prior];
  const reused = await generateSceneImage({ job: revised, scene: revised.plan.scenes[0], outputDir: current, settings: {} });
  assert.equal(reused.receipt.reusedFrom.outputDir, prior);
  assert.equal(reused.asset.sha256, oldIdentity.sha256);
  assert.equal(reused.asset.path, path.join(current, 'media', 'images', 'scene-1.png'));
  const changed = structuredClone(revised);
  changed.plan.scenes[0].visualPrompt = 'A materially changed prompt';
  const changedOutput = path.join(root, 'changed');
  await assert.rejects(() => generateSceneImage({ job: changed, scene: changed.plan.scenes[0], outputDir: changedOutput, settings: { codexHome: path.join(root, 'empty-codex') } }), error => error.code === 'PROVIDER_UNAVAILABLE' && /usage windows/u.test(error.message));
  assert.equal(fs.existsSync(path.join(changedOutput, 'media', 'images', 'scene-1.png')), false);
});

test('MUST STAY SILENT: moving and mixed requests fail before dispatch or new output', async t => {
  const root = await temporary(t);
  const dispatchMarker = path.join(root, 'external-dispatch.txt');
  const codexTrap = path.join(root, 'codex-trap.mjs');
  await fsp.writeFile(codexTrap, `import fs from 'node:fs';fs.writeFileSync(${JSON.stringify(dispatchMarker)},process.argv.slice(2).join(' '));process.exitCode=97;\n`);

  for (const mode of ['moving-scene', 'mixed']) {
    const job = fixtureJob();
    job.mode = mode;
    job.plan.mode = mode;
    job.plan.scenes = mode === 'mixed'
      ? [job.plan.scenes[0], { ...job.plan.scenes[0], id: 'scene-2', mode: 'moving-scene' }]
      : [{ ...job.plan.scenes[0], mode: 'moving-scene' }];
    const settings = { codexPath: codexTrap, codexHome: path.join(root, 'codex-home') };
    const planningOutput = path.join(root, `planning-${mode}`);
    const mediaOutput = path.join(root, `media-${mode}`);

    await assert.rejects(
      () => planPageImpl({ job, page: job.page, brand: job.brand, mode, outputDir: planningOutput, settings }),
      error => error.code === 'UNSUPPORTED_MEDIA_MODE' && /Generated moving footage is unavailable/u.test(error.message),
    );
    await assert.rejects(
      () => generateMediaImpl({ job, outputDir: mediaOutput, settings }),
      error => error.code === 'UNSUPPORTED_MEDIA_MODE' && /Use ChatGPT images with pan and zoom/u.test(error.message),
    );
    assert.equal(fs.existsSync(planningOutput), false);
    assert.equal(fs.existsSync(mediaOutput), false);
  }

  assert.equal(fs.existsSync(dispatchMarker), false);
  const motion = motionReadiness({ motionRuntime: { provider: 'legacy-local-runtime' } });
  assert.equal(motion.ready, false);
  assert.equal(motion.provider, null);
  assert.deepEqual(motion.issues, ['Generated moving footage is unavailable through the verified ChatGPT workflow. Use ChatGPT images with pan and zoom.']);
  assert.equal(providerApi.qualifyMotionRuntime, undefined);
  assert.equal(fs.existsSync(new URL('../src/providers/qualify-motion.mjs', import.meta.url)), false);
  assert.equal(fs.existsSync(new URL('../src/providers/runtime/animatediff_runner.py', import.meta.url)), false);

  const legacyRoot = path.join(root, 'legacy-motion');
  const retainedVideo = path.join(legacyRoot, 'media', 'motion', 'scene-1.mp4');
  await fsp.mkdir(path.dirname(retainedVideo), { recursive: true });
  await fsp.writeFile(retainedVideo, 'retained-complete-video-fixture');
  const retainedIdentity = await fileIdentity(retainedVideo);
  await saveReceipt(
    receiptPath(legacyRoot, 'motion', 'scene-1'),
    newReceipt({ id: 'scene-1', stage: 'motion', requestFingerprint: 'legacy-complete', provider: 'removed-local-runtime' }),
    { state: 'complete', asset: { kind: 'video', ...retainedIdentity } },
  );
  await saveReceipt(
    receiptPath(legacyRoot, 'motion', 'scene-2'),
    newReceipt({ id: 'scene-2', stage: 'motion', requestFingerprint: 'legacy-unknown', provider: 'removed-local-runtime' }),
    { state: 'unknown', externalStarted: false },
  );
  const reconciled = await reconcileMediaImpl({ job: fixtureJob(), outputDir: legacyRoot });
  assert.equal(reconciled.safeToResume, false);
  assert.equal(reconciled.stages.find(stage => stage.id === 'scene-1').safe, true);
  const held = reconciled.stages.find(stage => stage.id === 'scene-2');
  assert.equal(held.safe, false);
  assert.equal(held.resume, undefined);
  assert.match(held.issue, /will not be retried/u);
  assert.equal(fs.existsSync(retainedVideo), true);
});
