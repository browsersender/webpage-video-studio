# Audit design

Version 1.1.0 introduces audit schema 2. `generate()` retains its content, variants, numeric editorial score and metadata fields. Inside `simon.audit`, use `schemaVersion`, `status`, `findings`, and `counts`; the former model-calculated numeric audit score is now `null`, and the former `PUBLISH` verdict is replaced by `PASS`. `PASS` is an editorial assessment, never permission to publish or a truth guarantee.

Primary and supplied customer questions, plus planned urgent/FAQ questions, cannot be waived with an `omit` route. Only optional inferred questions can be omitted without making the report non-passing. If planning fails, the audit retains the supplied topic as fallback and reports `REVIEW_REQUIRED`.

Every revision is re-audited. Besides preservation failures, malformed reports, critical issues, and increased finding counts, newly anchored findings or new fact requests reject the candidate even when aggregate counts stay equal. The original article and its matching audit remain available, with the rejected candidate audit attached to the revision result. This conservative rule can reject useful partial edits when model judgments vary.

Text checks normalize basic HTML/Markdown and whitespace; they are not a browser visibility, CSS, or full DOM audit. `claimChecks` supplies model judgments about meaning and contradictions. Neither layer independently verifies the supplied sources.

## Purpose

The audit evaluates supplied SEO content against an explicit brief and returns structured, actionable evidence. It does not rewrite the audited article, independently verify facts, inspect live rankings, or predict SEO results.

The example roofing brief is intentionally synthetic. It is safe test data, not a description of a real business, customer, service, price, warranty, or schedule.

## Public sources

- Simon's public `llm-audit`, pinned to commit [`004ac42c5d415c543134ad02917927df9d2bb9bf`](https://github.com/limeygent/llm-audit/commit/004ac42c5d415c543134ad02917927df9d2bb9bf).
- Google's current [AI features and your website](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide) guidance.
- Google's [guidance about AI-generated content](https://developers.google.com/search/blog/2023/02/google-search-and-ai-content).

The commit pin makes the Simon comparison reproducible. The Google pages are live guidance and can change; check them again before treating this document as current policy.

## What was adapted

| Idea in the pinned Simon audit | This writer's adaptation | Deliberate change |
|---|---|---|
| Resolve an explicit primary intent before judging the page | The explicit brief `primaryQuestion` is preferred; the request topic supplies audit context | Pipeline scope and additional customer questions may be inferred, but inferred questions stay labeled `inferred` rather than becoming observed demand |
| Assess sections individually and emit structured findings | `sections[]` plus findings with stable IDs, section IDs, criterion, severity, excerpt, problem, and fix | Smaller report contract; no markdown-plus-JSON parity requirement |
| Separate findings from aggregate counts | Counts are derived from the final findings array | No hand-authored score; `score` remains `null` |
| Protect compliance or invariant text from rewrite damage | Every `protectedText` value is a normalized-visible-text invariant | Markup and whitespace may differ; protection is supplied explicitly rather than inferred by industry mode |
| Distinguish literal preservation from contextual meaning | `claimChecks[]` assesses every supplied fact and protected-text entry in context | The contextual verdict is a model judgment against supplied assertions, not independent truth verification |
| Request verification instead of inventing unsupported specifics | `factRequests[]` names missing information and the result declares `supplied_sources_not_independently_verified` | `verifiedFacts[].source` is recorded provenance, not proof that this runtime checked the source |
| Use fan-out questions and page architecture to find coverage gaps | `customerQuestions[]`, `questionCoverage[]`, `pageRole`, and `siblingPages[]` drive bounded coverage and overlap checks | No claim that synthetic fan-out or a coverage verdict is a Google ranking signal |
| Keep hub/spoke ownership visible | Sibling topic, URL, and role records support overlap findings | Only supplied sibling records are in scope; the audit does not crawl a site |
| Produce rewrite-oriented fixes | Findings include a concrete `fix` | Standalone `--audit` stops at the report and never rewrites the article |

This is therefore Simon-inspired, not a port of the full `llm-audit` workflow, council, gate model, scoring system, or artifact layout.

## Google guidance and product heuristics

Google's AI-features guide says that established SEO fundamentals still apply, pages must be crawlable and indexable, content should be useful and reliable, structured data should match visible content, and there are no extra technical requirements for appearing in AI Overviews or AI Mode. Google's AI-content guidance focuses on content quality and warns against automation used primarily to manipulate rankings.

The following audit checks are local product heuristics:

- answer the primary question clearly;
- give each section a coherent job;
- cover supplied customer questions;
- keep required facts, qualifiers, protected text, and required links intact;
- identify missing facts instead of fabricating them;
- flag likely overlap with supplied hub, service, location, or article siblings;
- prefer specific excerpts and fixes over a generic quality score.

These heuristics are review aids. They are not documented Google ranking factors, and a passing status does not promise rankings, traffic, AI citations, conversions, or any SEO uplift. Real outcomes require separate observation after publication.

## Input contract

The audit brief is `config.brief`:

```js
{
  pageRole: 'article' | 'hub' | 'service' | 'location',
  primaryQuestion: string,
  verifiedFacts: [{ id, text, source, required? }],
  protectedText: [string],
  requiredLinks: [string],
  customerQuestions: [{ question, provenance: 'operator' | 'observed', source? }],
  siblingPages: [{ topic, url, role: 'hub' | 'service' | 'location' | 'article' }]
}
```

`pageRole` defaults to `article`. Every optional array defaults to `[]`. Required links must be HTTP(S) URLs. Source content is rejected above 60,000 characters rather than sliced. The normalized brief is rejected above 30,000 serialized characters. General brief arrays accept at most 24 entries; `customerQuestions` accepts at most 16.

The source records attached to facts and questions are supplied provenance only. The audit does not fetch, authenticate, or independently verify them.

## Preservation rules

- A fact with `required: true` must remain as exact normalized visible text, including caveats and qualifiers. Markup and whitespace differences alone do not fail the check.
- Every `protectedText` value must remain as exact normalized visible text. Markup and whitespace differences alone do not fail the check.
- Every required URL must remain either as a real link target or as a plain-text URL.
- Missing facts become requests; the model must not invent values to make the page appear complete.
- Deterministic validation is reported separately from model findings so a fluent model response cannot override an exact preservation failure.
- Deterministic validation proves presence only. It does not establish semantic consistency or external truth.

## Contextual claim guard

`audit.claimChecks` is mandatory whenever the brief supplies facts or protected text. `claimsFor(brief)` assigns:

- `fact-{fact.id}` to every `verifiedFacts` entry, including optional facts;
- `protected-{1-based index}` to every `protectedText` entry.

Each check has this contract:

```js
{
  id,
  consistency: 'consistent' | 'contradicted' | 'not_used',
  sectionId,
  excerpt,
  reason
}
```

`consistent` and `contradicted` are used claims: they require a real section ID and an exact excerpt present in that section. An optional unused fact may be `not_used` with `sectionId: null` and an empty excerpt. A required fact or protected-text claim marked `not_used`, an invalid check, or any missing claim ID produces validation warnings and `REVIEW_REQUIRED`.

A contextual contradiction automatically becomes a critical `evidence` finding with `origin: 'model_judgment'`. This means the page conflicts with the supplied assertion in context; it does not prove that the supplied assertion is true. The source records are still not independently fetched or verified.

## Questions and unresolved facts

Question coverage uses the brief's `primaryQuestion` when supplied. If it is absent, `scope.observable_intent` is the fallback. Brief `customerQuestions` retain their `operator` or `observed` provenance. Additional `scope.tier1_questions`, `scope.faq_questions`, and `scope.customer_questions` are labeled `inferred` unless they duplicate a brief-supplied question. Inferred questions are hypotheses, not observed search demand.

`scope.fact_requests` are merged into normalized `audit.factRequests` even if the audit model omits them. An accepted revision cannot silently clear unresolved requests: they remain until an operator supplies evidence through a later brief.

## Output contract

`auditContent({ type, topic, config, content, model })` returns:

```js
{
  content,
  scope: null,
  audit: {
    findings: [{ id, sectionId, criterion, severity, excerpt, problem, fix }],
    sections: [],
    questionCoverage: [],
    claimChecks: [{ id, consistency, sectionId, excerpt, reason }],
    factRequests: [],
    counts: {},
    status: '',
    score: null,
    validationWarnings: [],
    factualVerification: 'supplied_sources_not_independently_verified'
  },
  validation
}
```

The result carries the original audited `content`; it is not a rewrite. Plain CLI output intentionally omits that body and renders concise status, counts, sections, findings, and missing facts. `--json` exposes the complete result for automation.

The generation result exposes the same report as `result.simon.audit` when the explicit multi-stage pipeline is used.

Normalized statuses are `PASS`, `MINOR_FIXES`, `REWRITE`, and `REVIEW_REQUIRED`. Criteria are `evidence`, `scope`, `value`, `duplication`, `clarity`, and `questions`; severities are `critical`, `major`, and `minor`. Counts are derived as `{total,critical,major,minor,byCriterion}`. Invalid model JSON, missing claim checks, and invalid contextual anchors are normalized into `REVIEW_REQUIRED` with validation warnings rather than being accepted as valid reports.

## Model-call policy

- Ordinary generation does not silently enable the multi-stage pipeline.
- Only an explicit `config.pipeline: true` (legacy string `"true"` is also accepted; CLI `--pipeline` or `--pipeline true`) runs scope → write → audit → revise → re-audit.
- `--pipeline false` does not enable it.
- The pipeline is for typed content; social generation explicitly rejects the flag.
- An accepted revision is re-audited, with no separate condensation pass afterward.
- A candidate revision is rejected if the final audit introduces a critical finding, increases major or minor findings, adds a fact request, loses deterministic validation, or produces validation warnings. A rejected candidate is discarded and the original content is retained.
- Scope fact requests and previously unresolved audit fact requests survive an accepted revision until an operator supplies new evidence in a later brief.
- Standalone `--audit` evaluates content supplied through `--source` or `--source-file`; it does not generate or revise an article.

## CLI and failures

```powershell
node cli.mjs --help
node cli.mjs --audit --topic 'synthetic roof leak inspection' --brief-file docs/audit-brief.example.json --source-file .\draft.md
node cli.mjs --audit --topic 'synthetic roof leak inspection' --brief-file docs/audit-brief.example.json --source-file .\draft.md --json
```

The topic remains required. Exit `0` means a valid normalized assessment, including assessments with `MINOR_FIXES` or `REWRITE` findings. Exit `2` means the result is incomplete with `REVIEW_REQUIRED`; diagnostics remain in the plain report or JSON. Exit `1` means an input or runtime failure prevented a result. Invalid brief JSON, unreadable files, and empty audit content use exit `1`. Malformed model output and caught provider failures safely normalize to `REVIEW_REQUIRED` and use exit `2`.

## HTTP audit endpoint

`POST /api/universal-writer/audit` accepts the same core audit request as the exported function:

```json
{
  "topic": "synthetic roof leak inspection",
  "content": "# Synthetic roof leak inspection\n\nSynthetic page content.",
  "config": { "brief": { "pageRole": "article", "primaryQuestion": "What should the page answer?" } },
  "model": "ollama"
}
```

The server normalizes omitted brief arrays, returns the structured audit result, and does not rewrite `content`.

## Verification strategy

The CLI test suite uses real HTTP requests only against loopback Ollama-compatible fixtures. It checks that audit content and brief fields reach the provider, JSON and plain audit output follow the report contract, no rewritten article is printed in plain mode, malformed `--brief-file` input exits `1`, and malformed or unavailable fixture-provider output exits `2` with `REVIEW_REQUIRED`. It does not use paid APIs or treat fixture output as content-quality evidence.

## Known limits

- Supplied facts can still be wrong; provenance is not independent verification.
- The audit sees only the supplied content and sibling records, not a live site or search index.
- Contextual `claimChecks` can miss contradictions or misread surrounding language because they are model judgments.
- Exact excerpts prove that the cited words exist in a section; they do not prove the model's consistency verdict or the supplied assertion's real-world truth.
- Passing deterministic checks says the required visible text or URL survived. It does not prove semantic truth, contextual consistency, persuasiveness, indexing, rankings, or citations.
