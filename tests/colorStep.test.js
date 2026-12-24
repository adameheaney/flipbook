import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { parseAnyColor } from '../src/anyColor.ts';
import { contrastRatio } from '../src/colorStep.ts';

describe('contrastRatio', () => {
  test('black on white is 21, either way round', () => {
    assert.equal(Math.round(contrastRatio('#000000', '#ffffff') * 100) / 100, 21);
    assert.equal(Math.round(contrastRatio('#ffffff', '#000000') * 100) / 100, 21);
  });
  test('a color on itself is 1', () => {
    assert.equal(contrastRatio('#ef4444', '#ef4444'), 1);
  });
  test('unreadable colors give 0', () => {
    assert.equal(contrastRatio('nope', '#ffffff'), 0);
  });
});

describe('parseAnyColor', () => {
  const near = (c, rgb, tol = 2) => assert.ok(c && rgb.every((v, i) => Math.abs(c[i] - v) <= tol), JSON.stringify(c));
  test('hex and rgb still work', () => {
    near(parseAnyColor('#ff0000'), [255, 0, 0]);
    near(parseAnyColor('rgb(0 128 255)'), [0, 128, 255]);
  });
  test('oklch, space and comma syntax', () => {
    near(parseAnyColor('oklch(0.628 0.2577 29.23)'), [255, 0, 0], 3);
    near(parseAnyColor('oklch(62.8% 0.2577 29.23deg)'), [255, 0, 0], 3);
    near(parseAnyColor('oklch(1 0 0)'), [255, 255, 255]);
    near(parseAnyColor('oklch(0 0 0)'), [0, 0, 0]);
  });
  test('oklab', () => {
    near(parseAnyColor('oklab(1 0 0)'), [255, 255, 255]);
    near(parseAnyColor('oklab(0.628 0.2249 0.1258)'), [255, 0, 0], 3);
  });
  test('hsl in both syntaxes', () => {
    near(parseAnyColor('hsl(0, 100%, 50%)'), [255, 0, 0]);
    near(parseAnyColor('hsl(120 100% 25%)'), [0, 128, 0]);
    near(parseAnyColor('hsla(240deg, 100%, 50%, 0.5)'), [0, 0, 255]);
  });
  test('alpha', () => {
    assert.equal(parseAnyColor('hsl(0 100% 50% / 50%)')[3], 0.5);
    assert.equal(parseAnyColor('oklch(0.5 0.1 200 / 0.25)')[3], 0.25);
    assert.equal(parseAnyColor('#ff000080')[3].toFixed(2), '0.50');
  });
  test('invalid input is null', () => {
    for (const v of ['', 'nope', 'oklch(a b c)', 'hsl(1 2)', 'oklch()', '{color.blue.500}']) assert.equal(parseAnyColor(v), null, v);
  });
});
