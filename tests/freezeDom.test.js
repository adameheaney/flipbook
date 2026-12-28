import assert from 'node:assert/strict';
import test from 'node:test';
import { drawnBeside, freezeCopy, sameShape, shapeOf, whenShown } from '../src/preview/freezeDom.ts';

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

const plain = (name, children = [], keys = {}) => {
  const node = { tagName: 'DIV', name, children, scrollTop: 0, scrollLeft: 0, ...keys };
  node.querySelectorAll = () => children.flatMap((child) => [child, ...child.querySelectorAll()]);
  node.matches = () => false;
  node.hasAttribute = () => false;
  node.cloneNode = () => plain(`copy of ${name}`, children.map((child) => child.cloneNode()));
  node.replaceChildren = (...next) => void (node.children = next);
  node.append = (...next) => next.forEach((child) => ((child.remove = () => void node.children.splice(node.children.indexOf(child), 1)), node.children.push(child)));
  return node;
};

test('what React drew beside the design is found, also in a container a library made', () => {
  const root = plain('root', [], { __reactContainer$1: 1 });
  const body = plain('body', [
    root,
    plain('portal', [], { __reactFiber$1: 1 }),
    plain('own container', [], { _reactListening1: true }),
    plain('container in a container', [plain('inner', [], { _reactListening1: true })]),
    plain('another root', [], { _reactListening1: true, __reactContainer$2: 1 }),
    plain('not React'),
  ]);
  assert.deepEqual(drawnBeside(body, root).map((node) => node.name), ['portal', 'own container', 'container in a container']);
});

test('a frozen picture puts copies of what was beside it on the page, takes them away again, and is not kept', () => {
  const root = plain('root', [plain('trigger')]);
  const layer = plain('popover');
  const body = plain('body', [root]);
  root.ownerDocument = { body };
  const frozen = freezeCopy(root, [layer]);
  frozen.place();
  assert.deepEqual(root.children.map((node) => node.name), ['copy of trigger']);
  assert.deepEqual(body.children.map((node) => node.name), ['root', 'copy of popover']);
  assert.equal(frozen.snapshot(), null);
  frozen.lift();
  assert.deepEqual(body.children.map((node) => node.name), ['root']);
});

test('a picture nobody sees yet is told apart by how late its next frame comes', () => {
  let time = 1000;
  const frames = [];
  const told = [];
  const ask = whenShown({ requestAnimationFrame: (run) => frames.push(run) }, (late) => told.push(late), () => time);
  ask();
  time += 16;
  frames.shift()();
  ask();
  time += 4000;
  ask();
  assert.equal(frames.length, 1, 'asking again while it waits keeps the first time');
  time += 10;
  frames.shift()();
  assert.deepEqual(told, [false, true]);
});
