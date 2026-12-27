import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createAhead } from '../src/ahead.ts';
import { nearOptions, outerScrollRootOf } from '../src/nearView.ts';

function setup() {
  const turns = [];
  const ahead = createAhead((run) => turns.push(run));
  const drawn = [];
  const turn = () => turns.splice(0).forEach((run) => run());
  return { ahead, drawn, turn, hold: (key) => ahead.hold(key, () => drawn.push(key.name)) };
}
const [a, b, c] = ['a', 'b', 'c'].map((name) => ({ name }));

test('a thumbnail ahead of the scroll starts at once when none in view is waiting', () => {
  const { drawn, turn, hold } = setup();
  hold(a);
  hold(b);
  turn();
  assert.deepEqual(drawn, ['a', 'b']);
});

test('one in view goes first, even when it is noticed after the one ahead', () => {
  const { ahead, drawn, turn, hold } = setup();
  hold(a);
  ahead.waits(b);
  ahead.waits(c);
  turn();
  ahead.settles(b);
  turn();
  assert.deepEqual(drawn, []);
  ahead.settles(c);
  turn();
  assert.deepEqual(drawn, ['a']);
});

test('one in view that goes away while it waits does not hold the others back', () => {
  const { ahead, drawn, turn, hold } = setup();
  ahead.waits(a);
  hold(b);
  ahead.leaves(a);
  turn();
  assert.deepEqual(drawn, ['b']);
});

test('one that scrolls away before its turn is not started', () => {
  const { ahead, drawn, turn, hold } = setup();
  ahead.waits(a);
  hold(b);
  ahead.leaves(b);
  ahead.settles(a);
  turn();
  assert.deepEqual(drawn, []);
});

test('one that comes into view while held is started by its own view, once', () => {
  const { ahead, drawn, turn, hold } = setup();
  hold(a);
  ahead.waits(a);
  hold(a);
  ahead.settles(a);
  turn();
  assert.deepEqual(drawn, []);
});

test('the margin is measured from the outermost scroller, and reaches into a strip inside it', () => {
  const doc = { body: {}, documentElement: {}, defaultView: { addEventListener() {}, getComputedStyle: (el) => ({ overflowX: el.x ?? 'visible', overflowY: el.y ?? 'visible' }) } };
  const el = (parentElement, look = {}) => ({ ownerDocument: doc, parentElement, ...look });
  const shell = el(doc.body, { x: 'clip', y: 'clip' });
  const list = el(shell, { y: 'auto' });
  const strip = el(el(list), { x: 'auto' });
  assert.equal(outerScrollRootOf(el(strip)), list);
  assert.equal(outerScrollRootOf(el(list)), list);
  assert.equal(outerScrollRootOf(el(shell)), null);
  assert.deepEqual(nearOptions(el(strip), 320), { root: list, rootMargin: '320px', scrollMargin: '320px' });
});
