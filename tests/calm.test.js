import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { LOOK_AGAIN_MS, finishSoonOver, scrollAtOnce, untilCalm } from '../src/preview/calm.ts';

function world() {
  const at = { now: 1_000 };
  return { at, clock: { now: () => at.now, sleep: async (ms) => void (at.now += ms) } };
}

describe('waiting until a design is calm', () => {
  test('ends once nothing has changed for a while', async () => {
    const { at, clock } = world();
    assert.equal(await untilCalm({ changedAt: () => 1_000, quiet: 100, most: 700 }, clock), true);
    assert.equal(at.now, 1_100);
  });

  test('starts over with each change, and never passes its limit', async () => {
    const { at, clock } = world();
    assert.equal(await untilCalm({ changedAt: () => Math.min(at.now, 1_300), quiet: 100, most: 700 }, clock), true);
    assert.ok(at.now >= 1_400 && at.now <= 1_400 + LOOK_AGAIN_MS);
    const busy = world();
    assert.equal(await untilCalm({ changedAt: () => busy.at.now, quiet: 100, most: 700 }, busy.clock), false);
    assert.equal(busy.at.now, 1_700);
  });

  test('waits for what still moves', async () => {
    const { at, clock } = world();
    assert.equal(await untilCalm({ changedAt: () => 0, moving: () => at.now < 1_250, quiet: 100, most: 700 }, clock), true);
    assert.ok(at.now >= 1_250 && at.now <= 1_250 + LOOK_AGAIN_MS);
  });
});

describe('ending the animations a check would have waited for', () => {
  const animation = (endTime, more = {}) => {
    const one = { playState: 'running', pending: false, currentTime: 0, effect: { getComputedTiming: () => ({ endTime }) }, finished: 0, finish: () => void (one.finished += 1), ...more };
    return one;
  };

  test('only one that ends within the wait is ended', () => {
    const entrance = animation(300);
    const nearlyOver = animation(5_000, { currentTime: 4_500 });
    const countdown = animation(5_000);
    const spinner = animation(Infinity);
    finishSoonOver([entrance, nearlyOver, countdown, spinner], 700);
    assert.deepEqual([entrance, nearlyOver, countdown, spinner].map((one) => one.finished), [1, 1, 0, 0]);
  });

  test('one that stands still is left alone, one not started yet is ended, and one that refuses is passed over', () => {
    const paused = animation(300, { playState: 'paused' });
    const waiting = animation(300, { playState: 'paused', pending: true, currentTime: null });
    const refuses = animation(300, { finish: () => { throw new Error('no'); } });
    const last = animation(300);
    finishSoonOver([paused, waiting, refuses, last], 700);
    assert.deepEqual([paused.finished, waiting.finished, last.finished], [0, 1, 1]);
  });
});

test('a smooth scroll arrives at once, and nothing else about a scroll changes', () => {
  const calls = [];
  const box = Object.fromEntries(['scroll', 'scrollTo', 'scrollBy'].map((name) => [name, function (...args) { calls.push([this === box, name, ...args]); }]));
  scrollAtOnce(box);
  scrollAtOnce(box);
  box.scrollBy({ left: 40, behavior: 'smooth' });
  box.scrollTo(0, 80);
  box.scroll({ top: 5 });
  assert.deepEqual(calls, [[true, 'scrollBy', { left: 40, behavior: 'instant' }], [true, 'scrollTo', 0, 80], [true, 'scroll', { top: 5, behavior: 'instant' }]]);
});
