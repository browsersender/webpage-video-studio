'use strict';

// Portable, dependency-free policy for trusted static HTML and a site-owned route inventory.
const { createHash } = require('node:crypto');
const POLICY = 'internal-links/1';
const MARKER = /<!-- uw-links:start -->[\s\S]*?<!-- uw-links:end -->(?:\r?\n)?/g;
const escapeHtml = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const decode = value => String(value).replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (raw, code) => {
  if (code[0] !== '#') return ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' })[code.toLowerCase()];
  const cp = code[1].toLowerCase() === 'x' ? Number.parseInt(code.slice(2), 16) : Number(code.slice(1));
  return cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : raw;
});
const text = value => decode(String(value).replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
const withoutLinks = html => String(html).replace(MARKER, '');
const route = path => typeof path === 'string' && /^\/(?:[a-z0-9][a-z0-9-]*\/)*$/.test(path);

function targetOf(href, source, origin, aliases = {}) {
  if (!href || href.startsWith('#')) return null;
  try {
    const url = new URL(decode(href), origin + source);
    if (url.origin !== origin || url.username || url.password) return null;
    const path = url.pathname.replace(/\/index\.html$/i, '/').replace(/([^/])$/, '$1/');
    const canonical = Object.hasOwn(aliases, path) ? aliases[path] : path;
    return route(canonical) ? canonical : null;
  } catch { return null; }
}

function anchorOrder(html, source, origin, aliases) {
  const cleaned = String(html).replace(/<!--[\s\S]*?-->|<(script|style|template|noscript)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '');
  const tokens = /<\/?(?:a|nav|aside|header|footer|main|article)(?=[\s/>])(?:"[^"]*"|'[^']*'|[^'">])*>/gi;
  const stack = [];
  const byTarget = new Map();
  let anchor = null, n = 0;
  for (const token of cleaned.matchAll(tokens)) {
    const tag = /^<(\/?)(\w+)/.exec(token[0]);
    const name = tag[2].toLowerCase();
    if (name === 'a') {
      if (tag[1]) {
        if (anchor) {
          const label = text(cleaned.slice(anchor.end, token.index)) ||
            decode(/<img\b[^>]*\balt=(?:"([^"]*)"|'([^']*)')/i.exec(cleaned.slice(anchor.end, token.index))?.slice(1).find(Boolean) || '');
          const records = byTarget.get(anchor.path) || [];
          records.push({ anchor: label, ordinal: anchor.ordinal, placement: anchor.placement });
          byTarget.set(anchor.path, records);
        }
        anchor = null;
      } else {
        const href = [...token[0].slice(2, -1).matchAll(/([^\s=<>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)]
          .find(attr => attr[1].toLowerCase() === 'href');
        const path = targetOf(href?.[2] ?? href?.[3] ?? href?.[4], source, origin, aliases);
        if (href) n++;
        anchor = path ? { path, ordinal: n, end: token.index + token[0].length, placement: stack.at(-1) || 'document' } : null;
      }
    } else if (!tag[1]) stack.push(name);
    else {
      const index = stack.lastIndexOf(name);
      if (index !== -1) stack.length = index;
    }
  }
  return byTarget;
}

function planInternalLinks(inventory, readHtml) {
  const { origin, pages, sets = [], aliases = {} } = inventory;
  if (!/^https?:\/\/[^/]+$/.test(origin) || new URL(origin).origin !== origin) throw new Error('Invalid inventory origin');
  const catalog = new Map();
  for (const page of pages) {
    if (!route(page.path) || catalog.has(page.path) || typeof page.root !== 'string' || !page.root.trim()) throw new Error(`Invalid or duplicate route: ${page.path}`);
    catalog.set(page.path, page);
  }
  const eligible = p => catalog.has(p) && !catalog.get(p).excluded;
  const setsByPage = new Map(), setsByService = new Map(), cities = new Map(), localsByService = new Map();
  const append = (map, key, value) => { if (key) map.set(key, [...(map.get(key) || []), value]); };
  for (const set of sets) {
    if (!eligible(set.hub)) throw new Error(`Missing topic hub: ${set.hub}`);
    for (const p of [set.hub, ...set.members]) append(setsByPage, p, set);
    for (const p of set.services) if (eligible(p)) append(setsByService, p, set);
  }
  for (const p of pages) if (p.kind === 'local') {
    append(cities, p.city, p);
    append(localsByService, p.service, p);
  }
  const setBridges = new Map();
  for (const set of sets) {
    const peers = new Map();
    for (const service of set.services) {
      const linked = setsByService.get(service) || [];
      // A service mapped to most topics is a directory-level association.
      if (linked.length * 2 >= sets.length && sets.length > 2) continue;
      for (const peer of linked) if (peer !== set) peers.set(peer, (peers.get(peer) || 0) + 1);
    }
    setBridges.set(set, sets.filter(peer => peer !== set &&
      ((set.category && peer.category === set.category) || (peers.get(peer) || 0) >= 2)));
  }
  const reports = new Map();
  for (const p of pages) {
    if (!eligible(p.path)) continue;
    const input = withoutLinks(readHtml(p.path));
    const order = anchorOrder(input, p.path, origin, aliases);
    const selected = new Set();
    const groups = [];
    const first = [];
    const candidate = (heading, targets) => {
      const items = [];
      for (const target of new Set(targets)) {
        if (target === p.path || !eligible(target) || selected.has(target)) continue;
        selected.add(target);
        const root = catalog.get(target).root;
        const existing = order.get(target)?.[0];
        if (existing) {
          if (existing.anchor !== root) first.push({ target, root, ...existing });
        } else items.push({ target, root });
      }
      if (items.length) groups.push({ heading, items });
    };
    const memberships = setsByPage.get(p.path) || [];
    const bridges = [];
    for (const set of memberships) {
      const neighbors = (setBridges.get(set) || []).filter(peer => p.path === set.hub ||
        (p.services || []).some(service => peer.services.includes(service) &&
          (setsByService.get(service) || []).length * 2 < sets.length));
      candidate('Topic collections', [set.hub, ...neighbors.map(s => s.hub)]);
      if (p.path === set.hub) bridges.push(...neighbors.map(s => s.hub));
      candidate(`More in ${catalog.get(set.hub).root}`, set.members);
      candidate('Related services', p.kind === 'topic' ? set.services : p.services || []);
    }
    if (p.kind === 'service' || p.kind === 'local') {
      const service = p.service || p.path;
      const relevance = set => set.category === p.category ? 0 : set.category === 'crossover' ? 1 : 2;
      const mapped = [...(setsByService.get(service) || [])].sort((a, b) => relevance(a) - relevance(b));
      candidate('Related topic collections', mapped.map(s => s.hub));
      for (const set of mapped) candidate(`Read about ${catalog.get(set.hub).root}`, set.members.filter(m =>
        catalog.get(m)?.services?.includes(service)));
      if (p.kind === 'service') candidate('Find this service in your city', (localsByService.get(service) || []).map(l => l.path));
      if (p.kind === 'local') {
        candidate('Service and area guides', [service, p.cityHub]);
        candidate(`More ${p.category === 'roofing' ? 'roofing' : 'wildlife'} services in ${p.cityName}`,
          (cities.get(p.city) || []).filter(l => l.category === p.category).map(l => l.path));
      }
    }
    if (p.kind === 'city') {
      const local = cities.get(p.city) || [];
      candidate('Local roofing services', local.filter(l => l.category === 'roofing').map(l => l.path));
      candidate('Local wildlife services', local.filter(l => l.category === 'wildlife').map(l => l.path));
    }
    candidate('More useful pages', [p.parent, ...(p.related || []), ...(p.services || [])]);
    reports.set(p.path, { groups, existingFirstVariations: first, currentDestinations: [...order.keys()].filter(eligible), bridges });
  }
  return reports;
}

function renderInternalLinks(html, report) {
  const clean = withoutLinks(html);
  if (!report?.groups.length) return clean;
  const at = clean.toLowerCase().lastIndexOf('</main>');
  if (at < 0) throw new Error('Expected a closing main element for internal links');
  // Long networks keep every href in the HTML while giving the reader compact,
  // native expandable groups. The threshold changes layout, not link eligibility.
  const compact = report.groups.reduce((n, group) => n + group.items.length, 0) > 48;
  const sections = report.groups.map(group => {
    const items = `<ul>${group.items.map(item =>
      `<li><a href="${escapeHtml(item.target)}">${escapeHtml(item.root)}</a></li>`).join('')}</ul>`;
    return compact
      ? `<details><summary>${escapeHtml(group.heading)} <span>(${group.items.length})</span></summary>${items}</details>`
      : `<section><h3>${escapeHtml(group.heading)}</h3>${items}</section>`;
  }).join('\n');
  const block = `<!-- uw-links:start --><section class="uw-link-network section-sm" aria-label="Keep exploring"><div class="container"><h2>Keep exploring</h2><div class="uw-link-groups">${sections}</div></div></section><!-- uw-links:end -->\n`;
  return clean.slice(0, at) + block + clean.slice(at);
}

function verifyInternalLinks(inventory, reports, readHtml) {
  const errors = [];
  const graph = new Map();
  let added = 0, pagesChanged = 0, inheritedFirstVariations = 0, setBridges = 0;
  for (const [p, report] of reports) {
    const actual = anchorOrder(readHtml(p), p, inventory.origin, inventory.aliases);
    graph.set(p, [...actual.keys()].filter(target => target !== p && reports.has(target)));
    for (const target of report.bridges) {
      if (!actual.has(target)) errors.push(`${p} missing related set link to ${target}`);
      else setBridges++;
    }
    const items = report.groups.flatMap(g => g.items);
    if (items.length) pagesChanged++;
    for (const item of items) {
      const records = actual.get(item.target) || [];
      if (records.length !== 1 || records[0].anchor !== item.root) errors.push(`${p} → ${item.target}: expected one first link with root anchor "${item.root}"`);
      else added++;
    }
    inheritedFirstVariations += report.existingFirstVariations.length;
  }
  for (const set of inventory.sets || []) for (const p of set.members.filter(x => graph.has(x))) {
    if (!graph.get(set.hub)?.includes(p)) errors.push(`${set.hub} does not link to member ${p}`);
    if (!graph.get(p)?.includes(set.hub)) errors.push(`${p} does not link to its set ${set.hub}`);
  }
  const reverse = new Map([...graph.keys()].map(p => [p, []]));
  for (const [source, targets] of graph) for (const target of targets) reverse.get(target).push(source);
  const walk = edges => {
    const seen = new Set(edges.has('/') ? ['/'] : []);
    const queue = [...seen];
    for (let i = 0; i < queue.length; i++) for (const next of edges.get(queue[i]) || []) if (!seen.has(next)) {
      seen.add(next); queue.push(next);
    }
    return seen;
  };
  const reachable = walk(graph), returnable = walk(reverse);
  return { policy: POLICY, pages: graph.size, pagesChanged, added, inheritedFirstVariations, setBridges,
    reachable: reachable.size, returnable: returnable.size,
    unreachable: [...graph.keys()].filter(p => !reachable.has(p)),
    noReturnPath: [...graph.keys()].filter(p => !returnable.has(p)), errors };
}

const fingerprint = value => createHash('sha256').update(value).digest('hex');
module.exports = { POLICY, anchorOrder, planInternalLinks, renderInternalLinks, verifyInternalLinks, fingerprint };
