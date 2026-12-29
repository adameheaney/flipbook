import { TMP } from './setup.js';
import { test, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { clearScanCache, scanFresh, scanReady, scanRepo, scanSoon } from '../server/scan/scan.js';
import { buildIndex } from '../server/scan/search.js';
import { realWith } from '../server/compile/paths.js';
import { resolverFor } from '../server/scan/resolve.js';
import { realPath } from '../server/paths.js';
import { keptTexts, safeRead } from '../server/scan/safeRead.js';

const APP = path.join(TMP, 'soon-scan');
const write = (rel, text) => {
  const file = path.join(APP, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};
const names = (scan) => scan.components.map((c) => c.name).sort();
const plain = (value) => JSON.parse(JSON.stringify(value, (_, v) => (v instanceof Map ? [...v] : v instanceof Set ? [...v] : v)));

beforeEach(() => {
  fs.rmSync(APP, { recursive: true, force: true });
  write('package.json', '{ "dependencies": { "react": "19" } }');
  write('vite.config.js', "import path from 'node:path';\nexport default { resolve: { alias: { '~ui': path.resolve(__dirname, 'src/ui') } } };\n");
  write('src/ui/Card.jsx', 'export const Card = () => <p>card</p>;\n');
  write('src/Home.jsx', "import { Card } from '~ui/Card';\nexport const Home = () => <Card />;\n");
  clearScanCache();
});

test('a scan made beside the server is the one the next question gets, and says what a direct one says', async () => {
  const direct = { ...plain(scanRepo(APP)), at: 0 };
  clearScanCache();
  await scanSoon(APP);
  write('src/Later.jsx', 'export const Later = () => <i />;\n');
  const soon = scanRepo(APP);
  assert.deepEqual({ ...plain(soon), at: 0 }, direct);
  assert.equal(resolverFor(soon)('src/Home.jsx', '~ui/Card').file, 'src/ui/Card.jsx');
});

test('two questions at once share one scan, and a scan already kept is not made again', async () => {
  let begun = 0;
  const begin = (key) => {
    begun += 1;
    return { done: Promise.resolve(scanFresh(key)), stop: () => {} };
  };
  await Promise.all([scanSoon(APP, begin), scanSoon(APP, begin)]);
  await scanSoon(APP, begin);
  assert.equal(begun, 1);
});

test('a scan that began before the app changed is stopped and not kept', async () => {
  const early = scanFresh(APP);
  let answer;
  let stopped = 0;
  const old = scanSoon(APP, () => ({ done: new Promise((done) => (answer = done)), stop: () => (stopped += 1) }));
  write('src/Extra.jsx', 'export const Extra = () => <i />;\n');
  clearScanCache();
  assert.equal(stopped, 1);
  const next = scanSoon(APP);
  answer(early);
  await old;
  await next;
  assert.ok(names(scanRepo(APP)).includes('Extra'));
});

test('clearing while a worker scans lets everyone who waits go on', async () => {
  const waiting = scanSoon(APP);
  clearScanCache();
  await waiting;
  assert.deepEqual(names(scanRepo(APP)), ['Card', 'Home']);
});

test('when the scan beside the server fails, the direct scan answers', async () => {
  await scanSoon(APP, () => ({ done: Promise.resolve(null), stop: () => {} }));
  assert.deepEqual(names(scanRepo(APP)), ['Card', 'Home']);
  await scanSoon(null);
});

test('whoever needs the scan waits for the next one when the first is stopped, but not after a failure', async () => {
  const begun = [];
  const begin = () => {
    const one = {};
    one.done = new Promise((done) => (one.finish = done));
    one.stop = () => one.finish(null);
    begun.push(one);
    return one;
  };
  const ready = scanReady(APP, begin);
  clearScanCache();
  await new Promise((go) => setTimeout(go));
  assert.equal(begun.length, 2);
  begun[1].finish(scanFresh(APP));
  await ready;
  await scanSoon(APP, begin);
  assert.equal(begun.length, 2);

  clearScanCache();
  const failed = scanReady(APP, begin);
  begun[2].finish(null);
  await failed;
  assert.equal(begun.length, 3);
});

test('the worker rests between scans, and reads a file again only when it changed', () => {
  const texts = keptTexts();
  const reads = mock.method(fs, 'readFileSync');
  const times = (name) => reads.mock.calls.filter((c) => String(c.arguments[0]).endsWith(name)).length;
  try {
    const first = scanFresh(APP, texts).value;
    assert.deepEqual(names(scanFresh(APP, texts).value), names(first));
    assert.equal(times('Card.jsx'), 1);
    write('src/Home.jsx', "import { Card } from '~ui/Card';\nexport const House = () => <Card />;\n");
    assert.deepEqual(names(scanFresh(APP, texts).value), ['Card', 'House']);
    assert.equal(times('Card.jsx'), 1);
    assert.equal(times('Home.jsx'), 2);
    fs.rmSync(path.join(APP, 'src/Home.jsx'));
    assert.deepEqual(names(scanFresh(APP, texts).value), ['Card']);
  } finally {
    reads.mock.restore();
  }
});

test('scans one after another in the same worker follow every edit', async () => {
  await scanSoon(APP);
  assert.deepEqual(names(scanRepo(APP)), ['Card', 'Home']);
  for (const name of ['One', 'Two']) {
    write('src/Home.jsx', `import { Card } from '~ui/Card';\nexport const ${name} = () => <Card />;\n`);
    clearScanCache();
    await scanSoon(APP);
    const read = mock.method(fs, 'readFileSync');
    assert.deepEqual(names(scanRepo(APP)), ['Card', name]);
    assert.equal(read.mock.callCount(), 0);
    read.mock.restore();
  }
});

test('an import finds its file by the listing of its folder the way the disk would', () => {
  const odd = fs.existsSync(path.join(APP, 'src/UI')) ? '~ui/card' : '~ui/Card';
  write('src/Home.jsx', `import { Card } from '${odd}';\nimport { Row } from './row';\nimport { Dot } from './dot.v2';\nexport const Home = () => <><Card /><Row /><Dot /></>;\n`);
  write('src/row/index.jsx', 'export const Row = () => <i />;\n');
  write('src/dot.v2.jsx', 'export const Dot = () => <b />;\n');
  const scan = scanRepo(APP);
  const find = resolverFor(scan);
  assert.equal(find('src/Home.jsx', odd).kind, 'file');
  assert.equal(find('src/Home.jsx', './row').file, 'src/row/index.jsx');
  assert.equal(find('src/Home.jsx', './dot.v2').file, 'src/dot.v2.jsx');
  assert.equal(find('src/Home.jsx', './later'), null);
  assert.equal(scan.components.find((c) => c.name === 'Home').uses.length, 3);
  write('src/later.jsx', 'export const Later = () => <i />;\n');
  clearScanCache();
  assert.equal(resolverFor(scanRepo(APP))('src/Home.jsx', './later').file, 'src/later.jsx');
});

test('a file reached through a folder that links out of the app is not read, with or without remembered folders', () => {
  const outside = path.join(TMP, 'soon-outside');
  fs.mkdirSync(outside, { recursive: true });
  fs.writeFileSync(path.join(outside, 'Away.jsx'), 'export const Away = () => <i />;\n');
  fs.symlinkSync(outside, path.join(APP, 'src/linked'), 'junction');
  for (const near of [{}, { reals: new Map() }]) {
    assert.equal(safeRead(APP, 'src/linked/Away.jsx', undefined, near).skipped, 'links outside the folder');
    assert.match(safeRead(APP, 'src/ui/Card.jsx', undefined, near).text, /card/);
    assert.equal(safeRead(APP, 'src/none.jsx', undefined, near).skipped, 'not found');
  }
});

test('searching reads only what changed, and has the new words', () => {
  write('src/ui/Card.jsx', '/** Shows an invoice. */\nexport const Card = () => <p>card</p>;\n');
  const said = () => buildIndex(APP, scanRepo(APP)).docs.find((d) => d.component.name === 'Card').doc;
  assert.equal(said(), 'Shows an invoice.');
  const read = mock.method(fs, 'readFileSync');
  assert.equal(said(), 'Shows an invoice.');
  assert.equal(read.mock.callCount(), 0);
  read.mock.restore();
  write('src/ui/Card.jsx', '/** Shows a passport. */\nexport const Card = () => <p>card</p>;\n');
  assert.equal(said(), 'Shows a passport.');
});

test('where a file really is, is told by its folder only for a plain file', () => {
  const kept = path.join(TMP, 'soon-kept');
  fs.mkdirSync(kept, { recursive: true });
  fs.writeFileSync(path.join(kept, 'hidden.key'), 'x');
  fs.symlinkSync(kept, path.join(APP, 'src/kept'), 'junction');
  const folders = new Map();
  for (const rel of ['src/kept/hidden.key', 'src/ui/Card.jsx', 'src', 'src/kept', 'src/none.js']) {
    const file = path.join(APP, rel);
    assert.equal(realWith(file, folders), realPath(file), rel);
  }
  try {
    fs.symlinkSync(path.join(kept, 'hidden.key'), path.join(APP, 'src/plain.js'), 'file');
  } catch (e) {
    if (e.code !== 'EPERM') throw e;
    return;
  }
  assert.equal(realWith(path.join(APP, 'src/plain.js'), folders), realPath(path.join(kept, 'hidden.key')));
});
