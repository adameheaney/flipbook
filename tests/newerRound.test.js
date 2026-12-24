import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { recommendedOf, recommendsOf } from '../src/recommend.ts';

const run = (id, variants, extra = {}) => ({ id, variants: variants.map(([vid, status, more]) => ({ id: vid, status, ...more })), ...extra });

describe('the recommended variant', () => {
  test('a round of several questions has one per question, and the first stands for the round', () => {
    const decisions = [{ n: 1, options: ['1a', '1b'] }, { n: 2, options: ['2a', '2b'] }];
    const r = run('r1', [['1a', 'ready'], ['1b', 'ready'], ['2a', 'ready'], ['2b', 'ready']], { decisions, recommends: { 2: { variant: '2b', why: 'Calm.', at: 1 } } });
    assert.deepEqual(recommendsOf(r), { 2: { variant: '2b', why: 'Calm.' } });
    assert.deepEqual(recommendedOf(r), { variant: '2b', why: 'Calm.' });
    assert.deepEqual(recommendsOf({ ...r, recommend: { variant: '1a', why: 'Clear.', at: 1 } })[1], { variant: '1a', why: 'Clear.' });
  });
  test('names a ready variant, whatever the case of its letter', () => {
    const r = run('r1', [['a', 'ready'], ['b', 'ready']], { recommend: { variant: 'B', why: ' Clearer hierarchy. ', at: 1 } });
    assert.deepEqual(recommendedOf(r), { variant: 'b', why: 'Clearer hierarchy.' });
  });

  test('ignores a variant that is not shown, not ready, or missing', () => {
    assert.equal(recommendedOf(run('r1', [['a', 'ready']], { recommend: null })), null);
    assert.equal(recommendedOf(run('r1', [['a', 'ready']], { recommend: { variant: 'c', why: 'x', at: 1 } })), null);
    assert.equal(recommendedOf(run('r1', [['a', 'ready'], ['b', 'error']], { recommend: { variant: 'b', why: 'x', at: 1 } })), null);
    assert.equal(recommendedOf(run('r1', [['a', 'ready'], ['b', 'stopped']], { recommend: { variant: 'b', why: 'x', at: 1 } })), null);
  });

  test('says nothing once only one ready variant is left to choose from', () => {
    assert.equal(recommendedOf(run('r1', [['a', 'ready'], ['b', 'error']], { recommend: { variant: 'a', why: 'x', at: 1 } })), null);
  });
});
