import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { propName } from '../src/stateGrid.ts';

describe('props read as labeled values', () => {
  test('names', () => {
    assert.equal(propName('variant'), 'Variant');
    assert.equal(propName('iconOnly'), 'Icon only');
    assert.equal(propName('aria-label'), 'Aria label');
  });
});

