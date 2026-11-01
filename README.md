# SEO Universal Writer (standalone)

The Universal Writer with the July 2026 SEO writing playbook, split out of Ghost Engine so it runs on its own.

Cloned on 2026-11-01 from:
`R:\Repository-v3-worktrees\browser-sender-storyforge-offline-audio-20260926\products\browser-sender\components\ghost-engine\plugins\universal-writer`

`index.mjs`, `uw-rewrite.mjs`, `lib\seo-playbook.mjs` and `lib\simon-pipeline.mjs` are unchanged copies, except that `index.mjs` now imports `core\store.mjs` and `core\llm.mjs` from this folder instead of Ghost Engine's `core\`.

## Run

Set one model key (or run Ollama locally), then:

```powershell
$env:GEMINI_API_KEY = "<your key>"     # or OPENAI_API_KEY / ANTHROPIC_API_KEY, or nothing for Ollama
node cli.mjs --type article --topic "roof repair dallas" --keywords "roof repair dallas" --words 900
node cli.mjs --type article --topic "..." --pipeline        # premium scope -> write -> audit -> revise
node server.mjs                                             # POST http://127.0.0.1:3710/api/universal-writer/generate
npm test
```

Pick a provider with `--model gemini|openai|anthropic|ollama` or `UW_MODEL`. Results are saved as JSON under `data\universal-writer\` (override with `UW_DATA_DIR`).

## Docs

- `docs\seo-writing-research.md`: full research with per-claim citations
- `docs\google-updates-seo-playbook.html`: readable version
- `docs\seo-writing-guide.html`: "How Google Wants You to Write"
- `docs\HANDOFF-SEO-WRITER-2026-07-07.md`: how the research became the writer rules
