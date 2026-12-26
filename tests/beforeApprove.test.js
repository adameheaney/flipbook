import { ROOT, put, resetRoot, TOKENS } from './setup.js';
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import * as S from '../server/store.js';
import { drawnWith, tokensSince } from '../server/rounds/drawnWith.js';
import { createLeftOut, mainFirst, otherLooks, wantedAgain } from '../src/flipbook/flip/otherLooks.ts';
import { deckFit } from '../src/flipbook/flip/fitting.ts';

beforeEach(resetRoot);

const says = (more) => otherLooks({ kind: 'page', width: 1440, paper: 'light', dark: true, without: [], ...more }).map((o) => o.label);

test('a scene shows the phone, the laptop and the other theme, whichever one is on the stage', () => {
  assert.deepEqual(says({}), ['Phone, light', 'Laptop, dark']);
  assert.deepEqual(says({ width: 390 }), ['Phone, dark', 'Laptop, light']);
  assert.deepEqual(says({ width: 768, paper: 'dark' }), ['Phone, dark', 'Laptop, light']);
  assert.deepEqual(says({ kind: 'component', width: 0 }), ['Dark']);
});

test('no dark colors means no dark picture, but light is still offered from dark', () => {
  assert.deepEqual(says({ dark: false }), ['Phone, light']);
  assert.deepEqual(says({ dark: false, width: 390 }), ['Laptop, light']);
  assert.deepEqual(says({ dark: false, paper: 'dark' }), ['Phone, dark', 'Laptop, light']);
  assert.deepEqual(says({ paper: 'both' }), ['Phone, light']);
  assert.deepEqual(says({ width: 768, dark: false }), ['Phone, light', 'Laptop, light']);
  assert.deepEqual(says({ width: 1920, paper: 'both' }), ['Phone, light', 'Laptop, light']);
  assert.deepEqual(says({ kind: 'component', width: 0, dark: false }), []);
});

test('a screen a design is not made for stays out, in that workspace only', () => {
  const kept = {};
  const store = { getItem: (k) => kept[k] ?? null, setItem: (k, v) => void (kept[k] = v) };
  let root = '/a';
  const out = createLeftOut(store, () => root);
  out.set('phone', true);
  assert.deepEqual(says({ without: out.get() }), ['Laptop, dark']);
  root = '/b';
  assert.deepEqual(out.get(), []);
  root = '/a';
  assert.deepEqual(createLeftOut(store, () => root).get(), ['phone']);
  out.set('phone', false);
  assert.deepEqual(out.get(), []);
});

test('choosing a size yourself brings its picture back', () => {
  let scene = 1440;
  let tell;
  const out = createLeftOut({ getItem: () => null, setItem: () => {} }, () => '/a');
  wantedAgain({ get: () => ({ scene }), subscribe: (fn) => (tell = fn) }, out);
  out.set('phone', true);
  out.set('laptop', true);
  tell();
  assert.deepEqual(out.get(), ['phone', 'laptop']);
  scene = 390;
  tell();
  assert.deepEqual(out.get(), ['laptop']);
});

test('a phone keeps the shape of a phone, and other sizes only their width', () => {
  assert.deepEqual(deckFit(390, 844, false), { maxInlineSize: 'min(390px, 100% - 2 * var(--page-padding))', maxBlockSize: 844, aspectRatio: '390 / 844' });
  assert.equal(deckFit(390, 844, true).aspectRatio, '796 / 844');
  assert.deepEqual(deckFit(768, 1024, false), { maxInlineSize: 768 });
  assert.deepEqual(deckFit(390, 0, false), { maxInlineSize: 390 });
  assert.equal(deckFit(1440, 900, false), undefined);
});

test('a waiting option names the tokens that changed after it was drawn, also through its components', () => {
  put('components/Tag/Tag.css', '.t { color: var(--color-accent); }');
  put('components/Tag/Tag.tsx', 'export default () => null;');
  put('components/Badge/Badge.tsx', 'import Tag from "@ds/Tag/Tag"; export default () => null;');
  put('shells/Frame/spec.json', { name: 'Frame', kind: 'shell', default: true });
  put('shells/Frame/Frame.tsx', 'export default () => null;');
  put('shells/Frame/Frame.css', '.f { background: var(--color-bg); }');
  const scene = { 'Home.tsx': 'import Badge from "@ds/Badge/Badge";' };
  assert.deepEqual(Object.keys(drawnWith(scene, { kind: 'page', name: 'Home', shell: 'none' }).tokens), ['color-accent']);
  const had = drawnWith(scene, { kind: 'page', name: 'Home' });
  assert.deepEqual(Object.keys(had.tokens), ['color-accent', 'color-bg']);
  const run = { kind: 'page', variants: [{ id: 'a', status: 'ready', drawnWith: had }, { id: 'b', status: 'ready' }] };
  assert.deepEqual(tokensSince(run), {});
  put('tokens.json', { ...TOKENS, color: { ...TOKENS.color, accent: { $value: '#ff0000', $type: 'color' }, bg: { $value: '#ffffff', $type: 'color', $extensions: { mode: { dark: '#111111' } } } } });
  const { a, b } = tokensSince(run);
  assert.equal(b, undefined);
  assert.deepEqual(a.map((c) => [c.name, c.was, c.now, Boolean(c.dark)]), [['color-accent', '#2563eb', '#ff0000', false], ['color-bg', '#ffffff', '#111111', true]]);
  assert.deepEqual(tokensSince({ ...run, approved: 'a' }), {});
  put('tokens.json', { ...TOKENS, color: { ...TOKENS.color, accent: { $value: '#2563EB', $type: 'color' } } });
  assert.deepEqual(tokensSince(run), {});
  put('tokens.json', TOKENS);
  assert.deepEqual(tokensSince(run), {});
  assert.ok(fs.existsSync(path.join(ROOT, 'tokens.json')) && S.resolvedTokens()['color-bg']);
});

test('the main colors are named before their shades and before other tokens', () => {
  const names = ['color-accent-hover', 'space-2', 'color-text'].map((name) => ({ name, was: 'a', now: 'b' }));
  assert.deepEqual(mainFirst(names).map((c) => c.name), ['color-text', 'color-accent-hover', 'space-2']);
});

test('a design with dark styling of its own is known, whatever the tokens have', () => {
  assert.equal(drawnWith({ 'Home.css': '[data-theme="dark"] .a { color: red; }' }).ownDark, true);
  assert.equal(drawnWith({ 'Home.css': '.a { color: red; }' }).ownDark, undefined);
});
