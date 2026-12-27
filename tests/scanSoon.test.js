import { TMP } from './setup.js';
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { clearScanCache, scanRepo, scanSoon } from '../server/scan/scan.js';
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
  const soon = scanRepo(APP);
  assert.equal(scanRepo(APP), soon);
  assert.deepEqual({ ...plain(soon), at: 0 }, direct);
  assert.equal(resolverFor(soon)('src/Home.jsx', '~ui/Card').file, 'src/ui/Card.jsx');
});

test('the server stays free while the app is scanned', async () => {
  let turns = 0;
  const count = setInterval(() => (turns += 1), 1);
  await scanSoon(APP);
  clearInterval(count);
  assert.ok(turns > 0);
});

test('two questions at once share one scan, and a scan already kept is not made again', async () => {
  const first = scanSoon(APP);
  assert.equal(scanSoon(APP), first);
  await first;
  const kept = scanRepo(APP);
  await scanSoon(APP);
  assert.equal(scanRepo(APP), kept);
});

test('a scan that began before the app changed is not kept', async () => {
  const old = scanSoon(APP);
  write('src/Extra.jsx', 'export const Extra = () => <i />;\n');
  clearScanCache();
  await old;
  assert.ok(names(scanRepo(APP)).includes('Extra'));
});

test('an app that cannot be scanned beside the server is left for the direct scan', async () => {
  const gone = path.join(TMP, 'no-such-app');
  await scanSoon(gone);
  await scanSoon(null);
  await scanSoon(APP);
  assert.deepEqual(names(scanRepo(APP)), ['Card', 'Home']);
});
