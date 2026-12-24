import './setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { guardClipboard, whileProbing, isProbing } from '../src/clipboardGuard.ts';

function fakeWindow() {
  const win = {};
  const copied = [];
  win.navigator = { clipboard: { writeText: async (t) => void copied.push(t), write: async () => void copied.push('item') } };
  guardClipboard(win);
  return { win, copied };
}

test('while checks run, a clipboard write is dropped unless the event being handled is a real one; otherwise it goes through', async () => {
  const { win, copied } = fakeWindow();
  await whileProbing(async () => {
    assert.equal(isProbing(), true);
    await win.navigator.clipboard.writeText('SO-10482');
    await win.navigator.clipboard.write([]);
    win.event = { isTrusted: false };
    await win.navigator.clipboard.writeText('a check clicked copy');
    win.event = { isTrusted: true };
    await win.navigator.clipboard.writeText('the person copied this');
    win.event = undefined;
  });
  assert.equal(isProbing(), false);
  await win.navigator.clipboard.writeText('outside checks');
  assert.deepEqual(copied, ['the person copied this', 'outside checks']);
});
