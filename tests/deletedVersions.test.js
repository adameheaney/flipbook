import './setup.js';
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as S from '../server/store.js';
import * as H from '../server/history/history.js';
import * as V from '../server/versions.js';
import { deleteArtifact } from '../server/artifacts.js';
import { cleanup, cleanupPlan } from '../server/storage.js';

const at = (rel) => path.join(S.getRoot(), ...rel.split('/'));
const put = (rel, text) => {
  fs.mkdirSync(path.dirname(at(rel)), { recursive: true });
  fs.writeFileSync(at(rel), text);
  S.forget();
};
const card = (words) => {
  put('components/Card/Card.tsx', `export function Card() { return '${words}'; }\n`);
  put('components/Card/spec.json', JSON.stringify({ name: 'Card', kind: 'component', status: 'approved' }));
  V.syncAll();
};
const gone = () => {
  fs.rmSync(at('components/Card'), { recursive: true });
  S.forget();
  V.removeItem('component', 'Card');
};
const trash = () => (fs.existsSync(at('versions/.trash/components')) ? fs.readdirSync(at('versions/.trash/components')).sort() : []);
const looks = () => V.list('component', 'Card').versions.map((v) => /'(.*)'/.exec(V.filesOf(v)['Card.tsx'])[1]);
const wipe = () => {
  V.forgetSyncs();
  for (const rel of ['components', 'runs', 'versions', 'product.md', 'decisions.jsonl']) fs.rmSync(at(rel), { recursive: true, force: true });
  S.forget();
};
const deleted = (plan) => plan.items.find((i) => i.id === 'deletedVersions');

beforeEach(wipe);
afterEach(wipe);

test('every deletion keeps its own history, and the design that comes back brings the right one', () => {
  for (const [a, b] of [['red', 'red two'], ['blue', 'blue two'], ['green', 'green two']]) {
    card(a);
    card(b);
    gone();
  }
  assert.equal(trash().length, 3);
  assert.deepEqual(V.sweep(), { removed: 0, bytes: 0 });
  card('red two');
  assert.deepEqual(looks(), ['red two', 'red']);
  gone();
  card('blue two');
  assert.deepEqual(looks(), ['blue two', 'blue']);
  gone();
  card('green two');
  assert.deepEqual(looks(), ['green two', 'green']);
  assert.equal(trash().length, 2);
});

test('of two deleted histories with the same look, the one that ended with it comes back', () => {
  card('red');
  card('red two');
  gone();
  card('blue');
  card('red');
  card('blue two');
  gone();
  card('red two');
  assert.deepEqual(looks(), ['red two', 'red']);
});

test('Undo of the first of two deletions brings back the first history', async () => {
  card('red');
  card('red two');
  await H.track('Deleted Card', () => deleteArtifact('component', 'Card'));
  await H.track('Added Card', () => card('blue'));
  await H.track('Deleted Card', () => deleteArtifact('component', 'Card'));
  const undo = () => {
    V.syncAll();
    H.undo();
    V.syncAll();
  };
  undo();
  assert.deepEqual(looks(), ['blue']);
  undo();
  undo();
  assert.deepEqual(looks(), ['red two', 'red']);
  assert.equal(trash().length, 1);
  V.syncAll();
  H.redo();
  V.syncAll();
  H.redo();
  V.syncAll();
  assert.deepEqual(looks(), ['blue']);
  assert.equal(trash().length, 1);
});

test('a look typed by hand never swaps the history of a design for a deleted one', () => {
  card('red');
  gone();
  card('blue');
  card('red');
  assert.deepEqual(looks(), ['red', 'blue']);
});

test('a deleted history from an older Flipbook is kept beside a new one, and still comes back', () => {
  card('red');
  fs.mkdirSync(at('versions/.trash/components'), { recursive: true });
  fs.renameSync(at('versions/components/Card'), at('versions/.trash/components/Card'));
  fs.rmSync(at('components/Card'), { recursive: true });
  V.forgetSyncs();
  S.forget();
  card('blue');
  gone();
  assert.equal(trash().length, 2);
  card('red');
  assert.deepEqual(looks(), ['red']);
});

test('a broken list of any deletion holds a new list back and keeps every version file', () => {
  card('red');
  gone();
  card('blue');
  gone();
  const older = trash().find((f) => f !== 'Card');
  const rel = `versions/.trash/components/${older}/index.json`;
  const sound = fs.readFileSync(at(rel), 'utf8');
  put(rel, '{');
  assert.deepEqual(S.unreadableFiles().map((f) => [f.file, f.what]), [[rel, 'the list of versions of the deleted component Card']]);
  card('red');
  assert.equal(fs.existsSync(at('versions/components/Card')), false);
  assert.throws(() => V.list('component', 'Card'), { status: 409 });
  assert.equal(V.sweep().removed, 0);
  assert.equal(deleted(cleanupPlan()).count, 0);
  put(rel, sound);
  V.syncAll();
  assert.deepEqual(looks(), ['red']);
});

test('Clean up says and removes the histories of deleted designs only once Undo does not need them', async () => {
  card('red');
  gone();
  card('blue');
  await H.track('Deleted Card', () => deleteArtifact('component', 'Card'));
  assert.equal(deleted(cleanupPlan()).count, 0);
  await cleanup();
  assert.equal(trash().length, 2);
  fs.rmSync(at('runs/.history'), { recursive: true });
  S.forget();
  card('green');
  const plan = cleanupPlan();
  assert.deepEqual([deleted(plan).count, deleted(plan).label], [2, 'Versions of 2 designs you deleted']);
  const files = fs.readdirSync(at('versions/blobs'));
  const sizes = (names) => names.reduce((n, f) => n + fs.statSync(at(f)).size, 0);
  const freed = files.filter((f) => /'(red|blue)'/.test(fs.readFileSync(at(`versions/blobs/${f}`), 'utf8'))).map((f) => `versions/blobs/${f}`);
  assert.equal(freed.length, 2);
  assert.equal(deleted(plan).bytes, sizes([...freed, ...trash().map((f) => `versions/.trash/components/${f}/index.json`)]));
  assert.equal(plan.items.find((i) => i.id === 'versionBlobs').count, 0);
  await cleanup();
  assert.deepEqual(trash(), []);
  assert.ok(freed.every((f) => !fs.existsSync(at(f))));
  assert.deepEqual(looks(), ['green']);
  assert.equal(deleted(cleanupPlan()).count, 0);
});

const inApp = (change) => {
  V.syncAll();
  V.appRequest.begin();
  const over = () => {
    V.syncAll();
    V.appRequest.end();
  };
  const done = change();
  return done?.then ? done.then(over) : over();
};
const tune = (words) => inApp(() => H.track(`Tuned ${words}`, () => put('components/Card/Card.tsx', `export function Card() { return '${words}'; }\n`)));

test('Undo of an edit never brings in the history of a deleted design that ended with the same look', async () => {
  card('r0');
  card('r8');
  gone();
  card('r4');
  V.label('component', 'Card', 'v1', { title: 'The good one', star: true });
  await tune('r8');
  await tune('r12');
  inApp(() => H.undo());
  const { versions } = V.list('component', 'Card');
  assert.ok(versions.some((v) => v.title === 'The good one' && v.star));
  assert.match(looks()[0], /r8/);
  assert.ok(!looks().includes('r0'));
  assert.deepEqual(trash(), ['Card']);
  inApp(() => H.redo());
  assert.match(V.filesOf(V.list('component', 'Card').versions.find((v) => v.live))['Card.tsx'], /r12/);
  assert.deepEqual(trash(), ['Card']);
});

const oneCase = fs.existsSync(import.meta.filename.toUpperCase()) && fs.existsSync(import.meta.filename.toLowerCase());
test('two deleted designs whose names differ only in capitals each get their own history back', { skip: !oneCase }, async () => {
  const add = (name) => {
    put(`components/${name}/${name}.tsx`, `export function ${name}() { return '${name}'; }\n`);
    put(`components/${name}/spec.json`, JSON.stringify({ name, kind: 'component', status: 'approved' }));
  };
  add('Card');
  V.syncAll();
  V.label('component', 'Card', 'v1', { title: 'Card first' });
  await inApp(() => H.track('Deleted Card', () => deleteArtifact('component', 'Card')));
  await inApp(() => H.track('Added CARD', () => add('CARD')));
  V.label('component', 'CARD', 'v1', { title: 'CARD first' });
  await inApp(() => H.track('Deleted CARD', () => deleteArtifact('component', 'CARD')));
  assert.deepEqual(trash().map((f) => S.deletedName(f)).sort(), ['CARD', 'Card']);
  inApp(() => H.undo());
  assert.deepEqual(V.list('component', 'CARD').versions.map((v) => v.title), ['CARD first']);
  inApp(() => H.undo());
  inApp(() => H.undo());
  assert.deepEqual(V.list('component', 'Card').versions.map((v) => v.title), ['Card first']);
  assert.deepEqual(trash(), ['CARD']);
});
