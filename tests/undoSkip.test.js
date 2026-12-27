import './setup.js';
import { test, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import * as S from '../server/store.js';
import * as H from '../server/history/history.js';
import { renameArtifact } from '../server/artifacts.js';
import { api } from '../src/api.ts';
import { apiHandlers } from '../server/api.js';
import { createUndoing } from '../src/flipbook/shell/undoing.ts';
import { createToasts } from '../src/flipbook/ui/toasts.ts';

const at = (rel) => path.join(S.getRoot(), ...rel.split('/'));
const put = (rel, text) => {
  fs.mkdirSync(path.dirname(at(rel)), { recursive: true });
  fs.writeFileSync(at(rel), text);
  S.forget();
};
const text = (rel) => fs.readFileSync(at(rel), 'utf8');
const wipe = () => {
  for (const rel of ['components', 'runs', 'versions', 'product.md', 'design-brief.md', 'decisions.jsonl']) fs.rmSync(at(rel), { recursive: true, force: true });
  S.forget();
};
const write = (label, files) => H.track(label, () => Object.entries(files).forEach(([rel, words]) => put(rel, words)));
const everyFile = () => Object.fromEntries(fs.readdirSync(S.getRoot(), { recursive: true, withFileTypes: true }).filter((e) => e.isFile() && !e.parentPath.includes('.history')).map((e) => [path.join(e.parentPath, e.name), fs.readFileSync(path.join(e.parentPath, e.name), 'utf8')]));
const refusal = (move) => {
  try {
    move();
  } catch (e) {
    return e;
  }
  return assert.fail('it was not refused');
};

beforeEach(wipe);
afterEach(wipe);

test('a refused step can be left out, which changes no file, and the one before it is undone', async () => {
  put('product.md', 'One');
  put('design-brief.md', 'Calm');
  await write('Edited the brief', { 'design-brief.md': 'Bold' });
  await write('Edited the product', { 'product.md': 'Two' });
  put('product.md', 'By hand');
  const e = refusal(() => H.undo());
  assert.equal(e.skip, H.history().undoId);
  const before = everyFile();
  const now = H.skip('undo', e.skip);
  assert.deepEqual(everyFile(), before);
  assert.deepEqual([now.skipped, now.undoLabel, now.canRedo], ['Edited the product', 'Edited the brief', false]);
  assert.equal(fs.existsSync(at(`runs/.history/${e.skip}.json`)), false);
  H.undo();
  assert.deepEqual([text('design-brief.md'), text('product.md')], ['Calm', 'By hand']);
  assert.equal(H.redo().did, 'Edited the brief');
});

test('an older step that needs the one left out is refused, also when its file is back where it began', async () => {
  put('product.md', 'One');
  put('design-brief.md', 'Calm');
  await write('First', { 'product.md': 'Two' });
  await write('Second', { 'product.md': 'One', 'design-brief.md': 'Bold' });
  put('design-brief.md', 'By hand');
  H.skip('undo', refusal(() => H.undo()).skip);
  const e = refusal(() => H.undo());
  assert.match(e.message, /Can't undo "First"\. product\.md was changed after it/);
  assert.deepEqual(H.skip('undo', e.skip).canUndo, false);
  assert.deepEqual([text('product.md'), text('design-brief.md')], ['One', 'By hand']);
});

test('making an item is not said to be undone once its rename was left out', async () => {
  await H.track('Added Chip', () => {
    put('components/Chip/Chip.tsx', 'export function Chip() { return null; }\n');
    put('components/Chip/spec.json', JSON.stringify({ name: 'Chip', kind: 'component', status: 'approved' }));
  });
  await H.track('Renamed Chip to Tag', () => renameArtifact('component', 'Chip', 'Tag'));
  put('components/Tag/Tag.tsx', 'export function Tag() { return 1; }\n');
  H.skip('undo', refusal(() => H.undo()).skip);
  assert.match(refusal(() => H.undo()).message, /Can't undo "Added Chip"/);
  assert.ok(fs.existsSync(at('components/Tag/Tag.tsx')));
});

test('a round follows the same rule: a dismissal that was taken back by the step left out is not undone', async () => {
  const run = { id: 'r1', kind: 'component', name: 'Chip', brief: 'b', createdAt: '2026-01-01T00:00:00Z', variants: [{ id: 'a', status: 'ready' }, { id: 'b', status: 'ready' }] };
  S.saveRun(run);
  const mark = (dismissed) => {
    const now = S.getStoredRun('r1');
    if (dismissed) now.variants[1].dismissed = 5;
    else delete now.variants[1].dismissed;
    S.saveStoredRun(now);
  };
  await H.track('Dismissed B', () => mark(true), ['r1']);
  await H.track('Brought B back', () => {
    mark(false);
    put('product.md', 'Two');
  }, ['r1']);
  put('product.md', 'By hand');
  H.skip('undo', refusal(() => H.undo()).skip);
  assert.match(refusal(() => H.undo()).message, /Can't undo "Dismissed B"\. The round was changed after it, so nothing was changed\.$/);
});

test('redo is left out the same way', async () => {
  put('product.md', 'One');
  put('design-brief.md', 'Calm');
  await write('Edited the product', { 'product.md': 'Two' });
  await write('Edited the brief', { 'design-brief.md': 'Bold' });
  H.undo();
  H.undo();
  put('product.md', 'By hand');
  const now = H.skip('redo', refusal(() => H.redo()).skip);
  assert.deepEqual([now.skipped, now.redoLabel, now.canUndo], ['Edited the product', 'Edited the brief', false]);
  assert.equal(H.redo().did, 'Edited the brief');
  assert.deepEqual([text('product.md'), text('design-brief.md')], ['By hand', 'Bold']);
});

test('a step that can be undone, or is not the next one, is never left out', async () => {
  put('product.md', 'One');
  await write('Edited the product', { 'product.md': 'Two' });
  const { undoId } = H.history();
  assert.throws(() => H.skip('undo', undoId), { status: 409, message: /can be undone now/ });
  assert.throws(() => H.skip('undo', 'other'), { status: 409 });
  assert.throws(() => H.skip('undo'), { status: 409 });
  assert.throws(() => H.skip('redo', undoId), { status: 400 });
  assert.throws(() => H.skip('sideways', undoId), { status: 400 });
  assert.equal(H.history().undoId, undoId);
  H.undo();
  assert.equal(text('product.md'), 'One');
});

test('a step whose record is gone can be left out; one that is only held cannot', async () => {
  put('product.md', 'One');
  await write('First', { 'design-brief.md': 'Bold' });
  await write('Second', { 'product.md': 'Two' });
  const { undoId } = H.history();
  const read = fs.readFileSync;
  const hold = (match) => {
    S.forget();
    fs.readFileSync = (file, ...rest) => {
      if (match.test(String(file).replaceAll('\\', '/'))) throw Object.assign(new Error('EBUSY'), { code: 'EBUSY', syscall: 'open', path: String(file) });
      return read(file, ...rest);
    };
  };
  try {
    for (const match of [new RegExp(`${undoId}\\.json$`), /product\.md$/]) {
      hold(match);
      const e = refusal(() => H.undo());
      assert.deepEqual([e.status, e.skip], [409, undefined]);
      assert.throws(() => H.skip('undo', undoId), { status: 409 });
    }
  } finally {
    fs.readFileSync = read;
    S.forget();
  }
  assert.equal(H.history().undoId, undoId);
  fs.rmSync(at(`runs/.history/${undoId}.json`));
  S.forget();
  const e = refusal(() => H.undo());
  assert.equal(H.skip('undo', e.skip).undoLabel, 'First');
  H.undo();
  assert.equal(fs.existsSync(at('design-brief.md')), false);
});

const app = (answers) => {
  const sent = [];
  const toasts = createToasts({ set: () => 0, clear() {}, now: () => 0 });
  const undoing = createUndoing({
    get: async () => ({ canUndo: true, canRedo: true, undoId: 's9', undoLabel: 'Described PostCard', redoLabel: 'Described PostCard' }),
    post: async (where, body) => {
      sent.push([where, body]);
      const answer = answers.shift();
      if (answer instanceof Error) throw answer;
      return answer;
    },
    toasts,
    names: () => ['PostCard'],
    refresh: async () => {},
    renamed() {},
  });
  return { sent, toasts, undoing };
};
const refused = (more) => Object.assign(new Error('Can’t undo it.'), more);

test('the message of a refused Undo offers to skip the step, then names the one before it', async () => {
  const { sent, toasts, undoing } = app([refused({ skip: 's9' }), { skipped: 'Described PostCard', canUndo: true, undoId: 's8', undoLabel: 'Renamed PostCard to Story' }, { did: 'Renamed PostCard to Story' }]);
  await undoing.undo();
  assert.deepEqual([toasts.get().bad, toasts.get().stays, toasts.get().action.label], [true, true, 'Skip this step']);
  await toasts.get().action.run();
  assert.deepEqual(sent[1], ['history/skip', { way: 'undo', step: 's9' }]);
  assert.equal(toasts.get().text, 'Skipped: Described Post card. No file was changed. Next to undo: Renamed Post card to Story');
  assert.equal(toasts.get().action.label, 'Undo it');
  await toasts.get().action.run();
  assert.equal(sent[2][0], 'history/undo');
  assert.match(toasts.get().text, /^Undid: /);
});

test('skipping the last step says there is nothing else, for Redo too, and a failed skip says why', async () => {
  const { sent, toasts, undoing } = app([refused({ skip: 's3' }), { skipped: 'Described PostCard', canRedo: false, redoLabel: '' }, refused(), refused({ skip: 's9' }), refused()]);
  await undoing.redo();
  await toasts.get().action.run();
  assert.deepEqual(sent[1], ['history/skip', { way: 'redo', step: 's3' }]);
  assert.deepEqual([toasts.get().text, toasts.get().action], ['Skipped: Described Post card. No file was changed. There is nothing else to redo', undefined]);
  await undoing.undo();
  assert.equal(toasts.get().action, undefined);
  await undoing.undo();
  await toasts.get().action.run();
  assert.deepEqual([toasts.get().bad, toasts.get().action], [true, undefined]);
});

const flipbook = apiHandlers();
after(() => flipbook.close());
const served = (url, { method, body }) =>
  new Promise((resolve) => {
    const req = Object.assign(Readable.from(body ? [Buffer.from(body)] : []), { method, url, headers: { host: 'localhost' } });
    const res = { statusCode: 200, once() {}, setHeader() {}, end: (words) => resolve(new Response(words, { status: res.statusCode })) };
    flipbook.handle(req, res, () => resolve(new Response('{}', { status: 404 })));
  });

test('the refusal reaches the app with the step to skip, and skipping it goes through the server', async () => {
  put('product.md', 'One');
  await write('Edited the brief', { 'design-brief.md': 'Bold' });
  await write('Edited the product', { 'product.md': 'Two' });
  put('product.md', 'By hand');
  const fetchNow = globalThis.fetch;
  globalThis.fetch = served;
  try {
    const { undoId } = await api('GET', 'history');
    await assert.rejects(api('POST', 'history/undo', { step: undoId }), (e) => e.skip === undoId && /Can't undo "Edited the product"/.test(e.message));
    await assert.rejects(api('POST', 'history/undo', { step: 'other' }), (e) => !('skip' in e));
    assert.equal((await api('POST', 'history/skip', { way: 'undo', step: undoId })).undoLabel, 'Edited the brief');
  } finally {
    globalThis.fetch = fetchNow;
  }
  assert.equal(text('product.md'), 'By hand');
});
