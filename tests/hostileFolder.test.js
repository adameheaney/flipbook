import { TMP } from './setup.js';
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as S from '../server/store.js';
import * as W from '../server/workspace.js';
import * as V from '../server/versions.js';
import * as H from '../server/history/history.js';
import * as B from '../server/history/blobs.js';
import { health } from '../server/overview.js';
import { listApproved } from '../server/checks/lint.js';
import { finishAgentVariant, startRun } from '../server/rounds/generate.js';
import { unreadSays } from '../src/flipbook/shell/unread.ts';
import { cleanup } from '../server/storage.js';
import { removeRound } from '../server/rounds/dropped.js';

let n = 0;
let dir;
let outside;
const put = (file, value) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value));
};
const inside = (rel) => path.join(dir, '.flipbook', rel);
const link = (to, at) => {
  fs.mkdirSync(path.dirname(at), { recursive: true });
  fs.symlinkSync(to, at, 'junction');
};
const run = (id, over = {}) => ({ id, kind: 'component', name: 'Card', brief: 'x', createdAt: '2026-01-01T00:00:00.000Z', variants: [{ id: 'a', status: 'ready' }, { id: 'b', status: 'ready' }], ...over });

beforeEach(() => {
  const base = path.join(TMP, `hostile${++n}`);
  dir = path.join(base, 'project');
  outside = path.join(base, 'victim');
  put(path.join(outside, 'keep.txt'), 'mine');
  put(path.join(outside, 'v7', 'keep.txt'), 'mine');
  put(inside('tokens.json'), '{}');
});
afterEach(() => {
  W.openWorkspace(null);
  assert.equal(fs.readFileSync(path.join(outside, 'keep.txt'), 'utf8'), 'mine');
  assert.equal(fs.readFileSync(path.join(outside, 'v7', 'keep.txt'), 'utf8'), 'mine');
});

test('a list with a version whose id or files are a path is not used at all', () => {
  const hash = 'a'.repeat(64);
  put(inside(`versions/blobs/${hash}.tsx`), 'bad');
  for (const version of [{ id: '../../../../victim', n: 1 }, { id: 'v2', n: 2, files: { '../../../../../../victim/out.tsx': hash } }, { id: 'v3', n: 3, files: { 'tokens.json': '../../../../victim/keep' } }]) {
    put(inside('versions/tokens/index.json'), { head: 'v1', versions: [version] });
    S.forget();
    W.openWorkspace(dir);
    V.syncAll();
    assert.equal(V.readIndex('tokens'), null);
    assert.throws(() => V.restore('tokens', 'tokens', 'v1'), { status: 409 });
  }
  assert.equal(fs.existsSync(path.join(outside, 'out.tsx')), false);
});

test('Undo refuses a step that names a file outside the workspace', () => {
  W.openWorkspace(dir);
  for (const rel of ['../../victim/out.cmd', 'runs/../../../victim/out.cmd', 'components/Card/..\\..\\..\\..\\victim\\out.cmd', 'package.json', 'linked/Card/out.cmd']) {
    put(inside('runs/.history/abc.json'), { v: 2, refs: { [rel]: { before: B.putText('bad'), after: null } } });
    put(inside('runs/.history/index.json'), { at: 0, entries: [{ id: 'abc', label: 'Changed the tokens' }] });
    S.forget();
    assert.throws(() => H.undo(), /missing on disk/);
  }
  link(outside, inside('components/Card'));
  put(inside('runs/.history/abc.json'), { v: 2, refs: { 'components/Card/keep.txt': { before: null, after: B.putText('mine') } } });
  S.forget();
  assert.throws(() => H.undo(), /missing on disk/);
});

test('a change never deletes the file a made-up history entry names', async () => {
  put(path.join(outside, 'secret.json'), '{}');
  put(inside('runs/.history/index.json'), { at: -1, entries: [{ id: '../../../../victim/secret', label: 'x' }] });
  W.openWorkspace(dir);
  await H.track('Changed the product', () => S.saveProduct('# New\n'));
  assert.equal(H.undo().did, 'Changed the product');
  assert.ok(fs.existsSync(path.join(outside, 'secret.json')));
});

test('Clean up leaves folders reached through a link alone', async () => {
  link(outside, inside('versions/.view/tokens'));
  link(outside, inside('versions/blobs'));
  W.openWorkspace(dir);
  await cleanup();
});

test('a round is known by its folder, whatever its file says', () => {
  put(inside('runs/a1/run.json'), run('b1'));
  put(inside('runs/b1/run.json'), run('b1'));
  put(inside('runs/c1/run.json'), run('../../x', { variants: [{ id: 'a', status: 'generating' }] }));
  put(inside('runs/d1/run.json'), run('d1', { variants: [null, { id: 'a', status: 'generating' }] }));
  W.openWorkspace(dir);
  assert.deepEqual(S.listStoredRuns().map((r) => r.id).sort(), ['a1', 'b1', 'c1']);
  removeRound('a1');
  assert.deepEqual([fs.existsSync(inside('runs/a1')), fs.existsSync(inside('runs/b1'))], [false, true]);
});

test('an earlier folder with links in it is copied with its links, without its packages', () => {
  fs.rmSync(inside(''), { recursive: true });
  const old = (rel) => path.join(dir, '.studio', rel);
  put(old('tokens.json'), '{}');
  put(old('assets/logo.txt'), 'logo');
  put(old('node_modules/big/index.js'), 'x');
  link(outside, old('shared'));
  link(old('assets'), old('art'));
  W.openWorkspace(dir);
  assert.equal(fs.readFileSync(inside('shared/keep.txt'), 'utf8'), 'mine');
  assert.equal(fs.realpathSync(inside('art')), fs.realpathSync(inside('assets')));
  assert.equal(fs.existsSync(inside('node_modules')), false);
  fs.unlinkSync(inside('shared'));
});

const item = (folder, kind, name) => {
  put(path.join(folder, `${name}.tsx`), `export const ${name} = () => <i>theirs</i>;\n`);
  put(path.join(folder, 'spec.json'), { name, kind, status: 'approved' });
};

for (const [kind, section] of [['component', 'components'], ['page', 'pages'], ['shell', 'shells']])
  test(`a ${kind} whose folder is a link to somewhere outside is not read or written, and the rest still loads`, async () => {
    const theirs = path.join(outside, 'Card');
    item(theirs, kind, 'Card');
    item(inside('components/Good'), 'component', 'Good');
    link(theirs, inside(`${section}/Card`));
    W.openWorkspace(dir);
    const said = new RegExp(`${section}/Card is a link to .*Card, outside this project\\. Put a folder with its own files in its place`);
    assert.deepEqual(S.listArtifacts().map((a) => a.name), ['Good']);
    assert.deepEqual(listApproved(), ['Good']);
    assert.equal(S.shellIndex().byName.size, 0);
    assert.deepEqual(S.readCode(inside(`${section}/Card`)), {});
    const [found, ...more] = S.unreadableFiles();
    assert.deepEqual([found.file, found.link, more.length], [`${section}/Card/spec.json`, true, 0]);
    assert.match(found.error, said);
    assert.match(unreadSays([found]).line, said);
    assert.match(health().unreadable.files[0], said);
    for (const act of [() => S.getArtifact(kind, 'Card'), () => S.saveSpec(kind, 'Card', {}), () => S.replaceCode(inside(`${section}/Card`), {}), () => S.writeText(inside(`${section}/Card/Card.tsx`), 'bad'), () => S.createArtifact(kind, 'Card', ''), () => S.saveChecks(kind, 'Card', [], true)]) assert.throws(act, (e) => e.status === 409 && said.test(e.message));
    V.syncAll();
    assert.ok(V.readIndex('component', 'Good'));
    assert.equal(V.readIndex(kind, 'Card'), null);
    await H.track('Changed the product', () => S.saveProduct('# New\n'));
    assert.equal(H.undo().did, 'Changed the product');
    assert.match(fs.readFileSync(path.join(theirs, 'Card.tsx'), 'utf8'), /theirs/);
    assert.equal(fs.existsSync(path.join(theirs, 'checks.json')), false);
    fs.unlinkSync(inside(`${section}/Card`));
    item(inside(`${section}/Card`), kind, 'Card');
    S.forget();
    assert.equal(S.getArtifact(kind, 'Card').name, 'Card');
  });

test('a whole section that is a link to somewhere outside is named, and the rest still loads', async () => {
  item(path.join(outside, 'components', 'Card'), 'component', 'Card');
  item(inside('pages/Home'), 'page', 'Home');
  link(path.join(outside, 'components'), inside('components'));
  W.openWorkspace(dir);
  assert.deepEqual(S.listArtifacts().map((a) => a.name), ['Home']);
  assert.deepEqual(S.unreadableFiles().map((f) => [f.file, f.what]), [['components', 'the components folder']]);
  assert.throws(() => S.createArtifact('component', 'New', ''), /components is a link to/);
  assert.deepEqual(fs.readdirSync(path.join(outside, 'components')), ['Card']);
  await H.track('Changed the product', () => S.saveProduct('# New\n'));
  fs.unlinkSync(inside('components'));
});

test('a round or an option of one that is a link to somewhere outside is not read or written', () => {
  const theirs = path.join(outside, 'r1');
  put(path.join(theirs, 'run.json'), run('r1'));
  item(path.join(theirs, 'a'), 'component', 'Card');
  put(inside('runs/r2/run.json'), run('r2'));
  item(inside('runs/r2/b'), 'component', 'Card');
  link(theirs, inside('runs/r1'));
  link(path.join(theirs, 'a'), inside('runs/r2/a'));
  W.openWorkspace(dir);
  assert.deepEqual(S.listAllRuns().map((r) => r.id), ['r2']);
  assert.deepEqual(S.unreadableFiles().map((f) => f.file).sort(), ['runs/r1/run.json', 'runs/r2/a']);
  assert.throws(() => S.getRun('r1'), /runs\/r1 is a link to/);
  assert.throws(() => S.saveStoredRun(run('r1')), /runs\/r1 is a link to/);
  assert.throws(() => S.approveVariant('r2', 'a'), /runs\/r2\/a is a link to/);
  assert.throws(() => finishAgentVariant('r2', 'a'), /runs\/r2\/a is a link to/);
  assert.throws(() => S.readFolderWhole(S.variantDir('r2', 'a')), /is a link to/);
  assert.throws(() => S.writeFolderWhole(S.variantDir('r2', 'a'), {}), /is a link to/);
  assert.deepEqual(Object.keys(S.readCode(S.variantDir('r2', 'b'))), ['Card.tsx']);
  assert.deepEqual(fs.readdirSync(path.join(theirs, 'a')).sort(), ['Card.tsx', 'spec.json']);
});

test('links that stay in the project work, and so does a project or .flipbook that is a link itself', () => {
  item(path.join(dir, 'design', 'Card'), 'component', 'Card');
  link(path.join(dir, 'design', 'Card'), inside('components/Card'));
  W.openWorkspace(dir);
  assert.deepEqual(S.listArtifacts().map((a) => a.name), ['Card']);
  S.saveSpec('component', 'Card', { status: 'approved', description: 'mine' });
  assert.match(fs.readFileSync(path.join(dir, 'design/Card/spec.json'), 'utf8'), /mine/);
  assert.deepEqual(S.unreadableFiles(), []);

  const linked = path.join(path.dirname(dir), 'linked');
  link(dir, linked);
  W.openWorkspace(linked);
  assert.deepEqual(S.listArtifacts().map((a) => a.name), ['Card']);

  const kept = path.join(path.dirname(dir), 'kept');
  item(path.join(kept, 'components', 'Badge'), 'component', 'Badge');
  put(path.join(kept, 'tokens.json'), '{}');
  const other = path.join(path.dirname(dir), 'other');
  link(kept, path.join(other, '.flipbook'));
  W.openWorkspace(other);
  assert.deepEqual(S.listArtifacts().map((a) => a.name), ['Badge']);
  const round = startRun({ kind: 'component', name: 'Badge', brief: 'x', count: 1, fromCurrent: true });
  assert.ok(fs.existsSync(path.join(kept, 'runs', round.id, 'a', 'Badge.tsx')));
  assert.deepEqual(S.unreadableFiles(), []);
  removeRound(round.id);
});

test('a folder swapped for a link while the workspace is watched is seen as one', () => {
  item(inside('components/Card'), 'component', 'Card');
  const theirs = path.join(outside, 'Card');
  item(theirs, 'component', 'Card');
  W.openWorkspace(dir);
  const root = S.getRoot();
  S.watching(root, true);
  try {
    assert.equal(S.listArtifacts().length, 1);
    fs.rmSync(inside('components/Card'), { recursive: true });
    link(theirs, inside('components/Card'));
    assert.throws(() => S.writeText(inside('components/Card/Card.tsx'), 'bad'), /is a link to/, 'a write looks again, before the watcher says so');
    S.changed(root, 'components/Card');
    assert.deepEqual(S.listArtifacts(), []);
  } finally {
    S.watching(root, false);
  }
});

test('when runs/ is a link to somewhere outside, no change, Undo or Clean up reads, writes or removes anything there', async () => {
  const blob = `${'a'.repeat(64)}.gz`;
  put(path.join(outside, '.blobs', blob), 'theirs');
  put(path.join(outside, '.comments', 'r1.json'), '{"comments":[]}');
  put(path.join(outside, '.history', 'index.json'), { at: 0, entries: [{ id: 'abc', label: 'Theirs' }] });
  put(path.join(outside, '.history', 'abc.json'), '{}');
  const there = () => fs.readdirSync(outside, { recursive: true }).sort();
  const before = there();
  link(outside, inside('runs'));
  W.openWorkspace(dir);
  const said = /\bruns is a link to .* outside this project/;
  await assert.rejects(H.track('Changed the product', () => S.writeText(inside('product.md'), 'New')), (e) => e.status === 409 && said.test(e.message));
  assert.equal(fs.existsSync(inside('product.md')), false);
  assert.throws(() => B.putText('new'), said);
  assert.throws(() => S.saveComments('r1', []), said);
  assert.deepEqual([H.history().canUndo, B.listBlobs(), B.removeBlob(blob)], [false, [], false]);
  S.writeText(inside('product.md'), 'By the agent');
  assert.equal(fs.readFileSync(inside('product.md'), 'utf8'), 'By the agent');
  await cleanup().catch(() => {});
  assert.deepEqual(there(), before);
});

test('a runs/ that is a link to a folder in the project keeps its Undo history there', async () => {
  fs.mkdirSync(path.join(dir, 'elsewhere'), { recursive: true });
  put(path.join(dir, 'package.json'), '{}');
  link(path.join(dir, 'elsewhere'), inside('runs'));
  W.openWorkspace(dir);
  await H.track('Changed the product', () => S.writeText(inside('product.md'), 'New'));
  assert.ok(fs.existsSync(path.join(dir, 'elsewhere', '.history', 'index.json')));
  H.undo();
  assert.equal(fs.existsSync(inside('product.md')), false);
});
