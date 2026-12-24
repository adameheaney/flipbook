import test from 'node:test';
import assert from 'node:assert/strict';
import { canvasWaker, oncePerRefresh } from '../src/designs/clock.ts';

function fakeWindow() {
  let asked = [];
  const clock = { requestAnimationFrame: (fn) => asked.push(fn), cancelAnimationFrame: () => {} };
  const failed = [];
  oncePerRefresh(clock, (e) => failed.push(e.message));
  return { clock, failed, refresh: (now) => { const run = asked; asked = []; run.forEach((fn) => fn(now)); }, asked: () => asked.length };
}

test('an animation takes one step per refresh, however often the browser asks', () => {
  const { clock, refresh, asked } = fakeWindow();
  const steps = [];
  const step = (now) => {
    steps.push(now);
    clock.requestAnimationFrame(step);
  };
  clock.requestAnimationFrame(step);
  for (const now of [10, 10, 10, 17, 17, 24]) refresh(now);
  assert.deepEqual(steps, [10, 17, 24]);
  assert.equal(asked(), 1);
});

test('a cancelled step never runs, also when another step cancels it', () => {
  const { clock, refresh } = fakeWindow();
  const ran = [];
  const first = clock.requestAnimationFrame(() => ran.push('first'));
  let third = 0;
  clock.requestAnimationFrame(() => {
    ran.push('second');
    clock.cancelAnimationFrame(third);
  });
  third = clock.requestAnimationFrame(() => ran.push('third'));
  clock.cancelAnimationFrame(first);
  refresh(1);
  assert.deepEqual(ran, ['second']);
});

test('a step that fails is reported and does not stop the others', () => {
  const { clock, failed, refresh } = fakeWindow();
  const ran = [];
  clock.requestAnimationFrame(() => {
    throw new Error('mine');
  });
  clock.requestAnimationFrame(() => ran.push('next'));
  refresh(1);
  assert.deepEqual([ran, failed], [['next'], ['mine']]);
});

test('after its steps the clock wakes the frames that hold a canvas, with one wake waiting in each', () => {
  const frame = (canvases) => {
    const waiting = new Set();
    let count = 0;
    const win = { requestAnimationFrame: () => (waiting.add(++count), count), cancelAnimationFrame: (id) => waiting.delete(id) };
    return { win, doc: { getElementsByTagName: () => ({ length: canvases }) }, waiting, woken: () => count };
  };
  const [drawing, plain] = [frame(1), frame(0)];
  let asked = [];
  const clock = { requestAnimationFrame: (fn) => asked.push(fn), cancelAnimationFrame: () => {} };
  oncePerRefresh(clock, undefined, canvasWaker(() => [drawing, plain]));
  const refresh = (now) => {
    const run = asked;
    asked = [];
    run.forEach((fn) => fn(now));
  };
  refresh(1);
  assert.equal(drawing.woken(), 0);
  for (const now of [2, 3, 4]) {
    clock.requestAnimationFrame(() => {});
    refresh(now);
    if (now === 3) drawing.waiting.clear();
  }
  assert.deepEqual([drawing.woken(), drawing.waiting.size, plain.woken()], [3, 1, 0]);
});
