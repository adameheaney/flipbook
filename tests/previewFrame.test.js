import test from 'node:test';
import assert from 'node:assert/strict';
import { shouldForwardKey } from '../src/preview/previewFrame.ts';

const el = (matches) => ({ closest: () => (matches ? {} : null) });

test('Esc pressed anywhere in a mockup reaches the app, so Play and the panels close', () => {
  assert.ok(shouldForwardKey({ key: 'Escape', defaultPrevented: false, target: el(true) }));
  assert.ok(shouldForwardKey({ key: 'Escape', defaultPrevented: false, target: el(false) }));
});

test('a key the mockup used itself stays in the mockup', () => {
  assert.ok(!shouldForwardKey({ key: 'Escape', defaultPrevented: true, target: el(false) }));
  assert.ok(!shouldForwardKey({ key: '3', defaultPrevented: true, target: el(false) }));
});

test('a key pressed in one of the mockup\'s own controls stays there; on its background it reaches the app', () => {
  assert.ok(!shouldForwardKey({ key: '3', defaultPrevented: false, target: el(true) }));
  assert.ok(!shouldForwardKey({ key: ' ', defaultPrevented: false, target: el(true) }));
  assert.ok(shouldForwardKey({ key: '3', defaultPrevented: false, target: el(false) }));
  assert.ok(shouldForwardKey({ key: 'k', defaultPrevented: false, target: null }));
});

test('text being composed is never sent on', () => {
  assert.ok(!shouldForwardKey({ key: 'a', defaultPrevented: false, isComposing: true, target: el(false) }));
});
