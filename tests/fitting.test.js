import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cutOff, deckFit, growIn, nextWide, zoomToFit } from '../src/flipbook/flip/fitting.ts';

test('a small component is drawn larger, never more than 1.7 times, and a big one is not grown', () => {
  assert.equal(growIn({ w: 1000, h: 600 }, { w: 80, h: 30 }), 1.7);
  assert.equal(growIn({ w: 1000, h: 600 }, { w: 500, h: 30 }), 1.2);
  assert.equal(growIn({ w: 1000, h: 600 }, { w: 960, h: 336 }), 1);
  assert.equal(growIn({ w: 1000, h: 600 }, { w: 0, h: 0 }), 1);
});

test('a component wider than the room is made smaller until all of it shows', () => {
  assert.equal(cutOff(1005, 1, 960), false);
  assert.equal(cutOff(800, 1, 960), true);
  const zoom = zoomToFit(800, 960);
  assert.ok(zoom < 1);
  assert.equal(cutOff(800, zoom, 960), false);
});

test('one that fills its frame is not made smaller, also when the others are drawn larger', () => {
  assert.equal(cutOff(800, 1, 772), false);
  assert.equal(cutOff(800, 1.7, 800 / 1.7 - 28), false);
  assert.equal(zoomToFit(800, 0), Infinity);
  assert.equal(zoomToFit(0, 960), Infinity);
});

test('going to an example just as wide moves nothing, and any other width is measured afresh', () => {
  const none = { of: '', w: 0 };
  assert.equal(nextWide(none, 'one', 500, false), none);
  const one = nextWide(none, 'one', 960, true);
  assert.deepEqual(one, { of: 'one', w: 960 });
  assert.equal(nextWide(one, 'one', 1100, true), one, 'it is made smaller once, so a design that keeps outgrowing its frame cannot go round in circles');
  assert.deepEqual(nextWide(one, 'two', 960.4, false), { of: 'two', w: 960 });
  assert.deepEqual(nextWide(one, 'two', 400, false), { of: 'two', w: 0 });
  const fluid = (scrollbar) => 800 / zoomToFit(800, 960) - 28 - scrollbar;
  for (const scrollbar of [0, 15, 17]) assert.equal(nextWide(one, 'two', fluid(scrollbar), false).w, 0, 'one that fills its frame is not taken for the same width');
});

test('a phone keeps the shape of a phone, also in a narrow window, and other sizes only their width', () => {
  assert.deepEqual(deckFit(390, 844, false), { maxInlineSize: 390, maxBlockSize: 'min(844px, (100cqi - 2 * var(--page-padding)) * 844 / 390)', aspectRatio: '390 / 844' });
  assert.deepEqual(deckFit(390, 844, true), { maxInlineSize: 796, maxBlockSize: 'min(844px, (100cqi - 2 * var(--page-padding)) * 844 / 796)', aspectRatio: '796 / 844' });
  assert.deepEqual(deckFit(768, 1024, false), { maxInlineSize: 768 });
  assert.deepEqual(deckFit(390, 0, false), { maxInlineSize: 390 });
  assert.equal(deckFit(1440, 900, false), undefined);
  assert.equal(deckFit(0, 844, false), undefined);
});
