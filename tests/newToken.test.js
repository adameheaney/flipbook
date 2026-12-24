import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { bucketFor, checkName, kindOfBucket } from '../src/newToken.ts';

const tok = (path, value, type) => ({ path, value, type });
const bucket = (group, sub, tokens, ramp = false) => ({ group, sub, label: sub || group, tokens, ramp });

const buckets = [
  bucket('color', 'blue', [tok('color.blue.500', '#3b82f6', 'color'), tok('color.blue.600', '#2563eb', 'color')], true),
  bucket('color', '', [tok('color.accent', '{color.blue.600}', 'color')]),
  bucket('space', '', [tok('space.1', '4px', 'dimension'), tok('space.2', '8px', 'dimension')]),
  bucket('radius', '', [tok('radius.sm', '4px', 'dimension')]),
  bucket('font', 'size', [tok('font.size.sm', '13px', 'dimension')]),
  bucket('font', 'weight', [tok('font.weight.bold', '700', 'fontWeight')]),
  bucket('font', 'line', [tok('font.line.tight', '1.25', 'number')]),
  bucket('motion', 'duration', [tok('motion.duration.fast', '120ms', 'duration')]),
  bucket('motion', 'easing', [tok('motion.easing.standard', 'cubic-bezier(0.2, 0, 0, 1)', 'cubicBezier')]),
  bucket('shadow', '', [tok('shadow.sm', '0 1px 2px color-mix(in oklab, {color.neutral.900} 10%, transparent)', 'shadow')]),
  bucket('control', 'height', [tok('control.height.md', '36px', 'dimension')]),
  bucket('state', '', [tok('state.hover', '6%', 'other')]),
];

describe('kinds', () => {
  test('a bucket gets the kind of its editor', () => {
    const kinds = buckets.map(kindOfBucket);
    assert.deepEqual(kinds, ['color', 'color', 'space', 'radius', 'fontSize', 'fontWeight', 'ratio', 'duration', 'easing', 'shadow', 'size', 'other']);
    assert.equal(kindOfBucket(bucket('font', 'tracking', [])), 'tracking');
    assert.equal(kindOfBucket(bucket('layer', '', [tok('layer.top', 'auto', 'number')])), 'other');
  });
});

describe('bucketFor', () => {
  test('a kind picks its own group, and color picks the roles', () => {
    assert.equal(bucketFor('color', buckets), buckets[1]);
    assert.equal(bucketFor('space', buckets), buckets[2]);
    assert.equal(bucketFor('fontSize', buckets), buckets[4]);
    assert.equal(bucketFor('ratio', buckets).group, 'number');
    assert.equal(bucketFor('ratio', [...buckets, bucket('scale', '', [tok('scale.press', '0.96', 'number')])]).group, 'scale');
  });

  test('a kind with no bucket gets a new empty one for its group', () => {
    const b = bucketFor('tracking', buckets);
    assert.deepEqual([b.group, b.sub, b.tokens.length, b.ramp], ['font', 'tracking', 0, false]);
    const fresh = bucketFor('color', [buckets[0]]);
    assert.deepEqual([fresh.group, fresh.sub, fresh.tokens.length], ['color', '', 0]);
    assert.deepEqual([bucketFor('other', buckets).group, bucketFor('other', buckets).sub], ['', '']);
  });
});

describe('kinds of dimension groups', () => {
  const dim = (path, value) => tok(path, value, 'dimension');

  test('only space, radius, font size and tracking groups count as those kinds', () => {
    assert.equal(kindOfBucket(bucket('spacing', '', [dim('spacing.sm', '8px')])), 'space');
    assert.equal(kindOfBucket(bucket('space', 'inset', [dim('space.inset.sm', '8px')])), 'space');
    assert.equal(kindOfBucket(bucket('radii', '', [dim('radii.sm', '4px')])), 'radius');
    assert.equal(kindOfBucket(bucket('text', 'size', [dim('text.size.sm', '13px')])), 'fontSize');
    assert.equal(kindOfBucket(bucket('font-size', '', [dim('font-size.sm', '13px')])), 'fontSize');
    assert.equal(kindOfBucket(bucket('letter-spacing', '', [dim('letter-spacing.tight', '-0.02em')])), 'tracking');
    assert.equal(kindOfBucket(bucket('text', 'tracking', [dim('text.tracking.wide', '0.04em')])), 'tracking');
    assert.equal(kindOfBucket(bucket('border', 'width', [dim('border.width.thin', '1px')])), 'size');
    assert.equal(kindOfBucket(bucket('focus', '', [])), 'size');
    assert.equal(kindOfBucket(bucket('size', '', [dim('size.icon', '16px')])), 'size');
  });

  test('Font size and Space step find their group under another name', () => {
    const type = bucket('text', 'size', [dim('text.size.sm', '13px')]);
    const spacing = bucket('spacing', '', [dim('spacing.sm', '8px')]);
    assert.equal(bucketFor('fontSize', [type]), type);
    assert.equal(bucketFor('space', [spacing]), spacing);
  });
});

describe('names', () => {
  const byPath = new Map([['layer.base', {}], ['space.1', {}], ['space.inset.sm', {}], ['opacity', {}]]);

  test('a name can go deeper under the kind\'s group', () => {
    assert.deepEqual(checkName('space', 'inset.md', byPath), { path: 'space.inset.md', error: '' });
    assert.deepEqual(checkName('border', 'width.thick', byPath), { path: 'border.width.thick', error: '' });
    assert.deepEqual(checkName('space', 'Inset.LG', byPath), { path: 'space.inset.lg', error: '' });
    assert.equal(checkName('space', 'md', byPath).path, 'space.md');
  });

  test('levels must be lowercase words joined by dots', () => {
    for (const bad of ['inset..md', '.md', 'md.', 'in set', 'a_b']) assert.match(checkName('space', bad, byPath).error, /lowercase letters/, bad);
    assert.equal(checkName('space', ' ', byPath).error, 'Give it a name.');
  });

  test('a path that exists, holds tokens or sits under a token is refused', () => {
    assert.equal(checkName('space', 'inset.sm', byPath).error, 'space.inset.sm already exists.');
    assert.equal(checkName('space', 'inset', byPath).error, 'space.inset is a group of tokens.');
    assert.equal(checkName('space', '1.half', byPath).error, 'space.1 is already a token, so it cannot hold other tokens.');
  });

  test('Other takes the whole path, group and name', () => {
    assert.deepEqual(checkName('', 'layer.modal', byPath), { path: 'layer.modal', error: '' });
    assert.deepEqual(checkName('', 'opacity.disabled', new Map()), { path: 'opacity.disabled', error: '' });
    assert.equal(checkName('', 'layer.base', byPath).error, 'layer.base already exists.');
    assert.equal(checkName('', 'modal', byPath).error, 'Put it in a group, like layer.modal.');
    assert.match(checkName('', '', byPath).error, /group and a name/);
  });
});
