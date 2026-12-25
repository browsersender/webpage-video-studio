/**
 * Standalone Webpage Video Studio package renderer.
 *
 * Pure timing, SRT, probe, and bounded-assembly ideas are adapted from the
 * pinned StoryForge 4c6e244 source. This module is app-local: it imports no
 * StoryForge, Scene Studio, Image Studio, service client, or provider code.
 *
 * Supports Cinema (modern translucent pills, intent-driven camera choreography,
 * smooth crossfades, optional per-scene source citation badges) and Classic
 * overlays across 16:9 (1920x1080), 9:16 (1080x1920), and 1:1 (1080x1080).
 */
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { captionCuesToSrt, normalizeOverlayText, parseSrt, validateCaptionCues } from './captions.mjs';
import { directoryBytes, probeJson, regularFile, runProcess, sha256File, streamDuration } from './ffmpeg.mjs';

const FPS = 24;
const H264_PRESET = 'superfast';
const MAX_DURATION_SECONDS = 7200;
const MODES = new Set(['still-motion', 'moving-scene', 'mixed']);
const STYLES = new Set(['cinema', 'classic']);
const CANVASES = {
  '16:9': { aspectRatio: '16:9', width: 1920, height: 1080 },
  '9:16': { aspectRatio: '9:16', width: 1080, height: 1920 },
  '1:1': { aspectRatio: '1:1', width: 1080, height: 1080 },
};
const DEFAULT_MOVES = ['pan-right', 'push-in', 'pan-left', 'pull-back', 'tilt-up'];
const HEX_COLOR = /^#[0-9a-f]{6}$/iu;
const SHA256 = /^[0-9a-f]{64}$/u;

const jsonHash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const requiredText = (value, label, maximum = 1000) => {
  if (typeof value !== 'string' || !value.trim() || value.length > maximum) throw new Error(`${label} is required (maximum ${maximum} characters).`);
  return value.trim();
};
const finiteDuration = (value, label) => {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0 || number > 600) throw new Error(`${label} must be between 0 and 600 seconds.`);
  return number;
};

function resolveCanvas(job, settings = {}) {
  const ratio = String(job?.plan?.aspectRatio || settings?.aspectRatio || '16:9').trim();
  const canvas = CANVASES[ratio];
  if (!canvas) throw new Error(`Unsupported aspectRatio: ${ratio}. Use 16:9, 9:16, or 1:1.`);
  return canvas;
}

function resolveStyle(job, settings = {}) {
  const style = String(job?.plan?.style || settings?.renderStyle || 'cinema').trim().toLowerCase();
  if (!STYLES.has(style)) throw new Error(`Unsupported render style: ${style}. Use cinema or classic.`);
  return style;
}

function rendererTools(settings = {}) {
  return { ffmpeg: settings.ffmpegPath || 'ffmpeg', ffprobe: settings.ffprobePath || 'ffprobe' };
}

export async function rendererReadiness(settings = {}) {
  const tools = rendererTools(settings);
  const issues = [];
  const checks = [];
  for (const [executable, flag] of [[tools.ffmpeg, '-version'], [tools.ffprobe, '-version'], [tools.ffmpeg, '-filters'], [tools.ffmpeg, '-encoders']]) {
    try { checks.push({status:'fulfilled', value:await runProcess(executable, ['-hide_banner', flag], {timeoutMs:15_000})}); }
    catch(reason) { checks.push({status:'rejected',reason}); }
  }
  if (checks[0].status === 'rejected') issues.push(`FFmpeg is unavailable: ${checks[0].reason.message}`);
  if (checks[1].status === 'rejected') issues.push(`ffprobe is unavailable: ${checks[1].reason.message}`);
  if (checks[2].status === 'fulfilled') {
    for (const filter of ['drawtext', 'overlay', 'subtitles']) if (!new RegExp(`\\b${filter}\\b`, 'u').test(checks[2].value.stdout)) issues.push(`FFmpeg lacks the required ${filter} filter.`);
  } else issues.push(`FFmpeg filters could not be inspected: ${checks[2].reason.message}`);
  if (checks[3].status === 'fulfilled') {
    for (const encoder of ['libx264', 'aac', 'mov_text']) if (!new RegExp(`\\b${encoder}\\b`, 'u').test(checks[3].value.stdout)) issues.push(`FFmpeg lacks the required ${encoder} encoder.`);
  } else issues.push(`FFmpeg encoders could not be inspected: ${checks[3].reason.message}`);
  return { ready: issues.length === 0, issues, tools };
}

function planSceneFrames(scenes) {
  let seconds = 0;
  let previousFrame = 0;
  return scenes.map((scene, index) => {
    const startSeconds = seconds;
    const durationSeconds = finiteDuration(scene.durationSeconds, `Scene ${index + 1} duration`);
    seconds += durationSeconds;
    const endFrame = Math.round(seconds * FPS);
    const frames = endFrame - previousFrame;
    previousFrame = endFrame;
    if (frames <= 0) throw new Error(`Scene ${index + 1} is shorter than one ${FPS} fps frame.`);
    return { ...scene, startSeconds, endSeconds: endFrame / FPS, durationSeconds, frames };
  });
}

function validateContract(job, media) {
  if (!job || !media || typeof job !== 'object' || typeof media !== 'object') throw new Error('Job and media records are required.');
  requiredText(job.id, 'Job id', 200);
  requiredText(job.page?.id, 'Page id', 200);
  requiredText(job.brand?.id, 'Brand id', 200);
  requiredText(job.page?.title, 'Page title', 1000);
  requiredText(job.brand?.name, 'Brand name', 1000);
  if (!SHA256.test(String(job.page?.sourceHash || '').toLowerCase())) throw new Error('The page snapshot needs a valid sourceHash.');
  if (!Number.isSafeInteger(job.page?.revision) || job.page.revision < 1 || !Number.isSafeInteger(job.brand?.revision) || job.brand.revision < 1) throw new Error('Page and brand revisions must be positive integers.');
  if (!MODES.has(job.mode) || job.plan?.mode !== job.mode) throw new Error('Job and plan must use the same supported video mode.');
  if (!HEX_COLOR.test(job.brand?.colors?.primary || '') || !HEX_COLOR.test(job.brand?.colors?.accent || '')) throw new Error('Brand primary and accent colors must be six-digit hex values.');
  if (!Array.isArray(job.plan?.scenes) || job.plan.scenes.length < 1 || job.plan.scenes.length > 200) throw new Error('A plan needs 1 to 200 scenes.');
  if (!Array.isArray(media.scenes) || media.scenes.length !== job.plan.scenes.length) throw new Error('Media must contain exactly one asset for every planned scene.');
  const authoredScenes = job.plan.scenes.map((scene, index) => ({ ...scene, authoredDurationSeconds: finiteDuration(scene.durationSeconds, `Authored scene ${index + 1} duration`) }));
  const seen = new Set();
  authoredScenes.forEach((scene, index) => {
    requiredText(scene.id, `Scene ${index + 1} id`, 200);
    if (seen.has(scene.id)) throw new Error(`Duplicate scene id: ${scene.id}`);
    seen.add(scene.id);
    if (!['still-motion', 'moving-scene'].includes(scene.mode)) throw new Error(`Scene ${scene.id} has an unsupported mode.`);
    if (job.mode !== 'mixed' && scene.mode !== job.mode) throw new Error(`Scene ${scene.id} does not match the ${job.mode} job mode.`);
    const asset = media.scenes[index];
    if (asset?.id !== scene.id) throw new Error(`Media scene order or identity differs at ${scene.id}.`);
    const expectedKind = scene.mode === 'still-motion' ? 'image' : 'video';
    if (asset.kind !== expectedKind) throw new Error(`Scene ${scene.id} requires a ${expectedKind} asset.`);
    if (!SHA256.test(String(asset.sha256 || '').toLowerCase())) throw new Error(`Scene ${scene.id} needs a valid sha256 receipt.`);
    finiteDuration(asset.durationSeconds, `Measured media scene ${scene.id} duration`);
  });
  const planned = planSceneFrames(authoredScenes.map((scene, index) => ({ ...scene, durationSeconds: Number(media.scenes[index].durationSeconds) })));
  const totalFrames = planned.reduce((sum, scene) => sum + scene.frames, 0);
  const durationSeconds = totalFrames / FPS;
  if (durationSeconds <= 0 || durationSeconds > MAX_DURATION_SECONDS) throw new Error('The package duration exceeds the bounded renderer clock.');
  if (!media.narration || typeof media.narration.path !== 'string') throw new Error('A narration file is required.');
  if (Math.abs(Number(media.narration.durationSeconds) - durationSeconds) > 0.250) throw new Error('Declared narration duration differs from the picture clock.');
  return { planned, totalFrames, durationSeconds };
}

async function pinInput(file, label, expectedHash) {
  const stat = await regularFile(file, label);
  const sha256 = await sha256File(file);
  if (expectedHash && sha256 !== expectedHash.toLowerCase()) throw new Error(`${label} changed after its receipt was recorded.`);
  return { path: path.resolve(file), sha256, bytes: stat.size };
}

function stillFilter(frames, index, { width, height, cameraMove }) {
  const scaledWidth = Math.round(width * 1.2 / 2) * 2;
  const scaledHeight = Math.round(height * 1.2 / 2) * 2;
  const denom = Math.max(1, frames - 1);
  const move = cameraMove || DEFAULT_MOVES[index % DEFAULT_MOVES.length];
  let zExpr = `min(max(zoom,pzoom)+0.0008,1.12)`;
  let xExpr = `(iw-iw/zoom)*(on/${denom})`;
  let yExpr = `ih/2-(ih/zoom/2)`;
  if (move === 'push-in') {
    zExpr = `1.0+0.14*(on/${denom})`;
    xExpr = `iw/2-(iw/zoom/2)`;
    yExpr = `ih/2-(ih/zoom/2)`;
  } else if (move === 'pull-back') {
    zExpr = `1.14-0.14*(on/${denom})`;
    xExpr = `iw/2-(iw/zoom/2)`;
    yExpr = `ih/2-(ih/zoom/2)`;
  } else if (move === 'pan-left') {
    zExpr = `1.10`;
    xExpr = `(iw-iw/zoom)*(1-on/${denom})`;
    yExpr = `ih/2-(ih/zoom/2)`;
  } else if (move === 'pan-right') {
    zExpr = `1.10`;
    xExpr = `(iw-iw/zoom)*(on/${denom})`;
    yExpr = `ih/2-(ih/zoom/2)`;
  } else if (move === 'tilt-up') {
    zExpr = `1.12`;
    xExpr = `iw/2-(iw/zoom/2)`;
    yExpr = `(ih-ih/zoom)*(1-on/${denom})`;
  } else if (move === 'tilt-down') {
    zExpr = `1.12`;
    xExpr = `iw/2-(iw/zoom/2)`;
    yExpr = `(ih-ih/zoom)*(on/${denom})`;
  } else if (move === 'hold') {
    zExpr = `1.0+0.03*(on/${denom})`;
    xExpr = `iw/2-(iw/zoom/2)`;
    yExpr = `ih/2-(ih/zoom/2)`;
  }
  return `scale=${scaledWidth}:${scaledHeight}:force_original_aspect_ratio=increase,crop=${scaledWidth}:${scaledHeight},zoompan=z='${zExpr}':x='${xExpr}':y='${yExpr}':d=1:s=${width}x${height}:fps=${FPS},trim=end_frame=${frames},setpts=N/${FPS}/TB,format=yuv420p`;
}

function movingFilter(frames, { width, height }) {
  return `setpts=PTS-STARTPTS,scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=${FPS},tpad=stop_mode=clone:stop_duration=1,trim=end_frame=${frames},setpts=N/${FPS}/TB,format=yuv420p`;
}

async function verifySegment(tools, file, frames, { width, height }, signal) {
  const probe = await probeJson(tools.ffprobe, file, { signal, countFrames: true });
  const videos = probe.streams.filter(stream => stream.codec_type === 'video');
  const audios = probe.streams.filter(stream => stream.codec_type === 'audio');
  const count = Number(videos[0]?.nb_read_frames ?? videos[0]?.nb_frames);
  if (videos.length !== 1 || audios.length !== 0 || count !== frames || Number(videos[0]?.width) !== width || Number(videos[0]?.height) !== height) throw new Error('A rendered scene segment failed its picture-clock verification.');
}

function progressReporter(onProgress, stage, count) {
  return value => onProgress?.({ stage, completed: value, total: count });
}

function compareCaptionReadback(expected, actual) {
  if (expected.length !== actual.length) throw new Error('Embedded caption cue count differs from the sidecar.');
  expected.forEach((cue, index) => {
    const read = actual[index];
    if (cue.text !== read.text || Math.abs(cue.start - read.start) > 0.051 || Math.abs(cue.end - read.end) > 0.051) throw new Error(`Embedded caption cue ${index + 1} differs from the measured sidecar.`);
  });
}

async function verifyFinal(tools, file, expected, canvas, stage, signal) {
  const probe = await probeJson(tools.ffprobe, file, { signal, countFrames: true });
  const videos = probe.streams.filter(stream => stream.codec_type === 'video');
  const audios = probe.streams.filter(stream => stream.codec_type === 'audio');
  const subtitles = probe.streams.filter(stream => stream.codec_type === 'subtitle');
  const video = videos[0];
  const audio = audios[0];
  const frameCount = Number(video?.nb_read_frames ?? video?.nb_frames);
  const formatDuration = Number(probe.format.duration);
  const audioDuration = streamDuration(audio, formatDuration);
  if (videos.length !== 1 || audios.length !== 1 || subtitles.length !== 1 || subtitles[0].codec_name !== 'mov_text' || video?.codec_name !== 'h264' || audio?.codec_name !== 'aac') throw new Error('Final MP4 does not contain exactly H.264 picture, AAC narration, and one mov_text caption stream.');
  if (Number(video.width) !== canvas.width || Number(video.height) !== canvas.height || frameCount !== expected.totalFrames) throw new Error('Final MP4 dimensions or picture clock differ from the package plan.');
  if (Math.abs(formatDuration - expected.durationSeconds) > 0.100 || Math.abs(audioDuration - expected.durationSeconds) > 0.150) throw new Error('Final MP4 narration or container clock differs from the picture clock.');
  await runProcess(tools.ffmpeg, ['-hide_banner', '-loglevel', 'error', '-xerror', '-nostdin', '-i', file, '-map', '0:v:0', '-map', '0:a:0', '-f', 'null', '-'], { cwd: stage, signal, timeoutMs: Math.min(600_000, Math.max(30_000, expected.durationSeconds * 8_000)) });
  const extracted = await runProcess(tools.ffmpeg, ['-hide_banner', '-loglevel', 'error', '-nostdin', '-i', file, '-map', '0:s:0', '-f', 'srt', '-'], { cwd: stage, signal, timeoutMs: 60_000 });
  const readback = parseSrt(extracted.stdout);
  compareCaptionReadback(expected.cues, readback);
  return { probe, frameCount, formatDuration, audioDuration };
}

function brandFilter({ logoIndex, primary, accent, style, canvas, citationOverlays = [] }) {
  const filters = ['[0:v:0]setpts=PTS-STARTPTS[base]'];
  const brandedOutput = logoIndex === null ? 'vout' : 'branded';
  const vertical = canvas.aspectRatio === '9:16';
  const square = canvas.aspectRatio === '1:1';

  if (style === 'classic') {
    const logoPanel = logoIndex === null ? '' : ',drawbox=x=iw-294:y=12:w=260:h=80:color=white@0.94:t=fill';
    filters.push(`[base]drawbox=x=0:y=0:w=iw:h=104:color=0x${primary}@0.78:t=fill,drawtext=font='Arial':textfile='brand-name.txt':expansion=none:fontcolor=0xFFFFFF:borderw=1:bordercolor=black@0.65:fontsize=42:x=48:y=(104-text_h)/2,drawbox=x=0:y=ih-220:w=iw:h=220:color=0x${primary}@0.84:t=fill,drawtext=font='Arial':textfile='page-title.txt':expansion=none:fontcolor=0xFFFFFF:borderw=1:bordercolor=black@0.65:fontsize=44:line_spacing=8:x=48:y=h-202,drawtext=font='Arial':textfile='cta.txt':expansion=none:fontcolor=0x${accent}:borderw=1:bordercolor=black@0.65:fontsize=32:x=48:y=h-82,subtitles=filename='captions.srt':charenc=UTF-8:force_style='FontName=Arial,FontSize=16,PrimaryColour=&H00FFFFFF,OutlineColour=&H80000000,BackColour=&H80000000,BorderStyle=3,Outline=1,Shadow=0,MarginV=65,Alignment=2'${logoPanel}[${brandedOutput}]`);
    if (logoIndex !== null) {
      filters.push(`[${logoIndex}:v:0]scale=240:64:force_original_aspect_ratio=decrease,format=rgba[logo]`);
      filters.push('[branded][logo]overlay=W-164-w/2:52-h/2:format=auto[vout]');
    }
    return filters;
  }

  // Cinema mode: sleek translucent brand pill, compact lower-third card with accent rule,
  // per-scene source citation badges, and responsive framing across 16:9 / 9:16 / 1:1.
  const pillW = vertical || square ? 640 : 720;
  const pillH = vertical ? 82 : 72;
  const brandFont = vertical ? 34 : 36;
  const lowerH = vertical ? 210 : 132;
  const lowerBottom = vertical ? 110 : 22;
  const lowerY = `ih-${lowerH + lowerBottom}`;
  const titleFont = vertical ? 34 : 34;
  const ctaFont = vertical ? 28 : 26;
  const subMarginV = vertical ? 140 : 68;
  const subFontSize = vertical ? 14 : 16;

  const parts = [
    // Top-left compact translucent brand pill with crisp accent stripe
    `drawbox=x=28:y=16:w=${pillW}:h=${pillH}:color=0x${primary}@0.82:t=fill`,
    `drawbox=x=28:y=16:w=8:h=${pillH}:color=0x${accent}@1.0:t=fill`,
    `drawtext=font='Arial':textfile='brand-name.txt':expansion=none:fontcolor=0xFFFFFF:borderw=1:bordercolor=black@0.55:fontsize=${brandFont}:x=52:y=${16 + Math.round((pillH - brandFont) / 2)}`,
    // Compact modern lower-third card with accent top rule
    `drawbox=x=28:y=${lowerY}:w=iw-56:h=${lowerH}:color=0x0d1b24@0.78:t=fill`,
    `drawbox=x=28:y=${lowerY}:w=iw-56:h=4:color=0x${accent}@0.96:t=fill`,
    `drawtext=font='Arial':textfile='page-title.txt':expansion=none:fontcolor=0xFFFFFF:borderw=1:bordercolor=black@0.55:fontsize=${titleFont}:line_spacing=6:x=52:y=h-${lowerH + lowerBottom - 18}`,
    `drawtext=font='Arial':textfile='cta.txt':expansion=none:fontcolor=0x${accent}:borderw=1:bordercolor=black@0.55:fontsize=${ctaFont}:x=52:y=h-${lowerBottom + 42}`,
  ];

  // Optional per-scene grounded source-citation badge above the lower-third
  for (const cite of citationOverlays) {
    const start = cite.start.toFixed(3);
    const end = cite.end.toFixed(3);
    const badgeY = `ih-${lowerH + lowerBottom + 56}`;
    parts.push(
      `drawbox=x=28:y=${badgeY}:w=620:h=42:color=0x${primary}@0.86:t=fill:enable='between(t,${start},${end})'`,
      `drawtext=font='Arial':textfile='${cite.file}':expansion=none:fontcolor=0xFFFFFF:fontsize=20:x=44:y=h-${lowerH + lowerBottom + 45}:enable='between(t,${start},${end})'`,
    );
  }

  parts.push(`subtitles=filename='captions.srt':charenc=UTF-8:force_style='FontName=Arial,FontSize=${subFontSize},PrimaryColour=&H00FFFFFF,OutlineColour=&H80000000,BackColour=&H80000000,BorderStyle=3,Outline=1,Shadow=0,MarginV=${subMarginV},Alignment=2'`);

  if (logoIndex !== null) {
    parts.push('drawbox=x=iw-294:y=12:w=260:h=80:color=white@0.94:t=fill');
  }

  filters.push(`[base]${parts.join(',')}[${brandedOutput}]`);
  if (logoIndex !== null) {
    filters.push(`[${logoIndex}:v:0]scale=240:64:force_original_aspect_ratio=decrease,format=rgba[logo]`);
    filters.push('[branded][logo]overlay=W-164-w/2:52-h/2:format=auto[vout]');
  }
  return filters;
}

async function ensureSourcePins(pins) {
  for (const pin of pins) if (await sha256File(pin.path) !== pin.sha256) throw new Error(`Source media changed during render: ${pin.path}`);
}

export async function renderPackage({ job, media, outputDir, settings = {}, signal, onProgress } = {}) {
  if (signal?.aborted) throw Object.assign(new Error('Render cancelled.'), { code: 'ABORT_ERR' });
  const readiness = await rendererReadiness(settings);
  if (!readiness.ready) throw new Error(`Renderer is not ready: ${readiness.issues.join(' ')}`);
  const tools = readiness.tools;
  const canvas = resolveCanvas(job, settings);
  const style = resolveStyle(job, settings);
  const contract = validateContract(job, media);
  const maxJobBytes = Number(settings.maxJobBytes ?? 256 * 1024 * 1024);
  if (!Number.isSafeInteger(maxJobBytes) || maxJobBytes < 1024 * 1024) throw new Error('maxJobBytes must be an integer of at least 1 MiB.');
  const destination = path.resolve(requiredText(outputDir, 'Package output directory', 32_000));
  if (destination === path.parse(destination).root) throw new Error('Package output cannot be a filesystem root.');
  const parent = path.dirname(destination);
  const parentStat = await fs.lstat(parent).catch(() => null);
  if (!parentStat?.isDirectory() || parentStat.isSymbolicLink()) throw new Error('The task-owned package parent directory must already exist and cannot be a link.');
  if (await fs.lstat(destination).then(() => true, error => error.code === 'ENOENT' ? false : Promise.reject(error))) throw new Error('Package output already exists; refusing to overwrite it.');
  const stage = await fs.mkdtemp(path.join(parent, `.${path.basename(destination)}.render-${randomUUID()}-`));
  const remainingBudget=async()=>{const remaining=maxJobBytes-await directoryBytes(parent)-65536;if(remaining<1048576)throw new Error('The job has insufficient media budget for the next render output.');return remaining;};
  const pins = [];
  const tempFiles = [];
  try {
    onProgress?.({ stage: 'preflight', completed: 0, total: contract.planned.length });
    for (let index = 0; index < contract.planned.length; index++) {
      const asset = media.scenes[index];
      const pin = await pinInput(asset.path, `Scene ${asset.id} asset`, asset.sha256);
      const sourceProbe = await probeJson(tools.ffprobe, pin.path, { signal });
      const videos = sourceProbe.streams.filter(stream => stream.codec_type === 'video');
      if (videos.length !== 1) throw new Error(`Scene ${asset.id} must contain exactly one picture stream.`);
      if (asset.kind === 'video' && streamDuration(videos[0], sourceProbe.format.duration) + 0.150 < contract.planned[index].frames / FPS) throw new Error(`Moving scene ${asset.id} is shorter than its planned clock.`);
      pins.push({ ...pin, role: 'scene', id: asset.id, kind: asset.kind });
    }
    if (media.narration.sha256 && !SHA256.test(String(media.narration.sha256).toLowerCase())) throw new Error('Narration sha256 receipt is invalid.');
    const narration = await pinInput(media.narration.path, 'Narration', media.narration.sha256);
    const narrationProbe = await probeJson(tools.ffprobe, narration.path, { signal });
    const narrationAudio = narrationProbe.streams.filter(stream => stream.codec_type === 'audio');
    if (narrationAudio.length !== 1 || narrationProbe.streams.some(stream => stream.codec_type === 'video')) throw new Error('Narration must contain exactly one audio stream and no video.');
    const narrationDuration = streamDuration(narrationAudio[0], narrationProbe.format.duration);
    if (Math.abs(narrationDuration - contract.durationSeconds) > 0.250) throw new Error('Measured narration duration differs from the picture clock.');
    pins.push({ ...narration, role: 'narration' });
    let logo = null;
    if (job.brand.logoPath) {
      logo = await pinInput(job.brand.logoPath, 'Brand logo');
      const logoProbe = await probeJson(tools.ffprobe, logo.path, { signal });
      if (logoProbe.streams.filter(stream => stream.codec_type === 'video').length !== 1) throw new Error('Brand logo must contain exactly one picture stream.');
      pins.push({ ...logo, role: 'logo' });
    }
    const cues = validateCaptionCues(media.narration.cues, contract.durationSeconds);
    const reportSegment = progressReporter(onProgress, 'segments', contract.planned.length);
    const useCrossfade = style === 'cinema' && contract.planned.length >= 2 && contract.planned.every(scene => scene.frames >= Math.round(1.6 * FPS));
    const fadeFrames = useCrossfade ? 8 : 0; // 0.333s exact frame-aligned dissolve
    const segmentNames = [];
    for (let index = 0; index < contract.planned.length; index++) {
      if (signal?.aborted) throw Object.assign(new Error('Render cancelled.'), { code: 'ABORT_ERR' });
      const scene = contract.planned[index];
      const asset = media.scenes[index];
      const segmentName = `segment-${String(index).padStart(3, '0')}.mp4`;
      const segment = path.join(stage, segmentName);
      segmentNames.push(segmentName);
      const renderFrames = scene.frames + (useCrossfade && index < contract.planned.length - 1 ? fadeFrames : 0);
      const args = ['-hide_banner', '-loglevel', 'error', '-nostdin', '-n', ...(asset.kind === 'image' ? ['-loop', '1', '-framerate', String(FPS)] : []), '-i', pins[index].path, '-an', '-vf', asset.kind === 'image' ? stillFilter(renderFrames, index, { ...canvas, cameraMove: scene.cameraMove }) : movingFilter(renderFrames, canvas), '-frames:v', String(renderFrames), '-fps_mode', 'cfr', '-c:v', 'libx264', '-preset', H264_PRESET, '-crf', '20', '-pix_fmt', 'yuv420p', '-threads', '1', '-fs', String(await remainingBudget()), segment];
      await runProcess(tools.ffmpeg, args, { cwd: stage, signal, timeoutMs: Math.min(600_000, Math.max(30_000, renderFrames / FPS * 8_000)) });
      await verifySegment(tools, segment, renderFrames, canvas, signal);
      if (await directoryBytes(parent) > maxJobBytes) throw new Error('Render staging exceeded maxJobBytes.');
      reportSegment(index + 1);
    }

    const picture = path.join(stage, 'picture.mp4');
    if (useCrossfade) {
      const xfadeArgs = ['-hide_banner', '-loglevel', 'error', '-nostdin', '-n'];
      for (const name of segmentNames) xfadeArgs.push('-i', path.join(stage, name));
      const fadeSec = (fadeFrames / FPS).toFixed(6);
      const chain = [];
      let prev = '[0:v]';
      let cursorFrames = 0;
      for (let i = 0; i < segmentNames.length - 1; i += 1) {
        cursorFrames += contract.planned[i].frames;
        const offset = (cursorFrames / FPS).toFixed(6);
        const outLabel = i === segmentNames.length - 2 ? '[xfout]' : `[xf${i}]`;
        chain.push(`${prev}[${i + 1}:v]xfade=transition=fade:duration=${fadeSec}:offset=${offset}${outLabel}`);
        prev = outLabel;
      }
      chain.push(`[xfout]trim=end_frame=${contract.totalFrames},setpts=N/${FPS}/TB,format=yuv420p[pic]`);
      xfadeArgs.push('-filter_complex', chain.join(';'), '-map', '[pic]', '-an', '-frames:v', String(contract.totalFrames), '-fps_mode', 'cfr', '-c:v', 'libx264', '-preset', H264_PRESET, '-crf', '20', '-pix_fmt', 'yuv420p', '-threads', '1', '-fs', String(await remainingBudget()), picture);
      await runProcess(tools.ffmpeg, xfadeArgs, { cwd: stage, signal, timeoutMs: Math.min(600_000, Math.max(30_000, contract.durationSeconds * 8_000)) });
    } else {
      const concatList = path.join(stage, 'segments.ffconcat');
      tempFiles.push('segments.ffconcat');
      await fs.writeFile(concatList, `ffconcat version 1.0\n${segmentNames.map(name => `file '${name}'`).join('\n')}\n`, { flag: 'wx' });
      await runProcess(tools.ffmpeg, ['-hide_banner', '-loglevel', 'error', '-nostdin', '-n', '-f', 'concat', '-safe', '1', '-i', concatList, '-map', '0:v:0', '-an', '-c', 'copy', '-fs', String(await remainingBudget()), picture], { cwd: stage, signal, timeoutMs: Math.min(600_000, Math.max(30_000, contract.durationSeconds * 4_000)) });
    }
    await verifySegment(tools, picture, contract.totalFrames, canvas, signal);
    for(const name of segmentNames)await fs.rm(path.join(stage,name));
    const captions = path.join(stage, 'captions.srt');
    await fs.writeFile(captions, captionCuesToSrt(cues), { encoding: 'utf8', flag: 'wx' });
    const titleMaxLen = canvas.aspectRatio === '9:16' ? 36 : 58;
    const ctaMaxLen = canvas.aspectRatio === '9:16' ? 42 : 72;
    const overlays = {
      brand: normalizeOverlayText(job.brand.name, { maxLines: 1, lineLength: 42 }),
      title: normalizeOverlayText(job.page.title, { maxLines: 2, lineLength: titleMaxLen }),
      cta: normalizeOverlayText(job.brand.cta || job.brand.website || job.page.url || 'Learn more', { maxLines: 1, lineLength: ctaMaxLen }),
    };
    if (!overlays.brand || !overlays.title || !overlays.cta) throw new Error('Brand, page title, and CTA text are required for branded assembly.');
    await Promise.all([
      fs.writeFile(path.join(stage, 'brand-name.txt'), overlays.brand, { encoding: 'utf8', flag: 'wx' }),
      fs.writeFile(path.join(stage, 'page-title.txt'), overlays.title, { encoding: 'utf8', flag: 'wx' }),
      fs.writeFile(path.join(stage, 'cta.txt'), overlays.cta, { encoding: 'utf8', flag: 'wx' }),
    ]);
    tempFiles.push('brand-name.txt', 'page-title.txt', 'cta.txt');

    const citationOverlays = [];
    if (style === 'cinema') {
      for (let i = 0; i < contract.planned.length; i += 1) {
        const scene = contract.planned[i];
        if (!scene.sourceCitation) continue;
        const clean = normalizeOverlayText(`Source: ${scene.sourceCitation}`, { maxLines: 1, lineLength: 56 });
        if (!clean) continue;
        const file = `cite-${i}.txt`;
        await fs.writeFile(path.join(stage, file), clean, { encoding: 'utf8', flag: 'wx' });
        tempFiles.push(file);
        citationOverlays.push({ file, start: scene.startSeconds, end: scene.endSeconds });
      }
    }

    onProgress?.({ stage: 'assembly', completed: 0, total: 1 });
    const video = path.join(stage, 'video.mp4');
    const args = ['-hide_banner', '-loglevel', 'error', '-nostdin', '-n', '-i', picture, '-i', narration.path];
    let logoIndex = null;
    if (logo) { logoIndex = 2; args.push('-i', logo.path); }
    const captionIndex = logo ? 3 : 2;
    args.push('-i', captions);
    const primary = job.brand.colors.primary.slice(1).toUpperCase();
    const accent = job.brand.colors.accent.slice(1).toUpperCase();
    const filters = brandFilter({ logoIndex, primary, accent, style, canvas, citationOverlays });
    const audioFade = contract.durationSeconds >= 0.3
      ? `,afade=t=in:st=0:d=0.04,afade=t=out:st=${Math.max(0, contract.durationSeconds - 0.04).toFixed(4)}:d=0.04`
      : '';
    filters.push(`[1:a:0]apad,atrim=duration=${contract.durationSeconds.toFixed(6)},asetpts=PTS-STARTPTS${audioFade}[aout]`);
    args.push('-filter_complex', filters.join(';'), '-map', '[vout]', '-map', '[aout]', '-map', `${captionIndex}:s:0`, '-frames:v', String(contract.totalFrames), '-t', contract.durationSeconds.toFixed(6), '-fps_mode', 'cfr', '-c:v', 'libx264', '-preset', H264_PRESET, '-crf', '20', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-ar', '48000', '-b:a', '192k', '-c:s', 'mov_text', '-metadata:s:s:0', 'language=eng', '-disposition:s:0', 'default', '-metadata', `title=${overlays.brand} — ${overlays.title.replace(/\n/gu, ' ')}`, '-movflags', '+faststart', '-threads', '1', '-fs', String(await remainingBudget()), video);
    await runProcess(tools.ffmpeg, args, { cwd: stage, signal, timeoutMs: Math.min(900_000, Math.max(60_000, contract.durationSeconds * 12_000)) });
    const verification = await verifyFinal(tools, video, { ...contract, cues }, canvas, stage, signal);
    await fs.rm(picture);
    onProgress?.({ stage: 'assembly', completed: 1, total: 1 });
    const thumbnail = path.join(stage, 'thumbnail.jpg');
    const thumbnailAt = Math.min(Math.max(0, contract.durationSeconds / 2), Math.max(0, contract.durationSeconds - 1 / FPS));
    await runProcess(tools.ffmpeg, ['-hide_banner', '-loglevel', 'error', '-nostdin', '-n', '-ss', thumbnailAt.toFixed(6), '-i', video, '-map', '0:v:0', '-frames:v', '1', '-q:v', '2', '-threads', '1', thumbnail], { cwd: stage, signal, timeoutMs: 60_000 });
    const thumbnailProbe = await probeJson(tools.ffprobe, thumbnail, { signal });
    const thumbnailVideo = thumbnailProbe.streams.filter(stream => stream.codec_type === 'video');
    if (thumbnailVideo.length !== 1 || Number(thumbnailVideo[0].width) !== canvas.width || Number(thumbnailVideo[0].height) !== canvas.height) throw new Error('Thumbnail readback failed.');
    await ensureSourcePins(pins);
    for (const name of [...segmentNames, 'picture.mp4', ...tempFiles]) await fs.rm(path.join(stage, name), { force: true });
    const artifacts = {};
    for (const [kind, file] of Object.entries({ video, thumbnail, captions })) {
      const stat = await fs.stat(file);
      artifacts[kind] = { file: path.basename(file), sha256: await sha256File(file), bytes: stat.size };
    }
    const packageId = jsonHash({ jobId: job.id, sourceHash: job.page.sourceHash, pageRevision: job.page.revision, brandRevision: job.brand.revision, plan: job.plan, style, aspectRatio: canvas.aspectRatio, timeline: contract.planned.map(({ id, durationSeconds, frames }) => ({ id, durationSeconds, frames })), pins: pins.map(({ role, id, kind, sha256 }) => ({ role, id, kind, sha256 })) });
    const manifest = {
      schemaVersion: 1,
      packageId,
      job: { id: job.id, mode: job.mode, planSha256: jsonHash(job.plan), style, aspectRatio: canvas.aspectRatio, transitions: useCrossfade ? 'xfade-dissolve' : 'cut' },
      page: { id: job.page.id, revision: job.page.revision, sourceHash: job.page.sourceHash, title: job.page.title },
      brand: { id: job.brand.id, revision: job.brand.revision, name: job.brand.name, colors: job.brand.colors, logoSha256: logo?.sha256 || null },
      clock: { durationSeconds: contract.durationSeconds, fps: FPS, frames: contract.totalFrames, width: canvas.width, height: canvas.height },
      scenes: contract.planned.map((scene, index) => ({ id: scene.id, mode: scene.mode, kind: media.scenes[index].kind, ...(scene.cameraMove ? { cameraMove: scene.cameraMove } : {}), ...(scene.sourceCitation ? { sourceCitation: scene.sourceCitation } : {}), authoredDurationSeconds: scene.authoredDurationSeconds, measuredDurationSeconds: scene.durationSeconds, renderedDurationSeconds: scene.frames / FPS, frames: scene.frames, sourceSha256: pins[index].sha256 })),
      narration: { sourceSha256: narration.sha256, durationSeconds: narrationDuration, captionCues: cues.length },
      artifacts,
      verification: { fullDecode: true, videoStreams: 1, audioStreams: 1, captionStreams: 1, subtitleCodec: 'mov_text', frameCount: verification.frameCount, thumbnailReadback: true, sourcePinsRechecked: true },
      provenance: { renderer: 'webpage-video-studio/standalone-ffmpeg-v2', adaptedPureHelpersFrom: 'storyforge@4c6e244f14d14005d6d375d94358b72243657702', providerCalls: 0, publicationEffects: 0 },
    };
    const manifestPath = path.join(stage, 'manifest.json');
    await fs.writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, { encoding: 'utf8', flag: 'wx' });
    const bytes = await directoryBytes(stage);
    if (await directoryBytes(parent) > maxJobBytes) throw new Error('Completed job exceeds maxJobBytes.');
    await fs.rename(stage, destination);
    const packageResult = {
      id: packageId,
      directory: destination,
      videoPath: path.join(destination, 'video.mp4'),
      thumbnailPath: path.join(destination, 'thumbnail.jpg'),
      captionsPath: path.join(destination, 'captions.srt'),
      manifestPath: path.join(destination, 'manifest.json'),
      durationSeconds: contract.durationSeconds,
      aspectRatio: canvas.aspectRatio,
      style,
      bytes,
      videoSha256: artifacts.video.sha256,
      thumbnailSha256: artifacts.thumbnail.sha256,
      captionsSha256: artifacts.captions.sha256,
      manifestSha256: await sha256File(path.join(destination, 'manifest.json')),
    };
    onProgress?.({ stage: 'package', completed: 1, total: 1 });
    return packageResult;
  } catch (error) {
    await fs.rm(stage, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    throw error;
  }
}

function assertRecoveryIdentity(job, manifest) {
  if (manifest?.schemaVersion !== 1 || typeof manifest.packageId !== 'string' || !SHA256.test(manifest.packageId)) throw new Error('Existing package manifest has an unsupported or invalid identity.');
  if (manifest.job?.id !== job?.id || manifest.job?.mode !== job?.mode) throw new Error('Existing package job identity does not match this recovery request.');
  if (manifest.job?.planSha256 !== jsonHash(job?.plan)) throw new Error('Existing package plan identity does not match this recovery request.');
  if (manifest.page?.id !== job?.page?.id || manifest.page?.revision !== job?.page?.revision || manifest.page?.sourceHash !== job?.page?.sourceHash) throw new Error('Existing package page/source identity does not match this recovery request.');
  if (manifest.brand?.id !== job?.brand?.id || manifest.brand?.revision !== job?.brand?.revision) throw new Error('Existing package brand identity does not match this recovery request.');
  const clock = manifest.clock;
  const supportedCanvas = Object.values(CANVASES).some(c => c.width === clock?.width && c.height === clock?.height);
  if (clock?.fps !== FPS || !supportedCanvas || !Number.isSafeInteger(clock?.frames) || clock.frames <= 0 || !Number.isFinite(clock?.durationSeconds) || clock.durationSeconds <= 0 || clock.durationSeconds > MAX_DURATION_SECONDS || clock.frames !== Math.round(clock.durationSeconds * FPS)) throw new Error('Existing package manifest has an invalid picture clock.');
}

/**
 * Read-only recovery for the narrow crash window after atomic package install
 * and before the parent job record is updated. An absent target returns null;
 * every present target must be a complete, identity-matching package.
 */
export async function recoverPackage({ job, outputDir, settings = {}, signal } = {}) {
  if (signal?.aborted) throw Object.assign(new Error('Recovery cancelled.'), { code: 'ABORT_ERR' });
  const destination = path.resolve(requiredText(outputDir, 'Package output directory', 32_000));
  if (destination === path.parse(destination).root) throw new Error('Package output cannot be a filesystem root.');
  const stat = await fs.lstat(destination).catch(error => error.code === 'ENOENT' ? null : Promise.reject(error));
  if (!stat) return null;
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error('Existing package target is not a regular directory.');
  const expectedFiles = ['captions.srt', 'manifest.json', 'thumbnail.jpg', 'video.mp4'];
  const actualFiles = (await fs.readdir(destination)).sort();
  if (JSON.stringify(actualFiles) !== JSON.stringify(expectedFiles)) throw new Error('Existing package target is partial or contains unexpected files.');
  const paths = Object.fromEntries(expectedFiles.map(name => [name, path.join(destination, name)]));
  for (const name of expectedFiles) await regularFile(paths[name], `Existing package ${name}`);
  if ((await fs.stat(paths['manifest.json'])).size > 1024 * 1024) throw new Error('Existing package manifest exceeds 1 MiB.');
  let manifest;
  try { manifest = JSON.parse(await fs.readFile(paths['manifest.json'], 'utf8')); } catch { throw new Error('Existing package manifest is not valid JSON.'); }
  assertRecoveryIdentity(job, manifest);
  const artifactMap = { video: 'video.mp4', thumbnail: 'thumbnail.jpg', captions: 'captions.srt' };
  for (const [kind, name] of Object.entries(artifactMap)) {
    const recorded = manifest.artifacts?.[kind];
    const artifactStat = await fs.stat(paths[name]);
    if (recorded?.file !== name || recorded?.bytes !== artifactStat.size || !SHA256.test(String(recorded?.sha256 || '')) || recorded.sha256 !== await sha256File(paths[name])) throw new Error(`Existing package ${kind} artifact hash or size does not match its manifest.`);
  }
  const maxJobBytes = Number(settings.maxJobBytes ?? 256 * 1024 * 1024);
  const bytes = await directoryBytes(destination);
  if (!Number.isSafeInteger(maxJobBytes) || maxJobBytes < 1024 * 1024 || bytes > maxJobBytes) throw new Error('Existing package exceeds the configured maxJobBytes recovery limit.');
  const cues = validateCaptionCues(parseSrt(await fs.readFile(paths['captions.srt'], 'utf8')), manifest.clock.durationSeconds);
  const readiness = await rendererReadiness(settings);
  if (!readiness.ready) throw new Error(`Renderer is not ready to verify recovery: ${readiness.issues.join(' ')}`);
  const canvas = { width: manifest.clock.width, height: manifest.clock.height, aspectRatio: manifest.job?.aspectRatio || '16:9' };
  await verifyFinal(readiness.tools, paths['video.mp4'], { totalFrames: manifest.clock.frames, durationSeconds: manifest.clock.durationSeconds, cues }, canvas, destination, signal);
  const thumbnailProbe = await probeJson(readiness.tools.ffprobe, paths['thumbnail.jpg'], { signal });
  const thumbnailVideo = thumbnailProbe.streams.filter(stream => stream.codec_type === 'video');
  if (thumbnailVideo.length !== 1 || Number(thumbnailVideo[0].width) !== canvas.width || Number(thumbnailVideo[0].height) !== canvas.height) throw new Error('Existing package thumbnail readback failed.');
  return {
    id: manifest.packageId,
    directory: destination,
    videoPath: paths['video.mp4'],
    thumbnailPath: paths['thumbnail.jpg'],
    captionsPath: paths['captions.srt'],
    manifestPath: paths['manifest.json'],
    durationSeconds: manifest.clock.durationSeconds,
    aspectRatio: canvas.aspectRatio,
    style: manifest.job?.style || 'cinema',
    bytes,
    videoSha256: manifest.artifacts.video.sha256,
    thumbnailSha256: manifest.artifacts.thumbnail.sha256,
    captionsSha256: manifest.artifacts.captions.sha256,
    manifestSha256: await sha256File(paths['manifest.json']),
  };
}
