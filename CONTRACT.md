# Standalone Webpage Video Studio integration contract

User assigned the entire seven-workstream build. This app MUST NOT call StoryForge, Scene Studio, Image Studio or require their installation. Source code can be adapted and vendored here with provenance. Direct installed Codex/ChatGPT, Chrome and FFmpeg are independent tools. Generated assets must use ChatGPT; AnimateDiff and other motion-model fallbacks are removed. No paid fallback. Do not alter other projects, accounts or sites. Jenn separately authorized publishing this app to GitHub on November 4, 2026; live website/YouTube publication is a separate action. No subworkers. All workers share this directory; own only assigned paths, preserve others' edits. Parent owns integration and server/core. Node24 ES modules, built-in SQLite; no compilation needed. Add dependencies only when actually necessary; tell parent first. Tests use node:test. Root is C:/Users/jennb/Documents/Codex/2026-11-01/i-x20/outputs/webpage-video-studio.

## Records
Brand: {id, revision, name, website, colors:{primary,accent}, logoPath?, referenceAssets?:[{path,sha256,role}], cta, visualStyle, channelId?, visibility?:private|unlisted|public, site?:{type:static|wordpress|squarespace, ...}, durationSeconds:60}.
Page: {id, brandId, revision, url, title, content, sourceType:url|html|writer, sourceHash}.
Plan: {title, narration, scenes:[{id, narration, visualPrompt, sourceQuote, mode:still-motion, durationSeconds}], mode:still-motion}. Legacy moving-scene/mixed records remain readable; new planning/generation rejects them explicitly. No silent conversion.
Job: {id,pageId,brandId,page,brand,plan,mode,status,stage,error?,attempts,createdAt,updatedAt,artifacts?,package?,publication?}. Immutable page/brand snapshots; no shared mutable generation inputs.
Media: {scenes:[{id,kind:image|video,path,durationSeconds,sha256}], narration:{path,durationSeconds,cues:[{start,end,text}],...}, receipts:[]}.
Package: {directory,videoPath,thumbnailPath,captionsPath,manifestPath,durationSeconds,...}.
Settings stored locally contain no secrets: credential environment variable names only. settings.mediaRoot requires a verified SOLA_MEDIA volume for production. Tests use explicitly declared bounded disposable fixtures, not production evidence. Defaults maxMediaBytes=2GiB, maxJobBytes=256MiB, concurrency=1, reservePercent=10; no recurring producer. Environment-owned secrets never appear in API responses/logs.

## Provider exports (src/providers/index.mjs)
async readiness(settings) -> {ready:boolean,capabilities:{planning,images,narration,motion:false},issues:string[]}; ready considers the supported planning/images/narration route only. Optional unsupported footage never blocks supported media. Do not generate on readiness.
async planPage({job,page,brand,mode,outputDir,settings,signal}) -> Plan. Real source-anchored Codex planning, structured validation.
async generateMedia({job,outputDir,settings,signal,onProgress}) -> Media. Durable stage receipts reused on restart; errors with code UNKNOWN_OUTCOME must not repeat automatically. Generate only missing assets, verify identities, no external StoryForge service.

## Renderer exports (src/render/index.mjs)
async renderPackage({job,media,outputDir,settings,signal,onProgress}) -> Package. Use real ffmpeg. outputDir is task-owned unique path. Brand overlay/text, captions, thumbnail, duration/probe/decode checks; still/moving/mixed. No provider calls or publishing.
async recoverPackage({job,outputDir,settings,signal}) -> Package|null; read-only identity and decode recovery.
async rendererReadiness(settings) -> {ready,issues}.

## Publishing exports (src/publish/index.mjs)
async publicationReadiness({brand,settings}) -> object (no effects).
async publishYouTube({job,package:pkg,settings,signal,onCheckpoint}) -> receipt. job.publication is previous checkpoint; persist every external intent/known outcome through awaited onCheckpoint(receipt). Require explicit channel/visibility; per-brand token env names. Resume and reconcile, no blind duplicate.
async publishSite({job,publication,settings,signal,onCheckpoint}) -> receipt. Export supported independently; actual apply only on explicit user action. Preserve expected source fingerprint, readback. No invented CMS APIs.
async reconcilePublication({job,settings,signal,onCheckpoint}) / reconcileSite({job,publication,settings,signal,onCheckpoint}) -> receipt with reconciliation.resumeAllowed; no external writes.
function buildEmbed({job,publication}) -> {html, ...}. Implement independent adapters and fixtures. Wildlife adapter must work with owned source copy; no writes to live site source during build.

## HTTP API (parent owned src/server.mjs)
GET /api/health returns product/version/process identity without a provider probe. All JSON requests/responses; errors {error,code}. GET /api/state -> {brands,pages,jobs,settings,readiness}. POST /api/brands -> brand; PUT /api/brands/:id -> versioned brand. POST /api/pages {brandId,type:url|html|writer,url?,html?,writer?,title?} -> page. POST /api/jobs {pageIds:[...],mode} -> {jobs}. POST /api/jobs/:id/plan -> queued planning; PUT /api/jobs/:id/plan {plan} -> job; POST /api/jobs/:id/run -> queued media+render; POST /api/jobs/:id/publish -> queued YouTube; POST /api/jobs/:id/embed {apply:boolean} -> export or queued site apply; POST /api/jobs/:id/cancel -> cancel. POST /api/jobs/:id/reconcile inspects saved attempts without dispatch. POST /api/jobs/:id/destination adopts current brand destinations only when safe; existing uploads and applied/uncertain site attempts retain their identity. GET /api/jobs/:id -> job; GET /api/jobs/:id/files/:kind with kind video|thumbnail|captions|captions.vtt|manifest -> stream/download; GET /api/jobs/:id/embed -> exported snippet. PUT /api/settings -> merge known settings. Browser CSRF token GET /api/state csrfToken, every mutation X-Studio-Token, origin loopback only. Bounded upload POST /api/assets?name=... (raw bytes, header content-type), returns {path,sha256}; logos/reference images only, parent-owned.
UI polls only while open; no generator at startup. Show provider errors, actual file availability, independent publication stages. No fake demo success. Browser screens Brands, Writer, Pages, Studio, Queue, Delivery, Settings. Brand/page/source changes must not auto regenerate/publish.

## Universal Writer

The local Studio server owns the POST routes under `/api/universal-writer/`. They use the same origin, loopback and `X-Studio-Token` checks as the rest of Studio. Retrieve the current token and brand revisions from `GET /api/state`. Success returns `{success:true,data}`. HTTP errors use the Studio error envelope.

| Action | Behavior |
| --- | --- |
| `zones` | Analyze `content` locally with optional `url` and `config.brief`. Returns `{zones}`. No brand, title, provider call or saved page. |
| `generate` | Draft from the saved brand, topic and brief. Returns Writer content, validation and optional editorial results. |
| `audit` | Check the submitted copy without changing it. Returns an audit and validation. |
| `save` | Save the supplied copy and brief as a local page revision. Returns `{page,validation,zones}`. No model call. |
| `video` | Save the supplied copy, pin it to the brand and queue planning for a fresh draft job. Returns `{page,validation,job,queued,zones}`. A matching job is reused without automatic retries. |

All five routes return `zones` for the current copy. The object includes normalized `text`, `zone1`, `body`, `target`, `links` and `sections`. The audit adds `opening`, `relationships`, `reviewOrder`, `weightedFindings` and `unmapped`. Counts use Unicode code points. Offsets are UTF-16 indices for `String.slice(start,end)`. New page snapshots carry only `zoneMap: {end,sections}` alongside the existing extracted page fields. The derived map does not change video identity. Older snapshots can omit it.

For actions other than `zones`, include `brandId`, `brandRevision` and `topic`. All actions except generation require `content` (up to 60,000 characters). Use the following optional fields.

- `type` accepts `article`, `blog`, `technical` or `paa`.
- `url` records an HTTP(S) destination without fetching it.
- `config` accepts `keywords`, `city`, `wordCount`, `sourceContent`, `pipeline` (boolean) and the [structured brief](writer/README.md#audit-brief).
- When editing a saved page, send both `pageId` and `revision`. The server rejects stale and cross-brand saves. A page needs at least 20 usable characters for Studio intake.

Writer uses the in-process module with an explicit ChatGPT text adapter. Browser requests cannot select a CLI provider. The original copy and brief stay in `page.writer` in the local library. Jobs omit this editor record and pass extracted text to planning. `video` never starts media generation or publication. The one-click browser flow calls `generate` first if the editor is empty, then passes the resulting copy to `video` unless the draft needs review.

Interrupted text requests appear in `writerAttempts` in the idle Studio state. POST `/api/universal-writer/reconcile` with an attempt's `{key}` to inspect the retained response. After reviewing the outcome, send `{key,acknowledge:true}` to close it and preserve the record locally. Neither request calls a provider or starts a job.
