# Project status

See the [Universal Writer integration](WRITER-INTEGRATION.md) for the combined application and its verification. The November export below documents the original Studio build.

Derived from the owner roadmap tracker. This dated repository copy is a status export, not a second allocator.

## Supported workflow

**ChatGPT scripts, images, and narration → FFmpeg assembly → branded MP4, captions, thumbnail and manifest.** AnimateDiff and local animation models are removed. Generated moving footage through ChatGPT remains unqualified; new moving/mixed jobs are refused before generation. Existing job records remain readable.

![ChatGPT media workflow portrait captured during the correction](assets/webpage-video-studio-map.png)

Portrait snapshot: November 4, 2026 at 11:33 p.m. America/Chicago, before final checks and GitHub publication. The workflow remains applicable; its pending-check label is historical. The corrected app subsequently passed **57/57 checks**; see the build record for current evidence.

## Full assigned inventory

| Workstream | Original phase | Implementation / observation |
| --- | --- | --- |
| WV01 · App foundation | WV01-P1 · Import page content and record its revision | complete for the implemented local contract |
| WV01 · App foundation | WV01-P2 · Wire local state, page list and job ledger | complete for the implemented local contract |
| WV02 · App foundation | WV02-P1 · Manage brand profiles and reference assets | complete for the implemented local contract |
| WV02 · App foundation | WV02-P2 · Qualify channel and site destinations | complete for the implemented local contract |
| WV03 · Content and media | WV03-P1 · Adapt page facts into a screen plan | complete for the implemented local contract |
| WV03 · Content and media | WV03-P2 · Wire review and targeted revisions | complete for the implemented local contract |
| WV04 · Content and media | WV04-P1 · Extract image generation and scene references | complete for the implemented local contract |
| WV04 · Content and media | WV04-P2 · Extract narration and measured timing | complete for the implemented local contract |
| WV04 · Content and media | WV04-P3 · Connect the actual-motion branch | ChatGPT-only guard implemented; actual moving footage unavailable |
| WV05 · Content and media | WV05-P1 · Assemble still, moving and mixed videos | complete for the implemented local contract |
| WV05 · Content and media | WV05-P2 · Deliver captions, thumbnail and package | complete for the implemented local contract |
| WV06 · Operations | WV06-P1 · Wire batch queue and stage recovery | complete for the implemented local contract |
| WV06 · Operations | WV06-P2 · Enforce resource and retention policy | complete for the implemented local contract |
| WV07 · Publication | WV07-P1 · Export and publish to the brand's YouTube channel | complete for the implemented local contract |
| WV07 · Publication | WV07-P2 · Integrate static HTML, WordPress/Oxygen and Squarespace | Static, Wildlife and WordPress companion adapters complete; Squarespace and Oxygen direct editing remain unqualified |
| WV07 · Publication | WV07-P3 · Verify the requested end-to-end experience | Local HTTP/queue/render/download integration complete |

All seven workstreams and sixteen original phases are retained. Generated moving footage, direct Oxygen/Squarespace editing and representative live production are open.

## Evidence and boundaries

- [Build record](../BUILD-STATUS.json) records focused checks, runtime observations and remaining actions.
- [Source/check manifest](../validation/source-manifest.json) pins the checked source files.
- [Check output](../validation/test-results.txt) records test evidence; fixtures are not production media.
- Real generated media and live YouTube/CMS playback remain unobserved. Storage and system free-space limits remain.
- [Official OpenAI deprecations](https://developers.openai.com/api/docs/deprecations) records retirement of Sora 2 and the Videos API. No replacement API or account entitlement is invented.

Owner tracker: `C:\Users\jennb\Documents\Codex\2026-11-01\i-x20\outputs\webpage-video-map\roadmap-status.json`.

Snapshot: 2026-11-05T05:29:20.100262+00:00.
