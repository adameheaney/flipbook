import './setup.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coverOrder, soonest } from '../desktop/coverOrder.js';

function setup() {
  const did = [];
  const load = Promise.withResolvers();
  const spot = Promise.withResolvers();
  const cover = coverOrder({ load: () => load.promise, spot: () => spot.promise, leave: async (to) => void did.push(`leaves to ${to}`), drop: () => void did.push('dropped') });
  return { did, load, spot, cover };
}

test('a cover that is drawn stays until the app is open, then leaves and is dropped', async () => {
  const { did, load, spot, cover } = setup();
  load.resolve();
  await cover.drawn;
  const lifted = cover.lift();
  await new Promise((next) => setImmediate(next));
  assert.deepEqual(did, []);
  spot.resolve('the rail');
  await lifted;
  assert.deepEqual(did, ['leaves to the rail', 'dropped']);
});

test('a cover that is not drawn when the app loads is dropped at once, before it can show', async () => {
  const { did, load, cover } = setup();
  const lifted = cover.lift();
  assert.deepEqual(did, ['dropped']);
  load.resolve();
  await Promise.all([cover.drawn, lifted]);
  assert.deepEqual(did, ['dropped']);
});

test('a cover that cannot load is dropped, and the window still opens', async () => {
  const { did, load, cover } = setup();
  load.reject(new Error('gone'));
  await soonest(cover.drawn, 50);
  assert.deepEqual(did, ['dropped']);
});

test('the window waits for its cover only so long', async () => {
  await soonest(new Promise(() => {}), 5);
});
