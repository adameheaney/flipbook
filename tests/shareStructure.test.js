import test from 'node:test';
import assert from 'node:assert/strict';
import { shareStructure } from '../src/shareStructure.ts';

test('an equal tree comes back as the previous one', () => {
  const prev = { a: [1, 2, { b: 'x' }], c: null, d: { e: true } };
  const next = JSON.parse(JSON.stringify(prev));
  assert.equal(shareStructure(prev, next), prev);
});

test('a change keeps every unchanged branch from the previous tree', () => {
  const prev = { runs: [{ id: 'a', status: 'ready' }, { id: 'b', status: 'generating' }], tokens: { hash: '1', flat: [{ name: 'x' }] } };
  const next = JSON.parse(JSON.stringify(prev));
  next.runs[1].status = 'ready';
  const out = shareStructure(prev, next);
  assert.deepEqual(out, next);
  assert.notEqual(out, prev);
  assert.notEqual(out.runs, prev.runs);
  assert.equal(out.runs[0], prev.runs[0]);
  assert.notEqual(out.runs[1], prev.runs[1]);
  assert.equal(out.tokens, prev.tokens);
});

test('added, removed and reordered items are not mistaken for equal', () => {
  const a = { id: 'a' };
  const b = { id: 'b' };
  const grown = shareStructure([a], [{ id: 'a' }, { id: 'b' }]);
  assert.equal(grown.length, 2);
  assert.equal(grown[0], a);
  const shrunk = shareStructure([a, b], [{ id: 'a' }]);
  assert.deepEqual(shrunk, [{ id: 'a' }]);
  assert.equal(shrunk[0], a);
  const swapped = shareStructure([a, b], [{ id: 'b' }, { id: 'a' }]);
  assert.deepEqual(swapped, [{ id: 'b' }, { id: 'a' }]);
});

test('a removed or added key makes a new object', () => {
  const prev = { a: 1, b: 2 };
  assert.deepEqual(shareStructure(prev, { a: 1 }), { a: 1 });
  assert.notEqual(shareStructure(prev, { a: 1 }), prev);
  assert.deepEqual(shareStructure(prev, { a: 1, b: 2, c: undefined }), { a: 1, b: 2, c: undefined });
  assert.notEqual(shareStructure({ a: 1, b: undefined }, { a: 1, c: undefined }), prev);
});

test('a value that changes kind is taken from the new tree', () => {
  assert.deepEqual(shareStructure({ a: [1] }, { a: { 0: 1 } }), { a: { 0: 1 } });
  assert.equal(shareStructure({ a: 1 }, null), null);
  assert.deepEqual(shareStructure(null, { a: 1 }), { a: 1 });
  assert.equal(shareStructure('x', 'x'), 'x');
});

test('neither argument is changed', () => {
  const prev = Object.freeze({ list: Object.freeze([Object.freeze({ n: 1 })]) });
  const next = Object.freeze({ list: Object.freeze([Object.freeze({ n: 2 })]) });
  assert.deepEqual(shareStructure(prev, next), { list: [{ n: 2 }] });
});
