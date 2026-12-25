/**
 * Universal Porchlight-grade interactive HTML storyboard generator.
 * Pure Node stdlib only (no external imports) so src/render/ stays self-contained.
 * Works for any planned Studio job—even before raster images are rendered—by
 * generating clean brand-styled SVG scene cards when raster visuals aren't supplied.
 */
import fs from 'node:fs/promises';
import path from 'node:path';

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[ch]);
}

function hexOr(value, fallback) {
  return /^#[0-9a-f]{6}$/iu.test(String(value || '')) ? String(value) : fallback;
}

function formatClock(totalSeconds) {
  const sec = Math.max(0, Math.round(Number(totalSeconds) || 0));
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}

function wrapLines(text, maxChars = 42, maxLines = 4) {
  const words = String(text || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  const lines = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxChars) current = candidate;
    else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  return lines;
}

function placeholderSceneDataUri({ scene, index, total, brand, primary, accent }) {
  const heading = scene.headline || `Scene ${String(index + 1).padStart(2, '0')} of ${String(total).padStart(2, '0')}`;
  const visualLines = wrapLines(scene.visualPrompt || scene.narration, 50, 4);
  const moveLabel = scene.cameraMove ? `Camera: ${scene.cameraMove}` : 'Camera: still-motion';
  const citation = scene.sourceCitation ? `Source: ${scene.sourceCitation}` : '';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${primary}"/>
      <stop offset="100%" stop-color="#0d1b24"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.82" cy="0.2" r="0.6">
      <stop offset="0%" stop-color="${accent}" stop-opacity="0.34"/>
      <stop offset="100%" stop-color="${accent}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1280" height="720" fill="url(#bg)"/>
  <rect width="1280" height="720" fill="url(#glow)"/>
  <rect x="64" y="56" width="1152" height="608" rx="28" fill="rgba(255,255,255,0.06)" stroke="rgba(255,255,255,0.16)" stroke-width="2"/>
  <text x="112" y="132" fill="${accent}" font-family="system-ui,Segoe UI,Arial,sans-serif" font-size="24" font-weight="700" letter-spacing="2">${esc((brand.name || 'WEBPAGE VIDEO STUDIO').toUpperCase())} · ${esc(moveLabel.toUpperCase())}</text>
  <text x="112" y="210" fill="#ffffff" font-family="Georgia,serif" font-size="46" font-weight="700">${esc(heading.slice(0, 62))}</text>
  <text x="112" y="274" fill="rgba(255,255,255,0.72)" font-family="system-ui,Segoe UI,Arial,sans-serif" font-size="22" font-weight="600">VISUAL DIRECTION</text>
  ${visualLines.map((line, i) => `<text x="112" y="${324 + i * 42}" fill="rgba(255,255,255,0.92)" font-family="system-ui,Segoe UI,Arial,sans-serif" font-size="30">${esc(line)}</text>`).join('')}
  ${citation ? `<rect x="112" y="544" width="620" height="54" rx="27" fill="rgba(0,0,0,0.38)" stroke="${accent}" stroke-opacity="0.6"/>
  <text x="140" y="579" fill="#fff8eb" font-family="system-ui,Segoe UI,Arial,sans-serif" font-size="22" font-weight="600">${esc(citation.slice(0, 56))}</text>` : ''}
</svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`;
}

async function resolveSceneImage(sceneId, imageMap) {
  const entry = imageMap?.[sceneId];
  if (!entry) return null;
  if (typeof entry === 'string' && entry.startsWith('data:image/')) return entry;
  if (typeof entry === 'string') {
    try {
      const bytes = await fs.readFile(entry);
      const ext = path.extname(entry).toLowerCase();
      const mime = ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : ext === '.webp' ? 'image/webp' : 'image/png';
      return `data:${mime};base64,${bytes.toString('base64')}`;
    } catch { return null; }
  }
  return null;
}

export async function buildInteractiveStoryboard({ job, images = {} } = {}) {
  if (!job?.plan?.scenes?.length) throw new Error('A planned job with at least one scene is required to build a storyboard.');
  const brand = job.brand || {};
  const page = job.page || {};
  const plan = job.plan;
  const primary = hexOr(brand.colors?.primary, '#10373b');
  const accent = hexOr(brand.colors?.accent, '#d88b28');
  const scenes = plan.scenes;
  const totalSeconds = scenes.reduce((sum, s) => sum + (Number(s.durationSeconds) || 5), 0);

  const resolvedImages = [];
  for (let i = 0; i < scenes.length; i += 1) {
    const scene = scenes[i];
    const dataUri = (await resolveSceneImage(scene.id, images))
      || placeholderSceneDataUri({ scene, index: i, total: scenes.length, brand, primary, accent });
    resolvedImages.push(dataUri);
  }

  const canCompare = scenes.length >= 2;
  const title = plan.title || page.title || 'Interactive Storyboard';
  const brandName = brand.name || 'Webpage Video Studio';

  const buttonsHtml = scenes.map((scene, idx) => {
    const num = String(idx + 1).padStart(2, '0');
    const cite = scene.sourceCitation ? `<small class="cite">${esc(scene.sourceCitation)}</small>` : '';
    return `<button type="button" class="line-btn" data-index="${idx}" aria-pressed="${idx === 0 ? 'true' : 'false'}">
      <span class="num">${num}</span>
      <span class="quote-wrap"><span class="quote">${esc(scene.sourceQuote)}</span>${cite}</span>
    </button>`;
  }).join('\n');

  const framesHtml = scenes.map((scene, idx) => {
    const move = scene.cameraMove || 'still-motion';
    const cite = scene.sourceCitation ? `<span class="badge">${esc(scene.sourceCitation)}</span>` : '';
    const head = scene.headline ? `<h3>${esc(scene.headline)}</h3>` : '';
    return `<figure class="frame" data-index="${idx}" data-seconds="${Number(scene.durationSeconds) || 5}" ${idx === 0 ? '' : 'hidden'}>
      <div class="media-box">
        <img src="${resolvedImages[idx]}" alt="${esc(scene.visualPrompt || scene.narration)}">
        <div class="frame-tags"><span class="tag">${esc(move)}</span>${cite}</div>
      </div>
      <figcaption>${head}<p>${esc(scene.narration)}</p></figcaption>
    </figure>`;
  }).join('\n');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · ${esc(brandName)}</title>
<style>
  :root { --primary: ${primary}; --accent: ${accent}; --bg: #f8f4ec; --ink: #172329; --muted: #5a6970; --card: #ffffff; --border: rgba(23,35,41,0.12); }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: ui-sans-serif, system-ui, -apple-system, Segoe UI, sans-serif; background: var(--bg); color: var(--ink); line-height: 1.5; }
  header { display: flex; justify-content: space-between; align-items: center; padding: 18px 28px; border-bottom: 1px solid var(--border); background: rgba(255,255,255,0.75); backdrop-filter: blur(8px); position: sticky; top: 0; z-index: 5; }
  .brand { font-weight: 700; color: var(--primary); letter-spacing: 0.02em; display: flex; align-items: center; gap: 10px; }
  .dot { width: 12px; height: 12px; border-radius: 999px; background: var(--accent); display: inline-block; }
  .pill { font-size: 12px; text-transform: uppercase; letter-spacing: 0.08em; color: var(--muted); font-weight: 600; }
  main { max-width: 1180px; margin: 0 auto; padding: 28px 24px 56px; display: grid; grid-template-columns: 1fr 1.35fr; gap: 28px; align-items: start; }
  .intro { grid-column: 1 / -1; }
  .intro h1 { margin: 6px 0 4px; font-family: Georgia, serif; font-size: clamp(28px, 3.6vw, 44px); line-height: 1.12; color: var(--primary); }
  .intro p { margin: 0; color: var(--muted); max-width: 72ch; }
  .panel { background: var(--card); border: 1px solid var(--border); border-radius: 18px; padding: 18px; box-shadow: 0 12px 32px rgba(16,55,59,0.06); }
  .panel-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; }
  .panel-head h2 { margin: 0; font-size: 13px; text-transform: uppercase; letter-spacing: 0.08em; color: var(--muted); }
  .lines { display: grid; gap: 10px; }
  .line-btn { display: grid; grid-template-columns: 32px 1fr; gap: 10px; text-align: left; width: 100%; padding: 12px 14px; border-radius: 12px; border: 1px solid var(--border); background: #fcfbf8; cursor: pointer; font: inherit; color: inherit; transition: border-color .15s, background .15s, transform .12s; }
  .line-btn:hover { border-color: var(--primary); }
  .line-btn[aria-pressed="true"] { border-color: var(--primary); background: #eef6f5; box-shadow: inset 3px 0 0 var(--accent); }
  .num { font-weight: 700; font-size: 12px; color: var(--accent); padding-top: 2px; }
  .quote-wrap { display: grid; gap: 4px; }
  .quote { font-size: 14px; }
  .cite { font-size: 11px; color: var(--muted); }
  .frame { margin: 0; }
  .media-box { position: relative; border-radius: 14px; overflow: hidden; background: #0d1b24; aspect-ratio: 16 / 9; }
  .media-box img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .frame-tags { position: absolute; left: 12px; top: 12px; display: flex; gap: 8px; flex-wrap: wrap; }
  .tag, .badge { font-size: 11px; font-weight: 600; padding: 4px 10px; border-radius: 999px; background: rgba(13,27,36,0.78); color: #fff; backdrop-filter: blur(6px); }
  .badge { border: 1px solid var(--accent); color: #fff4df; }
  figcaption { padding: 14px 4px 4px; }
  figcaption h3 { margin: 0 0 6px; font-size: 17px; color: var(--primary); }
  figcaption p { margin: 0; font-size: 16px; color: var(--ink); }
  .controls { display: flex; align-items: center; gap: 12px; margin-top: 14px; padding-top: 12px; border-top: 1px solid var(--border); }
  .btn { border: 0; border-radius: 999px; padding: 8px 16px; font-weight: 600; cursor: pointer; background: var(--primary); color: #fff; font-size: 13px; }
  .btn.ghost { background: transparent; color: var(--primary); border: 1px solid var(--border); }
  progress { flex: 1; height: 8px; accent-color: var(--accent); }
  .clock { font-variant-numeric: tabular-nums; font-size: 13px; color: var(--muted); min-width: 82px; text-align: right; }
  .wipe { position: relative; aspect-ratio: 16 / 9; border-radius: 14px; overflow: hidden; --cut: 50%; }
  .wipe img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
  .wipe img.top { clip-path: inset(0 calc(100% - var(--cut)) 0 0); }
  .wipe input { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: ew-resize; margin: 0; }
  .wipe .bar { position: absolute; top: 0; bottom: 0; left: var(--cut); width: 2px; background: #fff; box-shadow: 0 0 0 1px rgba(0,0,0,0.4); pointer-events: none; }
  footer { max-width: 1180px; margin: 0 auto; padding: 0 24px 40px; color: var(--muted); font-size: 13px; display: flex; justify-content: space-between; flex-wrap: wrap; gap: 12px; }
  @media (max-width: 860px) { main { grid-template-columns: 1fr; } }
</style>
</head>
<body>
<header>
  <div class="brand"><span class="dot"></span>${esc(brandName)}</div>
  <span class="pill">Source-linked interactive storyboard · ${scenes.length} scenes · ${formatClock(totalSeconds)}</span>
</header>
<main>
  <div class="intro">
    <div class="pill">${esc(plan.style || 'cinema')} · ${esc(plan.aspectRatio || '16:9')}</div>
    <h1>${esc(title)}</h1>
    <p>Every scene is anchored to an exact quote from the verified page. Select any passage to inspect its narration, visual direction, and source citation.</p>
  </div>
  <section class="panel" aria-label="Source passages">
    <div class="panel-head"><h2>Source quotes</h2><span class="pill">Click or use arrow keys</span></div>
    <div class="lines" id="lines">${buttonsHtml}</div>
  </section>
  <section class="panel" aria-label="Storyboard stage">
    <div class="panel-head">
      <h2 id="shot">Scene 01 / ${String(scenes.length).padStart(2, '0')}</h2>
      ${canCompare ? '<button type="button" class="btn ghost" id="compare-btn" aria-pressed="false">Compare scenes</button>' : ''}
    </div>
    <div id="frames">${framesHtml}</div>
    ${canCompare ? `<div id="wipe-box" hidden><div class="wipe" id="wipe"><img src="${resolvedImages[1]}" alt="Scene 2"><img class="top" src="${resolvedImages[0]}" alt="Scene 1"><span class="bar"></span><input id="reveal" type="range" min="0" max="100" value="50" aria-label="Compare Scene 1 and Scene 2"></div></div>` : ''}
    <div class="controls">
      <button type="button" class="btn" id="play">Play</button>
      <progress id="timeline" max="${totalSeconds}" value="0"></progress>
      <span class="clock"><span id="time">0:00</span> / ${formatClock(totalSeconds)}</span>
    </div>
  </section>
</main>
<footer>
  <span>${esc(brand.cta || 'Generated locally by Webpage Video Studio')}</span>
  <span>Self-contained offline storyboard · zero external requests</span>
</footer>
<script>
(() => {
  const btns = [...document.querySelectorAll('.line-btn')];
  const frames = [...document.querySelectorAll('.frame')];
  const starts = [];
  let total = 0;
  for (const f of frames) { starts.push(total); total += Number(f.dataset.seconds) || 5; }
  const playBtn = document.getElementById('play');
  const timeline = document.getElementById('timeline');
  const timeEl = document.getElementById('time');
  const shotEl = document.getElementById('shot');
  const compareBtn = document.getElementById('compare-btn');
  const wipeBox = document.getElementById('wipe-box');
  const wipe = document.getElementById('wipe');
  const reveal = document.getElementById('reveal');
  let seconds = 0, playing = false, started = 0, timer = null, current = -1;
  const fmt = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
  function show(at) {
    seconds = Math.min(total, Math.max(0, at));
    timeline.value = seconds;
    timeEl.textContent = fmt(seconds);
    let idx = 0;
    for (let i = starts.length - 1; i >= 0; i--) { if (starts[i] <= seconds) { idx = i; break; } }
    if (idx === current) return;
    current = idx;
    btns.forEach((b, i) => b.setAttribute('aria-pressed', String(i === idx)));
    frames.forEach((f, i) => { f.hidden = i !== idx; });
    shotEl.textContent = 'Scene ' + String(idx + 1).padStart(2, '0') + ' / ' + String(frames.length).padStart(2, '0');
  }
  function setPlaying(active) {
    playing = active;
    playBtn.textContent = playing ? 'Pause' : seconds >= total ? 'Replay' : 'Play';
    if (!playing) clearInterval(timer);
  }
  playBtn.addEventListener('click', () => {
    if (playing) return setPlaying(false);
    if (wipeBox && !wipeBox.hidden) { wipeBox.hidden = true; document.getElementById('frames').hidden = false; compareBtn?.setAttribute('aria-pressed', 'false'); }
    if (seconds >= total) show(0);
    started = performance.now() - seconds * 1000;
    setPlaying(true);
    timer = setInterval(() => { show((performance.now() - started) / 1000); if (seconds >= total) setPlaying(false); }, 80);
  });
  btns.forEach((b, i) => {
    b.addEventListener('click', () => {
      if (wipeBox && !wipeBox.hidden) { wipeBox.hidden = true; document.getElementById('frames').hidden = false; compareBtn?.setAttribute('aria-pressed', 'false'); }
      show(starts[i]); setPlaying(false);
    });
    b.addEventListener('keydown', e => {
      const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
      if (!d) return;
      e.preventDefault();
      const next = btns[(i + d + btns.length) % btns.length];
      next.focus(); next.click();
    });
  });
  if (compareBtn && wipeBox) {
    compareBtn.addEventListener('click', () => {
      const open = wipeBox.hidden;
      wipeBox.hidden = !open;
      document.getElementById('frames').hidden = open;
      compareBtn.setAttribute('aria-pressed', String(open));
      compareBtn.textContent = open ? 'Back to scenes' : 'Compare scenes';
      if (open) setPlaying(false);
    });
    reveal?.addEventListener('input', () => wipe.style.setProperty('--cut', reveal.value + '%'));
  }
  show(0);
})();
</script>
</body>
</html>`;
}
