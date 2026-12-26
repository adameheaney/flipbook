import test from 'node:test';
import assert from 'node:assert/strict';
import { entranceIn, holdAtEnd, playAgain, stylesMove, untilPlayed } from '../src/preview/entrance.ts';

const clock = {};
const animation = (end, more = {}) => ({ playState: 'running', pending: false, timeline: clock, currentTime: 0, effect: { getComputedTiming: () => ({ endTime: end }) }, pause() { this.playState = 'paused'; }, ...more });
const page = (...all) => ({ timeline: clock, getAnimations: () => all });

test('a hidden design is held as its entrance leaves it, and what never ends is left alone', () => {
  const [entrance, waiting, loop, scrolled] = [animation(600), animation(900, { playState: 'paused', pending: true }), animation(Infinity), animation(600, { timeline: {} })];
  assert.deepEqual(holdAtEnd(page(entrance, waiting, loop, scrolled)), [entrance, waiting]);
  assert.deepEqual([entrance.currentTime, waiting.currentTime, loop.currentTime, scrolled.currentTime], [599.9, 899.9, 0, 0]);
  assert.deepEqual([loop.playState, scrolled.playState], ['running', 'running']);
  assert.deepEqual(holdAtEnd(page(animation(Infinity))), []);
  assert.deepEqual(holdAtEnd(page(animation(0.01))), [], 'one that reduced motion cut short is over by itself');
});

test('styles set once are not an entrance, and styles set again on the same element are', () => {
  const styles = stylesMove();
  const [a, b] = [{}, {}];
  styles.seen([{ target: a }, { target: a }]);
  styles.seen([{ target: b }]);
  assert.equal(styles.moves(), false);
  styles.seen([{ target: a }]);
  assert.equal(styles.moves(), true);
});

test('a design plays again only when something moved while it was hidden, and holding stops with it', () => {
  const timers = [];
  const watching = [];
  class MutationObserver {
    observe() { watching.push(this); }
    disconnect() { watching.splice(0); }
    takeRecords() { return []; }
  }
  const win = { MutationObserver, setTimeout: (fn) => timers.push(fn), clearTimeout: (id) => { if (id) timers[id - 1] = null; } };
  const still = entranceIn(win, page(), {});
  still.begin();
  assert.equal(still.plays(), false);
  const all = [];
  const later = entranceIn(win, { timeline: clock, getAnimations: () => all }, {});
  later.begin();
  all.push(animation(300));
  timers.at(-1)();
  all.length = 0;
  assert.equal(later.plays(), true, 'one that began a moment after the design was drawn');
  for (const one of [still, later]) one.stop();
  assert.equal(watching.length, 0);
  assert.equal(timers.at(-1), null);
});

test('a replayed entrance is measured once it is over, and a design that never rests is measured all the same', () => {
  let now = 1000;
  const all = [];
  const played = untilPlayed({ getAnimations: () => all }, () => now);
  assert.equal(played.playing(), false);
  played.start();
  assert.equal(played.playing(), true);
  now += 100;
  played.changed();
  now += 100;
  assert.equal(played.playing(), true);
  now += 60;
  all.push(animation(5000));
  assert.equal(played.playing(), true);
  all.length = 0;
  assert.equal(played.playing(), false);
  const running = untilPlayed({ getAnimations: () => [animation(5000)] }, () => now);
  running.start();
  now += 1499;
  assert.equal(running.playing(), true);
  now += 1;
  assert.equal(running.playing(), false);
});

test('Flipbook\'s own spotlight is not held, and what was held outside the design plays again from its start', () => {
  const target = (more = {}) => ({ isConnected: true, closest: () => null, ...more });
  const on = (end, el) => animation(end, { effect: { target: el, getComputedTiming: () => ({ endTime: end }) }, play() { this.playState = 'running'; } });
  const [veil, body, gone] = [on(180, target({ closest: () => ({}) })), on(600, target()), on(600, target({ isConnected: false }))];
  const held = holdAtEnd(page(veil, body, gone));
  assert.deepEqual(held, [body, gone]);
  playAgain(held);
  assert.deepEqual([veil.playState, body.playState, body.currentTime, gone.playState], ['running', 'running', 0, 'paused']);
});
