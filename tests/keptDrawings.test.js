import test from 'node:test';
import assert from 'node:assert/strict';
import { createDrawings } from '../src/preview/keptDrawings.ts';

function page() {
  const asked = [];
  const lost = [];
  class HTMLCanvasElement {
    getContext(kind, options) {
      asked.push([kind, options]);
      return { getExtension: (name) => (name === 'WEBGL_lose_context' ? { loseContext: () => lost.push(this) } : null) };
    }
  }
  return { asked, lost, HTMLCanvasElement, draw: (kind = 'webgl', options) => new HTMLCanvasElement().getContext(kind, options) };
}

const kept = (drawings) => {
  const p = page();
  drawings.keep(p);
  return p;
};

test('a WebGL drawing in a thumbnail is kept, with the options the design asked for', () => {
  const p = kept(createDrawings());
  p.draw('webgl', { alpha: false, preserveDrawingBuffer: false });
  assert.deepEqual(p.asked, [['webgl', { alpha: false, preserveDrawingBuffer: true }]]);
});

test('a 2D canvas is asked for as the design wrote it, and takes no room', () => {
  const drawings = createDrawings(1);
  const [a, b] = [kept(drawings), kept(drawings)];
  const options = { alpha: false };
  a.draw('2d', options);
  assert.equal(a.asked[0][1], options);
  assert.ok(b.draw());
});

test('a thumbnail over the limit is refused, and starts when another lets go', () => {
  const drawings = createDrawings(2);
  const [a, b] = [kept(drawings), kept(drawings)];
  a.draw();
  a.draw();
  assert.equal(b.draw(), null);
  assert.ok(drawings.refused(b));
  let started = 0;
  drawings.rest(b);
  drawings.whenRoom(b, () => Boolean((started += 1)));
  assert.equal(started, 0);
  drawings.letGo(a);
  assert.equal(started, 1);
  assert.equal(a.lost.length, 2);
  assert.ok(b.draw());
  assert.ok(!drawings.refused(b));
});

test('a design that alone needs more than the limit still gets them', () => {
  const drawings = createDrawings(2);
  const a = kept(drawings);
  assert.ok([a.draw(), a.draw(), a.draw()].every(Boolean));
});

test('a waiting thumbnail that is gone passes its turn on', () => {
  const drawings = createDrawings(1);
  const a = kept(drawings);
  a.draw();
  const here = {};
  const turns = [];
  drawings.whenRoom({}, () => (turns.push('gone'), false));
  drawings.whenRoom(here, () => (turns.push('here'), true));
  drawings.whenRoom({}, () => (turns.push('later'), true));
  drawings.letGo(a);
  assert.deepEqual(turns, ['gone', 'here']);
  drawings.letGo(here);
  assert.deepEqual(turns, ['gone', 'here', 'later']);
});

test('a thumbnail with two canvases waits for room for both, and keeps its place until it has drawn them', () => {
  const drawings = createDrawings(3);
  const [a, b, c, late] = [kept(drawings), kept(drawings), kept(drawings), kept(drawings)];
  a.draw();
  b.draw();
  b.draw();
  assert.deepEqual([c.draw(), c.draw()], [null, null]);
  let started = 0;
  drawings.rest(c);
  drawings.whenRoom(c, () => Boolean((started += 1)));
  drawings.letGo(a);
  assert.equal(started, 0);
  drawings.letGo(b);
  assert.equal(started, 1);
  assert.ok(late.draw());
  assert.equal(late.draw(), null);
  assert.ok(c.draw() && c.draw());
  assert.ok(!drawings.refused(c));
});

test('a thumbnail drawn again asks for what it draws now, not for all it ever drew', () => {
  const drawings = createDrawings(3);
  const [a, b] = [kept(drawings), kept(drawings)];
  for (let i = 0; i < 4; i += 1) {
    a.draw();
    drawings.letGo(a);
  }
  b.draw();
  let started = 0;
  drawings.whenRoom(a, () => Boolean((started += 1)));
  assert.equal(started, 1);
});

test('thumbnails that change while they wait take no room, so they cannot hold each other up', () => {
  const drawings = createDrawings(2);
  const pages = [kept(drawings), kept(drawings), kept(drawings)];
  for (const p of pages) drawings.rest(p);
  for (const p of pages) assert.equal(p.draw(), null);
  const started = [];
  for (const p of pages) drawings.whenRoom(p, () => Boolean(started.push(p)));
  assert.equal(started.length, 2);
  assert.ok(started[0].draw());
  drawings.letGo(started[0]);
  assert.equal(started.length, 3);
});

test('one canvas asked twice counts once, and one that fits goes past one that does not', () => {
  const drawings = createDrawings(3);
  const [a, big, small] = [kept(drawings), kept(drawings), kept(drawings)];
  a.draw();
  a.draw();
  for (const p of [big, small]) drawings.rest(p);
  big.draw();
  big.draw();
  const one = new small.HTMLCanvasElement();
  one.getContext('webgl2');
  one.getContext('webgl');
  const started = [];
  drawings.whenRoom(big, () => Boolean(started.push('big')));
  drawings.whenRoom(small, () => Boolean(started.push('small')));
  assert.deepEqual(started, ['small']);
  drawings.letGo(a);
  assert.deepEqual(started, ['small', 'big']);
});

test('places nobody uses are given back, and a page that is gone leaves the queue', () => {
  const drawings = createDrawings(2);
  const [a, gone, later] = [kept(drawings), kept(drawings), kept(drawings)];
  drawings.rest(a);
  a.draw();
  a.draw();
  drawings.whenRoom(a, () => true);
  a.draw();
  const started = [];
  drawings.whenRoom(gone, () => Boolean(started.push('gone')));
  drawings.letGo(gone);
  drawings.whenRoom(later, () => Boolean(started.push('later')));
  assert.deepEqual(started, []);
  drawings.settled(a);
  assert.deepEqual(started, ['later']);
});

test('a page mounted twice is set up once', () => {
  const drawings = createDrawings();
  const p = kept(drawings);
  const once = p.HTMLCanvasElement.prototype.getContext;
  drawings.keep(p);
  assert.equal(p.HTMLCanvasElement.prototype.getContext, once);
});
