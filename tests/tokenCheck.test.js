import './setup.js';
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { checkTokens, newProblems, loopFrom, ALIAS } from '../server/checks/tokenCheck.js';

const codes = (list) => list.map((p) => `${p.code}:${p.path || ''}${p.mode ? `:${p.mode}` : ''}`);

describe('checkTokens', () => {
  test('a clean set has no problems', () => {
    assert.deepEqual(checkTokens({ color: { blue: { $value: '#00f', $type: 'color' }, accent: { $value: '{color.blue}', $type: 'color' } } }), []);
  });

  test('shape: the root, a value, a type, a dark value, and a token with tokens inside', () => {
    assert.deepEqual(codes(checkTokens([])), ['shape:']);
    assert.deepEqual(codes(checkTokens('x')), ['shape:']);
    const list = checkTokens({
      a: { $value: true },
      b: { $value: '1px', $type: 5 },
      c: { $value: '1px', $extensions: { mode: { dark: 3 } } },
      d: { $value: '1px', e: { $value: '2px' } },
    });
    assert.deepEqual(codes(list), ['shape:a', 'shape:b', 'shape:c:dark', 'shape:d']);
    assert.ok(list.every((p) => p.severity === 'error'));
  });

  test('a missing alias, in light and in dark, is a warning', () => {
    const list = checkTokens({ a: { $value: '{nope}' }, b: { $value: '1px', $extensions: { mode: { dark: 'calc({gone} * 2)' } } } });
    assert.deepEqual(codes(list), ['alias-missing:a', 'alias-missing:b:dark']);
    assert.ok(list.every((p) => p.severity === 'warn'));
    assert.match(list[1].text, /\{gone\} in dark/);
  });

  test('loops in light and in dark are errors, each named once', () => {
    const light = checkTokens({ a: { $value: '{b}' }, b: { $value: '{c}' }, c: { $value: '{a}' } });
    assert.deepEqual(codes(light), ['alias-loop:a']);
    assert.match(light[0].text, /point to each other in a loop: a, then b, then c, then a again/);
    const dark = checkTokens({ a: { $value: '1px', $extensions: { mode: { dark: '{b}' } } }, b: { $value: '{a}' } });
    assert.deepEqual(codes(dark), ['alias-loop:a:dark']);
    assert.match(dark[0].text, /in a loop in dark/);
  });

  test('a single alias between two different known types is a warning', () => {
    const list = checkTokens({ size: { $value: '4px', $type: 'dimension' }, fg: { $value: '{size}', $type: 'color' }, x: { $value: '{size}' } });
    assert.deepEqual(codes(list), ['alias-type:fg']);
    assert.match(list[0].text, /fg is a color token, but it points to \{size\}, which is a dimension token/);
  });

  test('capped at 20, errors first', () => {
    const raw = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`t${i}`, { $value: `{m${i}}` }]));
    raw.bad = { $value: null };
    const list = checkTokens(raw);
    assert.equal(list.length, 20);
    assert.equal(list[0].code, 'shape');
    assert.equal(checkTokens(raw, { limit: Infinity }).length, 31);
  });
});

describe('newProblems', () => {
  test('returns what after has that before did not, keyed by code, path and mode', () => {
    const before = checkTokens({ a: { $value: '{x}' } });
    const after = checkTokens({ a: { $value: '{y}' }, b: { $value: '{z}', $extensions: { mode: { dark: '{w}' } } } });
    assert.deepEqual(codes(newProblems(before, after)), ['alias-missing:b', 'alias-missing:b:dark']);
    assert.deepEqual(newProblems(after, before), []);
  });
});

test('loopFrom and ALIAS are the ones tokens rounds use', () => {
  const byPath = new Map([['a', { v: '{b}' }], ['b', { v: '{a}' }]]);
  assert.deepEqual(loopFrom('a', byPath, (t) => t.v), ['a', 'b', 'a']);
  assert.deepEqual([...'{a} {b}'.matchAll(ALIAS)].map((m) => m[1]), ['a', 'b']);
});
