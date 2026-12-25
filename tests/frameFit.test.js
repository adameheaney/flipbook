import test from 'node:test';
import assert from 'node:assert/strict';
import { cropFrame, fillFrame, frameLook, frameOn, frameThumb, HIGH_MAX, nextFraming, rebase, restartFraming, screenFor, startFraming, thumbFrame, THUMB_SCREEN, viewOf } from '../src/preview/frameFit.ts';

const rect = (left, top, right, bottom) => ({ left, top, right, bottom });
const BENCH = screenFor(1092);
const start = () => startFraming(BENCH);

const box = (view, w, h) => {
  const top = Math.max(14, (view.h - h) / 2);
  const left = Math.max(14, (view.w - w) / 2);
  return rect(left, top, left + w, top + h);
};
const seen = (f, more) => ({ draw: 1, view: viewOf(f), down: 0, flow: null, all: null, whole: false, used: false, ...more });
const draws = (f, w, h, more) => {
  const flow = box(viewOf(f), w, h);
  return seen(f, { flow, all: flow, ...more });
};
const settle = (sizeAt, f = start(), rules) => {
  const views = [viewOf(f)];
  for (let i = 0; i < 12; i++) {
    const { w, h } = sizeAt(viewOf(f));
    const next = frameOn(f, draws(f, w, h), rules);
    if (next === f) return { f, views, looks: i };
    if (viewOf(next).w !== viewOf(f).w || viewOf(next).h !== viewOf(f).h) views.push(viewOf(next));
    f = next;
  }
  assert.fail('it never settled');
};
const whole = (f) => assert.deepEqual(f.crop, rect(0, 0, viewOf(f).w, viewOf(f).h));

test('Fit is a screen as wide as the bench, never a tall portrait one; a device is its own screen', () => {
  assert.deepEqual(BENCH, { w: 1092, h: 683 });
  assert.deepEqual(screenFor(300), { w: 300, h: 600 });
  assert.deepEqual(screenFor(1092, 390), { w: 390, h: 844 });
  assert.deepEqual(screenFor(500, 1440), { w: 1440, h: 900 });
});

test('a component as tall as the screen settles at one screen after one measurement', () => {
  const f = frameOn(start(), draws(start(), 1064, BENCH.h));
  assert.deepEqual(viewOf(f), BENCH);
  assert.equal(f.over, 'screen');
  whole(f);
  assert.equal(frameOn(f, seen(f, { flow: rect(0, 0, BENCH.w, BENCH.h), all: rect(0, 0, BENCH.w, BENCH.h) })), f, 'measured again without its margin, nothing changes');
});

test('a small button stays compact, and the screen around it is never resized', () => {
  const f = frameOn(start(), draws(start(), 90, 36));
  assert.deepEqual(viewOf(f), BENCH);
  const placed = cropFrame(1092, f, 64);
  assert.equal(placed.boxHeight, 64);
  assert.equal(placed.window.y, 0);
  assert.equal(placed.cut, '');
  assert.equal(placed.y, Math.round((64 - BENCH.h) / 2));
});

test('a modal dialog shows the whole screen, and a passive picture of it only the dialog', () => {
  const flow = box(BENCH, 90, 36);
  const dialog = box(BENCH, 440, 312);
  const e = seen(start(), { flow, all: dialog, whole: true });
  const f = frameOn(start(), e);
  whole(f);
  assert.equal(f.over, '');
  const still = frameOn(start(), e, { tight: true });
  assert.equal(still.crop.top, dialog.top - 14);
  assert.equal(still.crop.bottom, dialog.bottom + 14);
  assert.deepEqual(viewOf(still), BENCH);
});

test('a long card takes one step to its own height and stays there', () => {
  const { f, views } = settle(() => ({ w: 400, h: 1500 }));
  assert.deepEqual(views, [BENCH, { w: 1092, h: 1528 }]);
  assert.equal(f.tall, 'held');
  assert.equal(cropFrame(1092, f).boxHeight, 1528);
});

test('a card that grew again after its step is tied to the screen, and scrolls inside it', () => {
  const { f, views } = settle(({ h }) => ({ w: 400, h: h + 100 }));
  assert.deepEqual(views, [BENCH, { w: 1092, h: 811 }, BENCH]);
  assert.equal(f.over, 'screen');
  whole(f);
});

test('a card nearly as tall as the screen does not flip between two looks', () => {
  for (let less = 0; less < 40; less++) settle(({ h }) => ({ w: 400, h: h - less }));
});

test('content that comes late, after the step, scrolls inside instead of growing the screen again', () => {
  let { f } = settle(() => ({ w: 400, h: 1500 }));
  const before = viewOf(f);
  f = frameOn(f, draws(f, 400, 1900));
  assert.deepEqual(viewOf(f), before);
  assert.equal(f.over, 'scroll');
});

test('a new draw may take a step of its own', () => {
  let { f } = settle(() => ({ w: 400, h: 1500 }));
  f = frameOn(f, draws(f, 400, 1900, { draw: 2 }));
  assert.deepEqual(viewOf(f), BENCH);
  f = frameOn(f, draws(f, 400, 1900, { draw: 2 }));
  assert.equal(viewOf(f).h, 1928);
});

test('a new draw starts from the screen again, so what made it wide or long does not stay', () => {
  for (const [w, h] of [[1500, 100], [400, 1500]]) {
    let { f } = settle(() => ({ w, h }));
    for (let i = 0; i < 3; i++) f = frameOn(f, draws(f, 90, 36, { draw: 2 }));
    assert.deepEqual(viewOf(f), BENCH);
    assert.equal(f.crop.bottom - f.crop.top, 64);
  }
});

test('filling the screen changes how text wraps, and that never makes it flip back', () => {
  for (let less = 0; less < 120; less += 5) {
    let f = start();
    const overs = [];
    for (let i = 0; i < 12; i++) {
      f = frameOn(f, draws(f, 1064, f.over === 'screen' ? BENCH.h - less : BENCH.h - 1));
      overs.push(f.over);
    }
    assert.deepEqual([...new Set(overs)], ['screen']);
  }
});

test('content wider than the bench takes one step across, and is drawn smaller', () => {
  const { f, views } = settle(() => ({ w: 1500, h: 100 }));
  assert.deepEqual(views, [BENCH, { w: 1528, h: BENCH.h }]);
  const placed = cropFrame(1092, f);
  assert.equal(placed.scale, 1092 / 1528);
  assert.equal(placed.boxHeight, Math.ceil(128 * placed.scale));
  const tied = settle(({ w }) => ({ w: w + 50, h: 100 }));
  assert.deepEqual(tied.views.at(-1), BENCH);
});

test('no sequence of measurements raises the screen twice in one draw', () => {
  let n = 7;
  const random = (most) => (n = (n * 48271) % 2147483647) % most;
  for (let round = 0; round < 400; round++) {
    let f = start();
    let taller = 0;
    let wider = 0;
    for (let i = 0; i < 25; i++) {
      const was = viewOf(f);
      f = frameOn(f, draws(f, random(3000), random(3 * was.h), { whole: random(6) === 0, used: random(3) === 0, down: random(4) ? 0 : random(300) }), { tight: random(2) === 0 });
      const now = viewOf(f);
      if (now.h > was.h) taller++;
      if (now.w > was.w) wider++;
      assert.ok(now.h <= HIGH_MAX);
    }
    assert.ok(taller <= 1 && wider <= 1);
  }
});

test('a menu that opens floats out of the bench without moving it', () => {
  const f = frameOn(start(), draws(start(), 90, 36));
  const flow = box(BENCH, 90, 36);
  const open = frameOn(f, seen(f, { flow, all: { ...flow, right: flow.right + 60, bottom: flow.bottom + 200 }, used: true }));
  assert.deepEqual(open.crop, f.crop);
  const [before, after] = [cropFrame(1092, f, 64), cropFrame(1092, open, 64)];
  assert.equal(after.boxHeight, before.boxHeight);
  assert.equal(after.y, before.y);
  assert.equal(after.window.h, 214 + 50);
  assert.match(after.cut, /^path\("M0 0H1092V64H0Z/);
  assert.deepEqual(frameOn(open, seen(open, { flow, all: flow, used: true })), f, 'and it is as before once closed');
});

test('a tooltip above floats, and a menu that needs more room above keeps it', () => {
  const f = frameOn(start(), draws(start(), 90, 36));
  const flow = box(BENCH, 90, 36);
  const tip = frameOn(f, seen(f, { flow, all: { ...flow, top: flow.top - 24 }, used: true }));
  assert.deepEqual(tip.crop, f.crop);
  const menu = frameOn(f, seen(f, { flow, all: { ...flow, top: flow.top - 200 }, used: true }));
  assert.equal(menu.crop.top, flow.top - 214);
  assert.deepEqual(frameOn(menu, seen(menu, { flow, all: flow, used: true })).crop, menu.crop, 'closing it moves nothing');
});

test('what is open when it is first drawn has its room in the bench', () => {
  const flow = box(BENCH, 90, 36);
  const f = frameOn(start(), seen(start(), { flow, all: { ...flow, bottom: flow.bottom + 200 } }));
  assert.equal(f.crop.bottom, flow.bottom + 214);
  assert.equal(f.float, null);
});

test('a measurement of a screen that is gone is left out, and a new bench width is measured again', () => {
  const f = frameOn(start(), draws(start(), 90, 36));
  assert.equal(frameOn(f, draws(f, 90, 300, { view: { w: 700, h: 600 } })), f);
  assert.equal(rebase(f, { ...BENCH }), f);
  const narrower = rebase(settle(() => ({ w: 400, h: 1500 })).f, screenFor(800));
  assert.deepEqual(viewOf(narrower), { w: 800, h: 1528 });
  assert.deepEqual(viewOf(restartFraming(narrower)), screenFor(800));
});

test('the next example keeps a widened frame when it measures the same, and is hidden while the frame changes when it does not', () => {
  const logo = () => ({ w: 1300, h: 200 });
  const asked = frameOn(start(), draws(start(), 1300, 200));
  assert.equal(asked.placing, true, 'hidden while its frame is made wider');
  const { f } = settle(logo);
  assert.equal(f.placing, false);
  assert.ok(viewOf(f).w > BENCH.w);

  const next = nextFraming(f);
  assert.deepEqual([viewOf(next), next.crop, next.placing], [viewOf(f), f.crop, false], 'nothing moves before it is measured');
  const same = frameOn(next, draws(next, 1300, 200, { draw: 2 }));
  assert.deepEqual([viewOf(same), same.crop, same.placing], [viewOf(f), f.crop, false]);

  const other = frameOn(next, draws(next, 90, 36, { draw: 2 }));
  assert.deepEqual([viewOf(other), other.placing], [BENCH, true]);
  const done = frameOn(other, draws(other, 90, 36, { draw: 2 }));
  assert.deepEqual([viewOf(done), done.placing], [BENCH, false]);
  assert.deepEqual(viewOf(nextFraming(done, f)), viewOf(f), 'a frame known from before is used at once');
  assert.deepEqual(viewOf(nextFraming(startFraming(screenFor(800)), f)), screenFor(800), 'unless the bench has another width');
});

test('a design that grows while someone uses it is never hidden', () => {
  const f = frameOn(start(), draws(start(), 400, 300));
  const grown = frameOn(f, draws(f, 400, 1500, { used: true }));
  assert.equal(grown.placing, false);
  assert.equal(frameOn(f, draws(f, 400, 1500)).placing, false, 'nor one that grows by itself later');
});

test('a grid of every state takes the height of its content once', () => {
  const { views } = settle(() => ({ w: 1064, h: 2000 }), start(), { grid: true });
  assert.deepEqual(views, [BENCH, { w: 1092, h: 2028 }]);
  const f = frameOn(start(), draws(start(), 1064, 2000, { whole: true }), { grid: true });
  assert.equal(viewOf(f).h, 2028, 'also with a dialog open in one of them');
});

test('the thumbnail of a dialog is drawn on a real screen once and cropped to the dialog', () => {
  const tile = { w: 230, h: 92 };
  let f = startFraming(tile);
  assert.equal(frameThumb(f, draws(f, 90, 36)), f, 'a button stays at the size of its tile');
  f = frameThumb(f, draws(f, 200, 60, { whole: true }));
  assert.deepEqual(viewOf(f), THUMB_SCREEN);
  const dialog = rect(500, 294, 940, 606);
  f = frameThumb(f, seen(f, { flow: dialog, all: dialog, whole: true }));
  assert.deepEqual(viewOf(f), THUMB_SCREEN);
  const placed = thumbFrame(tile, f);
  assert.ok(312 * placed.scale <= tile.h && 440 * placed.scale <= tile.w);
  assert.ok(Math.abs(placed.x + 720 * placed.scale - tile.w / 2) < 0.01);
  assert.ok(Math.abs(placed.y + 450 * placed.scale - tile.h / 2) < 0.01);
});

test('the thumbnail of a scene widens once for content past its device', () => {
  const f = startFraming({ w: 1440, h: 158 });
  const wide = frameThumb(f, seen(f, { flow: rect(0, 0, 1600, 900) }), 1440);
  assert.equal(viewOf(wide).w, 1600);
  assert.equal(frameThumb(wide, seen(wide, { flow: rect(0, 0, 1800, 900) }), 1440), wide);
});

test('a frame that fills its stage is drawn at its device, never larger than actual size', () => {
  assert.deepEqual(fillFrame({ box: { w: 1000, h: 600 } }), { width: null, height: null, scale: 1, x: 0, y: 0 });
  assert.deepEqual(fillFrame({ box: { w: 1000, h: 600 }, device: 390 }), { width: 390, height: 600, scale: 1, x: 305, y: 0 });
  assert.deepEqual(fillFrame({ box: { w: 640, h: 400 }, device: 1280 }), { width: 1280, height: 800, scale: 0.5, x: 0, y: 0 });
  assert.deepEqual(fillFrame({ box: { w: 0, h: 0 }, device: 768 }), { width: 768, height: null, scale: 1, x: 0, y: 0 });
});

test('a device wider than the bench is drawn smaller, and a narrower one in its middle', () => {
  const phone = startFraming(screenFor(1092, 390));
  assert.equal(cropFrame(1092, frameOn(phone, draws(phone, 90, 36))).window.x, 351);
  const laptop = startFraming(screenFor(720, 1440));
  assert.equal(cropFrame(720, frameOn(laptop, draws(laptop, 1412, 900))).boxHeight, 450);
});

test('a shrunk design a person can use is zoomed, so its own menus open where they belong, and it keeps its exact width', () => {
  for (const density of [1, 1.25, 1.5, 1.75, 2]) {
    for (const width of [768, 1440, 1920]) {
      for (let room = 238; room < width; room += 17) {
        const placed = fillFrame({ box: { w: room, h: 700 }, device: width });
        const { zoom, inlineSize } = frameLook(placed, false, density);
        assert.ok(Math.abs(inlineSize * zoom - room) < 1e-6, `${width} fills its ${room}`);
        const pixels = Math.ceil(room * density - 0.001);
        assert.ok(Math.abs(pixels / (zoom * density) - width) < 1e-6, `${width} in ${room} at ${density} still sees ${width}`);
      }
    }
  }
});

test('a zoomed design is moved in its own pixels, and one that is not shrunk is only moved', () => {
  const placed = { width: 1440, height: 900, scale: 0.5, x: 10, y: -20 };
  assert.deepEqual(frameLook(placed, false), { zoom: 0.5, inlineSize: 1440, transform: 'translate(20px, -40px)' });
  assert.deepEqual(frameLook({ ...placed, scale: 1 }, false), { transform: 'translate(10px, -20px) scale(1)', transformOrigin: '0 0' });
  assert.deepEqual(frameLook({ ...placed, scale: 1, x: 0, y: 0 }, false), {});
});

test('a picture of a design nobody can click keeps its text exactly as it wraps at full size', () => {
  const placed = thumbFrame({ w: 288, h: 180 }, startFraming(THUMB_SCREEN));
  assert.equal(frameLook(placed, true).zoom, undefined);
  assert.match(frameLook(placed, true).transform, /scale\(0\.184\)$/);
});
