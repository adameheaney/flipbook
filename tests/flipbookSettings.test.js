import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canClean, checksLine, guideLine, otherSpaces, sizeOf, storageLine } from '../src/flipbook/settings/lines.ts';
import { FIXES, TOLD, WORDS, toolsText } from '../src/flipbook/help/words.ts';
import { createStart, landing } from '../src/flipbook/shell/opening.ts';
import { addressOf, parsePlace } from '../src/flipbook/shell/address.ts';

const storeOf = (kept = {}) => ({ kept, getItem: (k) => kept[k] ?? null, setItem: (k, v) => void (kept[k] = v) });

test('sizes read like a person would say them', () => {
  assert.deepEqual([1, 900, 2048, 3.25 * 1024 ** 2, 2 * 1024 ** 3].map(sizeOf), ['1 byte', '900 bytes', '2 KB', '3.3 MB', '2.00 GB']);
});

test('storage says what can go, and says so when nothing can', () => {
  const usage = (items) => ({ total: 5 * 1024 ** 2, categories: [], cleanup: { bytes: 1024 ** 2, items } });
  assert.equal(canClean(usage([])), false);
  assert.match(storageLine(usage([])), /^5\.0 MB on this computer\. There is nothing to clean up\.$/);
  assert.match(storageLine(usage([{ id: 'unpicked', label: '', count: 1, bytes: 1 }])), /1\.0 MB can be cleaned up/);
});

test('the background checks line says what is in the way', () => {
  const c = { on: true, ready: true, running: false, browser: 'C:\\Chrome\\msedge.exe' };
  assert.equal(checksLine(c), 'Uses the Edge on this computer.');
  assert.match(checksLine({ ...c, running: true }), /Checking a design in Edge now/);
  assert.match(checksLine({ ...c, on: false }), /^Off/);
  assert.match(checksLine({ ...c, on: false, env: true }), /FLIPBOOK_BROWSER, where/);
  assert.match(checksLine({ ...c, browser: null }), /found no browser/);
  assert.equal(checksLine({ ...c, problem: 'It did not start' }), 'It did not start. Flipbook tries again in ten minutes or so.');
});

test('the guide offers a copy until the workspace has its own', () => {
  assert.equal(guideLine({ on: true, source: 'built-in', text: '', file: null }).title, 'Make the guide yours');
  assert.match(guideLine({ on: true, source: 'workspace', text: 'x', file: 'design-guide.md' }).line, /delete it to go back/);
});

test('the folders opened before leave out the open one', () => {
  const w = { current: { path: 'a', name: 'A', isDefault: false, root: 'a/.flipbook' }, recent: [{ path: 'a', name: 'A' }, { path: 'b', name: 'B' }], missing: null };
  assert.deepEqual(otherSpaces(w).map((x) => x.path), ['b']);
});

test('Flipbook opens where you left off only when asked to, and only on an empty address', () => {
  const store = storeOf();
  const start = createStart(store);
  start.note({ root: 'r', hash: '#/scenes/Home' });
  assert.equal(start.get(), 'activity');
  assert.equal(start.opening(''), null);
  start.set('last');
  assert.deepEqual(createStart(store).opening('#/'), { root: 'r', hash: '#/scenes/Home' });
  assert.equal(createStart(store).opening('#/activity'), null);
  assert.equal(createStart(storeOf({ 'studio.start': 'last' })).get(), 'last');
  for (const bad of ['{', '{}', '{"root":"r","hash":"https://a.b"}']) assert.equal(createStart(storeOf({ 'flipbook.start': 'last', 'flipbook.last': bad })).opening(''), null);
});

test('where you left off falls back when it is gone', () => {
  const data = { project: { artifacts: [{ kind: 'page', name: 'Home' }] }, runs: [{ id: 'r1', kind: 'page', name: 'Home', variants: [] }, { id: 'r2', kind: 'page', name: 'Home', approved: 'a', variants: [] }] };
  const at = (hash, root = 'r') => landing({ root: 'r', hash }, root, data);
  assert.equal(at('#/scenes/Home/round/r1'), '#/scenes/Home/round/r1');
  assert.equal(at('#/scenes/Home/round/gone'), '#/scenes/Home');
  assert.equal(at('#/scenes/Home/version/3'), '#/scenes/Home');
  assert.equal(at('#/scenes/Gone'), '#/activity');
  assert.equal(at('#/activity/r1'), '#/activity/r1');
  assert.equal(at('#/activity/r2'), '#/activity');
  assert.equal(at('#/activity/gone'), '#/activity');
  assert.equal(at('#/settings/app'), '#/settings/app');
  assert.equal(at('#/scenes/Home', 'other'), '#/activity');
});

test('a full browser store does not stop the app', () => {
  const start = createStart({ getItem: () => null, setItem: () => { throw new Error('full'); } });
  start.set('last');
  start.note({ root: 'r', hash: '#/scenes' });
  assert.equal(start.get(), 'last');
});

test('every link in Help goes to a page that is there', () => {
  for (const href of [...TOLD, ...FIXES.map((f) => f.go).filter(Boolean)].map((x) => x.href)) {
    const { place, unknown } = parsePlace(href);
    assert.equal(unknown, '', href);
    assert.equal(addressOf(place), href);
  }
  assert.equal(new Set(FIXES.map((f) => f.id)).size, FIXES.length);
  assert.equal(new Set(WORDS.map((w) => w.word)).size, WORDS.length);
});

test('the tools are written out by name', () => {
  assert.equal(toolsText([{ name: 'a', description: 'one' }, { name: 'b', description: 'two' }]), 'a\none\n\nb\ntwo');
});
