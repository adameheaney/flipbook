import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { formKind, nextKey, nextAmount, parseAmount, linkable } from '../src/tokenSuggest.ts';

const tok = (path, value, type) => ({ path, value, type });

describe('formKind', () => {
  test('color lists: a palette gets the step form, anything else the role form', () => {
    assert.equal(formKind('color', [tok('color.red.500', '#ef4444', 'color')], { ramp: true, sub: 'red' }), 'color-step');
    assert.equal(formKind('color', [tok('color.bg', '{color.neutral.100}', 'color')]), 'color-role');
  });
  test('font and motion follow their sub-list', () => {
    assert.equal(formKind('font', [], { sub: 'family' }), 'fontFamily');
    assert.equal(formKind('font', [], { sub: 'weight' }), 'fontWeight');
    assert.equal(formKind('font', [tok('font.size.sm', '13px', 'dimension')], { sub: 'size' }), 'dimension');
    assert.equal(formKind('font', [tok('font.line.tight', '1.25', 'number')], { sub: 'line' }), 'number');
    assert.equal(formKind('motion', [], { sub: 'duration' }), 'duration');
    assert.equal(formKind('motion', [], { sub: 'easing' }), 'cubicBezier');
  });
  test('sizes, shadows and unknown groups', () => {
    assert.equal(formKind('space', [tok('space.1', '4px', 'dimension')]), 'dimension');
    assert.equal(formKind('focus', [tok('focus.ring-width', '2px', 'dimension')]), 'dimension');
    assert.equal(formKind('shadow', []), 'shadow');
    assert.equal(formKind('z', [tok('z.modal', 'auto', 'other')]), 'generic');
  });
});

describe('nextKey', () => {
  test('numbers continue their step', () => {
    assert.equal(nextKey(['1', '2', '3', '4', '6', '8', '12']), '16');
    assert.equal(nextKey(['100', '500', '600', '700', '800']), '900');
    assert.equal(nextKey(['0', '200', '500', '700', '900']), '1100');
  });
  test('t-shirt sizes go one up', () => {
    assert.equal(nextKey(['sm', 'md', 'full']), 'lg');
    assert.equal(nextKey(['sm', 'md', 'lg', 'xl']), '2xl');
  });
  test('anything else gets a free placeholder', () => {
    assert.equal(nextKey(['standard', 'exit']), 'new');
    assert.equal(nextKey(['new', 'new-2']), 'new-3');
    assert.equal(nextKey([]), 'new');
  });
});

describe('amounts', () => {
  test('parseAmount', () => {
    assert.deepEqual(parseAmount('12px'), { n: 12, unit: 'px' });
    assert.deepEqual(parseAmount('1.5'), { n: 1.5, unit: '' });
    assert.deepEqual(parseAmount('.25rem'), { n: 0.25, unit: 'rem' });
    assert.equal(parseAmount('cubic-bezier(0, 0, 1, 1)'), null);
  });
  test('nextAmount grows the scale by its last ratio, rounded to a usable value (48 after 32 is 1.5x, so 72)', () => {
    assert.deepEqual(nextAmount(['4px', '8px', '12px', '16px', '24px', '32px', '48px']), { n: 72, unit: 'px' });
    assert.deepEqual(nextAmount(['4px', '8px', '999px']), { n: 16, unit: 'px' });
    assert.deepEqual(nextAmount(['120ms', '200ms', '320ms']), { n: 510, unit: 'ms' });
    assert.deepEqual(nextAmount(['1px']), { n: 2, unit: 'px' });
    assert.equal(nextAmount(['auto']), null);
  });
});

describe('paths', () => {
  test('linkable follows aliases to their type', () => {
    const all = [tok('space.4', '16px', 'dimension'), tok('space.gutter', '{space.4}', 'other'), tok('color.bg', '#fff', 'color')];
    const byPath = new Map(all.map((t) => [t.path, t]));
    assert.deepEqual(linkable(all, 'dimension', byPath).map((t) => t.path), ['space.4', 'space.gutter']);
  });
});
