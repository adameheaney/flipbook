import test from 'node:test';
import assert from 'node:assert/strict';
import { dueWithin, trackTimers, watchDue } from '../src/preview/framePage.ts';

test("a design's frame takes one animation step per refresh and drops the waiting one when it goes", () => {
  let asked = [];
  const win = { setTimeout, setInterval, clearTimeout, clearInterval, requestAnimationFrame: (fn) => asked.push(fn), cancelAnimationFrame: () => {} };
  const refresh = (now) => {
    const run = asked;
    asked = [];
    run.forEach((fn) => fn(now));
  };
  const drop = trackTimers(win);
  assert.equal(trackTimers(win), drop);
  const steps = [];
  const step = (now) => {
    steps.push(now);
    win.requestAnimationFrame(step);
  };
  win.requestAnimationFrame(step);
  for (const now of [10, 10, 17, 17]) refresh(now);
  assert.deepEqual(steps, [10, 17]);
  drop();
  refresh(24);
  assert.deepEqual(steps, [10, 17]);
});

test('a timer or frame a design cancels is forgotten, and only what still waits is dropped with it', () => {
  let count = 0;
  const cleared = [];
  const next = () => ++count;
  const win = { setTimeout: next, setInterval: next, clearTimeout: (id) => cleared.push(id), clearInterval: (id) => cleared.push(id), requestAnimationFrame: () => {}, cancelAnimationFrame: () => {} };
  const drop = trackTimers(win);
  const [first, second, third, left] = [win.setTimeout(() => {}, 5), win.setInterval(() => {}, 5), win.setTimeout(() => {}, 5), win.setInterval(() => {}, 5)];
  win.clearTimeout(first);
  win.clearInterval(second);
  win.clearInterval(third);
  win.clearTimeout(undefined);
  assert.deepEqual(cleared.splice(0), [first, second, third, undefined]);
  drop();
  assert.deepEqual(cleared, [left]);
});

test('a design says whether a timer of its own is due soon, and an interval never counts', () => {
  const fired = [];
  let count = 0;
  const win = { setTimeout: (fn) => (fired.push(fn), ++count), setInterval: () => ++count, clearTimeout: () => {}, clearInterval: () => {}, requestAnimationFrame: () => {}, cancelAnimationFrame: () => {} };
  assert.equal(dueWithin(win, 1000), false);
  const drop = trackTimers(win);
  win.setInterval(() => {}, 50);
  assert.equal(dueWithin(win, 1000), false);
  win.setTimeout(() => {}, 500);
  assert.equal(dueWithin(win, 1000), true);
  assert.equal(dueWithin(win, 100), false);
  fired[0]();
  assert.equal(dueWithin(win, 1000), false);
  win.clearTimeout(win.setTimeout(() => {}, 5));
  assert.equal(dueWithin(win, 1000), false);
  win.setTimeout(() => {}, 5);
  drop();
  assert.equal(dueWithin(win, 1000), false);
});

test("the page designs share counts a design's long timers and leaves Flipbook's own short waits out", () => {
  const fired = [];
  const cleared = [];
  const got = [];
  const win = { setTimeout: (fn) => fired.push(fn), clearTimeout: (id) => cleared.push(id) };
  watchDue(win);
  const patched = win.setTimeout;
  watchDue(win);
  assert.equal(win.setTimeout, patched);
  win.setTimeout(() => {}, 100);
  assert.equal(dueWithin(win, 1000), false);
  const late = win.setTimeout((...args) => got.push(...args), 500);
  assert.equal(dueWithin(win, 1000), true);
  fired[late - 1]('a');
  assert.deepEqual(got, ['a']);
  assert.equal(dueWithin(win, 1000), false);
  win.clearTimeout(win.setTimeout(() => {}, 500));
  assert.deepEqual(cleared, [3]);
  assert.equal(dueWithin(win, 1000), false);
});
