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
| Production media and publication | No qualified `SOLA_MEDIA` was attached. Production narration, a live end-to-end render and publication were outside this integration check. | UNKNOWN |

## Porchlight demonstration

The [Porchlight example](porchlight/README.md) is an illustrated guide with a prepared script. The original Dallas draft and the Porchlight story are separate examples.

| Check | Observed result | Evidence |
| --- | --- | --- |
| Live illustrations | Studio’s ChatGPT image provider returned three 1672 × 941 PNGs with completed receipts and no paid API fallback. We supplied one reference for the sunny scene, one for the rainy scene and two for the desk scene. The preview uses 1280 × 720 JPEG copies. | OBSERVED NOW |
| Plan integrity | [The test](../test/showcase.test.mjs) runs the Writer import and planner validation against the example. Changing one word in the supporting text invalidated the corresponding quote. | OBSERVED NOW |
| Editor | In isolated Studio state with the prepared plan, Chromium saved and reloaded all 1,067, 1,189 and 1,317 characters of the three visual prompts. The server accepted 3,000 characters and rejected 3,001 without replacing the saved prompt. | OBSERVED NOW |
| Playback | The exported HTML played for 16 seconds with the network disabled. Sentence selection, arrow keys, pause, resume, replay and the comparison slider worked. The Studio link and preview fit eight widths from 320 through 1,440 pixels. | OBSERVED NOW |
| Combined checks | After the presentation and editor changes, `npm test` passed 141 of 141 checks with no skips. | OBSERVED NOW |
| Scope | This demonstration is silent. The earlier FFmpeg check used synthetic inputs. | REUSED EVIDENCE |
