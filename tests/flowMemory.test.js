import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createFlowMemory, FlowContext, hasRoom, readKept } from '../src/flowMemory.ts';
import { useFlow, useGo } from '../src/designFlow.ts';
import { LINK_MOST, readLink } from '../src/designs/wire.ts';
import { frameLocation } from '../src/preview/framePage.ts';
import { keepInside } from '../src/preview/keepInside.ts';

const Hello = () => {
  const [name] = useFlow('name', 'you');
  const [count] = useFlow('count', 1);
  useGo()('/next');
  return createElement('p', null, `${name} ${count}`);
};
const drawn = (memory) => renderToStaticMarkup(createElement(FlowContext.Provider, { value: memory }, createElement(Hello)));

test('a page reads what the flow remembers, and starts by itself outside one', () => {
  const went = [];
  assert.equal(drawn(null), '<p>you 1</p>');
  assert.equal(drawn(createFlowMemory({ name: 'Maya', count: 3 }, { go: (to) => went.push(to) })), '<p>Maya 3</p>');
  assert.equal(drawn(createFlowMemory({ name: 4, count: 'x' })), '<p>you 1</p>');
  assert.deepEqual(went, ['/next']);
});

test('what a page keeps is told once, and filling it is not', () => {
  const told = [];
  let heard = 0;
  const memory = createFlowMemory({ name: 'Maya' }, { kept: (...one) => told.push(one) });
  memory.subscribe(() => (heard += 1));
  memory.keep('name', 'Maya');
  memory.keep('name', 'Jo');
  memory.keep('list', ['a']);
  assert.deepEqual(told, [['name', 'Jo']]);
  assert.equal(memory.sign(), '[["list",["a"]],["name","Jo"]]');
  memory.fill({});
  assert.equal(memory.read('name'), undefined);
  assert.equal(memory.sign(), '[]');
  assert.equal(heard, 3);
  assert.equal(told.length, 1);
});

test('what crosses from a design is a plain value under a plain name', () => {
  assert.deepEqual(readKept('flow:name', 'Jo'), ['name', 'Jo']);
  assert.deepEqual(readKept('flow:agreed', false), ['agreed', false]);
  for (const [name, value] of [['name', 'Jo'], ['flow:', 'x'], ['flow:a b', 'x'], ['flow:name', {}], ['flow:name', null], ['flow:name', NaN], ['flow:name', 'x'.repeat(501)], [4, 'x']]) assert.equal(readKept(name, value), null);
  assert.equal(readLink('/a'.repeat(900)).length, LINK_MOST);
  assert.equal(readLink({ toString: () => '/a' }), '');
});

test('a design that changes its address leads there only in a walkthrough', () => {
  const win = { location: { href: 'http://localhost/preview', hash: '' } };
  const went = [];
  frameLocation(win).href = '/a';
  win.__flipbookLead = (to) => went.push(to);
  const location = frameLocation(win);
  location.href = '/b';
  location.assign('/c');
  location.href = '#there';
  assert.deepEqual(went, ['/b', '/c']);
  assert.equal(win.location.hash, '#there');
});

test('a click leads on unless the design stops it', async () => {
  const listeners = {};
  const went = [];
  keepInside({ addEventListener: (type, fn) => (listeners[type] = fn) }, (to) => went.push(to));
  const click = (href, handler = () => {}) => {
    const event = { type: 'click', stopped: false, target: { closest: () => ({ getAttribute: () => href }) }, preventDefault() { this.stopped = true; } };
    listeners.click(event);
    handler(event);
    assert.ok(event.stopped);
  };
  click('/a');
  click('/b', (e) => e.preventDefault());
  await new Promise((done) => setTimeout(done, 5));
  assert.deepEqual(went, ['/a']);
});

test('a design keeps at most 40 values', () => {
  const full = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`k${i}`, i]));
  assert.deepEqual([hasRoom({}, 'a'), hasRoom(full, 'k3'), hasRoom(full, 'more')], [true, true, false]);
});
