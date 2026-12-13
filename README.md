# Webpage Video Studio

Write an SEO page in **Universal Writer**, edit or audit it, then turn that page into a branded video. One Git checkout, one local server and one page library cover the workflow. The Writer is [part of this repository](writer/), with its original Git history. There is no second checkout, submodule, Ghost Engine or StoryForge runtime.

## Run locally

Use Node.js 24 or later. From the repository root run

```powershell
npm ci
npm start
```

Open [Webpage Video Studio](http://127.0.0.1:3720/). On Windows, `.\Start-Studio.ps1` and `.\Stop-Studio.ps1` manage the app in the background. Studio binds to loopback and requires a per-process token for changes. Other programs running as the same OS user are inside its trust boundary.

## From a topic to a video

1. In **Brands**, save a name, call to action and visual settings. Add your logo and reference photos when available.
2. In **[Writer](http://127.0.0.1:3720/#writer)**, choose a brand and enter a topic. Add a target keyword, source notes, location, customer questions or required links. **Write & make video** generates the copy, saves it and starts a script. When the Writer flags the generated draft for review, the shortcut pauses in the editor.
3. For more control, use **Write draft** or paste your copy, edit it and choose **Audit copy**. The optional editorial pipeline can plan, write, review and revise in up to five calls. **Download copy** exports the editor text. **Save page** stores a local revision. **Make video** uses the current copy, including your edits.
4. **Studio** shows the page revision, brand and source-linked scenes. Review the script before generating images, narration and the final video. **Queue** tracks work. **Delivery** provides the MP4, thumbnail, captions and manifest. Publishing and embedding each require an explicit action.

**Pages** lets you reopen saved drafts in Writer or batch-select pages for Studio. You can still import a public URL, HTML or an older Writer result. Saved Writer pages retain the original markup and brief. The video job takes a snapshot of the extracted copy and brand. Later edits leave earlier scripts and videos intact.

The browser uses the ChatGPT login in installed Codex for writing, auditing, scripts, images and narration. No Writer API key is needed in the app. Writing and planning work without media storage. Final production requires FFmpeg, FFprobe and a qualified `SOLA_MEDIA` volume. See [providers](src/providers/README.md), [rendering](src/render/README.md) and [publishing](src/publish/README.md).

![Universal Writer in Studio with an example Dallas roof repair photo log](docs/assets/universal-writer.png)

## Universal Writer tools

[Writer documentation](writer/README.md) covers semantic triples, briefs, neighborhood research, citation checks, internal linking and AI Overview visibility. Advanced CLI tools are included in the same install. For example, preview a multi-city visibility plan offline with

```powershell
npm run writer -- visibility --plan writer/docs/visibility-plan.example.json --dry-run
```

The CLI retains its own explicitly configured text providers and search options. The browser never falls back to those providers. The former Writer HTTP port 3710 is retired. API clients should use [the shared Studio routes](CONTRACT.md#universal-writer).

## Persistence and recovery

If writing stops unexpectedly, check **Interrupted writing requests** in Writer. Inspect the retained response and copy any text you want to keep. After checking the outcome, mark the attempt reviewed to allow another explicit request. This preserves the evidence locally. Changing only source notes or equivalent markup keeps the original script for the same extracted video text and brand.

The `.local/` directory holds SQLite state and small uploaded brand images with a 64 MiB intake ceiling; it is ignored by Git. Page/brand snapshots are pinned per job. The queue runs one job at a time. Unchanged requests reuse a job. Completed assets survive failures in later stages. A restarted external attempt with an uncertain outcome requires receipt reconciliation before dispatch is allowed again.

Media lives under an app-owned subfolder on a Windows volume labeled `SOLA_MEDIA`; the app records the volume serial and physical disk identity. Defaults are 2 GiB total and 256 MiB per job. Production generation refuses an unqualified root, links, insufficient space or an exceeded ceiling. Retain completed packages; remove obsolete task-owned intermediate files only after confirming they have no active consumer. There is no recurring producer or automatic deletion. Local fixture tests use bounded temporary folders and remove only their own files.

Keep credentials in environment variables and save only variable names in app settings. Do not paste tokens or passwords into saved JSON. Publication uses a pinned channel/site destination independent of the creative brand snapshot, so destination setup does not require another render. Delivery lets you adopt current brand destinations before effects occur; existing uploads retain their channel and applied or uncertain site attempts retain their target.

## Checks and boundaries

Run `npm test` at the root for the combined suite. The [integration checks](docs/WRITER-INTEGRATION.md) distinguish real ChatGPT drafting and script planning from FFmpeg tests with synthetic media. Automated tests make no paid model calls or live site changes. The [November project map](docs/PROJECT-STATUS.md) and [build record](BUILD-STATUS.json) are historical snapshots.

## ChatGPT media scope

Scripts, original images, and narration use the installed ChatGPT-signed-in Codex workflow. FFmpeg assembles these assets into a branded MP4 with pan/zoom, captions, and overlays. AnimateDiff, Python animation models, and local motion weights are not required or called. Generated moving footage is unavailable through the verified ChatGPT adapter; moving-scene/mixed generation requests are rejected before provider dispatch, without changing existing jobs or substituting another model. The renderer retains clip support for existing verified media.

[Official OpenAI deprecations](https://developers.openai.com/api/docs/deprecations) lists Sora 2 and the Videos API as removed on September 24, 2026. No unsupported replacement API or subscription entitlement is assumed.
