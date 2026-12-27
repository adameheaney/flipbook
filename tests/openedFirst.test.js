import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createOpenedFirst, THUMBS_WAIT_MS } from '../src/preview/openedFirst.ts';

const settle = () => new Promise((done) => setImmediate(done));
function setup() {
  const timers = [];
  const first = createOpenedFirst((run, ms) => timers.push({ run, ms }));
  const drawn = [];
  const thumb = (name) => void first.turn().then(() => drawn.push(name));
  return { first, timers, drawn, thumb };
}

test('a thumbnail loads at once when no opened design is loading', async () => {
  const { drawn, thumb, timers } = setup();
  thumb('a');
  await settle();
  assert.deepEqual(drawn, ['a']);
  assert.equal(timers.length, 0);
});

test('thumbnails wait for every opened design, then load in the order they asked', async () => {
  const { first, drawn, thumb } = setup();
  const one = first.opens();
  const two = first.opens();
  thumb('a');
  thumb('b');
  one();
  one();
  await settle();
  assert.deepEqual(drawn, []);
  two();
  await settle();
  assert.deepEqual(drawn, ['a', 'b']);
});

test('an opened design that takes too long does not hold the thumbnails', async () => {
  const { first, drawn, thumb, timers } = setup();
  const done = first.opens();
  thumb('a');
  assert.equal(timers[0].ms, THUMBS_WAIT_MS);
  timers[0].run();
  await settle();
  assert.deepEqual(drawn, ['a']);
  done();
  await settle();
  assert.deepEqual(drawn, ['a']);
});
