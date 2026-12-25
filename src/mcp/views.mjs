/**
 * Self-contained interactive HTML views for Antigravity Desktop / browser previews.
 * Zero external requests, strict HTML escaping.
 */
function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[ch]);
}

export function renderAuditView({ title = 'Copy & Zone Audit', zones = {}, validation = { ok: true, checks: [], errors: [] }, quality = {}, siteMemory = null } = {}) {
  const z1Chars = zones.zone1?.characters || 0;
  const totalChars = zones.characters || 1;
  const pct = Math.min(100, Math.round((z1Chars / totalChars) * 100));
  const links = zones.links || [];
  const mismatches = links.filter(l => l.matchesRoot === false);

  const linkRows = links.map(l => `<tr>
    <td><strong>${esc(l.anchor || '(empty)')}</strong></td>
    <td><code>${esc(l.target)}</code></td>
    <td>${esc(l.placement)}</td>
    <td>${l.matchesRoot === false ? `<span class="badge warn">Expected: ${esc(l.expected)}</span>` : l.matchesRoot === true ? '<span class="badge ok">Matches root</span>' : '<span class="badge">Unchecked</span>'}</td>
  </tr>`).join('');

  const checksHtml = (validation.checks || []).map(c => `<li class="${c.passed ? 'pass' : 'fail'}">
    <span>${c.passed ? '✓' : '✗'}</span> <strong>${esc(c.label || c.id || 'Check')}</strong>${c.detail ? ` — ${esc(c.detail)}` : ''}
  </li>`).join('');

  const memoryHtml = siteMemory ? `<section class="card">
    <h2>Site Memory (${siteMemory.siblingCount} sibling pages)</h2>
    <p>Distinctness: <span class="badge ${siteMemory.distinct ? 'ok' : 'warn'}">${siteMemory.distinct ? 'Distinct' : 'Review overlap'}</span> · Max Zone 1 overlap: <strong>${Math.round((siteMemory.maxOpeningSimilarity || 0) * 100)}%</strong> · Unique record marks: <strong>${(siteMemory.uniqueMarks || []).join(', ') || 'None detected'}</strong></p>
    ${(siteMemory.warnings || []).length ? `<ul>${siteMemory.warnings.map(w => `<li class="fail">${esc(w)}</li>`).join('')}</ul>` : '<p class="muted">No sibling duplication warnings.</p>'}
  </section>` : '';

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} · Universal Writer</title>
<style>
  body{margin:0;font-family:ui-sans-serif,system-ui,-apple-system,Segoe UI,sans-serif;background:#f7f4ee;color:#172329;padding:24px}
  .wrap{max-width:980px;margin:0 auto;display:grid;gap:18px}
  .card{background:#fff;border:1px solid rgba(23,35,41,.12);border-radius:16px;padding:20px;box-shadow:0 8px 24px rgba(16,55,59,.05)}
  h1{margin:0 0 6px;font-family:Georgia,serif;color:#10373b}
  h2{margin:0 0 12px;font-size:14px;text-transform:uppercase;letter-spacing:.08em;color:#55666e}
  .metrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px}
  .metric{background:#f9f7f2;border:1px solid rgba(23,35,41,.08);border-radius:12px;padding:12px}
  .metric strong{display:block;font-size:24px;color:#10373b}
  .bar{height:10px;border-radius:999px;background:#e6e1d6;overflow:hidden;margin:10px 0}
  .bar span{display:block;height:100%;background:linear-gradient(90deg,#10373b,#d88b28)}
  blockquote{margin:0;padding:14px 16px;border-left:4px solid #d88b28;background:#fcfaf5;border-radius:0 12px 12px 0;white-space:pre-wrap}
  table{width:100%;border-collapse:collapse;font-size:14px}
  th,td{text-align:left;padding:8px 10px;border-bottom:1px solid rgba(23,35,41,.08)}
  .badge{display:inline-block;padding:2px 9px;border-radius:999px;font-size:12px;font-weight:600;background:#eceae4;color:#2c3a40}
  .badge.ok{background:#dff4eb;color:#0f5c43}
  .badge.warn{background:#fde8d8;color:#993b0a}
  ul{margin:8px 0 0;padding-left:18px;display:grid;gap:6px}
  li.pass{color:#0f5c43} li.fail{color:#993b0a}
  .muted{color:#5a6970;font-size:13px}
</style>
</head>
<body>
<div class="wrap">
  <header class="card">
    <h1>${esc(title)}</h1>
    <div class="metrics">
      <div class="metric"><span>Editorial Score</span><strong>${quality.score ?? '—'} / 100</strong></div>
      <div class="metric"><span>Zone 1 Opening</span><strong>${z1Chars.toLocaleString()} chars (${pct}%)</strong></div>
      <div class="metric"><span>Validation</span><strong>${validation.ok ? 'Passed' : 'Review needed'}</strong></div>
      <div class="metric"><span>First-Anchor Alerts</span><strong>${mismatches.length}</strong></div>
    </div>
    <div class="bar"><span style="width:${pct}%"></span></div>
  </header>
  <section class="card">
    <h2>Zone 1 Opening (2× Editorial Weight)</h2>
    <blockquote>${esc(zones.zone1?.text || 'No visible opening copy detected.')}</blockquote>
  </section>
  ${memoryHtml}
  <section class="card">
    <h2>Deterministic Brief Validation</h2>
    ${checksHtml ? `<ul>${checksHtml}</ul>` : '<p class="muted">No required facts, protected text, or required URLs supplied in brief.</p>'}
    ${(quality.problems || []).length ? `<p class="muted"><strong>Editorial notes:</strong> ${esc(quality.problems.join(' · '))}</p>` : ''}
  </section>
  <section class="card">
    <h2>First Internal Anchors (${links.length})</h2>
    ${links.length ? `<table><thead><tr><th>First Anchor</th><th>Destination</th><th>Placement</th><th>Root Match</th></tr></thead><tbody>${linkRows}</tbody></table>` : '<p class="muted">No internal links found.</p>'}
  </section>
</div>
</body>
</html>`;
}

export function renderLinksView({ origin = '', before = {}, after = {}, plans = {} } = {}) {
  const rows = Object.entries(plans).map(([route, plan]) => {
    const added = (plan.links || plan.add || []).length;
    return `<tr><td><code>${esc(route)}</code></td><td>${added}</td><td>${esc((plan.links || plan.add || []).slice(0, 6).map(l => l.anchor || l.href || l.target).join(', '))}</td></tr>`;
  }).join('');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Internal Link Topology · ${esc(origin || 'Site Plan')}</title>
<style>
  body{margin:0;font-family:ui-sans-serif,system-ui,-apple-system,Segoe UI,sans-serif;background:#f7f4ee;color:#172329;padding:24px}
  .wrap{max-width:960px;margin:0 auto;display:grid;gap:18px}
  .card{background:#fff;border:1px solid rgba(23,35,41,.12);border-radius:16px;padding:20px;box-shadow:0 8px 24px rgba(16,55,59,.05)}
  h1{margin:0 0 8px;font-family:Georgia,serif;color:#10373b}
  .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:12px}
  .stat{background:#f9f7f2;border-radius:12px;padding:14px}
  .stat strong{display:block;font-size:22px;color:#10373b}
  table{width:100%;border-collapse:collapse;font-size:14px}
  th,td{text-align:left;padding:8px 10px;border-bottom:1px solid rgba(23,35,41,.08)}
</style>
</head>
<body>
<div class="wrap">
  <header class="card">
    <h1>Internal Link Topology</h1>
    <div class="grid">
      <div class="stat"><span>Reachable from Home</span><strong>${before.reachable ?? 0} → ${after.reachable ?? 0}</strong></div>
      <div class="stat"><span>Path Back Home</span><strong>${before.returnable ?? 0} → ${after.returnable ?? 0}</strong></div>
      <div class="stat"><span>Topic Hub Bridges</span><strong>${before.setBridges ?? 0} → ${after.setBridges ?? 0}</strong></div>
    </div>
  </header>
  <section class="card">
    <table><thead><tr><th>Route</th><th>Planned Links</th><th>Sample Anchors</th></tr></thead><tbody>${rows}</tbody></table>
  </section>
</div>
</body>
</html>`;
}
