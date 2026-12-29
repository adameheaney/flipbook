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
  drawings.letGo(b);
  drawings.whenRoom(() => Boolean((started += 1)));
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
  const turns = [];
  drawings.whenRoom(() => (turns.push('gone'), false));
  drawings.whenRoom(() => (turns.push('here'), true));
  drawings.whenRoom(() => (turns.push('later'), true));
  drawings.letGo(a);
  assert.deepEqual(turns, ['gone', 'here']);
  drawings.letGo(a);
  assert.deepEqual(turns, ['gone', 'here', 'later']);
});

test('a page mounted twice is set up once', () => {
  const drawings = createDrawings();
  const p = kept(drawings);
  const once = p.HTMLCanvasElement.prototype.getContext;
  drawings.keep(p);
  assert.equal(p.HTMLCanvasElement.prototype.getContext, once);
});
