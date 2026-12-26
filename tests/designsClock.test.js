import test from 'node:test';
import assert from 'node:assert/strict';
import { canvasWaker, oncePerRefresh, wakeOnChange, watchShadows } from '../src/designs/clock.ts';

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

const page = () => {
  const waiting = new Set();
  const observers = [];
  let count = 0;
  class MutationObserver {
    constructor(tell) {
      this.tell = tell;
      observers.push(this);
    }
    observe(node, what) {
      this.node = node;
      assert.deepEqual(what, { subtree: true, childList: true, attributes: true, characterData: true });
    }
    disconnect() {
      this.tell = () => {};
    }
  }
  const attachShadow = function () {
    const root = { host: this, canvas: null, querySelector: () => root.canvas };
    return root;
  };
  class Element {
    isConnected = true;
    ownerDocument = doc;
  }
  Element.prototype.attachShadow = attachShadow;
  const win = { MutationObserver, Element, requestAnimationFrame: () => (waiting.add(++count), count), cancelAnimationFrame: (id) => waiting.delete(id) };
  const doc = { defaultView: win, getElementsByTagName: () => [] };
  const change = (node, type = 'attributes') => observers.filter((one) => one.node === node).forEach((one) => one.tell([{ type }]));
  return { win, doc, waiting, change, attachShadow, woken: () => count };
};

test('a change in a design wakes its frame, with one wake waiting, until the design goes', () => {
  const { win, doc, waiting, change, woken } = page();
  const stop = wakeOnChange(win, doc);
  assert.equal(woken(), 0);
  change(doc);
  change(doc);
  assert.deepEqual([woken(), waiting.size], [2, 1]);
  stop();
  change(doc);
  assert.equal(woken(), 2);
});

test('a change in a shadow root wakes the design it is in, also when the page that runs the designs made it', () => {
  const [hidden, frame] = [page(), page()];
  const unwatch = watchShadows(hidden.win);
  const stop = wakeOnChange(frame.win, frame.doc);
  const step = canvasWaker(() => [frame]);
  const own = new frame.win.Element().attachShadow({ mode: 'closed' });
  frame.change(own);
  assert.equal(frame.woken(), 1);
  const host = new hidden.win.Element();
  const root = host.attachShadow({ mode: 'open' });
  root.canvas = {};
  hidden.change(root, 'childList');
  step();
  assert.deepEqual([hidden.woken(), frame.woken()], [0, 1], 'the page that runs the designs never wakes itself');
  host.ownerDocument = frame.doc;
  hidden.change(root);
  assert.equal(frame.woken(), 2);
  step();
  assert.equal(frame.woken(), 3, 'a canvas is drawn on without any change to see');
  host.isConnected = false;
  step();
  assert.equal(frame.woken(), 3);
  host.isConnected = true;
  root.canvas = null;
  hidden.change(root, 'childList');
  assert.equal(frame.woken(), 4);
  step();
  assert.equal(frame.woken(), 4, 'a canvas that is gone wakes nothing');
  root.canvas = {};
  hidden.change(root, 'childList');
  assert.equal(frame.woken(), 5);
  stop();
  unwatch();
  step();
  hidden.change(root);
  assert.equal(frame.woken(), 5);
  assert.deepEqual([hidden, frame].map((one) => one.win.Element.prototype.attachShadow === one.attachShadow), [true, true]);
});
