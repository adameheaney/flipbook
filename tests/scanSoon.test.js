import { TMP } from './setup.js';
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { clearScanCache, scanFresh, scanReady, scanRepo, scanSoon } from '../server/scan/scan.js';
import { resolverFor } from '../server/scan/resolve.js';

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
