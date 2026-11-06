import assert from 'node:assert/strict';
import { test } from 'node:test';
import network from '../lib/internal-links.cjs';

const origin = 'https://example.test';
const root = '<header><nav><a href="/">Home</a></nav></header>';
const page = (p, name, kind, extra = {}) => ({ path: p, root: name, kind, ...extra });

test('first real href wins across navigation and later keyword variants', () => {
  const html = `<header><nav><a href="/dallas-roofing/">Dallas Roofing</a></nav></header>
    <main><p><a href="https://example.test/dallas-roofing/index.html?x=1">Roofing Dallas</a></p>
    <script>const a = '<a href="/dallas-roofing/">not a link</a>';</script>
    <a title="look href='/dallas-roofing/'">No destination</a></main>`;
  const entries = network.anchorOrder(html, '/', origin).get('/dallas-roofing/');
  assert.deepEqual(entries.map(r => [r.anchor, r.placement]), [['Dallas Roofing', 'nav'], ['Roofing Dallas', 'main']]);
});

test('dense topic plan adds missing canonical members and both hub directions, preserving existing links', () => {
  const members = Array.from({ length: 31 }, (_, i) => page(`/guides/example-${i}/`, `Seed ${i}`, 'guide'));
  const pages = [page('/', 'Home', 'hub'), page('/topics/a/', 'Roofing', 'topic'),
    page('/topics/b/', 'Roof Damage', 'topic'), ...members, page('/thank-you/', 'Thank You', 'guide', { excluded: true })];
  const sets = [
    { hub: '/topics/a/', category: 'roofing', members: [...members.map(p => p.path), '/thank-you/', '/future/'], services: [] },
    { hub: '/topics/b/', category: 'roofing', members: [], services: [] },
  ];
  const html = new Map(pages.map(p => [p.path, root + '<main></main>']));
  html.set('/', root + '<main><a href="/topics/a/">Roofing</a></main>');
  html.set(members[0].path, root + '<main><a href="/guides/example-1/">Existing helpful wording</a></main>');
  const inventory = { origin, pages, sets };
  const reports = network.planInternalLinks(inventory, p => html.get(p));
  assert.equal(reports.get('/topics/a/').groups.flatMap(x => x.items).length, 32);
  assert.deepEqual(reports.get(members[0].path).existingFirstVariations.map(x => x.target), ['/guides/example-1/']);
  for (const [p, report] of reports) html.set(p, network.renderInternalLinks(html.get(p), report));
  const result = network.verifyInternalLinks(inventory, reports, p => html.get(p));
  assert.equal(result.reachable, 34);
  assert.equal(result.returnable, 34);
  assert.equal(result.setBridges, 2);
  assert.deepEqual(result.errors, []);
  const actual = network.anchorOrder(html.get(members[0].path), members[0].path, origin);
  assert.equal(actual.get(members[1].path).length, 1);
  assert.equal(actual.get(members[1].path)[0].anchor, 'Existing helpful wording');
  assert.equal(actual.has('/thank-you/'), false);
  assert.equal(actual.has('/future/'), false);
  assert.equal(network.renderInternalLinks(html.get(members[0].path), reports.get(members[0].path)), html.get(members[0].path));
});
