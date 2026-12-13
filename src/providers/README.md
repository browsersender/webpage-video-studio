# Provider runtime

Webpage Video Studio uses the user's native ChatGPT-signed-in Codex installation for source-anchored scripts and still-image generation. Narration uses the existing isolated realtime capture route. The provider layer does not generate video; the parent renderer assembles accepted still images, narration, captions, branding, and motion effects with FFmpeg.

The provider layer never calls StoryForge, Scene Studio, Image Studio, a paid API fallback, or a separate video service. It stores no API key. Codex child processes receive an allowlisted environment and require verified ChatGPT subscription authentication.

The isolated media processes use the native ChatGPT Codex endpoint. A text router configured for the desktop is not assumed to support image generation or realtime audio. Image generation enables its native tool host with the rest of the capability profile restricted. A Windows cleanup delay in the disposable narration profile does not invalidate a capture that already passed transcript verification.

## Exports

- `writeText(input)` runs the built-in Universal Writer through the same ChatGPT-only planning profile and quota check used for scripts. It shares the single provider slot. Source notes are used for the writing task and stay out of video jobs.

- `readiness(settings)` performs read-only checks. `capabilities.motion` is always `false`, with the unsupported reason retained in `capabilityIssues.motion`. Motion is optional and does not make overall provider readiness false; `ready` depends only on planning, images, and narration.
- `planPage(input)` creates and validates a source-anchored `still-motion` plan through native Codex.
- `generateMedia(input)` produces realtime narration and one native Codex image per scene, with durable receipts.
- `reconcilePlan(input)` and `reconcileMedia(input)` inspect retained state without dispatching.
- `motionReadiness()` is a compatibility helper that reports motion as explicitly unsupported and has no runtime dependency.

Moving-scene and mixed requests fail with `UNSUPPORTED_MEDIA_MODE` before a planning turn, narration session, image generation, receipt, or media directory is created. Native Codex image generation does not establish video-generation support. OpenAI's [API deprecations](https://developers.openai.com/api/docs/deprecations) record that Sora 2 models and the Videos API were removed on 2026-09-24; this app has no replacement video-provider route.

## Supported configuration

```text
codexPath            optional absolute installed Codex executable
codexHome            optional Codex home containing ChatGPT subscription auth
codexModel           optional primary model override
codexEffort          optional reasoning-effort override
codexTimeoutMs       optional bounded Codex turn timeout
chromePath           optional installed Chrome executable for narration capture
reservePercent       Codex included-usage reserve, minimum 10
maxJobBytes          per-job provider byte ceiling, default 256 MiB
```

No motion model, Python runtime, motion adapter, qualification receipt, or video-service credential is accepted or required.

## Receipts and recovery

Planning writes a durable intent before dispatch and retains the Codex thread identity if the outcome becomes unknown. Image and narration stages use scene-specific fingerprints and no-overwrite asset admission. An unresolved external attempt is never repeated automatically.

Completed scene-stage receipts can be reused from absolute `job.priorMediaDirectories` only when their fingerprints, containment, regular-file identity, SHA-256, and byte count still match. Aggregate narration remains plan-wide.

Historical completed motion receipts remain read-only recoverable assets when their exact files still verify. Any incomplete historical motion receipt is preserved and reported unsafe; reconciliation never converts it into a retry, local-process recovery, still image, or new provider dispatch.

Every provider asset is checked against `settings.maxJobBytes` before copy or admission. Planning needs at least 64 MiB free on the system drive; image and narration dispatch each need at least 256 MiB. These are bounded working-space checks, not evidence that generation or production delivery occurred.

## Evidence boundary

Fixture tests prove validation, receipt, recovery, and no-dispatch behavior only. A successful test or readiness probe does not establish live media generation, production output, publication, or acceptance.

For a live image example, see [Porchlight](../../docs/porchlight/README.md). The Studio image provider produced three stills through ChatGPT with one, one and two reference images respectively. The example shows the resulting pictures and the prepared script. It has no audio track.
