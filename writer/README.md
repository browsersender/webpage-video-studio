![Universal Writer · Local SEO research, writing and review](../docs/assets/universal-writer-cover.png)

# Universal Writer · Field guide

**[Install the Codex tools and writing skill](../docs/MCP.md)** to run these workflows in plain English. Try the Dallas demo before using a model or opening the editor.

A page starts with a question, a set of sources and a job to do on the site. Universal Writer turns those into a brief, drafts the copy, checks what each section contributes and keeps a record of what still needs evidence. It shares a page library with [Webpage Video Studio](../README.md).

**[Walk through a Dallas roofing page](../docs/writer-tour.html)** · [Example brief](docs/audit-brief.example.json) · [Sample article](docs/dallas-zone-example.md) · [Audit design](docs/AUDIT-DESIGN.md)

Download the tour HTML and open it locally to compare six sets of sample results offline. To regenerate the tour from the Writer modules, run `node scripts/writer-tour.mjs` from the repository root. Add `--check` to confirm that the checked-in examples match current behavior without writing a file.

| Task | Starting point |
| --- | --- |
| Draft with a brief or check existing copy | [Generate](#generate) · [Audit](#audit-existing-content) · [Brief fields](#audit-brief) |
| Check the opening and first anchors without a model | [Zone Analysis](#zone-analysis) |
| Build a neighborhood guide with document-level citations | [Local research](#local-neighborhood-guides-from-public-records) |
| Connect topic groups, city pages and services | [Internal linking](#internal-linking) |
| Separate name mentions, linked citations and organic results | [AI Overview visibility](#ai-overview-visibility) · [Batch runs](#batch-visibility) |

Run `npm ci` and `npm start` from the repository root, then open [Writer](http://127.0.0.1:3720/#writer). The web editor shares Studio’s brands, ChatGPT connection, saved pages and video queue. The CLI examples below assume you are in `writer/`. From the root you can also use `npm run writer --` followed by the arguments, with paths relative to the root.

<details>
<summary>Inside the audit workflow · Architecture by Ansel Sola</summary>

![SEO Writer audit workflow](docs/assets/audit-workflow.png)

[Original module build evidence](docs/BUILD-STATUS.md)

</details>

## Zone Analysis

Paste HTML, Markdown or text in **Page copy** and choose **Check zones**. It works locally without a model, saved brand or page. Edit the draft to clear the previous report. From the `writer/` directory, try the same check on the [Dallas example](docs/dallas-zone-example.md).

```powershell
node cli.mjs --zones --source-file docs/dallas-zone-example.md --page-url https://example.org/estimates/
```

Add `--json` for the exact ranges, link order and section quotes. For the JavaScript API use `analyzeZones(content, { pageUrl, brief })`. Use `html: true` to parse HTML directly. A page URL resolves absolute links and relative paths. The checker never fetches it.

**Opening.** The first fifth of visible article text has a target cap of 2,000 characters. Writer finishes the current sentence or backs up to the previous prose boundary when the target lands in a heading, list item or table cell. Under 2,000 characters the whole article counts as the opening. Short service and location pages get a prompt to check for missing answers. The tool skips menus, sidebars, footers and recognized standalone calls to action. It reads supplied markup without executing JavaScript or loading stylesheets. Inspect the excerpt for unusual layouts.

**First links.** The first anchor in source order wins the editorial comparison, including navigation before the article. Repeated links increase the count. Enter the page URL and add the following to **Location, questions & links → Additional brief fields** to compare a destination with the intended root topic.

```json
{"siblingPages":[{"topic":"Dallas Roofing","role":"service","url":"https://example.org/dallas-roofing/"}]}
```

For example, an earlier “Roofing Dallas” link will be flagged even if “Dallas Roofing” appears later. Use the final HTML to include template links. The comparison uses same-origin paths, ignores query strings and fragments and treats trailing slashes and `index.html` as equivalent. Sites with query-driven pages need a manual check.

**Audit copy.** The existing model review requests exact evidence for entity or place, offering, audience and a standalone statement. Writer only shows matching opening excerpts. It also checks that each subject, predicate and object reproduces a unique passage, preserving qualifiers. Verify meaning and accuracy against your sources. Critical findings stay first. Within a severity, opening findings get 2× editorial weight and body findings get 1×. Ambiguous or missing excerpts stay visible as unplaced. Counts, status and validation keep their original meaning. The weighting comes from [Simon’s audit method](https://github.com/limeygent/llm-audit/blob/004ac42c5d415c543134ad02917927df9d2bb9bf/skill.md#L200-L238). Neither weight nor link order predicts Google rankings.

**Video.** Studio stores section ranges and supporting passages with the extracted page. Each scene shows its source location as you edit the quote. A repeated excerpt needs more context to identify the section. Older jobs without a map retain exact-quote checking. Private research notes and the editor’s markup stay out of the script snapshot.

The audit adds a structured brief, section-level findings, question coverage, missing-fact requests, contextual claim checks, and deterministic preservation checks for required facts, protected text, and links. Source records in the brief are operator-supplied; the writer does not independently verify them.

### How the Writer handles factual prose

The Writer plans factual passages using semantic triples (subject, relationship, object), then writes the paragraph in ordinary language. For example, a plat record can date a subdivision. Dating the roofs on its homes requires separate evidence. During an audit, the editor can flag that change of meaning even if the draft preserves the place name and year. Revisions use the supplied source to restore the supported claim.

## CLI requirements

- Node.js 24 or newer for the integrated app, or Node.js 18 or newer for the basic CLI;
- one configured model provider, or a local Ollama server;
- a topic for generation and content audits. Visibility imports run offline without a model.

Provider environment variables:

```powershell
$env:GEMINI_API_KEY = '<key>'       # Gemini
$env:OPENAI_API_KEY = '<key>'       # OpenAI
$env:ANTHROPIC_API_KEY = '<key>'    # Anthropic
# Ollama needs no key; OLLAMA_URL defaults to http://localhost:11434
```

Select a provider with `--model gemini|openai|anthropic|ollama` or `UW_MODEL`.

## AI Overview visibility

Run a US English desktop search, or import an existing result from SerpApi or the White Label SEO Firm checker.

```powershell
node cli.mjs visibility --keyword "roof repair" --city "Dallas, TX" --brand "Approved Roofing"
node cli.mjs visibility --keyword "roof repair" --city "Dallas, TX" --brand "Approved Roofing" --capture report.json
```

Live mode uses the configured `SERPAPI_KEY` and consumes provider search quota. A deferred overview can require a second request. Import mode expects the original provider JSON. Supply the original location for captures that omit it. Repeat `--brand` to track additional names.

The JSON report preserves the overview text, matched names, available citation URLs, and related questions. A roofer can appear by name even when the provider returns zero links. A cited URL is a research lead. To support a claim in a neighborhood page, capture and check the underlying document through the local research workflow.

Add `--domain wildliferoofing.com` to report whether the overview cites that site and where it ranks in organic results. A checker capture returns no organic results, so its organic positions are `null` (unknown), not absent.

### Batch visibility

One search is noise. A batch runs a list of questions across cities, as a plain prompt and a geotagged prompt, and repeats each one. Both variants search from the city's location. See [docs/visibility-plan.example.json](docs/visibility-plan.example.json).

```powershell
node cli.mjs visibility --plan docs/visibility-plan.example.json --dry-run
node cli.mjs visibility --plan docs/visibility-plan.example.json --save captures.json --max-searches 60
node cli.mjs visibility --from captures.json
```

The dry run lists the searches without spending quota. A live batch refuses to start above `maxSearches` (default 30), requires `--save`, bypasses the provider cache so repeats are real, and saves after every search. `--from` rebuilds the report offline; add `--plan` to recount saved captures against other brands or domains.

Each query reports raw counts out of its successful runs: `overviewShown`, `named` (brand in the overview text), `cited` (overview links to the domain), and `organic` (domain in organic results, with best position). These are separate wins and are never combined into a score. A failed search counts as `failed`, not as a missing overview. `relatedQuestions` across all runs are candidates for a brief's `customerQuestions`.

## Generate

```powershell
node cli.mjs --type article --topic 'roof repair dallas' --keywords 'roof repair dallas' --words 900
node cli.mjs --type pbn --topic 'roof repair dallas' --platform pbn --url https://example.com/roofing --anchor 'roof repair dallas'
node cli.mjs --type gbp --topic 'spring roof check' --platform gbp --city Dallas --cta 'Book an inspection'
node cli.mjs --type social --topic 'spring roof check' --platforms quora,pinterest,gbp --url https://example.com
```

Default generation keeps the existing draft path, with an optional length-condensing call for long articles or up to two polish calls per social platform. Only an explicit `--pipeline` or `--pipeline true` enables the multi-stage scope → write → audit → revise → re-audit path and its extra model calls. `--pipeline false` leaves that path off. The pipeline normally makes three calls (scope, write, audit), or five when revision and final audit are needed; a rejected revision can stop at four. Standalone audit makes one call. The pipeline is supported for typed content; social generation rejects the pipeline flag. An accepted revision is re-audited, and there is no separate condensation pass after the pipeline. A revision candidate is rejected if its final audit introduces a critical finding, increases major or minor findings, adds a fact request, or fails validation; the original content remains in place.

The main brief-driven generation workflow is:

```powershell
node cli.mjs --type article `
  --topic 'synthetic roof leak inspection' `
  --brief-file docs/audit-brief.example.json `
  --pipeline `
  --model ollama `
  --json
```

CLI results are saved under `data\universal-writer\` by default. Set `UW_DATA_DIR` to change the location.

## Audit existing content

`--audit` requires content from `--source` or `--source-file`. It reports on the supplied content and never prints a rewritten article.

The repository example is deliberately synthetic: it describes no real roofing company, customer, price, warranty, or availability.

```powershell
node cli.mjs --audit --type article --topic 'synthetic roof leak inspection' `
  --brief-file docs/audit-brief.example.json `
  --source "# Synthetic roof leak inspection`n`nSynthetic example only. No real services, prices, warranties, or availability are represented."

node cli.mjs --audit --topic 'synthetic roof leak inspection' `
  --brief-file docs/audit-brief.example.json `
  --source-file .\draft.md `
  --json
```

Plain output is a concise operator report with status, counts, sections, findings, and missing facts. `--json` prints the complete result:

```text
{
  content,
  scope: null,
  audit: {
    findings, sections, questionCoverage, claimChecks, factRequests,
    counts, status, score: null, validationWarnings,
    factualVerification: 'supplied_sources_not_independently_verified'
  },
  validation
}
```

Normalized statuses are `PASS`, `MINOR_FIXES`, `REWRITE`, and `REVIEW_REQUIRED`. Findings use `evidence`, `scope`, `value`, `duplication`, `clarity`, or `questions`, with `critical`, `major`, or `minor` severity. Counts are derived as `{total,critical,major,minor,byCriterion}` and `score` remains `null`. Invalid model JSON becomes a safe `REVIEW_REQUIRED` report with diagnostics rather than a successful audit or a process crash.

Run `node cli.mjs --help` for every flag. Exit `0` means a valid normalized result, including `MINOR_FIXES` or `REWRITE` results with findings. Exit `2` means the audit is incomplete with `REVIEW_REQUIRED`; its JSON or plain report contains the diagnostics. Exit `1` means an input or runtime failure prevented a result. Invalid brief JSON, unreadable files, and missing audit content are exit `1`; malformed provider output or a caught provider failure normalizes to `REVIEW_REQUIRED` and exits `2`.

## Audit brief

Pass a JSON object with `--brief-file`. Omitted optional arrays default to empty arrays, and `pageRole` defaults to `article`. Audit content is rejected above 60,000 characters rather than silently sliced. The normalized brief is rejected above 30,000 serialized characters; general brief arrays accept at most 24 items and `customerQuestions` accepts at most 16.

| Field | Contract |
|---|---|
| `pageRole` | `article`, `hub`, `service`, or `location` |
| `primaryQuestion` | The question the page must answer |
| `verifiedFacts` | `{id,text,source,required?}` records supplied by the operator |
| `protectedText` | Normalized visible text that must survive; markup/whitespace may differ |
| `requiredLinks` | HTTP(S) URLs that must remain in the article as a real link target or plain-text URL |
| `customerQuestions` | `{question,provenance,source?}` with `operator` or `observed` provenance |
| `siblingPages` | `{topic,url,role}` records for hub/spoke overlap checks |

Facts marked `required: true` and all protected text must survive as exact normalized visible text, including qualifiers. Markup and whitespace may change. Required URLs may survive as an href or a plain-text URL. The audit reports missing details and leaves verification of supplied sources to the editor.

The audit, opening analysis and video source use the same article extraction rules. Navigation, hidden blocks, standalone calls to action and other article cards cannot supply required evidence. The first-anchor report still inspects links across the document, including navigation.

Every supplied fact—including optional facts—and every protected-text entry also requires a contextual `audit.claimChecks` record. Fact IDs are `fact-{fact.id}`; protected-text IDs are `protected-{1-based index}`. Each record is `{id,consistency,sectionId,excerpt,reason}`, where `consistency` is `consistent`, `contradicted`, or `not_used`. A used claim must quote an exact excerpt found in its named section. An unused optional fact may use `not_used` with `sectionId: null` and an empty excerpt. Missing checks make the audit `REVIEW_REQUIRED`; a contextual contradiction adds a critical `model_judgment` finding.

The deterministic validator only establishes presence of required facts, protected text, and required URLs. It does not establish semantic consistency or external truth; `claimChecks` are model judgments against the supplied assertions, not independent source verification.

Question coverage prefers the brief's `primaryQuestion`. If it is absent, the scope's observable intent is the fallback. Scope `tier1_questions`, `faq_questions`, and `customer_questions` are labeled `inferred` unless the same question came from the brief with `operator` or `observed` provenance. Scope `fact_requests` remain in `audit.factRequests` even when the audit model omits them, and unresolved requests survive an accepted revision until an operator supplies a new brief with evidence.

See [docs/audit-brief.example.json](docs/audit-brief.example.json) and [docs/AUDIT-DESIGN.md](docs/AUDIT-DESIGN.md).

## Studio HTTP API

Use the [Studio API](../CONTRACT.md#universal-writer) on the same local server. Generation and audit use the chosen Studio brand and ChatGPT connection. Save and video actions share Studio page revisions. The legacy Writer server on port 3710 has been retired.

## Tests

```powershell
npm test
```

CLI integration tests use a loopback fixture provider and make no paid model calls.

## Design provenance and limits

The stronger audit adapts ideas from Simon's public `llm-audit` at pinned commit [`004ac42c5d415c543134ad02917927df9d2bb9bf`](https://github.com/limeygent/llm-audit/commit/004ac42c5d415c543134ad02917927df9d2bb9bf). It is a smaller contract for this writer, not a verbatim copy of Simon's full audit system.

Google's current [AI features and your website](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide) guidance says the same SEO fundamentals apply to AI features and that there are no additional technical requirements. This writer's section, coverage, and extractability checks are product heuristics, not Google ranking factors. Passing an audit does not promise rankings, traffic, citations, conversions, or SEO uplift.

The earlier README assertion that `uw-rewrite.mjs`, `lib\seo-playbook.mjs`, and `lib\simon-pipeline.mjs` were unchanged copies is obsolete. The module has evolved independently, and Ghost Engine does not automatically receive these changes.

The pre-existing files under `docs\` remain historical research and handoff material unless they explicitly say otherwise. They should not be read as current product guarantees.

## Internal linking

```powershell
node cli.mjs link-plan path/to/inventory.json path/to/built-site path/to/link-report.json
```

This is a deterministic, read-only planning command for the built pages. It writes a new report (never overwrites an existing file) and makes no model requests. The inventory is supplied by the site builder: an HTTP(S) `origin`, `pages` with canonical directory `path`, editorial `root` phrase and page `kind`, and `sets` with `hub`, `category`, `members` and mapped `services`. Local pages can also identify their `city`, `cityName`, `cityHub` and parent `service`. Paths are site-relative, lowercase and end in a slash. See [the portable policy module](lib/internal-links.cjs) for the exact planner contract; Wildlife Roofing writes a complete example at `work/internal-linking/inventory.json` on each build.

Each page report gives groups of distinct destinations, their root phrases, and inherited first-anchor variants, with the location and document order of the existing anchor. A later variant such as “Roofing Dallas” never supersedes “Dallas Roofing” in the audit. The planner works on static HTML, treats query/fragment variants as the same canonical directory route, and has no arbitrary number of links per page. It leaves already-linked destinations in place. This is an editorial placement rule and audit, not a claim about Google's private classifier.

## Local neighborhood guides from public records

A repeatable version of the Wildlife Roofing neighborhood research: one command gathers the public records for a place, the model drafts only from them, and a validator checks the result before it is published with external links back to every source.

```powershell
node cli.mjs local dossier --name "The Enclave" --city allen --out local-evidence
node cli.mjs local grep local-evidence\allen\the-enclave\pack.json "masonry|tile|retention"
node cli.mjs local proof local-evidence\allen\the-enclave\pack.json 9 --label tile-8-12 --url "<ordinance url from the pack>"
node cli.mjs local draft local-evidence\allen\the-enclave\pack.json --siblings content\place-neighborhood-sonnet-allen.cjs
node cli.mjs local check content\place-neighborhood-sonnet-allen.cjs --ledger work\...\sonnet-allen-claims.json
node cli.mjs local render entry.json --ledger ledger.json --out html
```

- `dossier` reads the city GIS outline (or Dallas parcel legal text), intersects creeks, ponds, floodplain, parks, trails, alleys and zoning at 0/150/500 ft, follows document links on matching GIS rows (including Laserfiche WebLink ordinances, exported as the city's PDF), searches the Texas HOA certificate registry for the place and its association name, and captures each document. Every source is stored as page text plus `sha256`; scanned pages are OCR'd with the Windows engine. No PDFs are kept. Cities live in [config/places.json](config/places.json) (Allen and Dallas today; add a city by adding its layers).
- `draft` sends only the pack text to the model, then builds the claims ledger (URL, sha256, cited pages, one-line proof, mustFire, mustStaySilent, gaps) from the captured hashes, validates, and gives the model one repair pass.
- `check` enforces: every fact cited to a captured, hashed source; no claims of own jobs, reviews, credentials, roof condition, animal presence, current HOA duties or address-specific permission (negated cautions and sentences attributed to a cited document are allowed); service notes phrased as checks or conditionals; wildlife services only with cited habitat evidence; valid service slugs per profile (`roofing`, `wildlife`, or both); and a wrong-place control (copied sibling facts, other place names, swapped cities, cited sources that never name the place). Exit code 2 on errors; warnings are review flags.
- `render` writes an HTML fragment per place with numbered external citations (`rel="noopener"`, new tab), PDF citations opening at the cited page, a sources list, and a JSON-LD `citation` array.
- `proof` re-fetches the source, refuses it if the content changed (regenerated WebLink exports match through `contentSha256`, which ignores export dates and `/ID`), and saves a page PNG of at most 300 KB.

PDF support uses the optional `pdfjs-dist` 6 dependency with eval disabled. The validator proves structure and provenance, not truth; a person still reviews before publishing.
