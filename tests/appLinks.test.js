import test from 'node:test';
import assert from 'node:assert/strict';
import { stayInWindow } from '../src/flipbook/shell/appLinks.ts';

const HERE = 'flipbook://localhost/#/activity';
function press(event, link = {}) {
  const did = [];
  const target = link && { href: 'flipbook://localhost/#/system', target: '', click: () => did.push('open'), ...link };
  stayInWindow({ type: 'click', button: 0, preventDefault: () => did.push('stop'), stopPropagation: () => {}, ...event }, target, HERE);
  return did;
}

test('a link to a Flipbook screen opens in the same window whichever key is held', () => {
  for (const key of ['ctrlKey', 'metaKey', 'shiftKey', 'altKey']) assert.deepEqual(press({ [key]: true }), ['stop', 'open']);
});

test('the middle button does nothing on a link to a Flipbook screen', () => {
  assert.deepEqual(press({ type: 'auxclick', button: 1 }), ['stop']);
});

test('plain clicks, right clicks, web links and links meant for another window are left alone', () => {
  assert.deepEqual(press({}), []);
  assert.deepEqual(press({ type: 'auxclick', button: 2 }), []);
  assert.deepEqual(press({ ctrlKey: true }, null), []);
  assert.deepEqual(press({ ctrlKey: true }, { href: 'https://example.com/' }), []);
  assert.deepEqual(press({ ctrlKey: true }, { target: '_blank' }), []);
});
