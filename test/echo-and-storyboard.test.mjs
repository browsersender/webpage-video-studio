import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { buildCitedPageBundle, buildJsonLd, listEchoPlatforms, prepareEchoPack, verifyEchoDraft } from '../writer/lib/echo-pack.mjs';
import { buildGapBrief } from '../writer/lib/visibility-brief.mjs';
import { buildInteractiveStoryboard } from '../src/render/storyboard.mjs';

const sha = text => createHash('sha256').update(text).digest('hex');

test('buildCitedPageBundle validates evidence, renders numbered citations, and produces Schema.org JSON-LD', () => {
  const url = 'https://gismaps.cityofallen.org/plats/enclave-2018.pdf';
  const entry = {
    summary: 'The Enclave subdivision plat was filed in 2018 along Rowlett Creek.',
    facts: [{ text: 'The recorded plat dates The Enclave subdivision to 2018 and notes a creek buffer.', label: 'Allen Plat PDF', url, page: 2 }],
    services: {
      'roof-inspections': {
        summary: 'If you schedule an inspection, verify whether HOA guidelines apply to replacement materials.',
        steps: ['Ask for dated photos of each roof slope.'],
        sources: [{ label: 'Allen Plat PDF', url }],
      },
    },
  };
  const bundle = buildCitedPageBundle({
    entry,
    name: 'The Enclave',
    city: 'Allen',
    sources: [{ url, label: 'Allen Plat PDF', sha256: sha('enclave plat'), pages: [2], kind: 'pdf' }],
    brand: { name: 'North Texas Roof Notes', website: 'https://example.org' },
    pageUrl: 'https://example.org/allen/the-enclave/',
    faqs: [{ question: 'Does the 2018 plat date the roofs?', answer: 'No. A plat records when the subdivision was filed, not when roofs were installed.' }],
    video: { title: 'The Enclave Roofing Records', durationSeconds: 45 },
  });
  assert.equal(bundle.ok, true);
  assert.match(bundle.html, /enclave-2018\.pdf#page=2/);
  assert.equal(bundle.jsonLd['@graph'].length, 3);
  assert.equal(bundle.jsonLd['@graph'][0]['@type'], 'Article');
  assert.equal(bundle.jsonLd['@graph'][1]['@type'], 'FAQPage');
  assert.equal(bundle.jsonLd['@graph'][2]['@type'], 'VideoObject');
  assert.equal(bundle.jsonLd['@graph'][2].duration, 'PT45S');
  assert.match(bundle.scriptTag, /application\/ld\+json/);
});

test('Echo Packs prepare grounded platform briefs and catch ungrounded numbers, length overruns, and invented claims', () => {
  assert.ok(listEchoPlatforms().length >= 15);
  const master = '# The Enclave\n\nThe subdivision record dates the plat for The Enclave to 2018. Compare two written estimates by matching flashing lines to dated photos.';
  const pack = prepareEchoPack({
    content: master,
    topic: 'The Enclave roof estimates',
    url: 'https://example.org/enclave/',
    brandName: 'Roof Notes',
    cta: 'Request a written scope.',
    platforms: ['gbp', 'twitter', 'linkedin', 'reddit'],
  });
  assert.equal(pack.channels.length, 4);
  assert.ok(pack.allowedNumbers.includes('2018'));

  const cleanTweet = verifyEchoDraft({
    platform: 'twitter',
    text: 'The Enclave plat dates to 2018. When comparing estimates, match each flashing line to dated roof photos. #AllenTX #Roofing',
    masterContent: master,
  });
  assert.equal(cleanTweet.ok, true);

  const hallucinated = verifyEchoDraft({
    platform: 'gbp',
    text: 'https://example.org/enclave/ Our crews have inspected 95% of roofs in The Enclave since 2015 with five-star reviews!',
    masterContent: master,
  });
  assert.equal(hallucinated.ok, false);
  assert.ok(hallucinated.issues.some(i => i.code === 'first-line-link'));
  assert.ok(hallucinated.issues.some(i => i.code === 'ungrounded-number' && i.values.includes('95%') && i.values.includes('2015')));
  assert.ok(hallucinated.issues.some(i => i.code === 'banned:own-work'));
  assert.ok(hallucinated.issues.some(i => i.code === 'banned:reviews'));

  const longTweet = verifyEchoDraft({ platform: 'twitter', text: 'A'.repeat(300), masterContent: master });
  assert.equal(longTweet.ok, false);
  assert.ok(longTweet.issues.some(i => i.code === 'max-length'));
});

test('Visibility-to-Brief converts AI Overview captures into observed-question briefs and competitor gap actions', () => {
  const capture = {
    keyword: 'Dallas roof estimate comparison',
    city: 'Dallas',
    has_overview: true,
    overview_snippet: 'Homeowners should compare flashing and decking line items.',
    sources: [{ url: 'https://competitor-roof.example/guide/' }, { url: 'https://another-site.example/costs/' }],
    related_questions: [
      { question: 'Why do two roof estimates differ by thousands?' },
      { question: 'Should a roof quote include decking replacement rates?' },
    ],
  };
  const result = buildGapBrief(capture, {
    keyword: capture.keyword,
    city: 'Dallas',
    brands: ['North Texas Roof Notes'],
    domains: ['northtexasroof.example'],
    pageRole: 'article',
  });
  assert.equal(result.visibility.overviewReported, true);
  assert.deepEqual(result.visibility.matchedBrands, []);
  assert.deepEqual(result.visibility.citedDomains, []);
  assert.deepEqual(result.competitorDomains, ['competitor-roof.example', 'another-site.example']);
  assert.equal(result.brief.customerQuestions.length, 2);
  assert.equal(result.brief.customerQuestions[0].provenance, 'observed');
  assert.ok(result.gaps.length >= 1);
  assert.ok(result.actions.length >= 2);
});

test('Interactive storyboard builder generates a self-contained XSS-safe offline HTML package for any planned job', async () => {
  const job = {
    id: 'job-1',
    brand: { name: 'Roof & <Script> Co', colors: { primary: '#123456', accent: '#d88b28' }, cta: 'Compare two written estimates.' },
    page: { title: 'The Enclave Guide' },
    plan: {
      title: 'The Enclave Guide',
      style: 'cinema',
      aspectRatio: '16:9',
      scenes: [
        { id: 's1', narration: 'Start with the 2018 plat.', sourceQuote: 'The plat dates to 2018.', visualPrompt: 'Aerial roof view', durationSeconds: 6, cameraMove: 'push-in', sourceCitation: 'Allen Plat · 2018', headline: 'Verify the plat record' },
        { id: 's2', narration: 'Match every charge to a dated photo.', sourceQuote: 'Match each charge to a photo.', visualPrompt: 'Two estimates on desk', durationSeconds: 7, cameraMove: 'pan-right' },
      ],
    },
  };
  const html = await buildInteractiveStoryboard({ job });
  assert.match(html, /<!doctype html>/i);
  assert.match(html, /Allen Plat · 2018/);
  assert.match(html, /push-in/);
  assert.match(html, /Roof &amp; &lt;Script&gt; Co/);
  assert.doesNotMatch(html, /<Script>/);
  assert.doesNotMatch(html, /\b(?:src|href)="(?!data:)/);
});

test('buildJsonLd omits empty FAQ/Video graphs and escapes closing script tags', () => {
  const { jsonLd, scriptTag } = buildJsonLd({ page: { title: 'Test </script> Guide' } });
  assert.equal(jsonLd['@graph'].length, 1);
  assert.doesNotMatch(scriptTag, /<\/script>\s*Guide/i);
});
