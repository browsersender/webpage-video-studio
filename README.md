# Webpage Video Studio

An independent local app for turning webpage content into branded videos. StoryForge source informed selected implementations; **this app never calls StoryForge and does not require its installation**. It has its own interface, database, queue, media adapters and publishing code.

## Run

Use Node.js 24 or later. From this folder run `npm start`, then open http://127.0.0.1:3720. On Windows, `Start-Studio.ps1` starts the app in the background; `Stop-Studio.ps1` stops only its recorded process. The app binds to loopback, rejects other hosts/origins, and requires a per-process token on changes. It is not a public server. The local operating-system account is its trust boundary: CSRF protection is not separate authentication against other local programs.

1. Add a brand and upload its real PNG/JPEG logo and optional reference photos. Set colors, visual style, call to action and duration.
2. Import public webpage URLs, HTML content or the SEO Writer's `{success,data:{content}}` result.
3. Select pages and create still-motion, moving-scene or mixed jobs. Create and review scripts and source-anchored scene plans.
4. Configure independent media tools and a qualified media folder. Generate selected jobs, inspect the package, and download video, thumbnail, captions and manifest.
5. Configure the brand's destinations. Publishing and applying an embed are separate explicit actions. Source edits never silently replace a published video.

Provider configuration is in [src/providers/README.md](src/providers/README.md); publishing and the included WordPress companion are in [src/publish/README.md](src/publish/README.md). Readiness errors are surfaced in the app. The package does not supply model weights, credentials, quota or a media drive.

## Persistence and recovery

The `.local/` directory holds SQLite state and small uploaded brand images with a 64 MiB intake ceiling; it is ignored by Git. Page/brand snapshots are pinned per job. The queue runs one job at a time. Unchanged requests reuse a job. Completed assets survive failures in later stages. A restarted external attempt with an uncertain outcome requires receipt reconciliation before dispatch is allowed again.

Media lives under an app-owned subfolder on a Windows volume labeled `SOLA_MEDIA`; the app records the volume serial and physical disk identity. Defaults are 2 GiB total and 256 MiB per job. Production generation refuses an unqualified root, links, insufficient space or an exceeded ceiling. Retain completed packages; remove obsolete task-owned intermediate files only after confirming they have no active consumer. There is no recurring producer or automatic deletion. Local fixture tests use bounded temporary folders and remove only their own files.

Keep credentials in environment variables and save only variable names in app settings. Do not paste tokens or passwords into saved JSON. Publication uses a pinned channel/site destination independent of the creative brand snapshot, so destination setup does not require another render. Delivery lets you adopt current brand destinations before effects occur; existing uploads retain their channel and applied or uncertain site attempts retain their target.

## Checks and boundaries

Run `npm test`. Tests identify synthetic media and fixture HTTP responses as test evidence, not real provider or account acceptance. Local build evidence and remaining observations are recorded in `BUILD-STATUS.json` and the linked project map. Live YouTube/CMS changes are not performed by the tests.

The renderer and complete HTTP/queue/package/download path have run with explicitly synthetic fixtures; this is not evidence of real provider media or live publishing.

The complete assigned map is at [the project blueprint](../webpage-video-map/BLUEPRINT.md). Its original workstream and phase IDs remain authoritative; implementation, integration and real-provider/live-site observations are separate.

Current local build: 57 checks passed, including real FFmpeg on synthetic fixtures. Installed planning/image/narration capabilities were observed; image/narration dispatch is currently held because C: is below the 256 MiB working-space floor. No qualified SOLA_MEDIA or AnimateDiff runtime is configured. Live generated media and publishing remain unobserved. Squarespace/Oxygen direct editing remains unqualified; embed export is available.
