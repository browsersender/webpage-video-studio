# Standalone renderer

`index.mjs` implements the `CONTRACT.md` renderer seam. It calls only the local
FFmpeg and ffprobe executables named by `settings.ffmpegPath` and
`settings.ffprobePath` (or their PATH defaults). It has no provider, credential,
StoryForge, Scene Studio, Image Studio, account, network, or publishing path.

`renderPackage` accepts immutable job/media snapshots, verifies every source
hash, and uses measured `media.scenes[].durationSeconds` as the final edit
timeline while preserving authored plan durations in the manifest. It
normalizes stills and real clips to one 1920x1080/24 fps clock, applies
pan/zoom only to still scenes, adds supplied logo and deterministic text-file
overlays, burns the measured captions for visible playback, embeds the same
captions as a selectable `mov_text` stream, and writes a sidecar SRT. The final
MP4 is fully decoded and probed before the write-once package directory is
atomically installed. Existing destinations are refused.

`recoverPackage` covers only the crash window after that atomic install and
before the parent stores the returned package. It writes nothing: an absent
target returns `null`; a present target is accepted only after job, brand,
page/source, and plan identity checks, artifact hash/size readback, exact stream
and picture-clock probes, full decode, caption-stream parity, and thumbnail
readback. Partial or mismatched directories are preserved and refused.

The delivered directory contains only `video.mp4`, `thumbnail.jpg`,
`captions.srt`, and `manifest.json`; temporary segments and readback files are
removed. Pure SRT, timing, probing, and bounded-assembly ideas were adapted from
the pinned StoryForge revision `4c6e244f14d14005d6d375d94358b72243657702`,
with all runtime code vendored and rewritten here as Node 24 ES modules.

Focused verification: `node --test test/render*.test.mjs`.
