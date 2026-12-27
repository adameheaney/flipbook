import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { harnessTheme } from '../src/preview/previewTheme.ts';
import { layerProps, pseudosOf, stageClasses, focusWanted, forceKey, changedFromOutside, plainValues, echoedProp, stageKey } from '../src/preview/previewLayers.ts';

describe('layerProps', () => {
  test('canvas toggles are lowest, the state next, the Playground on top', () => {
    assert.deepEqual(layerProps({ a: 1, b: 1, c: 1 }, { b: 2, c: 2 }, { c: 3 }), { a: 1, b: 2, c: 3 });
  });
  test('absent layers change nothing', () => {
    assert.deepEqual(layerProps({ a: 1 }, undefined, undefined), { a: 1 });
    assert.deepEqual(layerProps({ a: 1 }, { a: 2 }, undefined), { a: 2 });
  });
  test('an override can set a prop to undefined or false', () => {
    assert.deepEqual(layerProps({ a: 1 }, { a: 2 }, { a: false }), { a: false });
  });
});

describe('stageClasses', () => {
  test('without force it is the state alone, as before', () => {
    assert.equal(stageClasses(undefined, undefined), 'pv-stage');
    assert.equal(stageClasses('hover', undefined), 'pv-stage pseudo-hover');
    assert.equal(stageClasses('focus-visible', {}), 'pv-stage pseudo-focus-visible');
  });
  test('forced pseudo-classes combine with the state and with each other, once each', () => {
    assert.equal(stageClasses(undefined, { pseudo: ['hover', 'active'] }), 'pv-stage pseudo-hover pseudo-active');
    assert.equal(stageClasses('hover', { pseudo: ['hover', 'focus-visible'] }), 'pv-stage pseudo-hover pseudo-focus-visible');
  });
  test('pseudosOf lists the state first', () => {
    assert.deepEqual(pseudosOf('active', { pseudo: ['hover'] }), ['active', 'hover']);
  });
});

describe('stageKey', () => {
  test('states share one instance, so a change between them can animate', () => {
    assert.equal(stageKey('default', false, false), stageKey('open', false, false));
  });
  test('with restart each state is its own instance, so a scene starts over in it', () => {
    assert.notEqual(stageKey('flushing', false, true), stageKey('feeding', false, true));
  });
  test('an example is always its own instance, apart from a state of the same id', () => {
    for (const restart of [false, true]) {
      assert.notEqual(stageKey('long', true, restart), stageKey('short', true, restart));
      assert.notEqual(stageKey('long', true, restart), stageKey('long', false, restart));
    }
  });
});

describe('focusWanted', () => {
  test('a state focus pseudo wants focus, a hover does not', () => {
    assert.deepEqual(focusWanted('focus-visible', '.x', undefined), { on: true, named: '.x' });
    assert.deepEqual(focusWanted('hover', undefined, undefined), { on: false, named: undefined });
  });
  test('a forced focus pseudo wants focus on top of a hover state, and its element wins', () => {
    assert.deepEqual(focusWanted('hover', '.a', { pseudo: ['focus-within'], focus: '.b' }), { on: true, named: '.b' });
    assert.deepEqual(focusWanted(undefined, undefined, { pseudo: ['hover'] }), { on: false, named: undefined });
  });
});

test('forceKey is equal for equal forces', () => {
  assert.equal(forceKey({ pseudo: ['hover'] }), forceKey({ pseudo: ['hover'], focus: undefined }));
  assert.notEqual(forceKey({ pseudo: ['hover'] }), forceKey({ pseudo: ['active'] }));
  assert.equal(forceKey(undefined), forceKey({}));
});

test('overrideKey tells a prop cleared to undefined from one left alone', async () => {
  const { overrideKey } = await import('../src/preview/previewLayers.ts');
  assert.notEqual(overrideKey({}), overrideKey({ label: undefined }));
  assert.equal(overrideKey({ size: 'sm' }), overrideKey({ size: 'sm' }));
});

describe('changedFromOutside', () => {
  test('a forced prop is a change from outside, so the demo starts again', () => {
    assert.equal(changedFromOutside({}, { saved: true }, {}), true);
    assert.equal(changedFromOutside({ saved: true }, {}, {}), true);
  });
  test('the demo reporting its own click back is not', () => {
    assert.equal(changedFromOutside({}, { saved: true }, { saved: true }), false);
    assert.equal(changedFromOutside({ saved: true }, { saved: false }, { saved: true }), true);
  });
  test('handlers and unchanged values are ignored', () => {
    assert.equal(changedFromOutside(plainValues({ a: 1, onX: () => {} }), plainValues({ a: 1, onX: () => {} }), {}), false);
    assert.equal(echoedProp('onSavedChange'), 'saved');
    assert.equal(echoedProp('onChange'), 'value');
    assert.equal(echoedProp('onClick'), null);
  });
});

test('an app\'s own page color wins over the gray of a dark preview', () => {
  const put = [];
  const doc = { head: { appendChild: (el) => put.push(el.textContent) }, createElement: () => ({ textContent: '' }), documentElement: { dataset: {} } };
  harnessTheme(doc, 'dark');
  assert.equal(doc.documentElement.dataset.theme, 'dark');
  const page = put.join('').split('\n').filter((line) => / body /.test(line));
  assert.deepEqual(page, ["@layer studio-page { html[data-theme='dark'] body { background: #131314; } }"]);
  assert.match(fs.readFileSync(new URL('../preview/preview.css', import.meta.url), 'utf8'), /^@layer studio-page \{/);
});
