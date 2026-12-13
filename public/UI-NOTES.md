# Webpage Video Studio UI

This owned slice is a dependency-free browser interface for the API in `../CONTRACT.md`.

## Independence and provenance

- `app.js` imports the app-local `ui-core.js` and `writer.js`.
- It makes same-origin calls only to the contract routes under `/api` and `/assets`.
- No StoryForge, Scene Studio, or Image Studio runtime or installation is called.
- The source-pinned review, explicit uncertain-outcome, stage, and receipt concepts were adapted from the pinned `storyforge-reuse-4c6e244` source. No fiction/book contracts or imports were copied.

## Journey and states

1. Brands stores visual identity and current delivery destinations. Logo upload accepts bounded PNG/JPEG bytes through `/api/assets` and occurs only on Save.
2. Writer drafts, edits and audits SEO pages. Save stores the page and brief. Make video saves the current copy and requests a source-linked plan or opens the matching job.
3. Pages reopens saved drafts and imports URLs, HTML or earlier Writer results. Import never starts planning or media.
4. Studio plans, reviews and saves exact source-supported scenes. Media generation requires a separate action.
5. Queue polls only while the page is open and a job is active. Failed or cancelled known work can resume. `UNKNOWN_OUTCOME` requires receipt reconciliation.
6. Delivery previews and downloads an actual package. YouTube and site application each require an inline confirmation.
7. Settings shows reported readiness and saves bounded storage and tool configuration. Readiness never starts work.

Every screen includes empty, loading/active, error, and success-ready behavior where applicable. Errors are persistent inline or page alerts; success is announced in a polite live region. Mobile navigation stays fixed and visible. Filter result counts are announced and selected filters expose `aria-pressed`.

## Current API assumptions

- Brand delivery fields: `channelId`, `visibility`, `youtubeCredentialEnv`, `siteCredentialEnv`, and one strict site adapter object. Static uses `{type:"static",sourceRoot,sourceFile,expectedSourceHash}`; Wildlife uses `{type:"static",adapter:"wildlife",sourceRoot,pagePath,expectedSourceFingerprint:{registrySha256,generatorSha256}}`; WordPress uses `{type:"wordpress",contentOwner,authScheme,baseUrl,pageId,pageUrl,expectedSourceHash}`; Squarespace export uses `{type:"squarespace",baseUrl,pageUrl}`. The nested object can include `credentialEnv`. Only environment-variable names are stored.
- Settings used by the current core: `mediaRoot`, `maxMediaBytes`, `maxJobBytes`, `concurrency`, `reservePercent`, `retentionDays`, `ffmpegPath`, `ffprobePath`, `codexPath`, `codexHome`, `chromePath`, `codexModel`, `codexEffort`, `codexTimeoutMs`, and `allowedNarrationCodexVersions`.
- The readiness object is rendered defensively from `providers`, `renderer`, and `storage`. Unknown capabilities remain “Not reported.”
- An uncertain job stays non-editable and non-runnable. Its explicit **Check saved attempt** action calls `/api/jobs/:id/reconcile`; the UI trusts only the returned server state and requires a separate Resume action when reconciliation returns `paused`.

## Responsive and visual rules

The palette reuses the project map’s cream `#F8F1E5`, ink `#17313B`, teal `#0F766E`, and amber `#D97706`. The desktop sidebar becomes a persistent seven-item mobile bar at 820 px and below. Forms collapse to one column, reduced-motion and increased-contrast preferences are respected, and the UI uses local assets.

ChatGPT scope correction (2026-11-04 America/Chicago): new jobs use ChatGPT images with pan and zoom. Scripts, images, and narration use the ChatGPT login through Codex; FFmpeg assembles the final video. Local animation configuration and moving/mixed creation choices are removed. Existing footage jobs stay readable and unsupported generation is rejected without automatic conversion.
