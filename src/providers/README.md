# Webpage Video Studio providers

This subtree is a standalone provider implementation. It imports only Node built-ins and app-local files. It does not call, import, or require StoryForge, Scene Studio, or Image Studio. Reuse provenance is pinned to StoryForge revision `4c6e244f14d14005d6d375d94358b72243657702`; that source is not a runtime dependency.

## Public exports

`index.mjs` exports:

- `readiness(settings)` — read-only Codex/ChatGPT auth, capability-profile, native quota, narration-protocol, Chrome, and motion-runtime qualification. It performs no model turn or media generation.
- `planPage({job,page,brand,mode,outputDir,settings,signal})` — source-anchored planning. `job.id` and an explicit absolute persisted `outputDir` are required.
- `generateMedia({job,outputDir,settings,signal,onProgress})` — narration, still images, and AnimateDiff moving scenes with durable receipts.
- `reconcilePlan({job,outputDir,settings})` and `reconcileMedia({job,outputDir,settings})` — read-only unknown-outcome reconciliation. Both require an explicit absolute persisted path; empty state does not clear an unknown outcome.
- `qualifyMotionRuntime(settings)` — hashes and records an installed AnimateDiff runtime without rendering or downloading.

Planning state is stored at `<planOutputDir>/planning-receipt.json`, `<planOutputDir>/plan.json`, and `<planOutputDir>/attempt/last-response.txt`. Media stage receipts are stored at `<jobOutputDir>/provider-receipts/<stage>-<id>.json`; admitted assets are under `<jobOutputDir>/media`. Parent currently persists plan output as `<store-root>/plans/<job-id>` and media output as its qualified job/hash directory.

`generateMedia` returns `editPlan` with measured narration scene windows and durations. The original editable `job.plan` is never overwritten. Rendering must use `media.editPlan`/`media.scenes[*].durationSeconds` while retaining `job.plan` as the reviewed source plan.

Completed scene-stage receipts can be reused from absolute `job.priorMediaDirectories`. Reuse requires the same scene-specific fingerprint, regular non-link files, containment under the prior directory, and exact SHA-256/byte readback. Unrelated plan scenes are excluded from image, narration-chunk, and motion fingerprints; aggregate narration remains plan-wide.

## Settings

Nonsecret settings used here are:

```text
codexPath                 optional installed Codex path; Windows discovery resolves codex.cmd safely
codexHome                 optional Codex home containing ChatGPT auth.json
codexModel                default gpt-5.6-sol
codexEffort               default xhigh
codexTimeoutMs            30000..1800000
chromePath                optional installed Chrome executable
ffmpegPath                optional; PATH discovery otherwise
ffprobePath               optional; PATH discovery otherwise
reservePercent            default/minimum 10
motionRuntime.provider    exactly animatediff
motionRuntime.receiptPath absolute qualification receipt path
motionRuntime.pythonPath  absolute qualified Python executable
motionRuntime.baseModelPath absolute local base model file/directory
motionRuntime.motionAdapterPath absolute local MotionAdapter directory
```

There are no API-key, publication-token, or credential-environment-name settings in this provider. Codex auth is routed only through the selected `codexHome` and must report ChatGPT subscription login. Child processes receive an OS/path/temp/Codex-home allowlist; unrelated environment credentials are not inherited.

Planning runs with no tool capabilities. Image turns run with only the installed native `image_generation` feature enabled. Both use installed, verified `codex exec` options `--strict-config`, `--ignore-user-config`, `--ignore-rules`, read-only sandbox, empty MCP config, no inherited shell environment, and disabled reported tool features. Narration uses an ephemeral app-server thread with no dynamic tools, environments, workspace roots, or capability roots; every discovered MCP server is disabled in the thread override and every server-initiated request is rejected. Protocol support is detected from the installed app-server schema rather than a manually maintained version list.

Quota is refreshed without a model turn through `account/rateLimits/read`, cached for 15 minutes, and falls back to recent session evidence only if the native read is unavailable. Every reported relevant primary and secondary window is enforced; an absent/null secondary bucket remains explicitly unreported and does not manufacture a failure. At exactly `usedPercent >= 100 - reservePercent`, dispatch stops. System-volume free space is measured immediately before planning, image, and narration dispatch.

Brand photographic references are limited to five `referenceAssets` entries with role `visual-reference`. Their exact bytes must match the saved SHA-256 before dispatch. Hashes and roles are part of the scene fingerprint and paths are attached to native image generation. Brand logos are not treated as photographic references.

Native generated PNG originals remain in `CODEX_HOME/generated_images/<thread-id>` only while an outcome is unresolved. After admitted destination readback matches, the adapter deletes only that exact regular non-link PNG and records the disposition. It never removes other profile files or thread outputs. Unresolved retention is limited to one PNG / 32 MiB before admission and blocks another image dispatch in the same job directory.

Every provider asset is checked against `settings.maxJobBytes` (default 256 MiB) before copy/admission. Image files, narration chunks, aggregate narration, and reused prior assets use their exact byte size. Image and narration dispatch reserve bounded receipt space and stop before a new external call when the job is spent. AnimateDiff reserves exactly 10 MiB for its 16 native PNG frames before launch; the runner enforces that ceiling. FFmpeg receives the measured remaining job bytes with `-fs`, and the normal duration/probe checks reject a truncated clip.

## AnimateDiff qualification

No model or package installation is performed. The standard production Python environment must already contain `torch`, `diffusers`, `transformers`, `accelerate`, `safetensors`, and `Pillow`, plus local base-model and MotionAdapter files. There is no new npm dependency.

Run from the app root:

```powershell
node src/providers/qualify-motion.mjs --provider animatediff --receipt C:\absolute\motion-runtime.json --base-model C:\absolute\base-model --motion-adapter C:\absolute\motion-adapter --python C:\absolute\python.exe --ffmpeg C:\absolute\ffmpeg.exe --ffprobe C:\absolute\ffprobe.exe
```

Tool paths may be omitted for PATH discovery. Qualification imports the required Python packages in offline mode, inventories and hashes every model file plus Python/FFmpeg/FFprobe, writes a new receipt without overwrite, and returns normalized settings. It does not load model weights, render frames, download files, or claim a successful render.

The production moving-scene route is only app-local AnimateDiff: prompt-to-motion at the pinned native contract of 384×384, 16 frames, 8 fps, and 25 steps. Verified native frames are encoded to 1280×720 and repeated/retimed to the measured narration window with that fact recorded. There is no still-image rectangle, camera-pan, generic Blender, or external-service fallback. If packages, weights, tools, or receipt pins are absent or changed, motion readiness remains false.

Current host observation (2026-11-04 America/Chicago): Codex `0.160.1` is discovered at `C:\Users\jennb\AppData\Roaming\npm\codex.cmd`; planning, native images, and narration pass read-only readiness; native quota reports the primary window and an unreported/null secondary bucket. No qualified AnimateDiff models/runtime or `SOLA_MEDIA` volume is attached, so motion and production media generation remain unavailable and were not attempted.
