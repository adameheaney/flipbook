import test from 'node:test';
import assert from 'node:assert/strict';
import { trackTimers } from '../src/preview/framePage.ts';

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
