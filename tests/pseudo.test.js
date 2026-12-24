import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { forcedSelector, nestedSelector, restSelector } from '../preview/pseudo.ts';

describe('a forced focus state is on one element', () => {
  test('hover and active still match the wrapper and everything in it', () => {
    assert.equal(forcedSelector('.ds-b:hover'), '.ds-b:is(.pseudo-hover, .pseudo-hover *)');
    assert.equal(forcedSelector('.ds-b:active .i'), '.ds-b:is(.pseudo-active, .pseudo-active *) .i');
  });
  test('focus matches only what the harness marks, never every focusable element in the mockup', () => {
    assert.equal(forcedSelector('.ds-seg__opt:focus-visible'), '.ds-seg__opt[data-pv-focus-visible]');
    assert.equal(forcedSelector('.ds-field:focus-within'), '.ds-field[data-pv-focus-within]');
    assert.equal(forcedSelector('.ds-in:focus'), '.ds-in[data-pv-focus]');
    assert.doesNotMatch(forcedSelector('.a:focus-visible, .b:hover:focus-visible'), /\.pseudo-focus/);
  });
});

describe('finding what a design reacts to', () => {
  test('a selector is looked up as if the state were on', () => {
    assert.equal(restSelector('.a:hover > .b:not(:disabled)::after'), '.a:is(*) > .b:not(:disabled)');
    assert.equal(restSelector('.a:focus-visible'), '.a:is(*)');
    assert.equal(restSelector('.enabled\\:hover\\:bg-x:enabled:hover'), '.enabled\\:hover\\:bg-x:enabled:is(*)', 'a state in a class name is not a state');
  });
  test('a nested rule stands on its parent', () => {
    assert.equal(nestedSelector('&:active', '.btn, .tab'), ':is(.btn, .tab):active');
    assert.equal(nestedSelector('.x', '.btn'), ':is(.btn) .x');
    assert.equal(nestedSelector('.x', ''), '.x');
  });
});
