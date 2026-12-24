import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shortHash } from '../src/hash.ts';

test('the hashes behind stored keys keep their exact form', () => {
  assert.equal(shortHash('abc'), (0x1a47e90b).toString(36));
});
