# Universal Writer in Webpage Video Studio

Verified on FIRSTPLACEBRIAN on December 12, 2026 with Node 24.14.0, Studio 0.2.0, branch `main`. The browser checks used isolated SQLite state and an example brand. The [screenshot](assets/universal-writer.png) shows the saved copy from the live ChatGPT check.

## Integration

| Input | Scope and resolution | Evidence |
| --- | --- | --- |
| Webpage Video Studio `baea7ac` | Retained the local server, brands, SQLite library, video queue, rendering and delivery. | OBSERVED NOW |
| Universal Writer `7490569` | Imported all nine commits under `writer/` with merge commit `bbb8a76`. The imported subtree and original tree both resolved to `e7cd5c64bb7537b9e752f669d447ca260c6b6b6e`. | OBSERVED NOW |
| Two servers and model configurations | One Studio server handles the [Writer routes](../CONTRACT.md#universal-writer). The browser shares Studio's ChatGPT adapter and usage reserve. The CLI retains its existing provider options. | OBSERVED NOW |
| Different representations of a page | Preserve editable markup and the brief in the page revision. Only the extracted source and brand go into a job. Reuse the job when only notes or equivalent markup change. | OBSERVED NOW |
| Earlier build records | The [prior project export](PROJECT-STATUS.md) documents the original Studio workstreams. | REUSED EVIDENCE |

## Acceptance checks

| Behavior | Result and proof | Evidence |
| --- | --- | --- |
| Draft through script | In Chromium, **Write & make video** sent the Dallas photo-log topic to ChatGPT. Writer returned 178 words. One page and one job were saved. All three scenes quoted the pinned page, with the correct brand and source hash. The run stopped for review. | OBSERVED NOW |
| Audit without editing | **Audit copy** returned `MINOR_FIXES`, three findings and zero validation warnings. The returned text matched the saved draft. | OBSERVED NOW |
| Editor and recovery | Browser checks with controlled responses verified edits, download text, reload, opening a saved page, starting a script, reviewing an interrupted response and closing it without resubmission. No horizontal document overflow at 320, 390, 768, 1024, 1152, 1280 or 1440 pixels. | OBSERVED NOW |
| Automated suite | `npm test` passed 137 of 137 checks with zero skips. [Writer checks](../test/writer.test.mjs) cover input validation, stale and concurrent saves, brand isolation, duplicate planning, review and interrupted calls. | OBSERVED NOW |
| Video packaging | The [integration test](../test/integration.test.mjs) used synthetic text, still image and audio with real FFmpeg, then checked the MP4 range response, thumbnail and caption downloads. | OBSERVED NOW |
| Visibility CLI | The [example plan](../writer/docs/visibility-plan.example.json) expanded to 60 searches in dry-run mode. No live searches ran. | OBSERVED NOW |
| Production media and publication | No qualified `SOLA_MEDIA` was attached. Live image and narration generation, production render and publication were outside this integration check. | UNKNOWN |
