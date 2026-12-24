import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { mergeRuns } from '../src/liveData.ts';

const run = (id, extra = {}) => ({ id, kind: 'system', name: 'Standards', brief: id, variants: [], ...extra });

describe('mergeRuns', () => {
  const a = run('a');
  const b = run('b');
  const prev = [b, a];

  test('a full answer replaces the list; "unchanged" keeps the same array', () => {
    assert.deepEqual(mergeRuns(prev, { version: 'v', runs: [a] }), [a]);
    assert.equal(mergeRuns(prev, { version: 'v', unchanged: true }), prev);
  });

  test('a change list keeps unchanged runs as they are and puts changed ones in place, in the order given', () => {
    const b2 = run('b', { brief: 'changed' });
    const c = run('c');
    const next = mergeRuns(prev, { version: 'v2', ids: ['c', 'b', 'a'], changed: [c, b2] });
    assert.deepEqual(next.map((r) => r.brief), ['c', 'changed', 'a']);
    assert.equal(next[2], a, 'the same object, so React skips it');
  });

  test('a removed run goes; a change list with nothing new keeps the same array', () => {
    assert.deepEqual(mergeRuns(prev, { ids: ['a'], changed: [] }), [a]);
    assert.equal(mergeRuns(prev, { ids: ['b', 'a'], changed: [] }), prev);
  });

  test('a change list that names a run we do not have asks for everything again', () => {
    assert.equal(mergeRuns(prev, { ids: ['x', 'a'], changed: [] }), null);
    assert.equal(mergeRuns(prev, {}), null);
  });
});
