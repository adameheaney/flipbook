import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { moveTo, typedTo } from '../src/flipbook/ui/keys.ts';
import { QUICK, SLOW, createToasts } from '../src/flipbook/ui/toasts.ts';
import { topDialog } from '../src/flipbook/ui/topDialog.ts';
import { FROM, TO, appTokens } from '../scripts/app-tokens.mjs';

const items = [{ label: 'Phone' }, { label: 'Pad', disabled: true }, { label: 'Tablet' }, { label: 'Tall' }];

test('arrow keys skip what is disabled and wrap at both ends', () => {
  assert.equal(moveTo('ArrowDown', 0, items), 2);
  assert.equal(moveTo('ArrowRight', 3, items), 0);
  assert.equal(moveTo('ArrowUp', 0, items), 3);
  assert.equal(moveTo('ArrowUp', -1, items), 3);
  assert.equal(moveTo('Home', 3, items), 0);
  assert.equal(moveTo('End', 0, items), 3);
  assert.equal(moveTo('Enter', 0, items), -1);
  assert.equal(moveTo('ArrowDown', 0, [{ disabled: true }]), -1);
});

test('a letter goes to the next item that starts with it', () => {
  assert.equal(typedTo('t', 0, items), 2);
  assert.equal(typedTo('t', 2, items), 3);
  assert.equal(typedTo('T', 3, items), 2);
  assert.equal(typedTo('p', 0, items), 0);
  assert.equal(typedTo('z', 0, items), -1);
  assert.equal(typedTo('Enter', 0, items), -1);
  assert.equal(typedTo(' ', 0, items), -1);
  assert.equal(typedTo('a', -1, []), -1);
});

function fakeClock() {
  let now = 0;
  let next = 1;
  const due = new Map();
  return {
    set: (fn, ms) => (due.set(next, { fn, at: now + ms }), next++),
    clear: (id) => due.delete(id),
    now: () => now,
    pass(ms) {
      now += ms;
      for (const [id, x] of [...due]) if (x.at <= now && due.delete(id)) x.fn();
    },
  };
}

test('a plain message leaves soon, one with something to press stays longer', () => {
  const clock = fakeClock();
  const t = createToasts(clock);
  t.show({ text: 'Copied' });
  clock.pass(QUICK);
  assert.equal(t.get(), null);
  t.show({ text: 'Dismissed', action: { label: 'Undo', run() {} } });
  clock.pass(QUICK);
  assert.equal(t.get().text, 'Dismissed');
  clock.pass(SLOW - QUICK);
  assert.equal(t.get(), null);
});

test('a message that stays is there until it is closed', () => {
  const clock = fakeClock();
  const toasts = createToasts(clock);
  toasts.show({ text: 'Downloading', stays: true });
  clock.pass(SLOW * 10);
  toasts.hold('pointer');
  toasts.release('pointer');
  clock.pass(SLOW * 10);
  assert.equal(toasts.get()?.text, 'Downloading');
  toasts.close();
  assert.equal(toasts.get(), null);
});

test('a new message takes the place of the last one and gets its own full time', () => {
  const clock = fakeClock();
  const t = createToasts(clock);
  t.show({ text: 'One' });
  clock.pass(QUICK - 1);
  t.show({ text: 'Two' });
  clock.pass(QUICK - 1);
  assert.equal(t.get().text, 'Two');
  clock.pass(1);
  assert.equal(t.get(), null);
});

test('a message waits while it is pointed at or focused, and only leaves once both are over', () => {
  const clock = fakeClock();
  const t = createToasts(clock);
  t.show({ text: 'One' });
  t.hold('pointer');
  t.hold('focus');
  clock.pass(60000);
  t.release('pointer');
  clock.pass(60000);
  assert.equal(t.get().text, 'One');
  t.release('focus');
  clock.pass(QUICK);
  assert.equal(t.get(), null);
});

test('a message that takes the place of a held one still leaves on its own', () => {
  const clock = fakeClock();
  const t = createToasts(clock);
  let told = 0;
  const off = t.subscribe(() => told++);
  t.show({ text: 'One' });
  t.hold('focus');
  t.show({ text: 'Two' });
  t.release('focus');
  clock.pass(QUICK);
  assert.equal(t.get(), null);
  assert.equal(told, 3);
  off();
  t.show({ text: 'Three' });
  assert.equal(told, 3);
});

test('messages go to the dialog on top, and back once it closes', () => {
  assert.equal(topDialog.get(), null);
  topDialog.add('one');
  topDialog.add('two');
  assert.equal(topDialog.get(), 'two');
  topDialog.remove('one');
  assert.equal(topDialog.get(), 'two');
  topDialog.remove('two');
  topDialog.remove('two');
  assert.equal(topDialog.get(), null);
});

test('the app draws with the tokens of its own design system', () => {
  assert.equal(fs.readFileSync(TO, 'utf8').replace(/\r\n/g, '\n'), appTokens(fs.readFileSync(FROM, 'utf8')), 'run npm run tokens');
});

test('the components use only tokens that exist', () => {
  const css = ['../src/flipbook/ui/ui.css', '../src/flipbook/base.css', '../src/flipbook/parts.css', '../src/flipbook/shell/shell.css', '../src/flipbook/flip/flip.css', '../src/flipbook/item/item.css', '../src/flipbook/tokens/tokens.css', '../src/flipbook/activity/activity.css', '../src/flipbook/direction/direction.css', '../src/flipbook/agents/agents.css', '../src/flipbook/setup/setup.css', '../src/flipbook/settings/settings.css', '../src/flipbook/help/help.css', '../src/flipbook/search/search.css'].map((f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8')).join('\n');
  const known = new Set([...fs.readFileSync(TO, 'utf8').matchAll(/^\s*(--[\w-]+):/gm)].map((m) => m[1]));
  assert.deepEqual([...new Set([...css.matchAll(/var\((--[\w-]+)/g)].map((m) => m[1]))].filter((n) => !/^--(?:fb|fl)-/.test(n) && !known.has(n)), []);
});
