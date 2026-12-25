import assert from 'node:assert/strict';
import test from 'node:test';
import { sameShape, shapeOf } from '../src/preview/freezeDom.ts';

const el = (tagName, ...children) => ({ tagName, children });

test('a button inside a button is a different shape once the browser reads it back', () => {
  const drawn = [el('DIV', el('BUTTON', el('SPAN'), el('BUTTON')), el('P'))];
  const readBack = [el('DIV', el('BUTTON', el('SPAN')), el('BUTTON'), el('P'))];
  assert.equal(sameShape(shapeOf(drawn), shapeOf(readBack)), false);
});

test('the same nesting is the same shape', () => {
  const make = () => [el('DIV', el('BUTTON', el('SPAN')), el('P')), el('P')];
  assert.equal(sameShape(shapeOf(make()), shapeOf(make())), true);
  assert.deepEqual(shapeOf(make()), ['0 DIV', '1 BUTTON', '2 SPAN', '1 P', '0 P']);
});

test('a missing or extra element is a different shape', () => {
  assert.equal(sameShape(shapeOf([el('DIV', el('P'))]), shapeOf([el('DIV')])), false);
  assert.equal(sameShape(shapeOf([el('DIV')]), shapeOf([el('DIV'), el('DIV')])), false);
});
