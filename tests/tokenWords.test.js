import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tokenNews, tokenTitle } from '../src/tokenWords.ts';

const said = (id, more = {}) => ({ type: 'token', id, text: '', was: '#111111', now: '#222222', ...more });

test('a token is named the way a person says it', () => {
  assert.deepEqual(['color-accent', 'color-text-muted', 'space-4', 'control-radius'].map(tokenTitle), ['Accent color', 'Text muted color', 'Space 4', 'Control radius']);
});

test('what follows a changed token is not said again, and the token itself leads', () => {
  const news = tokenNews([said('color-focus', { of: 'color-accent', was: '#333333' }), said('color-accent'), said('color-accent', { dark: true }), { type: 'shell', id: 'Main', text: 'x' }]);
  assert.deepEqual(news, [{ name: 'color-accent', line: 'Accent color changed', color: true, was: '#111111', now: '#222222' }]);
  assert.equal(tokenNews([said('color-focus', { of: 'color-accent' })])[0].line, 'Accent color changed');
});

test('a removed token and dark values have their own words', () => {
  const lines = (r) => tokenNews([r]).map((n) => n.line);
  assert.deepEqual(lines({ type: 'token', id: 'space-2', text: 'Token --space-2 was removed' }), ['Space 2 was removed']);
  assert.deepEqual(lines(said('color-bg', { dark: true })), ['Bg color changed in dark']);
  assert.deepEqual(lines({ type: 'token', id: 'color-bg', text: '', dark: true, now: '#000000' }), ['Bg color has a dark value now']);
});
