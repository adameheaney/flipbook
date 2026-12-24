import test from 'node:test';
import assert from 'node:assert/strict';
import { held, shiftFor } from '../src/preview/scrollInside.ts';
import { asReduced, reduceMotion, whileReduced } from '../src/preview/stillMotion.ts';

test('something already in view does not scroll', () => {
  assert.equal(shiftFor([10, 20], [0, 100], 'nearest'), 0);
  assert.equal(shiftFor([-10, 120], [0, 100], 'nearest'), 0);
});

test('nearest scrolls the least that brings it into view', () => {
  assert.equal(shiftFor([-30, -10], [0, 100], 'nearest'), -30);
  assert.equal(shiftFor([110, 130], [0, 100], 'nearest'), 30);
  assert.equal(shiftFor([50, 250], [0, 100], 'nearest'), 50);
  assert.equal(shiftFor([-250, -50], [0, 100], 'nearest'), -150);
});

test('start, end and center line it up', () => {
  assert.equal(shiftFor([50, 70], [0, 100], 'start'), 50);
  assert.equal(shiftFor([50, 70], [0, 100], 'end'), -30);
  assert.equal(shiftFor([50, 70], [0, 100], 'center'), 10);
});

test('a scroll stops at the ends, also where a list runs backwards', () => {
  assert.equal(held(80, 50, 100, false), 50);
  assert.equal(held(-80, 50, 100, false), -50);
  assert.equal(held(80, -50, 100, true), 50);
  assert.equal(held(-80, -50, 100, true), -50);
  assert.equal(held(0, -50, 100, false), 0);
});

test('a thumbnail reads as asking for less motion', () => {
  assert.equal(asReduced('(prefers-reduced-motion: reduce)'), '(min-width: 0px)');
  assert.equal(asReduced('(prefers-reduced-motion)'), '(min-width: 0px)');
  assert.equal(asReduced('screen and (prefers-reduced-motion:no-preference)'), 'screen and (max-width: 0px)');
  assert.equal(asReduced('(max-width: 600px)'), '(max-width: 600px)');
});

test('a frame used again for a live design gets its own answer back', () => {
  const real = (query) => query;
  const win = { matchMedia: real };
  reduceMotion(win, true);
  reduceMotion(win, true);
  assert.equal(win.matchMedia('(prefers-reduced-motion: reduce)'), '(min-width: 0px)');
  reduceMotion(win, false);
  assert.equal(win.matchMedia, real);
});

test('a thumbnail that shares the page of the design being looked at asks for less motion only while it draws', () => {
  const real = (query) => query;
  const win = { matchMedia: real };
  const asked = [];
  whileReduced(win, () => asked.push(win.matchMedia('(prefers-reduced-motion: reduce)'), win.matchMedia('(prefers-reduced-motion: no-preference)'), win.matchMedia('(prefers-reduced-motion)')));
  assert.deepEqual(asked, ['(min-width: 0px)', '(max-width: 0px)', '(prefers-reduced-motion)'], 'Motion asks without a value and keeps the answer for the whole page');
  assert.equal(win.matchMedia, real);
  assert.throws(() => whileReduced(win, () => {
    throw new Error('broken design');
  }));
  assert.equal(win.matchMedia, real);
});
