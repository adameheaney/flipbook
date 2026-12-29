import './setup.js';
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { parts } from '../site/shared/parts.ts';
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import { FLIPBOOK_DIR } from './setup.js';
import { BASE, COUNTER, EARLY, PAGES, headOf } from '../site/pages.ts';
import { DOCS } from '../site/docs/content.ts';
import { RELEASE, unfinished, unreachable } from '../site/publish.ts';

const SITE = path.join(FLIPBOOK_DIR, 'site');
const drawn = {};
let vite;

before(async () => {
  vite = await createServer({ configFile: path.join(SITE, 'vite.config.js'), configLoader: 'native', logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true, include: [] } });
  const { render } = await vite.ssrLoadModule('/render.tsx');
  for (const id of Object.keys(PAGES)) drawn[id] = render(id);
});
after(() => vite?.close());

const linksIn = (html) => [...html.matchAll(/<a\b[^>]*?href="([^"]*)"/g)].map(([, href]) => href);
const ready = {
  out: true, site: 'https://example.test/flipbook/', version: '1.2.0', prompt: 'Install Flipbook from https://example.test/flipbook.exe', repo: 'https://example.test/repo', license: 'https://example.test/license', space: '400 MB',
  links: { windows: 'https://example.test/1.2.0/w', mac: 'https://example.test/1.2.0/m', macIntel: 'https://example.test/1.2.0/i', linux: 'https://example.test/latest/l' },
  sizes: { windows: '120 MB', mac: '120 MB', linux: '120 MB' },
};

test('every link goes to a page of the site, the code or a download', () => {
  const known = new Set([...Object.values(PAGES).filter((p) => p !== PAGES.missing).map((p) => BASE + p.path), RELEASE.repo, `${RELEASE.repo}/issues`, RELEASE.license, ...Object.values(RELEASE.links)]);
  const file = `${RELEASE.repo}/blob/main/`;
  for (const [id, html] of Object.entries(drawn)) {
    const links = linksIn(html);
    assert.ok(links.length > 5, id);
    for (const href of links) {
      const there = href.startsWith('#') ? html.includes(` id="${href.slice(1)}"`) : href.startsWith(file) ? fs.existsSync(path.join(FLIPBOOK_DIR, href.slice(file.length))) : known.has(href);
      assert.ok(there, `${id} links to ${href}`);
    }
  }
});

test('every page has its file, one main heading and the header and footer', () => {
  for (const [id, { file }] of Object.entries(PAGES)) {
    assert.match(fs.readFileSync(path.join(SITE, file), 'utf8'), /<div id="root"><\/div>/, file);
    assert.equal(drawn[id].match(/<h1[\s>]/g)?.length, 1, id);
    assert.match(drawn[id], /<header/, id);
    assert.match(drawn[id], /<footer/, id);
  }
});

test('the example screens add no headings and no buttons that do nothing', () => {
  for (const [id, html] of Object.entries(drawn)) {
    assert.ok(!/<h[45]>|<h[45]\/>/.test(html), id);
    assert.ok(!html.includes('role="button"'), id);
  }
});

test('Download offers every system without scripts, or says it is coming', () => {
  if (!RELEASE.out) {
    assert.match(drawn.download, /Coming soon/);
    for (const html of Object.values(drawn)) for (const link of Object.values(RELEASE.links)) assert.ok(!html.includes(link), link);
    return;
  }
  const plain = drawn.download.match(/<noscript>.*?<\/noscript>/s)?.[0] ?? '';
  for (const system of ['mac', 'macIntel', 'linux']) assert.ok(plain.includes(RELEASE.links[system]), system);
});

test('the steps agents follow name every installer', () => {
  const steps = 'docs/install-with-an-agent.md';
  assert.ok(RELEASE.prompt.includes(`${RELEASE.repo}/blob/main/${steps}`));
  const text = fs.readFileSync(path.join(FLIPBOOK_DIR, steps), 'utf8');
  for (const link of Object.values(RELEASE.links)) assert.ok(text.includes(link), link);
});

test('every page says that Flipbook is a beta', () => {
  for (const [id, html] of Object.entries(drawn)) {
    assert.match(html.match(/<header.*?<\/header>/s)[0], /Beta/, id);
    assert.match(html.match(/<footer class="site-foot".*?<\/footer>/s)[0], /beta/, id);
  }
});

test('a page marks its own link, which is in the footer and, except Pricing, the header', () => {
  for (const id of ['compare', 'pricing', 'download']) {
    const marked = [...drawn[id].matchAll(/<a\b[^>]*aria-current="page"[^>]*>/g)].map(([a]) => a);
    assert.equal(marked.length, id === 'pricing' ? 1 : 2, id);
    for (const a of marked) assert.ok(a.includes(`href="${BASE}${PAGES[id].path}"`), id);
  }
});

test('Docs is marked in the header on each of its pages, which list all the others', () => {
  for (const { id } of DOCS) {
    const [header] = drawn[id].match(/<header.*?<\/header>/s);
    assert.match(header, new RegExp(`href="${BASE}docs/"[^>]*aria-current="${id === 'docs' ? 'page' : 'true'}"`), id);
    const [list] = drawn[id].match(/<nav aria-label="Documentation".*?<\/nav>/s);
    for (const doc of DOCS) assert.ok(list.includes(`href="${BASE}${PAGES[doc.id].path}"`), `${id} lists ${doc.id}`);
    assert.match(fs.readFileSync(path.join(SITE, PAGES[id].file), 'utf8'), new RegExp(`<html lang="en" data-page="${id}">`), id);
  }
  assert.deepEqual(DOCS.map((d) => d.id).sort(), Object.keys(PAGES).filter((id) => id.startsWith('docs')).sort());
});

test('the pages have no em dashes and no italics', () => {
  for (const [id, html] of Object.entries(drawn)) assert.ok(!html.includes('\u2014'), `${id} has an em dash`);
  for (const folder of ['shared', 'home', 'compare', 'pricing', 'download', 'missing', 'docs', 'changelog']) {
    for (const file of fs.readdirSync(path.join(SITE, folder)).filter((name) => name.endsWith('.css'))) {
      assert.doesNotMatch(fs.readFileSync(path.join(SITE, folder, file), 'utf8'), /italic|oblique/, `${folder}/${file}`);
    }
  }
});

test('every page has its own title and description, and pictures that exist', () => {
  const heads = Object.keys(PAGES).map((id) => headOf(id));
  const titles = heads.map((tags) => tags.find((t) => t.tag === 'title').children);
  const about = heads.map((tags) => tags.find((t) => t.attrs?.name === 'description').attrs.content);
  assert.equal(new Set(titles).size, titles.length);
  assert.equal(new Set(about).size, about.length);
  for (const text of about) assert.ok(text.length <= 160, text);
  for (const name of ['card.png', 'icon.svg', 'icon.png']) assert.ok(fs.existsSync(path.join(SITE, 'public', name)), name);
});

test('visits are counted with a token Cloudflare can read, and only by the publishing build', () => {
  const [, beacon] = COUNTER.match(/ data-cf-beacon='([^']*)'/);
  assert.match(JSON.parse(beacon).token, /^[0-9a-f]{32}$/);
  assert.doesNotMatch(JSON.stringify(Object.keys(PAGES).map((id) => headOf(id))), /cloudflareinsights/);
  assert.match(fs.readFileSync(path.join(FLIPBOOK_DIR, 'scripts', 'build-site.mjs'), 'utf8'), /values\.publish \? html\.replace\('<\/body>'/);
});

test('the site is not published while a launch detail is missing', () => {
  assert.deepEqual(unfinished(ready), []);
  assert.equal(unfinished({ ...ready, prompt: 'Install it.\n[Placeholder: the steps go here]' }).length, 1);
  assert.equal(unfinished({ ...ready, links: { ...ready.links, mac: '#placeholder-mac-download' } }).length, 1);
  assert.equal(unfinished({ ...ready, sizes: { ...ready.sizes, linux: '[size]' } }).length, 1);
  assert.equal(unfinished({ ...ready, sizes: { ...ready.sizes, linux: 'TBD' } }).length, 1);
  assert.equal(unfinished({ ...ready, space: '' }).length, 1);
  assert.equal(unfinished({ ...ready, version: '1.3.0' }).length, 3);
  for (const site of ['https://example.test', 'http://example.test/']) assert.equal(unfinished({ ...ready, site }).length, 1, site);
});

test('the site is not published while a link does not answer', async () => {
  const answers = (bad) => async (url) => {
    if (url === bad) return { ok: false, status: 404 };
    return { ok: true, status: 200 };
  };
  assert.deepEqual(await unreachable(ready, answers('')), []);
  assert.deepEqual(await unreachable(ready, answers(ready.repo)), [`${ready.repo} answered 404`]);
  const broken = await unreachable(ready, async () => { throw new Error('offline'); });
  assert.equal(broken.length, 7);
  assert.deepEqual(await unreachable({ ...ready, out: false }, answers(ready.links.windows)), []);
  const asked = `${ready.repo}/releases/download/v1.2.0/Flipbook-Setup.exe`;
  assert.deepEqual(await unreachable(ready, answers(asked)), [`${asked} answered 404`]);
});

test('every logo of another product draws something', () => {
  for (const [id, least] of [['home', 6], ['compare', 16], ['download', 3]]) {
    const logos = [...drawn[id].matchAll(/<span class="site-brand" aria-hidden="true">(.{4})/g)].map(([, first]) => first);
    assert.ok(logos.length >= least, id);
    for (const first of logos) assert.match(first, /^<(svg|img)/, id);
  }
});

test('Home has a first picture of its film for light and for dark', () => {
  const pictures = [...drawn.home.matchAll(/<img\b[^>]*film\/app[^>]*>/g)].map(([a]) => a);
  assert.deepEqual(pictures.map((a) => a.includes('data-dark')), [false, true]);
});

test('the pattern in the footer leaves one space for the words and fills the rest with whole squares', () => {
  assert.deepEqual(parts(340, 1580, 1920, 12), { from: 340, to: 1580, many: [2, 8, 2] });
  assert.deepEqual(parts(10, 380, 390, 4), { from: 0, to: 390, many: [0, 4, 0] });
});

test('the opening animation plays when the site is opened or refreshed, not when moving inside it', () => {
  const plays = (type, referrer) => {
    const root = { dataset: {} };
    const dark = { matches: false, addEventListener() {} };
    const entries = type ? [{ type }] : [];
    new Function('document', 'location', 'performance', 'matchMedia', EARLY)({ documentElement: root, referrer }, { origin: 'https://example.test' }, { getEntriesByType: () => entries }, () => dark);
    return !('arrived' in root.dataset);
  };
  assert.equal(plays('navigate', ''), true);
  assert.equal(plays('navigate', 'https://search.test/'), true);
  assert.equal(plays('navigate', 'https://example.test.other/'), true);
  assert.equal(plays('reload', 'https://example.test/pricing/'), true);
  assert.equal(plays('navigate', 'https://example.test/pricing/'), false);
  assert.equal(plays('back_forward', ''), false);
  assert.equal(plays('', 'https://example.test/'), false);
  for (const id of Object.keys(PAGES)) assert.equal(drawn[id].split('class="site-intro-cover"').length, 2, id);
});
