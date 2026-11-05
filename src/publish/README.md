# Publication adapters

This directory is standalone. It imports only Node built-ins and app-local modules; it never calls or imports StoryForge, Scene Studio, or Image Studio.

## Settings and pinned destinations

Settings store environment-variable **names**, never credential values:

```json
{
  "publication": {
    "youtube": {
      "credentialEnvByBrand": { "brand-id": "WVS_YOUTUBE_BRAND_TOKEN" },
      "captionLanguage": "en",
      "chunkSizeBytes": 8388608
    },
    "site": {
      "credentialEnvByBrand": { "brand-id": "WVS_SITE_BRAND_CREDENTIAL" }
    }
  }
}
```

YouTube production origins are fixed in code to `https://www.googleapis.com`: metadata calls use `/youtube/v3/` and upload initiation uses `/upload/youtube/v3/`. Persisted `apiBase` or `uploadBase` settings are rejected. Tests may pass an explicit `dependencies.youtubeFixture` loopback transport to the exported functions; that dependency is never stored. Returned resumable `Location` values must remain on the pinned upload origin (and the official upload path in production). No dependency package is required.

On the first explicit publish/embed, core pins `job.destination`. The adapters prefer its `channelId`, `visibility`, `site`, and credential environment references, then fall back to the merged brand/settings values. YouTube resume identity binds every package hash, channel, visibility, brand, job, API/upload origins, and credential ENV name. Each resume rechecks the authorized channel. Package files are opened once, hashed from those handles, uploaded from the same handles, and rehashed before later assets/completion. A mismatch or changed byte is refused rather than replayed.

Supported site bindings:

- Static HTML: `site {type:"static", sourceRoot, sourceFile, expectedSourceHash}`. Intent binds canonical real paths and the source hash. Roots/files traversing symbolic links, junctions, or hard links are refused.
- Wildlife source: `site {type:"static", adapter:"wildlife", sourceRoot, pagePath, expectedSourceFingerprint:{registrySha256,generatorSha256}}`. Optional relative paths are `registryPath`, `generatorPath`, and `outputRoot`; the output root must remain within source root. The default build script is the exact transformed generator path/hash. An API-configured custom `buildScript` also requires `expectedBuildScriptHash`. Builds receive only a small operating-system environment allowlist, run without a shell, and the complete process tree is terminated on timeout/cancel. Apply upgrades an owned source copy's guide-only registry to canonical page paths, wraps the shared generator layout, rebuilds, and reads back the generated lazy player.
- WordPress canonical content: `site {type:"wordpress", contentOwner:"wordpress", baseUrl, pageId, pageUrl, expectedSourceHash, authScheme:"Bearer"|"Basic", conditionalWrite:{ownerQualified:true,contract:"wvs-companion-v1",pluginVersion:"1.0.0"}}` plus a site credential ENV reference. `baseUrl` must be an HTTPS origin exactly matching `pageUrl`'s origin before credentials are read or sent. All requests disable redirects. The authenticated GET requalifies companion contract/version, page identity, raw hash, and ETag; POST sends `If-Match`, expected hash, page/video/marker identity, and is followed by exact GET readback. The configured installed/authorized flag is configuration evidence only: route installation, auth, permission, identity and content are qualified again on each action.
- WordPress without the companion: export only. Core Pages REST has no documented atomic content compare-and-swap, so the adapter does not write through ordinary REST.
- Oxygen-owned WordPress content: export only. The adapter and companion both refuse Oxygen-owned pages and never mutate builder data.
- Squarespace page content: export only. Current public website APIs do not expose page-content editing.

## WordPress companion

[`wordpress-companion/`](./wordpress-companion/) is a small installable WordPress plugin; Webpage Video Studio never installs or activates it. Its exact route is `GET|POST /wp-json/webpage-video-studio/v1/pages/{pageId}/embed`. WordPress authentication and `edit_post` permission are required. GET returns canonical content plus ETag. POST validates the same ETag and SHA-256, page ID, YouTube ID, marker and title; constructs the embed; preserves all content outside its marker; records the original revision; performs an atomic `post_content` compare; clears caches; fires standard post-update hooks; and reads back after hooks. The marker is stable for the app page identity, so publishing a revised video replaces that page's prior managed block instead of appending another. The emitted iframe includes intrinsic dimensions and inline responsive 16:9 layout with no stylesheet dependency. Conflicts return 412. See the plugin readme for the owner installation and later live-observation boundary.

## Recovery

Every external intent and observed outcome is awaited through `onCheckpoint`. A lost final YouTube response is reconciled through the same resumable session before more bytes are sent. Caption uncertainty is reconciled by a deterministic caption-track name. Thumbnail writes have no hash readback, so an unknown result is not repeated automatically. Static/Wildlife writes use exact source hashes and readback; a failed Wildlife build leaves the source update receipted so a later build retry does not reapply it. WordPress timeout-after-write is reconciled by a read-only companion GET for the managed marker before replay; unchanged hash+ETag permits the same conditional intent, while changed content refuses it.

Core should route a held cancellation or `UNKNOWN_OUTCOME` through `reconcilePublication({job,settings,signal,onCheckpoint})` or `reconcileSite({job,settings,signal,onCheckpoint})`. Both functions are read-only with respect to YouTube/CMS/site source: they verify the saved package/destination intent and inspect only the retained session, remote records, or owner source. Core may resume the same saved intent only when the returned `receipt.reconciliation` is `{status:"resolved", resumeAllowed:true}`. Reconciliation never creates a YouTube session, transfers bytes, attaches assets, or mutates a site.
