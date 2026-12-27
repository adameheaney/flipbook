import { put, read, resetRoot } from './setup.js';
import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Readable } from 'node:stream';
import * as S from '../server/store.js';
import * as T from '../server/rounds/tokenRound.js';
import { apiHandlers } from '../server/api.js';
import { versionsMiddleware } from '../server/versionsApi.js';
import { boardOf, dialOf, faceOf, findTokens, firstToken, lineIn, niceName, sheetOf, shortValue, swingOf } from '../src/flipbook/tokens/sheets.ts';
import { couldFollow, describeToken, designsWith, followersOf, keepingDark, removeToken, renameToken, setValue, untouched, withDrafts, wrongWith } from '../src/flipbook/tokens/edits.ts';
import { hardToRead, worseThan } from '../src/flipbook/tokens/contrast.ts';
import { changesIn, resolved, tokenCards } from '../src/flipbook/tokens/options.ts';

const flipbook = apiHandlers();
after(() => flipbook.close());
const versions = versionsMiddleware();

function call(method, path, body) {
  const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]);
  Object.assign(req, { method, url: `/api/${path}`, headers: { host: 'localhost' } });
  return new Promise((resolve, reject) => {
    let step;
    const res = {
      statusCode: 200,
      once: () => {},
      setHeader: (name, value) => name === 'X-Flipbook-Step' && (step = value),
      end: (text) => {
        const data = JSON.parse(text);
        if (res.statusCode === 200) resolve(step ? { ...data, step } : data);
        else reject(Object.assign(new Error(data.error), { status: res.statusCode }));
      },
    };
    versions(req, res, () => flipbook.handle(req, res, () => reject(new Error('No such route'))));
  });
}

const RAW = {
  color: {
    blue: { 600: { $value: '#2563eb', $type: 'color' }, 700: { $value: '#1d4ed8', $type: 'color' } },
    accent: { $value: '{color.blue.600}', $type: 'color', $extensions: { mode: { dark: '{color.blue.700}' } } },
    bg: { $value: '#ffffff', $type: 'color', $extensions: { mode: { dark: '#000000' } } },
    text: { $value: '#111111', $type: 'color' },
    glow: { $value: 'color-mix(in srgb, {color.accent} 20%, transparent)', $type: 'color' },
  },
  space: { 2: { $value: '8px', $type: 'dimension' } },
};
const flatOf = (raw) => S.flattenTokens(raw);
const flat = flatOf(RAW);
const get = (list, path) => list.find((t) => t.path === path);
const yes = () => true;

beforeEach(() => {
  resetRoot();
  S.forget();
});

test('a token sits on the sheet of its job, and the rest under Other in families', () => {
  assert.equal(sheetOf('color.accent'), 'color');
  assert.equal(sheetOf('space.2'), 'other');
  const groups = boardOf(flat, 'other');
  assert.deepEqual(groups.map((g) => g.title), ['Palette', 'Space steps', 'Everything else']);
  assert.deepEqual(groups[0].ramps.map((r) => [r.name, r.rows.length]), [['Blue', 2]]);
  const color = boardOf(flat, 'color').flatMap((g) => g.rows);
  assert.ok(color.some((r) => r.path === 'color.accent' && r.token));
  assert.ok(color.some((r) => !r.token));
  assert.equal(firstToken(flat, 'color'), 'color.bg');
  assert.equal(firstToken([], 'other'), '');
});

test('finding a token looks across every sheet, at names, uses and values', () => {
  const find = (words) => findTokens(flat, words, (t) => shortValue(t.type, t.value)).map((g) => [g.id, g.rows.map((r) => r.path)]);
  assert.deepEqual(find('  Blue 6 '), [['palette', ['color.blue.600']]]);
  assert.deepEqual(find('color-blue-7'), [['palette', ['color.blue.700']]]);
  assert.deepEqual(find('8px'), [['scale-space', ['space.2']]]);
  assert.deepEqual(find('checked control'), [['accent', ['color.accent']]]);
  assert.deepEqual(find('zebra'), []);
  assert.deepEqual(findTokens(flat, 'zebra', () => '', 'color.accent').map((g) => g.rows.map((r) => r.path)), [['color.accent']], 'the token being edited stays in the results');
  assert.ok(find('skeleton')[0][1].includes('color.skeleton'));
});

test('names, faces and values are plain', () => {
  assert.equal(niceName('color.text-muted'), 'Text muted');
  assert.equal(niceName('color.bg'), 'Page');
  assert.equal(faceOf('control.radius', 'dimension'), 'corner');
  assert.equal(faceOf('motion.duration.enter', 'duration'), 'time');
  assert.equal(shortValue('color', 'rgb(255, 0, 0)'), '#ff0000');
  assert.equal(shortValue('fontFamily', '"Outfit", sans-serif'), 'Outfit');
  assert.equal(shortValue('cubicBezier', 'cubic-bezier(0.34, 1.56, 0.64, 1)'), '0.34, 1.56, 0.64, 1');
  assert.equal(shortValue('cubicBezier', 'ease-out'), 'ease-out');
  assert.equal(shortValue('shadow', '0 2px 8px rgba(0, 0, 0, 0.25), 0 0 1px #000'), '0 2px 8px rgba(0, 0, 0, 0.25)…');
  assert.equal(lineIn('Unexpected token (line 42 column 3)'), 'tokens.json, line 42');
  assert.equal(lineIn('nope'), 'tokens.json');
});

test('a duration plays at its real length, in step with the others, and rests between', () => {
  const moves = (value) => {
    const { duration, stops } = swingOf(value);
    return [duration, Math.round((stops[1].offset - stops[0].offset) * duration), Math.round((stops[3].offset - stops[2].offset) * duration)];
  };
  assert.deepEqual(moves('140ms'), [3000, 140, 140]);
  assert.deepEqual(moves('0.42s'), [3000, 420, 420]);
  assert.deepEqual(moves('0ms'), [3000, 0, 0]);
  assert.deepEqual(moves('5s'), [11600, 5000, 5000]);
  assert.equal(swingOf('soon'), null);
});

test('a slider keeps its range while its value moves, and only numbers get one', () => {
  const from = dialOf('space.2', 'dimension', '8px');
  assert.equal(dialOf('space.2', 'dimension', '19px', '8px').max, from.max);
  assert.equal(dialOf('color.bg', 'color', '#fff'), null);
  assert.equal(dialOf('x', 'dimension', 'calc(1px + 2px)'), null);
});

test('a change keeps the rest of the token, and dark can go back to being the same', () => {
  const light = setValue(RAW, { path: 'color.bg', type: 'color', mode: 'light', value: '#fafafa' });
  assert.deepEqual([get(flatOf(light), 'color.bg').value, get(flatOf(light), 'color.bg').dark], ['#fafafa', '#000000']);
  const same = setValue(RAW, { path: 'color.bg', type: 'color', mode: 'dark', value: '' });
  assert.equal(get(flatOf(same), 'color.bg').dark, undefined);
  assert.equal(RAW.color.bg.$value, '#ffffff');
  assert.equal(get(withDrafts(flat, [{ path: 'color.text', type: 'color', mode: 'dark', value: '#eee' }]), 'color.text').dark, '#eee');
  assert.equal(get(flat, 'color.text').dark, undefined);
});

test('followers are found through others, and a circle can never be offered', () => {
  assert.deepEqual(followersOf(flat, 'color.blue.700').map((t) => t.path), ['color.accent', 'color.glow']);
  assert.ok(!couldFollow(flat, 'color.blue.600', 'color').some((t) => ['color.blue.600', 'color.accent', 'color.glow'].includes(t.path)));
  assert.match(wrongWith(flat, { path: 'color.blue.600', type: 'color', mode: 'light', value: '{color.accent}' }, yes), /circle/);
  assert.match(wrongWith(flat, { path: 'color.text', type: 'color', mode: 'light', value: '{color.nope}' }, yes), /no token/);
  assert.match(wrongWith(flat, { path: 'color.text', type: 'color', mode: 'light', value: 'blurple' }, () => false), /a color/);
  assert.equal(wrongWith(flat, { path: 'color.text', type: 'color', mode: 'light', value: '{color.bg}' }, yes), '');
});

test('deleting leaves what followed it looking the same', () => {
  const now = flatOf(removeToken(RAW, get(flat, 'color.accent')));
  assert.equal(get(now, 'color.accent'), undefined);
  assert.equal(get(now, 'color.glow').value, 'color-mix(in srgb, {color.blue.600} 20%, transparent)');
  assert.equal(get(now, 'color.glow').dark, 'color-mix(in srgb, {color.blue.700} 20%, transparent)');
  assert.equal(removeToken(RAW, get(flat, 'space.2')).space, undefined);
});

test('renaming keeps its place and whoever follows it', () => {
  const raw = renameToken(RAW, 'color.blue.600', 'color.blue.650');
  assert.equal(raw.color.accent.$value, '{color.blue.650}');
  assert.equal(get(flatOf(raw), 'color.blue.650').value, '#2563eb');
  const moved = flatOf(renameToken(RAW, 'space.2', 'gap.small'));
  assert.ok(get(moved, 'gap.small') && !get(moved, 'space.2'));
  assert.equal(get(flatOf(describeToken(RAW, 'space.2', ' Tight ')), 'space.2').description, 'Tight');
});

test('designs that change with a token: by name, through a follower, or through a component', () => {
  const item = (kind, name, tokens, components = []) => ({ kind, name, hasCode: true, dir: '', stale: false, spec: { builtAgainst: { tokens }, uses: { components } } });
  const list = [item('component', 'Button', { 'color-accent': 'x' }), item('page', 'Home', {}, ['Button']), item('component', 'Card', { 'color-text': 'x' })];
  assert.deepEqual(designsWith(flat, 'color.blue.600', list).map((h) => [h.artifact.name, h.direct]), [['Home', false], ['Button', false]]);
});

test('text that is too faint is named, with a color that works', () => {
  const pairs = hardToRead((p) => ({ 'color.text': '#999999', 'color.bg': '#ffffff' })[p] ?? '', false);
  const page = pairs.find((p) => p.bg === 'color.bg');
  assert.ok(page.ratio < 4.5 && /^#/.test(page.fix));
  assert.deepEqual(worseThan(pairs, pairs), []);
  assert.equal(worseThan([], pairs).length, pairs.length);
});

test('an option says what it changes, and what only follows along', () => {
  const vars = { light: { '--color-blue-600': '#7c3aed' }, dark: { '--color-blue-600': '#7c3aed' } };
  const v = { id: 'a', status: 'ready', vars, tokens: { set: { 'color.blue.600': { $value: '#7c3aed' } } } };
  const run = { id: 'r1', kind: 'tokens', name: 'Tokens', variants: [v], picks: [] };
  const got = changesIn(run, v, flat);
  assert.deepEqual(got.map((c) => [c.name, c.follows]), [['color-blue-600', false], ['color-accent', true], ['color-glow', true]]);
  assert.equal(got[1].after.light, '#7c3aed');
  assert.deepEqual(tokenCards(run, [], flat).map((c) => c.tag), ['A', 'Now']);
  assert.deepEqual(tokenCards(run, [], []).map((c) => c.tag), ['A']);
  assert.equal(resolved({ '--a': 'var(--b)', '--b': 'var(--a)' }).a.startsWith('var('), true);
});

test('a save on top of a change somewhere else is refused, and the clash is seen per token', async () => {
  const { raw, hash, flat: had } = S.getTokens();
  const next = setValue(raw, { path: 'color.bg', type: 'color', mode: 'light', value: '#eeeeee' });
  put('tokens.json', setValue(raw, { path: 'color.accent', type: 'color', mode: 'light', value: '#000000' }));
  await assert.rejects(call('PUT', 'tokens', { raw: next, hash }), (e) => e.status === 409);
  const now = S.getTokens();
  assert.ok(untouched(had, now.flat, ['color.bg']));
  assert.ok(!untouched(had, now.flat, ['color.accent']));
  const { step } = await call('PUT', 'tokens', { raw: setValue(now.raw, { path: 'color.bg', type: 'color', mode: 'light', value: '#eeeeee' }), hash: now.hash });
  assert.match(read('tokens.json'), /#eeeeee/);
  assert.match(read('tokens.json'), /#000000/);
  await call('POST', 'history/undo', { step });
  assert.doesNotMatch(read('tokens.json'), /#eeeeee/);
});

test('an earlier version can be read, used again and undone, also over a file that can’t be read', async () => {
  const list = async () => (await call('GET', 'versions?kind=tokens&name=tokens')).versions;
  const first = (await list()).find((v) => v.live);
  const { raw } = S.getTokens();
  await call('PUT', 'tokens', { raw: setValue(raw, { path: 'color.bg', type: 'color', mode: 'light', value: '#eeeeee' }) });
  assert.equal((await list()).find((v) => v.id === first.id).live, false);
  const { flat: then } = await call('GET', `versions/tokens?id=${first.id}`);
  assert.equal(get(then, 'color.bg').value, '#ffffff');
  put('tokens.json', '{ nope');
  S.forget();
  assert.ok(S.getTokens().broken);
  const last = (await list()).find((v) => v.live);
  const { step } = await call('POST', 'versions/restore', { kind: 'tokens', name: 'tokens', id: last.id, part: 'all' });
  assert.equal(get(S.getTokens().flat, 'color.bg').value, '#eeeeee');
  assert.ok(step);
  await call('POST', 'history/undo', { step });
  assert.equal(read('tokens.json'), '{ nope');
});

test('approving a tokens option hands back its undo', async () => {
  const run = T.startTokenRound({ brief: 'Another accent', count: 1, chat: 'c1' });
  T.writeTokenVariant(run.id, 'a', { tokens: { set: { 'color.accent': { $value: '{color.blue.700}' } } }, notes: 'Deeper.' });
  const { step } = await call('POST', `token-rounds/${run.id}/approve`, { variant: 'a' });
  assert.equal(get(S.getTokens().flat, 'color.accent').value, '{color.blue.700}');
  await call('POST', 'history/undo', { step });
  assert.equal(get(S.getTokens().flat, 'color.accent').value, '{color.blue.600}');
});

test('giving a follower its own light value leaves how it looks in dark alone', () => {
  const raw = { color: { blue: { $value: '#0000ff', $type: 'color', $extensions: { mode: { dark: '#8888ff' } } }, plain: { $value: '#ff0000', $type: 'color' }, accent: { $value: '{color.blue}', $type: 'color' }, flat: { $value: '{color.plain}', $type: 'color' } } };
  const own = (path, value) => keepingDark(flatOf(raw), { path, type: 'color', mode: 'light', value });
  const next = get(flatOf(setValue(raw, own('color.accent', '#0000ff'))), 'color.accent');
  assert.deepEqual([next.value, next.dark], ['#0000ff', '{color.blue}']);
  assert.equal(get(withDrafts(flatOf(raw), [own('color.accent', '#123456')]), 'color.accent').dark, '{color.blue}');
  assert.equal(own('color.flat', '#00ff00').keepDark, undefined);
  assert.equal(own('color.accent', '{color.plain}').keepDark, undefined);
});

test('a token with no type never gets one it did not have', () => {
  assert.deepEqual(setValue({ a: { $value: '1' } }, { path: 'a', type: 'other', mode: 'light', value: '2' }), { a: { $value: '2' } });
});

test('a new token is refused when another one took its place in the file', () => {
  const now = flatOf({ ...RAW, nav: { size: { $value: '4px', $type: 'dimension' } } });
  assert.equal(untouched(flat, now, ['nav.size.sm']), false);
  assert.equal(untouched(flat, now, ['color.bg', 'nav.gap']), true);
});

test('examples saved over ones that changed meanwhile are refused, and nothing is lost', async () => {
  S.createArtifact('component', 'Chip');
  const one = [{ id: 'one', label: 'One' }];
  await call('PUT', 'spec', { kind: 'component', name: 'Chip', spec: { examples: one }, was: [] });
  await assert.rejects(call('PUT', 'spec', { kind: 'component', name: 'Chip', spec: { examples: [] }, was: [] }), (e) => e.status === 409);
  assert.equal(S.getArtifact('component', 'Chip').spec.examples.length, 1);
  await call('PUT', 'spec', { kind: 'component', name: 'Chip', spec: { examples: [] }, was: S.getArtifact('component', 'Chip').spec.examples });
  assert.equal((S.getArtifact('component', 'Chip').spec.examples ?? []).length, 0);
});

test('the styles use only tokens that exist', () => {
  const at = (f) => fs.readFileSync(new URL(`../src/flipbook/${f}`, import.meta.url), 'utf8');
  const known = new Set([...at('tokens.generated.css').matchAll(/(--[\w-]+):/g)].map((m) => m[1]));
  assert.deepEqual([...new Set([...at('tokens/tokens.css').matchAll(/var\((--[\w-]+)/g)].map((m) => m[1]))].filter((n) => !n.startsWith('--fb-') && !known.has(n)), []);
});
