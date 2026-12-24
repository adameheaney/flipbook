import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createDrawQueue, distanceToView, nearestIndex } from '../src/preview/drawQueue.ts';

const box = (left, top, right, bottom) => ({ left, top, right, bottom });

describe('how far a frame is from the view', () => {
  test('a frame in view or touching it is at distance zero', () => {
    assert.equal(distanceToView(box(10, 10, 100, 100), 800, 600), 0);
    assert.equal(distanceToView(box(-50, 590, 50, 700), 800, 600), 0);
  });
  test('below, above, left and right count the gap', () => {
    assert.equal(distanceToView(box(0, 700, 100, 800), 800, 600), 100);
    assert.equal(distanceToView(box(0, -300, 100, -40), 800, 600), 40);
    assert.equal(distanceToView(box(-200, 0, -20, 10), 800, 600), 20);
    assert.equal(distanceToView(box(900, 700, 950, 750), 800, 600), 200);
  });
  test('a frame with no box is last', () => {
    assert.equal(distanceToView(null, 800, 600), Infinity);
    assert.equal(distanceToView(box(0, 0, 0, 0), 800, 600), Infinity);
  });
  test('the nearest wins and a tie keeps the first', () => {
    assert.equal(nearestIndex([5, 2, 2, 9], (n) => n), 1);
    assert.equal(nearestIndex([Infinity, Infinity], (n) => n), 0);
    assert.equal(nearestIndex([], (n) => n), 0);
  });
});

function fakeQueue(distances, hidden = () => false) {
  const ticks = [];
  const queue = createDrawQueue({ schedule: (fn) => ticks.push(fn), distance: (key) => distances[key], all: hidden });
  const step = () => {
    const tick = ticks.shift();
    if (tick) tick();
    return Boolean(tick);
  };
  return { queue, ticks, step };
}

describe('the draw queue', () => {
  test('draws one per tick, nearest to the view first', () => {
    const distances = { far: 900, near: 0, mid: 300 };
    const { queue, ticks, step } = fakeQueue(distances);
    const order = [];
    for (const key of ['far', 'near', 'mid']) queue.add(key, () => order.push(key));
    assert.equal(ticks.length, 1);
    step();
    assert.deepEqual(order, ['near']);
    distances.far = 0;
    step();
    assert.deepEqual(order, ['near', 'far']);
    step();
    assert.deepEqual(order, ['near', 'far', 'mid']);
    assert.equal(step(), false);
    assert.equal(queue.size(), 0);
  });
  test('small drawings share a tick until its time is spent, each waiting for the one before', async () => {
    const ticks = [];
    let clock = 0;
    const queue = createDrawQueue({ schedule: (fn) => ticks.push(fn), distance: (key) => key, spend: 8, now: () => clock });
    const order = [];
    let drawing = 0;
    for (const key of [4, 3, 2, 1]) {
      queue.add(key, async () => {
        assert.equal(++drawing, 1);
        await null;
        clock += 5;
        order.push(key);
        drawing--;
      });
    }
    ticks.shift()();
    await new Promise((r) => setTimeout(r));
    assert.deepEqual(order, [1, 2]);
    assert.equal(ticks.length, 1);
    ticks.shift()();
    await new Promise((r) => setTimeout(r));
    assert.deepEqual(order, [1, 2, 3, 4]);
    assert.equal(ticks.length, 0);
  });
  test('a drawing that fails does not hold up the next one', async () => {
    const ticks = [];
    const queue = createDrawQueue({ schedule: (fn) => ticks.push(fn), distance: (key) => key });
    const order = [];
    queue.add(1, () => Promise.reject(new Error('broken')));
    queue.add(2, () => order.push(2));
    ticks.shift()();
    await new Promise((r) => setTimeout(r));
    ticks.shift()();
    assert.deepEqual(order, [2]);
  });
  test('a frame that leaves is never drawn', () => {
    const { queue, step } = fakeQueue({ a: 0, b: 1 });
    const order = [];
    const leaveA = queue.add('a', () => order.push('a'));
    queue.add('b', () => order.push('b'));
    leaveA();
    leaveA();
    while (step());
    assert.deepEqual(order, ['b']);
  });
  test('a hidden page draws everything waiting at once', () => {
    const { queue, ticks, step } = fakeQueue({ a: 0, b: 1, c: 2 }, () => true);
    const order = [];
    for (const key of ['c', 'a', 'b']) queue.add(key, () => order.push(key));
    step();
    assert.deepEqual(order, ['c', 'a', 'b']);
    assert.equal(ticks.length, 0);
  });
  test('a frame added while idle asks for a new tick', () => {
    const { queue, ticks, step } = fakeQueue({ a: 0, b: 0 });
    queue.add('a', () => {});
    step();
    assert.equal(ticks.length, 0);
    queue.add('b', () => {});
    assert.equal(ticks.length, 1);
  });
});
