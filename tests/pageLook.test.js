import './setup.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lookFor } from '../src/preview/pageLook.ts';

test('a page look follows the theme, and light stands in for a missing dark', () => {
  const looks = { light: { className: 'day' }, dark: { className: 'night' } };
  assert.equal(lookFor(looks, 'dark').className, 'night');
  assert.equal(lookFor(looks, undefined).className, 'day');
  assert.equal(lookFor({ light: { className: 'day' } }, 'dark').className, 'day');
  assert.deepEqual(lookFor(undefined, 'dark'), {});
});
