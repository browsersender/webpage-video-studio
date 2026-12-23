# Running Webpage Video Studio

For installation through Codex on Windows, follow [Use Universal Writer from a chat](MCP.md). The steps below start the browser editor independently.

Install Node.js 24 or later. From the repository root, run

```powershell
npm ci
npm start
```

Open [Studio](http://127.0.0.1:3720/). On Windows you can use `.\Start-Studio.ps1` and `.\Stop-Studio.ps1` instead of `npm start` to manage the app in the background. Studio binds to loopback and requires a per-process token for changes. Other programs running as the same OS user are inside its trust boundary.

To explore without configuring an account, open `public/porchlight/index.html` in your browser. [Porchlight](porchlight/README.md) includes everything it needs. Run `npm run share` to package it as one offline HTML file.

## From a topic to a video

1. In **Brands**, save a name, call to action and visual settings. Add your logo and reference photos when available.
2. In **[Writer](http://127.0.0.1:3720/#writer)**, choose your brand and enter a topic. Add a keyword, source notes, location, customer questions or required links. **Write & make video** generates copy, saves it and starts a script. If Writer flags the draft for review, the shortcut pauses in the editor.
3. For more control, choose **Write draft** or paste your copy. Edit the text and run **Audit copy**. The optional editorial workflow can plan, write, review and revise in up to five calls. **Download copy** exports the editor text. **Save page** stores a local revision. **Make video** uses the current copy, including edits.
4. Review the script in **Studio**. Compare each scene’s quote with the page, check the narration and visual direction, then start media generation. Track work in **Queue**. **Delivery** provides the MP4, thumbnail, captions and manifest. Publishing and embedding each require an explicit action.

**Pages** lets you reopen saved drafts in Writer or select several pages for Studio. You can import a public URL, HTML or an older Writer result. Saved Writer pages retain the original markup and brief. A job records the extracted page text and brand as they were when you created it. Later edits leave earlier scripts and videos intact.

![Universal Writer displaying the Dallas roof repair photo log](assets/universal-writer.png)

## ChatGPT and rendering

The browser uses the ChatGPT login in installed Codex for writing, auditing, planning, illustrations and narration. The browser requires no separate Writer API key. See [provider setup and limits](../src/providers/README.md). The app and library run locally. AI requests send their inputs to ChatGPT.

Writing and planning work without a media drive. For production, check **Settings** for the installed Codex connection, Chrome for narration, FFmpeg, FFprobe and a qualified Windows volume labeled `SOLA_MEDIA`. The [renderer](../src/render/README.md) combines the stills, camera moves, overlays, narration and captions. The generation workflow supports illustrated scenes. Requests for generated moving footage or mixed generation stop before provider dispatch. Existing verified clips remain usable by the renderer. No AnimateDiff or local motion weights are needed.

## Universal Writer tools

[Writer documentation](../writer/README.md) covers semantic triples, briefs, neighborhood research, citations, internal linking and AI Overview visibility. The same install includes the advanced CLI. Preview the multi-city visibility plan offline from the repository root with

```powershell
npm run writer -- visibility --plan writer/docs/visibility-plan.example.json --dry-run
```

The CLI retains its explicitly configured text providers and search options. The browser uses only the Studio provider. The former Writer HTTP port 3710 is retired. API clients can use [the shared Studio routes](../CONTRACT.md#universal-writer).

## Storage and recovery

If writing stops unexpectedly, check **Interrupted writing requests** in Writer. Inspect the retained response and copy any text you want to keep. After checking the outcome, mark the attempt reviewed to allow another explicit request. This preserves the evidence locally.

- Git ignores `.local/`, which holds SQLite state and small uploaded brand images with a 64 MiB intake ceiling.
- The queue runs one job at a time. For the same brand and extracted text, changing only notes or equivalent markup keeps the original script. Completed assets survive failures in later stages. If an external attempt has an uncertain outcome, reconcile its receipt before dispatching again.
- Studio records the media volume serial and physical disk identity. Production media lives in an app-owned subfolder. Defaults are 2 GiB total and 256 MiB per job. Generation refuses an unqualified root, links, insufficient space or an exceeded ceiling.
- Keep completed packages. Remove obsolete intermediates only after checking that nothing still uses them. There is no recurring producer or automatic deletion. Local fixture tests use bounded temporary folders and remove only their own files.

## Delivery

Keep credentials in environment variables and save only variable names in app settings. Never put tokens or passwords in saved JSON. The [publishing adapters](../src/publish/README.md) save the channel and site destination separately from creative settings. You can adopt the current brand destinations from **Delivery** before publishing, without rendering again. Existing uploads retain their channel. Applied or uncertain site attempts retain their target.

## Checks

Run `npm test` at the repository root. The [integration record](WRITER-INTEGRATION.md) separates live checks, local fixtures and unverified steps. Automated tests make no paid model calls or live site changes. The [November project map](PROJECT-STATUS.md) and [build record](../BUILD-STATUS.json) are historical snapshots.

[Back to Webpage Video Studio](../README.md)
