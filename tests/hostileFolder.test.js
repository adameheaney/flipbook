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

test('a version whose id is a path is ignored, and so is one whose files are', () => {
  const hash = 'a'.repeat(64);
  put(inside(`versions/blobs/${hash}.tsx`), 'bad');
  put(inside('versions/tokens/index.json'), { head: 'v1', versions: [{ id: '../../../../victim', n: 1 }, { id: 'v2', n: 2, files: { '../../../../../../victim/out.tsx': hash } }, { id: 'v3', n: 3, files: { 'tokens.json': '../../../../victim/keep' } }] });
  W.openWorkspace(dir);
  V.syncAll();
  assert.deepEqual(V.readIndex('tokens').versions.filter((v) => !v.files?.['tokens.json'] || v.id.includes('.')), []);
  assert.ok(!JSON.stringify(V.readIndex('tokens')).includes('victim'));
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
