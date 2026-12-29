import { test } from 'node:test';
import assert from 'node:assert/strict';
import { indexOf, linksOf, perFlat, rolesOf } from '../src/flipbook/tokens/perFlat.ts';
import { followersOf, withDrafts } from '../src/flipbook/tokens/edits.ts';
import { hardIn, hardPairs, hardTokens } from '../src/flipbook/tokens/contrast.ts';
import { finderOf } from '../src/flipbook/tokens/sheets.ts';

const token = (path, value, more = {}) => ({ path, name: path.replaceAll('.', '-'), value, type: 'color', description: '', ...more });
const flat = () => [token('color.bg', '#ffffff'), token('color.text', '#111111', { dark: '#eeeeee' }), token('color.link', '{color.text}'), token('color.own', '{color.link}')];
const draft = (path, value, mode = 'light') => ({ path, type: 'color', mode, value });

test('what is read from a list of tokens is worked out once, and again for the next list', () => {
  let made = 0;
  const count = perFlat((list) => (made++, list.length));
  const one = flat();
  assert.deepEqual([count(one), count(one), made], [4, 4, 1]);
  assert.deepEqual([count(one.slice(1)), made], [3, 2]);
  assert.equal(indexOf(one), indexOf(one));
});

test('an edit is a new list, so nothing kept for the old one answers for it', () => {
  const now = flat();
  assert.equal(indexOf(now).resolve('{color.own}'), '#111111');
  assert.deepEqual([...hardTokens(now)], ['color.text', 'color.bg']);
  const next = withDrafts(now, [draft('color.bg', '#fafafa'), draft('color.text', '#f0f0f0'), draft('color.text', '#f0f0f0', 'dark')]);
  assert.equal(indexOf(next).resolve('{color.own}'), '#f0f0f0');
  assert.equal(rolesOf(next).get('color.bg').value, '#fafafa');
  assert.ok(hardPairs(next).some((p) => p.mode === 'light' && p.fg === 'color.text'));
  assert.equal(finderOf(next, (t) => t.value)('#fafafa')[0].rows[0].path, 'color.bg');
  const loose = withDrafts(now, [draft('color.link', '#0000ee')]);
  assert.deepEqual([followersOf(now, 'color.text'), followersOf(loose, 'color.text')].map((list) => list.map((t) => t.path)), [['color.link', 'color.own'], []]);
  assert.deepEqual(linksOf(loose), [{ path: 'color.own', to: ['color.link'] }]);
});

test('an edit copies only the tokens it changes, and never the saved ones', () => {
  const now = flat();
  const next = withDrafts(now, [draft('color.text', '#222222'), draft('color.text', '#dddddd', 'dark')]);
  assert.deepEqual(next.map((t, i) => t === now[i]), [true, false, true, true]);
  assert.deepEqual(now, flat());
  assert.deepEqual([next[1].value, next[1].dark], ['#222222', '#dddddd']);
});

test('the pairs with and without a color that works are the same pairs, for each way of reading a color', () => {
  const list = [token('color.bg', '#ffffff'), token('color.text', '#bbbbbb', { dark: '#cccccc' }), token('color.text-muted', '#c0c0c0')];
  const bare = hardIn(list).map(({ fix: _fix, ...pair }) => pair);
  assert.ok(bare.length > 1);
  assert.deepEqual(hardPairs(list), bare);
  assert.deepEqual(hardPairs(list, () => '#000000').length, hardIn(list, () => '#000000').length);
  assert.notDeepEqual(hardPairs(list, () => '#000000'), hardPairs(list));
});
