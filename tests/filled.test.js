import './setup.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filled, untilFilled } from '../src/preview/filled.ts';

const doc = (...stages) => ({ querySelectorAll: () => stages.map(({ text = '', has = false }) => ({ textContent: text, querySelector: () => (has ? {} : null) })) });

test('a page counts as filled once any stage shows something', () => {
  assert.equal(filled(doc({}, {})), false);
  assert.equal(filled(doc({}, { text: 'Orders' })), true);
  assert.equal(filled(doc({ has: true })), true);
  assert.equal(filled(doc()), true);
});

test('waiting stops when something shows, when it is told to stop, and at the limit', async () => {
  const state = {};
  setTimeout(() => (state.text = 'Loaded'), 120);
  await untilFilled(() => [doc(state)]);
  assert.equal(state.text, 'Loaded');
  await untilFilled(() => [doc({})], () => false);
  const began = Date.now();
  await untilFilled(() => [doc({})], () => true, 150);
  assert.ok(Date.now() - began < 2000);
});
