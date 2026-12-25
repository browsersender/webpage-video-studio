# Universal Writer in Antigravity, Claude, and Codex

Give **Antigravity Desktop/CLI**, **Claude Desktop/Code**, or **Codex Desktop** a page, a question, or a neighborhood. The **skill** explains how to approach the work. The **MCP server** lets your assistant run Writer’s deterministic checks, Site Memory, Echo Packs, cited HTML/JSON-LD, interactive storyboards, and the same local Studio library you see in the browser editor.

## Install on Windows (or macOS / Linux)

1. Open the desktop client(s) you use (**Antigravity**, **Claude Desktop / Claude Code**, and/or **Codex**) at least once.
2. Download and extract the repository (or clone it) into a permanent folder. Running inside an unextracted ZIP will fail.
3. **Windows:** Double-click **Install Universal Writer.cmd**. It auto-detects installed clients (Antigravity, Claude, and Codex) and connects all of them side-by-side without clobbering existing MCP servers.
   - To target specific client(s), run from PowerShell or a terminal:
     ```powershell
     npm run mcp:install:antigravity
     npm run mcp:install:claude
     npm run mcp:install:codex
     npm run mcp:install:all
     ```
   - Or check connection status anytime: `npm run mcp:status`
4. **Antigravity plugin / workspace discovery:** Opening this repository directly in Antigravity automatically discovers `.agents/skills/universal-writer/SKILL.md` and `.antigravity-plugin/plugin.json`.
5. Reopen your client(s), start a new chat, and run the offline Dallas demo:

```text
Antigravity: /universal-writer Show me the Dallas demo. What changes when the menu links first?
Codex:       Use $universal-writer to show me the Dallas demo. What changes when the menu links first?
Claude:      Use Universal Writer to show me the Dallas demo. What changes when the menu links first?
```

The answer should mention *Dallas roofing* in the article and *Roofing Dallas* in the menu while both versions keep the same 518-character opening. This runs offline on sample data with zero search or media usage.

## Host-Native Mode vs. Studio Backend

- **Host-Native Mode (recommended):** Your active chat model (Antigravity, Claude, or Codex) calls `prepare_brief` + `studio_memory` to get playbook rules, brief constraints, and sibling uniqueness context, drafts or audits directly in chat with zero nested LLM calls, verifies deterministically with `check_copy`, saves with `save_page`, and authors source-quoted video scripts directly with `save_plan` + `export_storyboard`.
- **Studio Backend Mode:** `write_page`, `audit_page`, and `plan_video` run through Studio’s configured backend provider. In Studio Settings you can keep **Codex** (ChatGPT subscription) or configure **Gemini**, **Claude (Anthropic)**, **OpenAI**, or local **Ollama** (using environment variables—never storing secrets in JSON), including **Writer ≠ Auditor** cross-model adversarial audits (`auditProvider`) and **surgical targeted revision** (`surgicalRepair: true`).

## What each tool does

| Tools | What happens |
| --- | --- |
| `writer_demo`, `check_copy` | Run the Dallas sample or check Markdown/HTML offline for Zone 1 opening, required facts/text/links, first anchors (including menus), and editorial signals. |
| `prepare_brief`, `studio_memory` | Host-native brief prep: returns playbook rules, platform profiles, and **Site Memory** (existing sibling openings, overused H2 templates, distinguishing marks, and overlap warnings). |
| `read_webpage`, `research_neighborhood` | Read public web copy (preserving menu anchors) or query Allen/Dallas city GIS for dated public-record dossiers and document leads. |
| `cited_bundle` | Validate structured neighborhood evidence against SHA-256 hashes and generate deep-linked numbered HTML + Schema.org JSON-LD (`Article`, `FAQPage`, `VideoObject`). |
| `prepare_echo_pack`, `verify_echo_draft` | Prepare truth-locked derivative briefs across all 15 platform profiles (`gbp`, `linkedin`, `reddit`, `quora`, `twitter`, `substack`, `wordpress`, etc.) and catch length overruns, first-line link violations, banned claims, or ungrounded numbers/years. |
| `plan_links` | Plan and verify internal links in memory (up to 100 supplied pages / 1 MiB) and compare reachability and hub bridges before and after. |
| `overview_report`, `visibility_to_brief` | Analyze saved AI Overview/SERP JSON captures and convert competitor/PAA gaps directly into an observed-question Universal Writer brief. |
| `studio_start`, `studio_library`, `studio_readiness` | Start or reuse [the local editor](http://127.0.0.1:3720/), inspect brands/pages/jobs, and check active providers, storage (`SOLA_MEDIA` or `local`), and FFmpeg readiness. |
| `read_page`, `create_brand`, `save_page` | Inspect a saved page, create a brand, or save a local page revision with optimistic locking. |
| `write_page`, `audit_page`, `operation_status` | Run Studio’s configured backend writer/auditor (supports cross-model adversarial audits and surgical repair). Collect slow operations via `operation_status`. |
| `save_plan`, `plan_video`, `video_status`, `export_storyboard`, `render_video` | Save an agent-authored script (`save_plan`) or queue Studio script planning (`plan_video`) with optional `cameraMove`, `sourceCitation`, `headline`, `style: "cinema" | "classic"`, and `aspectRatio: "16:9" | "9:16" | "1:1"`. Export a Porchlight-style offline interactive storyboard (`export_storyboard`) or queue verified FFmpeg rendering (`render_video`). |
| `render_preview_view` | Generate a self-contained interactive HTML report for a copy/zone audit or internal-link topology result. |

Rendering via `render_video` requires an explicit confirmation form in clients supporting MCP elicitation. In clients without form support, review and click render in Studio at `http://127.0.0.1:3720`. There are no MCP tools for publishing, changing live site files, managing secrets, or running shell commands.

## Setup details, media options, and fixes

- **Client config locations:**
  - **Antigravity Desktop / CLI:** `~/.gemini/config/mcp_config.json` and `~/.gemini/config/skills/universal-writer/SKILL.md`
  - **Claude Desktop:** `%APPDATA%\Claude\claude_desktop_config.json` (Windows), `~/Library/Application Support/Claude/claude_desktop_config.json` (macOS), `~/.config/Claude/claude_desktop_config.json` (Linux)
  - **Claude Code:** `~/.claude.json` and `~/.claude/skills/universal-writer/SKILL.md`
  - **Codex Desktop:** registered via `codex mcp add` and `%CODEX_HOME%\skills\universal-writer`
- **Flexible media storage & consistent-voice narration:**
  - Studio supports strict `SOLA_MEDIA` Windows volume verification (default) OR `storageMode: "local"` in Settings for any verified app-owned local folder on Windows, macOS, or Linux (retaining symlink, free-space, and byte-ceiling guards).
  - For pinned voice continuity across all scenes without Chrome WebRTC capture, configure `narrationProvider: "openai-tts"` (uses `OPENAI_API_KEY` + `ttsVoice`) or `"windows-sapi"` (zero-API-key local Windows speech). Enable `sceneContinuity: true` to anchor Scene 2..N visuals to Scene 1.
- **Disconnect before moving:** Run `node scripts/install-mcp.mjs --remove` (optionally with `--target antigravity|claude|codex|all`) in the original folder. This removes matching registrations and installer-owned skills while preserving your Studio library and media.
