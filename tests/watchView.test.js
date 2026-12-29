import { test } from 'node:test';
import assert from 'node:assert/strict';
import { watchView } from '../src/nearView.ts';

const made = [];
globalThis.IntersectionObserver = class {
  constructor(tell, options) {
    Object.assign(this, { tell, options, on: new Set(), over: false });
    made.push(this);
  }
  observe(el) {
    this.on.add(el);
  }
  unobserve(el) {
    this.on.delete(el);
  }
  disconnect() {
    this.on.clear();
    this.over = true;
  }
  say(...entries) {
    this.tell(entries.map(([target, isIntersecting]) => ({ target, isIntersecting })));
  }
};
const page = {};
const el = () => ({ ownerDocument: page });
const list = {};

test('elements in one list with one margin share an observer, and each hears only of itself', () => {
  made.length = 0;
  const [a, b] = [el(), el()];
  const heard = [];
  const stopA = watchView(a, (here) => heard.push(['a', here]), { root: list, rootMargin: '10px' });
  const stopB = watchView(b, (here) => heard.push(['b', here]), { root: list, rootMargin: '10px' });
  const stopFar = watchView(a, () => {}, { root: list, rootMargin: '20px' });
  const stopPage = watchView(a, () => {});
  assert.equal(made.length, 3);
  made[0].say([a, true], [a, false], [b, true]);
  assert.deepEqual(heard, [['a', false], ['b', true]]);
  for (const stop of [stopA, stopB, stopFar, stopPage]) stop();
});

test('an observer ends with its last element, and a new one starts after it', () => {
  made.length = 0;
  const [a, b] = [el(), el()];
  const stopA = watchView(a, () => {}, { root: list });
  const stopB = watchView(b, () => {}, { root: list });
  stopA();
  stopA();
  assert.equal(made[0].over, false);
  assert.deepEqual([...made[0].on], [b]);
  stopB();
  assert.equal(made[0].over, true);
  watchView(a, () => {}, { root: list })();
  assert.equal(made.length, 2);
});

test('two that watch one element both hear, and one leaving does not end it for the other', () => {
  made.length = 0;
  const a = el();
  const heard = [];
  const first = watchView(a, () => heard.push(1), { root: list });
  const second = watchView(a, () => heard.push(2), { root: list });
  made[0].say([a, true]);
  first();
  made[0].say([a, true]);
  assert.deepEqual(heard, [1, 2, 2]);
  second();
  assert.equal(made[0].over, true);
});
