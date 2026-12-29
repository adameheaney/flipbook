import './setup.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fitParts, joinParts, sizeOf } from '../server/mcp/answerSize.js';
import { ok } from '../server/mcp/kit.js';

const measure = (texts) => sizeOf(texts);

test('fitParts cuts the first parts in order, then puts back a cut part that fits after a bigger cut', () => {
  const parts = [
    { text: 'keep' },
    { text: 'm'.repeat(300), short: 'manual?', order: 1, label: 'manual' },
    { text: 's'.repeat(2000), short: 'source?', order: 2, label: 'source' },
  ];
  const out = fitParts(parts, measure, 1000);
  assert.deepEqual(out.cut, ['source']);
  assert.deepEqual(out.parts, ['keep', 'm'.repeat(300), 'source?']);
});

test('fitParts leaves everything whole when it fits', () => {
  const out = fitParts([{ text: 'a', short: '', order: 1, label: 'a' }], measure, 1000);
  assert.deepEqual(out, { parts: ['a'], kept: [{ text: 'a', sep: undefined, label: 'a' }], cut: [] });
});

test('joinParts keeps each part\'s own separator', () => {
  assert.equal(joinParts([{ text: 'a' }, { text: 'b', sep: '\n' }, { text: 'c' }]), 'a\nb\n\nc');
});

test('an answer carries its JSON with no line breaks or indents to pay for', () => {
  assert.equal(ok({ lint: [], checks: { a: 1 } }).content[0].text, '{"lint":[],"checks":{"a":1}}');
});
