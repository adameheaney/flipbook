import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { renamedTo } from '../src/names.ts';

describe('names', () => {
  test('undo and redo of a rename say where the open page goes', () => {
    assert.deepEqual(renamedTo('Renamed PriceTag to PriceLabel', 'undo'), { from: 'PriceLabel', to: 'PriceTag' });
    assert.deepEqual(renamedTo('Renamed PriceTag to PriceLabel', 'redo'), { from: 'PriceTag', to: 'PriceLabel' });
    assert.equal(renamedTo('Rule change', 'undo'), null);
  });
});
