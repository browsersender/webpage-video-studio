import { parse } from 'parse5';
import { marked } from 'marked';

const structural = /^(?:h[1-6]|li|dt|dd|th|td|label|figcaption|pre|caption|summary)$/;
const block = /^(?:p|section|article|main|div|header|aside|nav|footer|blockquote|br|hr|address|figure|ul|ol|table|tr|dl)$/;
const skip = /^(?:head|script|style|noscript|template|svg|canvas|iframe|object)$/;
const normalize = value => value.replace(/\s+/gu, ' ').trim();
const count = s => [...s].length;
const segmenter = new Intl.Segmenter('en', { granularity: 'sentence' });
const callToAction = /^(?:(?:call|contact|message|email|text|talk to)\s+(?:us|today|now|our team|\+?\d)|(?:book|schedule|request|get)\s+(?:your |a |an )?(?:free )?(?:quote|estimate|consultation|appointment)|subscribe\b|learn more[.!]?$)[^.!?]{0,65}[.!]?$/i;

function excluded(tag, attrs) {
  const label = [attrs.id, attrs.class, attrs.role].join(' ');
  if (/^(?:aside|nav|footer|form|button|dialog)$/.test(tag) ||
      /(?:^|\s)(?:navigation|sidebar|contentinfo|banner|complementary|menu)(?:$|\s)/i.test(label)) return tag;
  if ('data-cta' in attrs || /(?:^|[\s_-])(?:cta|call[-_]?to[-_]?action)(?=$|[\s_-])/i.test(label)) return 'cta';
  return '';
}

// Treat markup as data. No browser, script execution or resource loading.
export function articleBlocks(source, html = false) {
  const doc = parse(html ? source : marked.parse(source, { async: false, breaks: true }));
  const blocks = [], links = [];
  let current = '', outsideLinks = '', main, article, mainArticle, region, kind = 'p', title = '', anchor, pending = [];
  function flush() {
    const text = current.trim();
    if (text) {
      const b = { text, outsideLinks, region, kind, cta: region === 'cta' || callToAction.test(text) };
      blocks.push(b);
      for (const link of pending) link.block = b;
    }
    pending = [];
    current = '';
    outsideLinks = '';
  }
  function walk(node, depth = 0) {
    if (depth > 256) throw new Error('Simplify deeply nested page markup.');
    if (node.nodeName === '#text') {
      let value = node.value.replace(/\s+/gu, ' ');
      if (!current || current.endsWith(' ')) value = value.trimStart();
      if (anchor && (value.trim() || anchor.label)) {
        if (!anchor.label) { anchor.offset = current.length + Number(value.startsWith(' ')); pending.push(anchor); }
        anchor.label += node.value;
      }
      current += value;
      outsideLinks += anchor ? ' ' : value;
      return;
    }
    const tag = node.tagName || '';
    if (tag === 'head') {
      const element = node.childNodes.find(n => n.tagName === 'title');
      title = normalize(element?.childNodes?.[0]?.value || '');
    }
    const attrs = Object.fromEntries((node.attrs || []).map(a => [a.name, a.value]));
    if (skip.test(tag) || 'hidden' in attrs || attrs['aria-hidden'] === 'true' ||
        /(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*hidden)\b/i.test(attrs.style || '')) return;
    const ignored = excluded(tag, attrs);
    const separate = ignored || structural.test(tag) || block.test(tag);
    const outer = region, prior = kind;
    if (separate) flush();
    if (structural.test(tag)) kind = tag;
    if (ignored || typeof region === 'string') region = ignored || region;
    else if (tag === 'main') {
      main ??= node;
      region = node;
    } else if (tag === 'article') {
      // Keep the first article in the selected main (or the first standalone
      // article). Other cards still participate in document-order link checks.
      if (!region) article ??= node;
      else if (region === main) mainArticle ??= node;
      region = node;
    } else if (tag === 'header' && !region) region = 'header';
    if (tag === 'a' && attrs.href) {
      anchor = { href: attrs.href, label: '', region };
      links.push(anchor);
    }
    if (tag === 'img' && anchor) anchor.alt ||= attrs.alt;
    for (const child of node.childNodes || []) walk(child, depth + 1);
    if (tag === 'a') anchor = null;
    if (separate) flush();
    kind = prior;
    region = outer;
  }
  walk(doc);
  flush();
  const root = main || article;
  const visible = blocks.filter(b => !b.cta && (b.region === root || (mainArticle && b.region === mainArticle)));
  title ||= visible.find(b => b.kind === 'h1')?.text || 'Untitled page';
  return { blocks: visible, title, links, excludedCtas: blocks.filter(b => b.cta).length };
}

function firstLinks(anchors, pageUrl, siblings, end) {
  let base;
  try { base = new URL(pageUrl); } catch { /* Only relative paths can be classified. */ }
  function pathOf(href) {
    if (!href || href.startsWith('#') || (!base && /^(?:[a-z][\w+.-]*:|[/\\]{2})/i.test(href))) return null;
    try {
      const source = base || new URL('https://relative.invalid/');
      const url = new URL(href, source);
      if (source.origin !== url.origin || !/^https?:$/.test(url.protocol) || url.username || url.password) return null;
      return url.pathname.replace(/\/index\.html$/i, '/').replace(/([^/])$/, '$1/');
    } catch { return null; }
  }
  const expected = new Map(siblings.map(s => [pathOf(s.url), s.topic]));
  const links = new Map();
  for (const { href, label, alt, block, offset, region } of anchors) {
    const target = pathOf(href.trim());
    if (!target || (base && target === pathOf(base.href))) continue;
    const previous = links.get(target);
    if (previous) { previous.mentions++; continue; }
    const anchor = normalize(label || alt || '');
    const root = expected.get(target);
    const placement = block?.cta ? 'cta' : block?.start != null ? (block.start + offset < end ? 'opening' : 'body')
      : typeof region === 'string' ? region : 'outside copy';
    links.set(target, { target, anchor, placement, mentions: 1, expected: root || null,
      matchesRoot: root ? normalize(root).toLowerCase() === anchor.toLowerCase() : null });
  }
  return [...links.values()];
}

// Offsets always address exact JS slices of the pinned copy. Counts are Unicode code points.
function openingEnd(blocks, target, length) {
  if (length < 2000) return blocks.at(-1)?.end || 0;
  let previous = 0;
  for (const b of blocks) {
    if (b.kind !== 'p') {
      if (target <= b.end) return previous;
      continue;
    }
    if (target <= b.end) {
      for (const part of segmenter.segment(b.text)) {
        const end = b.start + part.index + part.segment.trimEnd().length;
        if (end >= target) return end;
      }
    }
    previous = b.end;
  }
  return previous;
}

export function analyzeZones(source, { html = false, brief = {}, pageUrl } = {}) {
  const { blocks, title, links, excludedCtas } = articleBlocks(source, html);
  let offset = 0;
  for (const b of blocks) {
    b.start = offset;
    b.end = offset + b.text.length;
    offset = b.end + 1;
  }
  const text = blocks.map(b => b.text).join('\n');
  const characters = count(text);
  const shortPage = characters < 2000;
  const target = shortPage ? characters : Math.min(Math.ceil(characters / 5), 2000);
  const end = openingEnd(blocks, [...text].slice(0, target).join('').length, characters);
  const opening = text.slice(0, end);
  const sections = [];
  for (const b of blocks) {
    const heading = /^h[1-6]$/.test(b.kind);
    if (heading || !sections.length) sections.push({ heading: heading ? b.text : 'Introduction', start: b.start, quote: '' });
    const section = sections.at(-1);
    section.end = b.end;
    section.zone = b.end <= end ? 'opening' : section.start >= end ? 'body' : 'both';
    if (b.kind !== 'p') continue;
    if (!section.quote) {
      const sentence = segmenter.segment(b.text).containing(0)?.segment.trim() || '';
      if (sentence.length <= 2000) section.quote = sentence;
    }
    if (section.zone === 'both' && !section.bodyQuote) {
      const body = b.text.slice(Math.max(0, end - b.start)).trimStart();
      const sentence = segmenter.segment(body).containing(0)?.segment.trim() || '';
      if (sentence && sentence !== section.quote && sentence.length <= 2000) section.bodyQuote = sentence;
    }
  }
  const size = count(opening);
  return {
    title, text, characters, target, shortPage, excludedCtas,
    links: firstLinks(links, pageUrl, brief.siblingPages || [], end),
    underBuilt: shortPage && ['service', 'location'].includes(brief.pageRole),
    zone1: { text: opening, end, characters: size, weight: 2 },
    body: { characters: characters - size, weight: 1 },
    sections,
  };
}

// Text alignment is local. A model may propose evidence but cannot assign its zone or priority.
export function reviewZones(zones, raw, findings) {
  const copy = normalize(zones.text);
  const lead = normalize(zones.zone1.text);
  const clean = value => typeof value === 'string' ? normalize(value) : '';
  function locate(excerpt) {
    const quote = clean(excerpt);
    const at = copy.indexOf(quote);
    if (!quote || at < 0 || copy.indexOf(quote, at + 1) >= 0) return 'unmapped';
    if (at >= lead.length) return 'body';
    return at + quote.length <= lead.length ? 'opening' : 'both';
  }
  const keys = ['entity', 'offering', 'audience', 'statement'];
  const opening = raw?.opening && typeof raw.opening === 'object' && !Array.isArray(raw.opening)
    ? Object.fromEntries(keys.map(key => {
        const snippet = clean(raw.opening[key]);
        return [key, snippet && lead.includes(snippet) ? snippet : null];
      })) : null;
  const relationships = [];
  for (const row of Array.isArray(raw?.relationships) ? raw.relationships.slice(0, 30) : []) {
    const [excerpt, subject, predicate, object] = ['excerpt', 'subject', 'predicate', 'object'].map(key => clean(row?.[key]));
    const zone = locate(excerpt);
    if (zone === 'unmapped' || !subject || !predicate || !object) continue;
    // Do not join fragments across a dropped negation, attribution or condition.
    const assertion = [subject, predicate, object].join(' ');
    if (excerpt !== assertion && excerpt.replace(/[.!?]$/, '') !== assertion) continue;
    relationships.push({ excerpt, subject, predicate, object, zone });
  }
  const priority = { critical: 3, major: 2, minor: 1 };
  const reviewOrder = findings.map(({ id, excerpt, severity }) => {
    const zone = locate(excerpt);
    const weight = zone === 'unmapped' ? null : zone === 'body' ? zones.body.weight : zones.zone1.weight;
    return { id, severity, zone, weight };
  }).sort((a, b) => priority[b.severity] - priority[a.severity] || b.weight - a.weight);
  return { ...zones, opening, relationships, reviewOrder,
    weightedFindings: reviewOrder.reduce((sum, item) => sum + (item.weight || 0), 0),
    unmapped: reviewOrder.filter(item => !item.weight).length };
}
