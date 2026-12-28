import test from 'node:test';
import assert from 'node:assert/strict';
import { fillsSide, framedLayers, kindOfLayer, layersIn, seeThrough } from '../src/preview/openLayers.ts';
import { frameOn, frameThumb, startFraming, THUMB_SCREEN, viewOf } from '../src/preview/frameFit.ts';
import { createSteady } from '../src/preview/thumbFit.ts';

const rect = (left, top, right, bottom) => ({ left, top, right, bottom });
const LAPTOP = THUMB_SCREEN;
const TILE = { w: 170, h: 88 };
const traits = (more) => ({ role: 'dialog', backed: false, placed: false, ...more });
const layer = (kind, box, more) => ({ kind, box, backed: kind !== 'anchored', shown: true, pins: [], ...more });

const middle = rect(530, 383, 910, 517);
const drawer = rect(920, 0, 1440, 900);

test('what is open is told by what it is: a dialog has a backdrop, a sheet fills a side, the rest hangs from a trigger', () => {
  assert.equal(kindOfLayer(middle, LAPTOP, traits({ backed: true })), 'dialog');
  assert.equal(kindOfLayer(drawer, LAPTOP, traits({ backed: true })), 'sheet');
  assert.equal(kindOfLayer(drawer, LAPTOP, traits({ placed: true })), 'sheet', 'a drawer without a backdrop');
  assert.equal(kindOfLayer(middle, LAPTOP, traits()), 'anchored', 'a popover has the role of a dialog too');
  for (const role of ['menu', 'listbox', 'tooltip']) assert.equal(kindOfLayer(drawer, LAPTOP, traits({ role, backed: true, placed: true })), 'anchored', role);
});

test('a popover stays a popover whatever the width of the picture it is first drawn in', () => {
  for (const width of [146, 170, 256, 400]) assert.equal(kindOfLayer(rect(12, 34, 12 + width, 199), TILE, traits()), 'anchored', `${width}px`);
});

test('a sheet is against a side and as long as it, also with a small gap around it', () => {
  assert.equal(fillsSide(rect(0, 0, 360, 900), LAPTOP), true, 'left');
  assert.equal(fillsSide(rect(0, 500, 1440, 900), LAPTOP), true, 'bottom');
  assert.equal(fillsSide(rect(904, 16, 1424, 884), LAPTOP), true, 'inset');
  assert.equal(fillsSide(rect(400, 10, 1040, 890), LAPTOP), false, 'a tall dialog in the middle');
  assert.equal(fillsSide(rect(1100, 600, 1420, 880), LAPTOP), false, 'a card in a corner');
});

test('a dialog is framed alone, a sheet with its screen, and a popover with its trigger', () => {
  const screen = rect(0, 0, LAPTOP.w, LAPTOP.h);
  assert.deepEqual(framedLayers([layer('dialog', middle)], LAPTOP), [middle]);
  assert.deepEqual(framedLayers([layer('sheet', drawer), layer('dialog', middle)], LAPTOP), [screen]);
  assert.equal(framedLayers([layer('anchored', middle)], LAPTOP), null);
  const list = rect(600, 500, 800, 700);
  assert.deepEqual(framedLayers([layer('dialog', middle), layer('anchored', list)], LAPTOP), [middle, list], 'a list opened in a dialog');
  assert.equal(framedLayers([layer('dialog', middle, { shown: false })], LAPTOP), null, 'a closed one that is still in the page');
});

test('the picture of an open popover is drawn on a laptop\'s screen and cropped to it and its trigger', () => {
  const both = rect(592, 322, 848, 527);
  let f = frameThumb(startFraming(TILE), { draw: 1, view: TILE, down: 0, flow: null, all: rect(0, 0, 146, 85), whole: true, used: false });
  assert.deepEqual(viewOf(f), LAPTOP);
  const seen = { draw: 1, view: LAPTOP, down: 0, flow: both, all: both, whole: true, used: false };
  f = frameThumb(f, seen);
  assert.deepEqual(f.crop, both);
  assert.equal(frameThumb(f, seen), f, 'and measuring it again changes nothing');
});

test('the tile of a state shows a dialog alone and the large preview shows its whole screen', () => {
  const view = { w: 1082, h: 676 };
  const box = rect(351, 271, 731, 405);
  const seen = { draw: 1, view, down: 0, flow: rect(496, 107, 586, 135), all: box, whole: true, used: false };
  assert.deepEqual(frameOn(startFraming(view), seen).crop, rect(0, 0, view.w, view.h));
  const tile = frameOn(startFraming(view), seen, { tight: true }).crop;
  assert.ok(tile.top > 200 && tile.bottom < 480);
});

test('a picture whose place never settles is held after a few moves, until it is drawn again or its room changes', () => {
  const steady = createSteady(4);
  let drawn = 0;
  for (let i = 0; i < 100; i++) {
    if (steady.holds('170x88')) continue;
    drawn += 1;
    steady.placed('170x88', i % 2 ? 'a' : 'b');
  }
  assert.equal(drawn, 5);
  assert.equal(steady.holds('200x88'), false);
  steady.restart();
  assert.equal(steady.holds('170x88'), false);
});

test('a picture that keeps its place is never held', () => {
  const steady = createSteady(2);
  for (let i = 0; i < 50; i++) steady.placed('170x88', 'a');
  assert.equal(steady.holds('170x88'), false);
});

const el = (position, box, { role, children = [], painted = false, modal = false, color = 'rgb(255, 255, 255)', opacity = '1', visibility = 'visible', transform = 'none', open = false } = {}) => {
  const node = {
    position,
    children,
    painted,
    style: { position, display: 'block', visibility, opacity, transform, backgroundColor: color },
    closest: () => (open ? node : null),
    getAttribute: (name) => (name === 'role' ? role || null : null),
    getAnimations: () => [],
    getClientRects: () => [box],
    getBoundingClientRect: () => box,
    matches: (selector) => (selector === 'dialog:modal' ? modal : selector === ':popover-open' ? false : Boolean(role)),
    contains: (other) => other === node || children.some((child) => child.contains(other)),
    querySelectorAll: () => children.flatMap((child) => [...(child.matches('') ? [child] : []), ...child.querySelectorAll()]),
  };
  for (const child of children) child.parentElement = node;
  return node;
};
const kindsIn = (view, inPlace, portals) => {
  const win = { innerWidth: view.w, innerHeight: view.h, getComputedStyle: (node) => node.style };
  return layersIn(el('static', rect(0, 0, 0, 0), { children: inPlace }), portals, win, (node) => node.painted).map((one) => [one.kind, one.backed]);
};
const all = (view) => rect(0, 0, view.w, view.h);

test('a dialog is found with its backdrop beside it or around it, attached to the body or drawn in place', () => {
  const beside = () => [el('fixed', all(LAPTOP), { painted: true }), el('fixed', middle, { role: 'dialog', painted: true })];
  const around = () => [el('fixed', all(LAPTOP), { painted: true, children: [el('static', middle, { role: 'dialog', painted: true })] })];
  for (const nodes of [beside, around]) {
    assert.deepEqual(kindsIn(LAPTOP, [], nodes()), [['dialog', true]]);
    assert.deepEqual(kindsIn(LAPTOP, nodes(), []), [['dialog', true]]);
  }
  assert.deepEqual(kindsIn(LAPTOP, [el('fixed', middle, { role: 'dialog', modal: true })], []), [['dialog', true]], 'a native modal one');
  assert.deepEqual(kindsIn(LAPTOP, [], [el('fixed', all(LAPTOP), { painted: true }), el('fixed', drawer, { role: 'dialog' })]), [['sheet', true]]);
});

test('a popover larger than its tile is not its own backdrop', () => {
  const popover = el('fixed', rect(0, 0, 220, 90), { role: 'dialog', painted: true });
  assert.equal(kindsIn(TILE, [popover], [])[0][1], false);
});

test('a layer that is absolute in the design is part of its drawing, and one attached to the body is not', () => {
  const menu = () => el('absolute', middle, { role: 'menu', painted: true });
  assert.deepEqual(kindsIn(LAPTOP, [menu()], []), []);
  assert.deepEqual(kindsIn(LAPTOP, [], [menu()]), [['anchored', false]]);
});

const SCRIM = { painted: true, color: 'rgba(0, 0, 0, 0.5)' };
const panel = () => el('static', middle, { painted: true });
const boxesIn = (view, portals) => {
  const win = { innerWidth: view.w, innerHeight: view.h, getComputedStyle: (node) => node.style };
  return layersIn(el('static', rect(0, 0, 0, 0)), portals, win, (node) => node.painted).map((one) => [one.kind, one.box]);
};

test('a dialog whose role is on the overlay is the panel inside it', () => {
  const overlay = el('fixed', all(LAPTOP), { role: 'dialog', ...SCRIM, children: [panel()] });
  assert.deepEqual(boxesIn(LAPTOP, [overlay]), [['dialog', middle]], 'the overlay is the backdrop too');
  const clear = el('fixed', all(LAPTOP), { role: 'dialog', children: [panel()] });
  assert.deepEqual(boxesIn(LAPTOP, [el('fixed', all(LAPTOP), { painted: true, color: 'rgb(0, 0, 0)', opacity: '0.5' }), clear]), [['dialog', middle]], 'a backdrop beside it');
  const nothing = el('relative', rect(0, 900, 1440, 900), { role: 'dialog', children: [el('fixed', all(LAPTOP), SCRIM), el('fixed', all(LAPTOP), { children: [panel()] })] });
  assert.deepEqual(boxesIn(LAPTOP, [nothing]), [['dialog', middle]], 'a wrapper with no size around both');
  const side = el('relative', rect(0, 900, 1440, 900), { role: 'dialog', children: [el('fixed', all(LAPTOP), SCRIM), el('fixed', drawer, { painted: true })] });
  assert.deepEqual(boxesIn(LAPTOP, [side]), [['sheet', drawer]]);
});

test('a dialog that fills the screen itself is shown with its whole screen', () => {
  const full = el('fixed', all(LAPTOP), { role: 'dialog', painted: true, children: [panel()] });
  assert.deepEqual(boxesIn(LAPTOP, [full]), [['sheet', all(LAPTOP)]]);
});

test('a sheet without a backdrop is one whether its wrapper or itself is placed, and a wide popover is not', () => {
  const inside = (transform) => el('fixed', drawer, { transform, children: [el('static', drawer, { role: 'dialog', painted: true })] });
  assert.equal(kindsIn(LAPTOP, [], [inside('none')])[0][0], 'sheet');
  assert.equal(kindsIn(LAPTOP, [], [inside('matrix(1, 0, 0, 1, 920, 0)')])[0][0], 'anchored');
});

test('a backdrop nobody can see is not one, and a closed layer kept in the page is not open', () => {
  const popover = () => el('fixed', middle, { role: 'dialog', painted: true });
  assert.deepEqual(kindsIn(LAPTOP, [], [el('fixed', all(LAPTOP), { ...SCRIM, opacity: '0' }), popover()]), [['anchored', false]]);
  assert.deepEqual(kindsIn(LAPTOP, [], [el('fixed', drawer, { role: 'dialog', visibility: 'hidden' })]), []);
  assert.deepEqual(kindsIn(LAPTOP, [], [el('fixed', middle, { role: 'dialog', visibility: 'hidden', open: true })]), [['anchored', false]], 'an open one hidden until it is placed');
});

test('a see-through color is told from a solid one', () => {
  for (const color of ['rgba(0, 0, 0, 0.5)', 'rgb(0 0 0 / 0.4)', 'oklab(0.2 0 0 / 0.6)', 'transparent']) assert.equal(seeThrough(color), true, color);
  for (const color of ['rgb(1, 2, 0)', 'rgba(0, 0, 0, 1)', 'oklch(0.2 0 0)']) assert.equal(seeThrough(color), false, color);
  assert.equal(seeThrough('rgb(0, 0, 0)', '0.5'), true);
});
