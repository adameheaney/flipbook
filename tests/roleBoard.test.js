import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { bezier } from '../src/roleBoard.ts';

describe('the drawn roles', () => {
  test('a curve is read only from a full cubic-bezier', () => {
    assert.deepEqual(bezier('cubic-bezier(0.2, 0, 0, 1)'), [0.2, 0, 0, 1]);
    assert.equal(bezier('ease-in'), null);
    assert.equal(bezier('cubic-bezier(0.2, 0, 0)'), null);
  });
});
