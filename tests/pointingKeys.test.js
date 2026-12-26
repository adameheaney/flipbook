import test from 'node:test';
import assert from 'node:assert/strict';
import { pointingIn } from '../src/preview/pointing.ts';

class Watcher { observe() {} disconnect() {} }

function design() {
  const heard = {};
  const node = () => ({ dataset: {}, style: {}, setAttribute() {}, append() {}, remove() {}, focus() {} });
  const doc = { adoptedStyleSheets: [], createElement: node, hasFocus: () => false, body: { prepend() {}, querySelectorAll: () => [] } };
  const win = {
    addEventListener: (name, fn) => void (heard[name] = fn),
    removeEventListener: (name) => void delete heard[name],
    CSSStyleSheet: class { replaceSync() {} },
    MutationObserver: Watcher,
    ResizeObserver: Watcher,
    requestAnimationFrame: () => 0,
    cancelAnimationFrame() {},
  };
  return { win, doc, heard };
}

function press(heard, key, more = {}) {
  const e = { key, isTrusted: true, held: false, stopped: false, preventDefault() { this.held = true; }, stopImmediatePropagation() { this.stopped = true; }, ...more };
  heard.keydown?.(e);
  return e;
}

test('Escape leaves commenting and never reaches the design, whatever the design has open', () => {
  const { win, doc, heard } = design();
  let left = 0;
  const pointing = pointingIn(win, doc, { pointed() {}, tracked() {}, left: () => (left += 1) });
  assert.equal(press(heard, 'Escape').held, false);
  pointing.point(true);
  const e = press(heard, 'Escape');
  assert.deepEqual([e.held, e.stopped, left], [true, true, 1]);
  press(heard, 'Escape', { repeat: true });
  press(heard, 'Escape', { isTrusted: false });
  assert.equal(press(heard, 'Escape', { isComposing: true }).held, false);
  assert.equal(left, 1);
  pointing.point(false);
  assert.equal(press(heard, 'Escape').held, false);
  assert.equal(left, 1);
});
