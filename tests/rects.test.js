import './setup.js';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { allInPlace, beyond, centerShift, clipRect, expand, fitScale, frameEdge, FRAME_EDGE_MAX, NO_CLIP, NO_PADS, outset, unionRects, viewReach, viewSpans } from '../src/preview/rects.ts';
import { DESIGN_FORMAT } from '../server/rounds/context.js';

const systemPrompt = () => DESIGN_FORMAT;

const rect = (left, top, right, bottom) => ({ left, top, right, bottom });
const pads = (top, right, bottom, left) => ({ top, right, bottom, left });

describe('what a mockup reaches: union, clip, beyond', () => {
  it('the union is the smallest rectangle around all of them, and empty ones do not count', () => {
    assert.deepEqual(unionRects([rect(10, 10, 50, 30), rect(40, 0, 90, 20), null, rect(5, 5, 5, 400)]), rect(10, 0, 90, 30));
    assert.equal(unionRects([]), null);
    assert.equal(unionRects([rect(0, 0, 0, 0), undefined]), null);
  });

  it('a panel is cut to what a scrolling ancestor shows of it, and a list of a hundred options does not reach a mile', () => {
    const list = rect(0, 40, 200, 240);
    const option99 = rect(0, 3000, 200, 3030);
    assert.equal(unionRects([clipRect(option99, { ...NO_CLIP, top: list.top, bottom: list.bottom })]), null);
    assert.deepEqual(clipRect(rect(0, 200, 200, 300), { ...NO_CLIP, top: list.top, bottom: list.bottom }), rect(0, 200, 200, 240));
    assert.deepEqual(clipRect(rect(1, 2, 3, 4), NO_CLIP), rect(1, 2, 3, 4));
  });

  it('beyond is how far it reaches past the resting content on each side, in whole pixels, never negative', () => {
    const trigger = rect(100, 100, 180, 136);
    assert.deepEqual(beyond(trigger, rect(100, 144, 320, 227.4)), pads(0, 140, 92, 0), 'a panel below');
    assert.deepEqual(beyond(trigger, rect(100, 9, 320, 92)), pads(91, 140, 0, 0), 'a panel above');
    assert.deepEqual(beyond(trigger, rect(-128, 100, 92, 183)), pads(0, 0, 47, 228), 'a panel to the left');
    assert.deepEqual(beyond(trigger, rect(110, 110, 120, 120)), NO_PADS, 'inside: nothing');
    assert.deepEqual(beyond(trigger, null), NO_PADS);
  });

  it('beyond of an expanded box is its pads', () => {
    const box = rect(10, 20, 110, 60);
    const room = pads(5, 40, 90, 0);
    assert.deepEqual(beyond(box, expand(box, room)), room);
    assert.deepEqual(outset(box, 4), expand(box, pads(4, 4, 4, 4)));
  });
});

describe('nobody is asked to make room for the preview', () => {
  const designer = systemPrompt();

  it('the designer is told that what opens goes over the page', () => {
    assert.match(designer, /Menus, popovers and tooltips open over the page and never push the layout/);
    assert.doesNotMatch(designer, /wrapper reserves the room/);
    assert.doesNotMatch(designer, /a frame that grows to fit it/);
  });
});

describe('a thumbnail frames what it shows open with its trigger', () => {
  it('a dialog shown in the page itself is centered; one that places itself is left where it is', () => {
    assert.equal(allInPlace(['static']), true);
    assert.equal(allInPlace(['relative', 'static']), true);
    assert.equal(allInPlace(['static', 'fixed']), false);
    assert.equal(allInPlace(['absolute']), false);
    assert.equal(allInPlace([]), false);
  });

  it('the edge kept free grows with the frame, up to a cap', () => {
    assert.equal(frameEdge(50), 2);
    assert.equal(frameEdge(200), 8);
    assert.equal(frameEdge(1000), FRAME_EDGE_MAX);
    assert.equal(frameEdge(-5), 0);
  });

  it('what fits is never scaled up, and what does not is scaled down to the room inside the edge', () => {
    const room = { w: 300, h: 200 };
    assert.equal(fitScale(room, rect(100, 80, 160, 116)), 1);
    assert.equal(fitScale(room, rect(0, 0, 276, 184)), 1);
    assert.equal(fitScale(room, rect(0, 0, 552, 100)), 0.5);
    assert.equal(fitScale(room, rect(-50, 40, 50, 408)), 0.5);
    assert.equal(fitScale(room, rect(0, 0, 552, 736)), 0.25, 'the tighter side wins');
  });

  it('nothing measured, or no room, leaves the scale alone', () => {
    assert.equal(fitScale({ w: 300, h: 200 }, rect(10, 10, 10, 50)), 1);
    assert.equal(fitScale({ w: 0, h: 200 }, rect(0, 0, 400, 50)), 1);
    assert.equal(fitScale({ w: 300, h: 200 }, rect(0, 0, NaN, 50)), 1);
  });

  it('the shift puts the middle of everything shown at the middle of the frame', () => {
    const room = { w: 300, h: 200 };
    assert.deepEqual(centerShift(room, rect(100, 82, 200, 118)), { x: 0, y: 0 }, 'a trigger alone is already centered');
    assert.deepEqual(centerShift(room, rect(100, 82, 260, 300)), { x: -30, y: -91 }, 'a menu hanging below lifts the trigger');
    assert.deepEqual(centerShift(room, rect(100, -40, 200, 118)), { x: 0, y: 61 }, 'a popover above lowers it');
    assert.deepEqual(centerShift(room, rect(0, 0, 1 / 3, 1 / 3)), { x: 149.83, y: 99.83 });
  });
});

describe('a layer placed on the screen', () => {
  const view = { w: 420, h: 600, anchor: rect(14, 14, 400, 334) };

  it('has no reach of its own when it covers the whole view', () => {
    assert.equal(viewReach(rect(0, 0, 420, 600), view), null);
    assert.deepEqual(viewSpans(rect(0, 0, 420, 600), view), { wide: true, tall: true });
  });

  it('keeps a full-width bar to the stage across', () => {
    assert.deepEqual(viewReach(rect(0, 40, 420, 90), view), rect(14, 40, 400, 90));
  });

  it('leaves a menu where it is', () => {
    assert.deepEqual(viewReach(rect(60, 200, 360, 400), view), rect(60, 200, 360, 400));
    assert.deepEqual(viewSpans(rect(60, 200, 360, 400), view), { wide: false, tall: false });
  });

  it('knows a full-width sheet by its layout width while an animation changes its box', () => {
    assert.deepEqual(viewReach(rect(3, 300, 410, 404), view, { w: 420, h: 104 }), rect(14, 300, 400, 404));
  });
});
