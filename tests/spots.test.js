import test from 'node:test';
import assert from 'node:assert/strict';
import { boxIn, classesOf, findSpot, inShell, isWrapper, pathOf, spokenSpot, stepFrom, textOf } from '../src/preview/spots.ts';

function h(tag, cls, ...kids) {
  const el = { tagName: tag.toUpperCase(), id: '', cls, parentElement: null, children: kids.filter((k) => typeof k !== 'string'), getAttribute: (name) => (name === 'class' ? el.cls : null) };
  Object.defineProperty(el, 'textContent', { get: () => kids.map((k) => (typeof k === 'string' ? k : k.textContent)).join('') });
  for (const kid of el.children) kid.parentElement = el;
  return el;
}
const page = (...kids) => {
  const root = h('div', null, h('div', 'pv-single', h('div', 'pv-stage pseudo-hover', ...kids)));
  root.id = 'root';
  return h('body', null, root);
};
const spotOf = (el, body) => ({ path: pathOf(el, body), tag: el.tagName.toLowerCase(), text: textOf(el), classes: classesOf(el) });
const IN = 'div > div > div';

test('a path counts an element among its siblings of the same tag, and leads back to it', () => {
  const [a, b, title] = [h('button', 'btn', 'Save'), h('button', 'btn', 'Cancel'), h('h1', null, 'Hi')];
  const body = page(h('main', null, title, a, b));
  assert.equal(pathOf(title, body), `${IN} > main > h1`);
  assert.equal(pathOf(b, body), `${IN} > main > button:nth-of-type(2)`);
  for (const el of [a, b, title]) assert.deepEqual(findSpot(spotOf(el, body), body), { el, sure: true });
});

test('a path too deep to send stops at a whole step', () => {
  let el = h('section', 'deep', 'x');
  const last = el;
  for (let i = 0; i < 90; i += 1) el = h('section', null, el);
  const path = pathOf(last, page(el));
  assert.ok(path.length <= 600 && path.endsWith(' > section'));
});

test('an element is still found after its words or its classes changed', () => {
  const spot = spotOf(...(() => {
    const el = h('button', 'btn', 'Save');
    return [el, page(el)];
  })());
  const words = h('button', 'btn', 'Save changes');
  assert.deepEqual(findSpot(spot, page(words)), { el: words, sure: true });
  const classes = h('button', 'btn big', 'Save');
  assert.deepEqual(findSpot(spot, page(classes)), { el: classes, sure: true });
  const both = h('button', 'btn big', 'Keep');
  assert.deepEqual(findSpot(spot, page(both)), { el: both, sure: false });
});

test('an element that moved is found by what it is, the nearest one first', () => {
  const spot = { path: `${IN} > main > ul:nth-of-type(2) > li`, tag: 'li', text: 'Tea', classes: 'row' };
  const [far, near] = [h('li', 'row', 'Tea'), h('li', 'row', 'Tea')];
  const body = page(h('main', null, h('ul', null, far), h('ul', null, h('p', null, 'New'), h('li', 'head', 'Drinks'), near)));
  assert.deepEqual(findSpot(spot, body), { el: near, sure: true });
  const alike = h('li', 'row', 'Coffee');
  assert.deepEqual(findSpot(spot, page(h('main', null, h('ol', null, alike)))), { el: alike, sure: false });
  const said = h('li', 'item', 'Tea');
  assert.deepEqual(findSpot(spot, page(h('main', null, h('ol', null, h('li', 'item', 'Milk'), said)))), { el: said, sure: false });
});

test('an element that is gone leaves the closest thing around it, never the page or a frame of Flipbook', () => {
  const spot = { path: `${IN} > main > ul > li`, tag: 'li', text: 'Tea', classes: 'row' };
  const main = h('main', null, h('p', null, 'Nothing here'));
  assert.deepEqual(findSpot(spot, page(main)), { el: main, sure: false });
  assert.equal(findSpot(spot, page(h('p', null, 'Other'))), null);
  assert.equal(findSpot(spot, h('body', null)), null);
});

test('an element with no words and no classes is not taken for another like it', () => {
  const spot = { path: `${IN} > main > div`, tag: 'div', text: '', classes: '' };
  const main = h('main', null, h('p', null, h('div', null)));
  assert.equal(findSpot(spot, page(main)).el, main);
});

test('a path that is not one finds nothing and throws nothing', () => {
  const body = page(h('p', null, 'Hi'));
  for (const path of ['', ' > ', '*', 'div:nth-of-type(0)', 'div:nth-of-type(99999999999999)', '__proto__ > constructor', 'div[onclick]', '('.repeat(600)]) assert.equal(findSpot({ path, tag: 'a', text: '', classes: '' }, body), null);
});

test("Flipbook's own wrappers are told from a design's elements", () => {
  for (const cls of ['pv-stage', 'pv-stage pseudo-hover', 'pv-cell', 'pv-group-label', 'pv-shell-slot', 'pv-failed-head']) assert.equal(isWrapper(h('div', cls)), true, cls);
  for (const cls of [null, '', 'card', 'my-pv-stage', 'pv-4', 'pv-stagecoach']) assert.equal(isWrapper(h('div', cls)), false, String(cls));
});

test('the parts of an app shell are told from the scene inside it', () => {
  const [Scene, Shell, Boundary, stage] = [() => {}, () => {}, () => {}, {}];
  const at = (type, up, more) => ({ type, elementType: type, return: up, stateNode: null, ...more });
  const top = at('div', null, { stateNode: stage });
  const shell = at(Shell, at(Boundary, top), { memoizedProps: { children: { type: Scene } } });
  const nav = at('nav', shell);
  assert.equal(inShell(at('a', nav), stage), true);
  assert.equal(inShell(at('p', at(Scene, at('main', shell))), stage), false);
  assert.equal(inShell(at('p', at('resolved', shell, { elementType: Scene })), stage), false);
  assert.equal(inShell(nav, {}), false);
  assert.equal(inShell(null, stage), false);
  assert.equal(inShell(at('p', at(Boundary, top)), stage), false);
});

test('an outline stays inside what can be seen', () => {
  assert.deepEqual(boxIn({ left: -20, top: 10, right: 900, bottom: 40 }, { w: 300, h: 200 }), { left: 0, top: 10, right: 300, bottom: 40 });
});

test('arrow keys step through a design in reading order, into an element and back out of it', () => {
  const [save, cancel, title] = [h('button', null, 'Save'), h('button', null, 'Cancel'), h('h1', null, 'Hi')];
  const row = h('div', 'row', save, cancel);
  const main = h('main', null, title, row);
  page(main);
  const list = [main, title, row, save, cancel];
  const step = (at, key) => stepFrom(list, at, key);
  assert.equal(step(null, 'ArrowRight'), main, 'the first press lands on the first element');
  assert.equal(step(h('p', null, 'gone'), 'ArrowLeft'), main, 'an element that is gone starts again');
  assert.equal(step(title, 'ArrowRight'), row);
  assert.equal(step(title, 'ArrowLeft'), main);
  assert.equal(step(row, 'ArrowDown'), save);
  assert.equal(step(title, 'ArrowDown'), title, 'nothing is inside it');
  assert.equal(step(cancel, 'ArrowUp'), row);
  assert.equal(step(row, 'ArrowUp'), main);
  assert.equal(step(main, 'ArrowUp'), main);
  assert.equal(step(main, 'ArrowLeft'), main);
  assert.equal(step(cancel, 'ArrowRight'), cancel);
  assert.equal(stepFrom([], null, 'ArrowRight'), null);
});

test('an element is read out by its tag and its own name', () => {
  assert.equal(spokenSpot(h('button', null, 'Save  it'), ''), 'button, Save it');
  assert.equal(spokenSpot(h('button', null, 'x'), 'Close'), 'button, Close');
  assert.equal(spokenSpot(h('hr', null), ''), 'hr');
});
