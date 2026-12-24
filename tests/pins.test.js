import { test } from 'node:test';
import assert from 'node:assert/strict';
import { countOn, elementName, opensLeft, pinsOf } from '../src/flipbook/flip/pins.ts';

const sheet = { left: 100, top: 50, width: 800, height: 600 };
const at = (left, top, right, bottom) => ({ left, top, right, bottom });

test('a pin sits on the top right corner of its element, also when the design is drawn smaller', () => {
  const [pin] = pinsOf([{ key: 'a', rect: at(200, 200, 400, 300) }], { left: 100, top: 50, width: 800, height: 600 }, { w: 1600, h: 1200 }, sheet);
  assert.deepEqual(pin, { key: 'a', x: 196, y: 76, area: { left: 100, top: 100, width: 100, height: 50 }, docked: false });
});

test('a pin stays inside the sheet, and one without an element waits in the corner', () => {
  const pins = pinsOf([{ key: 'far', rect: at(700, -500, 1200, -400) }, { key: 'x', rect: null }, { key: 'y', rect: at(5, 5, 5, 5) }], sheet, { w: 800, h: 600 }, sheet);
  assert.deepEqual([pins[0].x, pins[0].y, pins[0].docked], [768, 4, false]);
  assert.deepEqual(pins.slice(1).map((p) => [p.x, p.y, p.docked]), [[4, 4, true], [36, 4, true]]);
});

test('two pins on one element do not cover each other', () => {
  const [a, b] = pinsOf([{ key: 'a', rect: at(100, 100, 300, 200) }, { key: 'b', rect: at(100, 100, 300, 200) }], sheet, { w: 800, h: 600 }, sheet);
  assert.ok(Math.abs(a.x - b.x) >= 14);
});

test('fifty comments on one element all get a pin, wherever it is', () => {
  for (const rect of [at(8, 8, 40, 40), at(700, 500, 790, 590), at(300, 200, 400, 240), null]) {
    const pins = pinsOf(Array.from({ length: 50 }, (_, i) => ({ key: `${i}`, rect })), sheet, { w: 800, h: 600 }, sheet);
    assert.equal(pins.length, 50);
    assert.ok(pins.every((p) => p.x >= 4 && p.x <= 768 && p.y >= 4 && p.y <= 568));
    assert.ok(new Set(pins.map((p) => `${p.x}|${p.y}`)).size > 20);
  }
});

test('a card opens to the left when the design area has no room for it on the right', () => {
  assert.equal(opensLeft({ x: 100 }, 1200), false);
  assert.equal(opensLeft({ x: 880 }, 1200), false);
  assert.equal(opensLeft({ x: 900 }, 1200), true);
});

test('an element is named by what it is and says', () => {
  const spot = { tag: 'button', text: ' Buy\n now ', label: '', part: '' };
  assert.equal(elementName(spot), 'Button “Buy now”');
  assert.equal(elementName({ ...spot, tag: 'h2', text: '' }), 'Heading');
  assert.ok(elementName({ ...spot, text: 'x'.repeat(200) }).length < 50);
});

test('comments are counted per option', () => {
  const list = [{ variant: 'a', state: 'done' }, { variant: 'a', state: 'waiting' }, { variant: 'b', state: 'failed' }];
  assert.equal(countOn(list, 'a'), 2);
});
