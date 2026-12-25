import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newAsk } from '../src/flipbook/item/newAsk.ts';

test('the request names Flipbook, so the words alone are enough', () => {
  assert.equal(newAsk('scene', '  A settings page.\n'), 'Design a new scene in Flipbook: A settings page.');
});
