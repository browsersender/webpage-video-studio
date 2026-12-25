![Universal Writer · Local SEO research, writing and review in Webpage Video Studio](docs/assets/universal-writer-cover.png)

<div align="center">

# Universal Writer & Webpage Video Studio

**Evidence-backed local SEO research, writing, multi-channel Echo Packs, interactive storyboards, and cinema-grade branded videos—running locally with Antigravity, Claude, and Codex.**

[![Works with Antigravity, Claude & Codex](https://img.shields.io/badge/Clients-Antigravity%20%7C%20Claude%20%7C%20Codex-10373b?style=flat-square)](docs/MCP.md)
[![MCP Tools](https://img.shields.io/badge/MCP%20Tools-27%20Local%20Tools-d88b28?style=flat-square)](#complete-mcp-tool-reference)
[![Automated Tests](https://img.shields.io/badge/Tests-174%20Passing-1f7a5c?style=flat-square)](#safety-privacy-and-verification)
[![Runtime](https://img.shields.io/badge/Node.js-24%2B%20ESM-336791?style=flat-square)](#try-the-browser-editor--cli)
[![Local-First](https://img.shields.io/badge/Architecture-Local--First%20%C2%B7%20No%20Silent%20Publishing-4b5563?style=flat-square)](#safety-privacy-and-verification)

**[Download Windows ZIP](https://github.com/browsersender/webpage-video-studio/archive/refs/heads/main.zip)** · [Quick Start](#quick-start-2-minutes) · [How Everything Connects](#how-everything-connects) · [7-Stage Pipeline](#how-writer-builds-and-multiplies-a-page) · [Storyboards & Cinema Video](#from-a-sentence-to-a-scene) · [27 MCP Tools](#complete-mcp-tool-reference) · [Offline Tour](docs/writer-tour.html)

</div>

---

## What is this?

**How do you write a thousand neighborhood pages—and turn them into posts and videos—without writing the same generic page a thousand times or inventing a single fact?**

Start with what a homeowner in *this* neighborhood actually needs to know. Pull the public record that supports the answer. Check every sentence against the evidence, verify it doesn’t clone your other pages, emit cited HTML and JSON-LD, spawn truth-locked social/GBP posts, and turn the verified page into an interactive storyboard or a branded 16:9 / 9:16 video where every scene keeps its exact supporting quote.

Universal Writer and Webpage Video Studio run **entirely on your own machine**—as a local browser editor (`http://127.0.0.1:3720`), a CLI, and a 27-tool **Model Context Protocol (MCP)** server + skill that plugs directly into **Antigravity Desktop**, **Claude Desktop / Claude Code**, and **Codex Desktop** side-by-side.

> **Prefer to explore before installing anything?** Download [the six-example offline tour](docs/writer-tour.html) (*Download raw file*) or open [`public/porchlight/index.html`](public/porchlight/index.html) in any browser—both work completely offline.

---

## Quick Start (2 Minutes)

### Option A · Connect to Antigravity, Claude, or Codex (Recommended)

1. Open the desktop client(s) you use (**Antigravity Desktop**, **Claude Desktop / Claude Code**, and/or **Codex**) at least once.
2. **[Download the ZIP](https://github.com/browsersender/webpage-video-studio/archive/refs/heads/main.zip)** (or `git clone`), choose **Extract All**, and keep the folder in a permanent location (such as `Documents`).
3. **On Windows:** Double-click **`Install Universal Writer.cmd`**. It verifies Node 24+ (or downloads a checksum-verified portable build into `.runtime`), installs locked dependencies, auto-detects Antigravity, Claude, and Codex, registers the MCP server + skill for all of them without clobbering existing settings, and runs a live end-to-end verification check.
   - **On macOS / Linux (or to target one client):**
     ```bash
     npm run mcp:install               # auto-detects installed clients
     npm run mcp:install:antigravity   # Antigravity Desktop / CLI only
     npm run mcp:install:claude        # Claude Desktop & Claude Code
     npm run mcp:install:codex         # Codex Desktop only
     npm run mcp:status                # inspect detected clients & registrations
     ```
   - Opening this repo in **Antigravity** also automatically discovers [`.agents/skills/universal-writer/SKILL.md`](.agents/skills/universal-writer/SKILL.md) and [`.antigravity-plugin/plugin.json`](.antigravity-plugin/plugin.json).
4. Reopen your client, start a new chat, and paste the **offline Dallas demo** (uses zero API credits, search quota, or media storage):

```text
Antigravity: /universal-writer Show me the Dallas demo. What changes when the menu links first?
Codex:       Use $universal-writer to show me the Dallas demo. What changes when the menu links first?
Claude:      Use Universal Writer to show me the Dallas demo. What changes when the menu links first?
```

You should see *Dallas roofing* change to *Roofing Dallas* when a navigation menu is added—while the Zone 1 opening stays locked at **518 characters**.

### Try a full end-to-end prompt

> “Use Universal Writer to research **The Enclave in Allen, Texas**. Check Site Memory so the opening doesn’t repeat our other Allen pages, draft a grounded roofing guide with cited HTML and Schema.org JSON-LD, build a verified GBP + LinkedIn Echo Pack, and save a **9:16 Cinema storyboard** for my review.”

### Host-Native Mode vs. Studio Backend Mode

| Mode | How it works | Best for |
| --- | --- | --- |
| **Host-Native Mode** *(recommended in chat)* | Your active assistant (**Antigravity**, **Claude**, or **Codex**) calls `prepare_brief`, `studio_memory`, `check_copy`, `save_page`, and `save_plan`—using **its own reasoning directly** while Studio enforces every deterministic guardrail. Zero double-LLM wrapper tax. | Day-to-day writing, auditing, Echo Packs, and storyboarding directly inside chat. |
| **Studio Backend Mode** | Studio’s browser editor (`http://127.0.0.1:3720`) and backend MCP tools (`write_page`, `audit_page`, `plan_video`) call your configured provider: **Codex** (default), **Gemini**, **Claude (Anthropic)**, **OpenAI**, or local **Ollama**. Supports **Writer ≠ Auditor** cross-model adversarial audits and **surgical targeted revision**. | Browser-based editing, multi-model adversarial review, and queued batch media rendering. |

Full setup, client paths, and troubleshooting live in **[docs/MCP.md](docs/MCP.md)**.

---

## How Everything Connects

Every output echoes from **one verified truth source** instead of re-prompting from scratch:

```mermaid
flowchart LR
    A["Public Records & GIS<br/>(Allen, Dallas, PDFs, HOAs)"] --> C["Verified Brief &<br/>Site Memory"]
    B["AI Overview & SERP Captures<br/>(visibility_to_brief)"] --> C
    C --> D["Draft & Semantic-Triple Audit<br/>(Host-Native or Cross-Model)"]
    D --> E["One Locked Master Page<br/>(SQLite Revision + SHA-256)"]
    E --> F["Cited HTML + JSON-LD<br/>(Article, FAQPage, VideoObject)"]
    E --> G["Internal Link Topology<br/>(First-Anchor Verified)"]
    E --> H["15-Platform Echo Packs<br/>(GBP, LinkedIn, Reddit, X…)"]
    E --> I["Interactive Storyboard<br/>(Offline Porchlight HTML)"]
    E --> J["Cinema Video Package<br/>(16:9 · 9:16 · 1:1 MP4)"]
    F --> B
    J --> B
```

---

## A Fact Can Be Wrong Even When Every Keyword Is Right

![Illustrated test case. A 2018 subdivision plat cannot support a claim about when the roofs were installed. The audit points to the verb and the revision restores the supported claim.](docs/assets/claim-review.gif)

| What the editor sees | What it means |
| --- | --- |
| **Source** · The Enclave, `Year_Plat = 2018` | The record dates a subdivision plat. |
| **Draft** · “The roofs in The Enclave were installed in 2018.” | The place and year survived. The writer invented an installation history. |
| **Revision** · “The subdivision record dates the plat for The Enclave to 2018.” | The statement now describes the event the record actually dates. |

Universal Writer audits claims as **semantic triples**—who or what the sentence is about, the exact verb, the object, plus attribution and limits. Changing *may inspect* to *will inspect* turns a possibility into a promise; moving a date from a plat filing to a roof installation fabricates history.

The animation above comes from a [scripted regression test](writer/test/audit.test.mjs). Deterministic code verifies exact quotes, protected qualifiers, required URLs, and link destinations—a model cannot self-grade a fake pass or invent an excerpt.

---

## How Writer Builds and Multiplies a Page

### 01 · Scope the Question

Take **“How do I compare two Dallas roof repair estimates?”** A useful answer starts with the scope of the two bids—not generic fluff.

| Reader’s question | Where the answer belongs |
| --- | --- |
| Do both estimates cover the same work? | **This guide.** Match each charge to the same spot in a photo. |
| Does the bid include cleanup? | **A follow-up.** Show what to ask when a line is blank. |
| Who offers repairs in Dallas? | **A related service page.** Link there when the reader needs it. |
| Does a roof material need approval on my lot? | **A local guide.** Cite the relevant document and preserve its limits. |

The [structured brief](writer/docs/audit-brief.example.json) separates operator questions, observed search questions, and inferred follow-ups. Required questions cannot quietly disappear from an audit.

### 02 · Research Public Records & Emit Cited HTML + JSON-LD

The [local research tools](writer/README.md#local-neighborhood-guides-from-public-records) gather public GIS records for **Dallas and Allen, Texas** (subdivision boundaries, plats, zoning ordinances, floodplains, creeks, ponds, parks, trails, alleys, and HOA certificates) and fingerprint every captured document with SHA-256.

| From the records | Into the writing |
| --- | --- |
| City GIS boundaries, creeks, ponds, trails, and alleys | Distinguish what sits inside the neighborhood from nearby features. A pond justifies an inspection question; it never proves wildlife is present. |
| Ordinances, plats, and HOA certificates | Cite the exact document and PDF page (`#page=N`). One elevation drawing does not grant blanket lot approval. |
| Captured text + SHA-256 ledger (`cited_bundle`) | Render numbered external citations next to every claim plus ready-to-embed **Schema.org JSON-LD** (`Article`, `FAQPage`, and `VideoObject`). |

[See the claims the validator rejects vs. allows](writer/test/local-evidence.test.mjs).

### 03 · Write, Adversarially Challenge, and Surgically Revise

> Imagine two quotes for a stain beside the fireplace. One includes removing old metal and replacing it. The other allows for sealing a joint. Even if both quotes say “chimney repair,” the two crews are proposing different work.
> — from the [Dallas sample guide](writer/docs/dallas-zone-example.md)

The [writing playbook](writer/lib/seo-playbook.mjs) adapts editorial rules by format (`article`, `blog`, `technical`, `paa`, `gbp`, `review`, `social`, `pbn`), bans AI-tell filler phrases, and never awards bonus points for unverified numbers or quotes.

In the **Plan → Write → Audit → Revise → Re-Audit** pipeline ([simon-pipeline.mjs](writer/lib/simon-pipeline.mjs)):
- **Cross-model adversarial auditing:** Optionally configure a *different* `auditProvider` from `textProvider` (for example, Claude writes while Gemini or Codex audits claims against the source ledger).
- **Surgical targeted repair:** When a revision fixes major/critical issues but introduces a single minor nit, optional `surgicalRepair` performs one bounded surgical pass on just that finding instead of discarding the entire improved draft—while still rejecting any edit that drops required facts, protected qualifiers, or links.

![A saved Dallas roof repair photo guide in the Universal Writer editor, showing the brief, source notes, page copy and review controls.](docs/assets/universal-writer.png)

### 04 · Read Zone 1 Like a Visitor — and Guard Against Sibling Clones with Site Memory

- **Zone Analysis** ([zones.mjs](writer/lib/zones.mjs)): Measures the real opening (first 20% of visible copy, capped at 2,000 characters, finishing on a complete sentence—**518 characters** on the Dallas example—excluding menus and standalone CTAs). Opening findings carry **2× editorial weight**.
- **Site Memory** ([site-memory.mjs](writer/lib/site-memory.mjs)): Tracks every saved page for a brand—comparing Zone 1 4-gram overlap, repeated H2 templates, and unique record numbers/dates (`PD-104`, `2018-7741`, ordinance IDs) so neighborhood page #47 never reads like a cloned template of pages #1–#46.

### 05 · Connect the Whole Site (Internal Link Topology)

The [internal link planner](writer/README.md#internal-linking) reads real site HTML—including `<nav>` menus—so you see which anchor text actually reaches each destination **first**.

| [34-page example](writer/test/internal-links.test.mjs) | Original HTML | After rendering the plan |
| --- | ---: | ---: |
| Pages reachable from home | 2 | **34** |
| Pages with a path back home | 34 | **34** |
| Directed links between the two topic hubs | 0 | **2** |

### 06 · Close the Search Loop (AI Overview Visibility → Next Brief)

The [visibility tools](writer/README.md#ai-overview-visibility) separately track whether an AI Overview appeared, whether it **named** your brand, whether it **cited** your domain, and your **organic position**. Calling **`visibility_to_brief`** converts any saved capture directly into a gap-targeted brief—pre-loading observed People Also Ask follow-ups (`provenance: "observed"`) and identifying which competitor domains got cited instead of you.

### 07 · Multiply One Verified Page into 15-Platform Grounded Echo Packs

Once a master page passes review, **`prepare_echo_pack`** + **`verify_echo_draft`** ([echo-pack.mjs](writer/lib/echo-pack.mjs)) turn that single verified page into channel-native derivatives across all **15 built-in platform profiles** (`gbp`, `linkedin`, `reddit`, `quora`, `twitter`, `facebook`, `pinterest`, `wordpress`, `substack`, `medium`, `blogger`, `tumblr`, `google_sites`, `google_doc`, `pbn`):
- Enforces hard platform rules (e.g., Twitter ≤ 280 chars, GBP ≤ 1,500 chars, no links in line 1 on GBP/Quora, destination URL on Pinterest).
- **Numeric grounding guard:** Automatically flags any year, percentage, dollar figure, or number in a derivative post that did not appear in the verified master page or brief—plus banned unsupported claim patterns (`own-work`, `reviews`, `credentials`, `roof-condition`, `wildlife-presence`, `hoa-duty`, `permission`).

---

## From a Sentence to a Scene

Every saved page in Studio can produce **two rich visual outputs**, with every scene anchored to an exact verbatim quote from the pinned page revision:

| From the guide | Spoken in the script |
| --- | --- |
| On a clear day, take a wide photo of your house from the sidewalk. | “The most useful storm photo might be the one you take on a sunny day.” |

![Two illustrated views of the same bungalow and red bicycle in the Porchlight storyboard.](public/porchlight/compare.jpg)

**[Explore Porchlight](docs/porchlight/README.md)** · [Read the scene plan](docs/porchlight/scene-plan.json) · [Download the poster](docs/assets/share-card.jpg)

### 1. Universal Offline Interactive Storyboard (Any Planned Page)
Run **`export_storyboard`** (or open `/api/jobs/:id/storyboard` in Studio) to generate a **single self-contained Porchlight-style HTML file** for *any* planned page—even before generating raster images (scenes without rendered images get clean brand-colored illustrated SVG cards). Includes clickable source quotes synced to scenes, playback timeline, keyboard navigation, source-citation badges, and a before/after scene slider—zero external files or video hosting required.

### 2. Cinema-Grade Multi-Aspect Video (`16:9`, `9:16`, `1:1`)
Studio’s upgraded FFmpeg compositor ([src/render/index.mjs](src/render/index.mjs)) renders verified H.264 MP4 packages with embedded `mov_text` captions, `.srt` sidecar, thumbnail, and SHA-256 `manifest.json`:

| Capability | Details |
| --- | --- |
| **Cinema Visual Layout** | Translucent top-left brand pill with accent bar, crisp logo card, compact lower-third card (replacing full-width bars), and optional **per-scene on-screen source-citation badges** (`Source: City of Allen Plat · 2018`). `classic` layout remains available. |
| **Camera Choreography & Transitions** | Per-scene `cameraMove` (`push-in`, `pull-back`, `pan-left`, `pan-right`, `tilt-up`, `tilt-down`, `hold`) plus frame-exact `xfade` dissolves and gentle audio fade-in/out. |
| **Multi-Aspect Output** | `16:9` (1920×1080 YouTube/web), `9:16` (1080×1920 Shorts/Reels/TikTok with mobile safe zones), and `1:1` (1080×1080 square). |
| **Visual Continuity** | Opt-in `sceneContinuity: true` attaches Scene 1’s verified frame as a continuity anchor when generating Scenes 2..N. |
| **Consistent-Voice Narration** | Choose Codex realtime narration (default), **`openai-tts`** (`OPENAI_API_KEY` + `ttsVoice`), or zero-key **`windows-sapi`** for pinned single-voice continuity across every scene. |
| **Flexible Media Storage** | Keep strict `SOLA_MEDIA` Windows volume verification (default) or set `storageMode: "local"` for any verified app-owned folder on Windows, macOS, or Linux (with full symlink, free-space, and byte-ceiling checks). |

---

## Complete MCP Tool Reference

All **27 local stdio tools** are read/write scoped with zero publishing, live site-editing, secret-management, or shell-execution tools:

| Category | Tools |
| --- | --- |
| **Demo & Offline Copy Checks** | `writer_demo`, `check_copy`, `render_preview_view` |
| **Host-Native Writing & Site Memory** | `prepare_brief`, `studio_memory` |
| **Public Research, Evidence & JSON-LD** | `read_webpage`, `research_neighborhood`, `cited_bundle` |
| **Multi-Channel Echo Packs (15 Platforms)** | `prepare_echo_pack`, `verify_echo_draft` |
| **Internal Linking & AI Overview Loop** | `plan_links`, `overview_report`, `visibility_to_brief` |
| **Local Studio Library & Backend Writer** | `studio_start`, `studio_library`, `studio_readiness`, `create_brand`, `read_page`, `write_page`, `audit_page`, `save_page`, `operation_status` |
| **Storyboards & Video Production** | `save_plan`, `plan_video`, `video_status`, `export_storyboard`, `render_video` |

---

## Try the Browser Editor & CLI

With Node.js 24 or later:

```bash
git clone https://github.com/browsersender/webpage-video-studio.git
cd webpage-video-studio
npm ci
node writer/cli.mjs --zones --source-file writer/docs/dallas-zone-example.md
npm start
```

Open **[http://127.0.0.1:3720/#writer](http://127.0.0.1:3720/#writer)** to use the browser editor directly. On Windows you can also run `.\Start-Studio.ps1` and `.\Stop-Studio.ps1`.

| What you want to do | Where to look |
| --- | --- |
| Connect Antigravity, Claude, or Codex | [MCP & Multi-Client Setup Guide](docs/MCP.md) |
| Run Studio, configure providers, TTS, or local storage | [Running & Configuration Guide](docs/RUNNING.md) |
| Deep-dive on local GIS research, linking, and visibility CLI | [Writer Field Guide](writer/README.md) |
| Inspect prompts, audit rules, and HTTP API contract | [Playbook](writer/lib/seo-playbook.mjs) · [Audit Design](writer/docs/AUDIT-DESIGN.md) · [API Contract](CONTRACT.md) |
| Inspect provider, renderer, and publishing adapters | [Providers](src/providers/README.md) · [Renderer](src/render/README.md) · [Publishing](src/publish/README.md) |

---

## Safety, Privacy, and Verification

- **Local-first & loopback-only:** Studio binds exclusively to `127.0.0.1`, requires per-process CSRF tokens for mutations, and rejects cross-origin requests.
- **No secrets in JSON:** Settings store only environment variable names (e.g., `GEMINI_API_KEY`, `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`)—never raw tokens or keys.
- **No silent publishing or runaway spend:** MCP tools never publish to YouTube or edit live websites. Rendering requires explicit script approval, durable SHA-256 stage receipts, symlink rejection, and strict disk/job byte ceilings.
- **174 automated tests passing:** Run `npm test` and `npm run mcp:check` anytime—tests verify offline zones, semantic-triple auditing, adversarial cross-model review, Site Memory, Echo Packs, Cited HTML/JSON-LD, Visibility-to-Brief, multi-client installers (Antigravity, Claude, Codex), interactive storyboards, real FFmpeg 16:9 and 9:16 Cinema renders, and crash-safe package recovery without making paid API calls.
