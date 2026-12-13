> Historical research retained for provenance. The current standalone writing rules and their evidence limits are documented in [AUDIT-DESIGN.md](AUDIT-DESIGN.md). Patent-derived formulas and earlier scoring claims below are not verified current search-engine behavior.

# HANDOFF — SEO Research → Universal Writer Upgrade
**Date:** 2026-07-07 · **Owner:** Brian · **Status:** Local copy done + verified. Live workstation NOT deployed (parked, awaiting go).

---

## TL;DR (read this first)
1. Ran **two research dives** on SEO writing: (A) Google's updates 2022–2026, (B) sentence-level "semantic SEO" writing craft. ~730 sourced, evidence-tiered claims total.
2. Turned the verified findings into **rules + a quality gate + a premium pipeline** and wired them into the **Universal Writer** inside browser-sender (the Ponmelli `/api/writer/generate` endpoint).
3. Everything is done and tested in the **local copy on this machine** (`C:\Users\jennb\browser-sender-v2\`) and the **Rust sandbox** (`C:\tmp\sola-sandbox\`).
4. **NOT yet deployed** to the live app on the other workstation (DESKTOP-2B7PQ55). That's the one open action.
5. **One thing to verify before deploying:** confirm `browser-sender-v2` is actually the right source-of-truth relative to the workstation's live copy. I edited the local copy; I did not confirm it's in sync with production.

---

## 1. The research (the "why")

### Dive #1 — Google updates (Aug 2022 → Jul 2026)
37 Sonnet agents (15 topics + 15 adversarial fact-checkers + critic + gap-fillers + re-runs), ~470 claims, ~130 independently re-verified.
- Covered: Helpful Content Updates, the March 2024 merge into core, every core + spam update, parasite SEO / scaled content / expired domain policies, E-E-A-T, the API leak, AI Overviews.
- **Bottom line:** since March 2024 there is no standalone "Helpful Content Update" — helpfulness runs continuously inside core. Write people-first, prove first-hand experience, add information the SERP doesn't have, no scaled/templated content (AI or human), no fake freshness.

### Dive #2 — Semantic SEO writing craft (sentence/entity/passage level)
14 Sonnet agents, 259+ claims, every one tagged by evidence tier (patent / academic / independent-study / **guru-claim**).
- **Honest verdict:** the *mechanisms* are real (entity salience, passage ranking, atomic facts, triples for extraction). The *guru apparatus* is not (topical-authority formulas, "cost of retrieval," publishing-momentum — which Google explicitly denies is a ranking factor). SearchPilot's real split-tests prove there's no universal content formula.
- **Best-evidenced single move** (Princeton GEO study, peer-reviewed KDD 2024): add a **statistic, a named source, or a direct quote — in the sentence** → 30–40% more AI citations.

### Research deliverables
- **Artifact (readable web page, Parts A/B/C):** https://claude.ai/code/artifact/c0322749-8601-4a12-a2ad-629c20e186eb
- **Full markdown w/ per-claim citations:** `C:\tmp\seo-writing-research.md` (68 KB) — also copied into `browser-sender-v2\plugins\ponmelli\docs\seo-writing-research.md`
- **Durable HTML copy:** `C:\tmp\google-updates-seo-playbook.html`
- **Research plan (preserved, do not overwrite):** `C:\Users\jennb\.claude\plans\im-trying-to-work-shiny-spark.md`

---

## 2. What changed in the Universal Writer (the "what")

**The writer:** `browser-sender-v2\plugins\ponmelli\server.mjs`, route `/api/writer/generate` (line ~1056), model = **Gemini 2.5 Flash**. It builds one prompt (persona voice + client info + RAG of last-5 assets + per-type instructions) → generates → quality-scores → saves a draft to the DAM.

### Change map

| File | Status | What |
|---|---|---|
| `plugins/ponmelli/lib/seo-playbook.mjs` | **NEW** | `SEO_CORE_RULES` (15 rules) + `SEO_TYPE_RULES` (per content type) injected into every prompt; `scoreSeoQuality()` deterministic quality gate |
| `plugins/ponmelli/lib/simon-pipeline.mjs` | **NEW** | Premium multi-stage pipeline (from the old Simon orchestrator): scope→write→audit→revise, + semantic brief |
| `plugins/ponmelli/server.mjs` | edited | Imports both libs; prompt now includes the rules; new `pipeline` + `technical` support; length enforcement + auto-condense; new scorer |
| `plugins/ponmelli/docs/seo-writing-research.md` | **NEW** | The full research doc, in-repo |
| `C:\tmp\sola-sandbox\src\dam\routes\content.rs` | edited | Rust port: same core rules + scoring upgrades + `technical` type (NO pipeline — JS only) |

### What the rules now enforce (all traceable to verified research)
- People-first, answer-first, information gain, demonstrated first-hand experience, specific-over-generic
- **Semantic triples + atomic facts** — one fact per sentence, entity named (not pronouns), definition-shaped definitions
- **Patent-grounded passage rules:** entity as grammatical subject of each section; NO "However/But/Conversely" or question-phrased answer sentences (patent US9940367B1 penalizes them); verb-centric relations; cite + quantify inline; front-load the strongest claim in the first 30%; neutral tone, varied rhythm
- **Banned phrases** (AI-tells + Simon's list): "in today's world", "when it comes to", "delve", "it's important to note", em-dash overuse, etc.

### Deliberately NOT added (failed verification — do not add later without re-checking)
Publishing-momentum, "cost of retrieval," "topical authority score," and schema-as-ranking-hack. **Schema is plumbing, not content strategy** — Google confirms it doesn't affect ranking, and no AI-specific schema exists. The writer generates prose, not cargo-cult markup.

---

## 3. How to use it (the API — this is the practical payoff)

`POST /api/writer/generate` (Ponmelli service, port 3700)

```jsonc
{
  "clientId": "abc123",          // required
  "topic": "Why is my furnace blowing cold air?",  // required
  "type": "article",             // article|blog|gbp|social|pbn|review|paa|technical
  "keywords": "furnace cold air, furnace repair dayton",
  "wordCount": 1200,             // HARD target now (±15%), auto-condenses if it overshoots
  "tone": "professional",
  "accountEmail": "optional — picks a specific persona voice",
  "pipeline": false              // false = 1 Gemini call (fast/cheap). true = premium (4 calls)
}
```

**Two modes:**
- **Default (`pipeline` omitted/false):** single-shot with all the playbook rules baked in. Same speed/cost as before. Use for bulk/PBN.
- **Premium (`pipeline: true`):** runs **scope (intent + semantic brief) → write → audit (Simon's 6 criteria, ≥85 PUBLISH) → revise**. ~4 calls, ~2 min. Use for money-site articles. Response includes the scope analysis, audit score, and whether it revised.

**New content type `technical`:** deep-dive structure — defined terms, spec tables, numbered procedures, prerequisites, reasoning shown, technical FAQ. Defaults to 2000 words.

**Response now includes** a richer `quality` object: `score` (0–100), `problems[]` (named issues like "passage opens with However", "no inline source", "keyword stuffing"), plus `answerFirst`, `numericFacts`, `inlineSources`, `contrastiveOpeners`, etc. In pipeline mode, also a `simon` object (scope, audit, stages).

---

## 4. Verification (proof, not claims)
- `node --check` — all three ponmelli files pass
- `cargo check` on sola-sandbox — **exit 0** (ran twice, after each Rust change)
- **Scorer unit tests:** clean article → 90/Good; AI-slop → 45/LOW QUALITY (all filler phrases + stuffing named); contrastive-opener draft correctly docked
- **Live Gemini E2E:**
  - Single-shot article → **87/Good** (answer-first, 37 real numbers, zero AI-tells)
  - Pipeline article → draft **audited at 63/REWRITE → auto-revised → 92/Good**
  - Length control → 1200 requested, Gemini drafted 2400, auto-condensed to **1290 @ 92/Good**
  - Technical type → answer-first ✓, spec table ✓, numbered steps ✓, 30 numbers, **92/Good**
  - Pipeline with semantic brief → **85/Good**, entity-as-subject visibly working ("A furnace blows cold air…")

---

## 5. THE OPEN ACTION — deploy to the live workstation
**Not done. Awaiting go.** The live app runs on **DESKTOP-2B7PQ55** (LAN 192.168.254.174), path `C:\Users\browser sender\Desktop\browser-sender-sandbox`, PM2 process **`ponmelli`** on **port 3700**. SSH key: `C:\Users\jennb\.ssh\desktop-2b7pq55_key`.

**Deploy steps (when approved):**
1. **First verify** the local `browser-sender-v2` is the correct source vs. the workstation's live copy (they may have diverged — I only edited local).
2. Sync `plugins/ponmelli/` (the two new `lib/*.mjs`, the edited `server.mjs`, the `docs/` file) to the workstation — via git or `scp` over the SSH key.
3. Restart: `pm2 restart ponmelli` on the workstation.
4. **Verify live:** POST a test generation to `http://192.168.254.174:3700/api/writer/generate` and confirm the `quality.problems` field + higher-quality output appear. Check PM2 logs for errors, not just HTTP 200.

---

## 6. Honest flags / caveats
- **Local ≠ live.** I edited the copy on this machine, not the running app. Confirm sync direction before deploying.
- **Rust port is partial.** `content.rs` has the core writing rules + scoring + `technical` type, but NOT the Simon pipeline or semantic brief (those are JS-only). If the Rust DAM is what actually serves production, the pipeline features won't be there.
- **Scorer is heuristic.** The quality gate is deterministic regex/counting — a directional signal, not a guarantee. It catches obvious failures (contrastive openers, stuffing, missing sources); it can't judge whether the *content* is true or genuinely expert.
- **"40–60 word answer" and similar numbers are practitioner heuristics, not Google thresholds.** Flagged as such in the rules.
- **Gemini still overshoots length** despite the hard-target line — that's why the auto-condense pass exists. It fires only when the draft exceeds 1.35× the target (one extra call).

---

## 7. File index
- Writer code: `C:\Users\jennb\browser-sender-v2\plugins\ponmelli\{server.mjs, lib/seo-playbook.mjs, lib/simon-pipeline.mjs}`
- Rust port: `C:\tmp\sola-sandbox\src\dam\routes\content.rs`
- Research: `C:\tmp\seo-writing-research.md` · Artifact: https://claude.ai/code/artifact/c0322749-8601-4a12-a2ad-629c20e186eb
- Memory: `~/.claude/projects/C--Users-jennb/memory/project_seo-writing-research.md`
- Plan (preserved): `~/.claude/plans/im-trying-to-work-shiny-spark.md`
