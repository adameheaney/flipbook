import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEVICES } from '../src/devices.ts';
import { DOCS, leadsToTokens } from '../src/flipbook/direction/parts.ts';
import { paperDrawn, viewSays } from '../src/flipbook/flip/look.ts';

test('the view button names the size and the theme', () => {
  assert.equal(viewSays({ paper: 'light', width: 1440 }).text, 'Laptop, light');
  assert.equal(viewSays({ paper: 'dark', width: 390 }).text, 'Phone, dark');
  assert.equal(viewSays({ paper: 'both', width: 1440 }).text, 'Laptop, light and dark');
  for (const d of DEVICES) assert.equal(viewSays({ paper: 'light', width: d.width }).text, `${d.name}, light`);
});

test('a component at its own size says Fit', () => {
  assert.deepEqual(viewSays({ paper: 'light', width: 0 }), { text: 'Fit, light', short: 'Fit' });
});

test('where one theme is drawn, light and dark together says light', () => {
  assert.equal(paperDrawn('both', true), 'light');
  assert.equal(paperDrawn('both', false), 'both');
  assert.equal(paperDrawn('dark', true), 'dark');
  assert.equal(viewSays({ paper: 'both', one: true, width: 768 }).text, 'Tablet, light');
});

test('the board says All instead of a size, in one theme', () => {
  assert.equal(viewSays({ paper: 'light', board: true, width: 390 }).text, 'All, light');
  assert.equal(viewSays({ paper: 'both', board: true, width: 0 }).text, 'All, light');
  assert.equal(viewSays({ paper: 'dark', board: true }).text, 'All, dark');
});

test('without sizes it says the theme alone', () => {
  assert.deepEqual(viewSays({ paper: 'light' }), { text: 'Light', short: 'Light' });
  assert.deepEqual(viewSays({ paper: 'dark' }), { text: 'Dark', short: 'Dark' });
});

test('in a narrow header the size stays and the theme goes', () => {
  assert.equal(viewSays({ paper: 'both', width: 1920 }).short, 'Monitor');
  assert.equal(viewSays({ paper: 'dark', board: true }).short, 'All');
});

test('only the Look part of the design brief leads to the tokens', () => {
  assert.deepEqual(DOCS.brief.asks.map(([heading]) => heading).filter((h) => leadsToTokens('brief', h)), ['Look']);
  assert.equal(leadsToTokens('brief', ' look '), true);
  assert.equal(leadsToTokens('brief', 'Look and feel'), false);
  assert.equal(leadsToTokens('product', 'Look'), false);
});
