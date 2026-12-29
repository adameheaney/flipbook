import test from 'node:test';
import assert from 'node:assert/strict';
import { designRoom } from '../src/preview/designRoom.ts';
import { THUMB_SCREEN, frameThumb, startFraming } from '../src/preview/frameFit.ts';
import { thumbFit } from '../src/preview/thumbFit.ts';

const PARTS = 60;
const TILE = { w: 170, h: 88 };
const next = () => new Promise((done) => setImmediate(done));

function page(t, { w, h }) {
  let clock = 1000;
  t.mock.method(Date, 'now', () => clock);
  let timers = [];
  let watching = [];
  let reads = 0;
  let count = 0;
  let resized = () => {};
  const later = (fn, ms) => (timers.push({ id: ++count, at: clock + ms, fn }), count);
  const cancel = (id) => (timers = timers.filter((one) => one.id !== id));
  globalThis.window = { setTimeout: later, clearTimeout: cancel };
  const vars = {};
  const grown = { w, h };
  const fit = () => Number(vars['--pv-fit'] || 1);
  const box = () => {
    const [bw, bh] = [grown.w * fit(), grown.h * fit()];
    const left = (doc.documentElement.dataset.over === 'screen' ? 0 : (win.innerWidth - bw) / 2) + parseFloat(vars['--pv-fx'] || 0);
    const top = (win.innerHeight - bh) / 2 + parseFloat(vars['--pv-fy'] || 0);
    return { left, top, right: left + bw, bottom: top + bh, width: bw, height: bh };
  };
  const style = { display: 'block', position: 'static', visibility: 'visible', opacity: '1', overflowX: 'visible', overflowY: 'visible', backgroundColor: 'rgb(1, 2, 3)', transform: 'none' };
  const element = (tagName, more = {}) => ({ tagName, id: '', style, children: [], childNodes: [], matches: () => false, contains: () => false, hasAttribute: () => false, getAttribute: () => null, getAnimations: () => [], querySelectorAll: () => [], querySelector: () => null, getBoundingClientRect: box, ...more });
  const parts = Array.from({ length: PARTS }, () => element('DIV'));
  const card = element('DIV', { children: parts });
  const stage = element('DIV', { children: [card], childElementCount: 1, scrollWidth: 0, scrollHeight: 0, contains: (el) => el === card || parts.includes(el), style: { setProperty: (k, v) => void (vars[k] = v), removeProperty: (k) => delete vars[k], getPropertyValue: (k) => vars[k] || '' } });
  const root = element('DIV', { id: 'root', contains: (el) => el === stage || el === card });
  const body = element('BODY', { children: [root] });
  const doc = { body, documentElement: { dataset: {} }, images: [], fonts: { status: 'loaded' }, getAnimations: () => [], hasFocus: () => false, querySelector: () => stage, querySelectorAll: () => [stage], getElementById: () => root, addEventListener() {}, removeEventListener() {} };
  stage.ownerDocument = doc;
  const win = {
    innerWidth: TILE.w,
    innerHeight: TILE.h,
    scrollY: 0,
    getComputedStyle: (el) => ((reads += 1), el === stage ? style : el.style),
    requestAnimationFrame: (fn) => later(fn, 15),
    cancelAnimationFrame: cancel,
    addEventListener: (name, fn) => void (resized = fn),
    removeEventListener() {},
    MutationObserver: class {
      observe() {}
      disconnect() {}
    },
    ResizeObserver: class {
      constructor(run) {
        this.run = run;
        this.seen = new Map();
      }
      observe(el) {
        this.seen.set(el, '');
        if (!watching.includes(this)) watching.push(this);
      }
      disconnect() {
        this.seen.clear();
        watching = watching.filter((one) => one !== this);
      }
    },
  };
  const paint = () => {
    for (const one of [...watching]) {
      const changed = [...one.seen].filter(([el, was]) => was !== `${el.getBoundingClientRect().width}`).map(([target]) => ({ target }));
      for (const { target } of changed) one.seen.set(target, `${target.getBoundingClientRect().width}`);
      if (changed.length) one.run(changed);
    }
  };
  const run = async (ms) => {
    for (const until = clock + ms; clock < until; clock += 5) {
      const due = timers.filter((one) => one.at <= clock);
      timers = timers.filter((one) => one.at > clock);
      for (const one of due) one.fn();
      await next();
      if (clock % 15 === 0) paint();
    }
  };
  const resize = ({ w, h }) => {
    Object.assign(win, { innerWidth: w, innerHeight: h });
    resized();
  };
  return { win, doc, vars, box, run, grown, resize, walks: () => Math.round(reads / PARTS) };
}

function thumbnail(t, size) {
  const at = page(t, size);
  const sizes = [];
  const opts = { mode: 'single', fill: true, thumb: true, onSize: (seen) => sizes.push(seen) };
  let looked = false;
  const state = { dead: () => false, page: () => false, ready: () => true, unseen: () => !looked };
  const fit = thumbFit(at.win, at.doc, opts, state);
  const room = designRoom({ win: at.win, doc: at.doc }, opts, fit, state);
  void room.first.then(() => (looked = true));
  room.watch();
  room.settle();
  return { ...at, fit, room, sizes };
}

const inTile = ({ left, top, right, bottom }) => left >= 0 && top >= 0 && right <= TILE.w && bottom <= TILE.h && Math.abs(left + right - TILE.w) < 0.1 && Math.abs(top + bottom - TILE.h) < 0.1;

test('a thumbnail is measured as few times as its fit takes, and lands in the middle of its tile', async (t) => {
  const small = thumbnail(t, { w: 100, h: 40 });
  small.fit.refit();
  await small.run(400);
  assert.ok(inTile(small.box()));
  assert.equal(small.walks(), 1, 'one that fits is measured once');
  assert.equal(small.sizes.length, 1);

  const large = thumbnail(t, { w: 500, h: 200 });
  large.fit.refit();
  await large.run(400);
  assert.ok(inTile(large.box()), JSON.stringify(large.box()));
  assert.equal(large.walks(), 2, 'one made smaller is measured again at its new size');
});

test('a thumbnail that changes size after it settled is measured and fitted again', async (t) => {
  const one = thumbnail(t, { w: 100, h: 40 });
  await one.run(200);
  Object.assign(one.grown, { w: 500, h: 200 });
  await one.run(200);
  assert.ok(inTile(one.box()));
  assert.ok(one.sizes.length > 1);
  Object.assign(one.grown, { w: 100, h: 40 });
  one.fit.refit();
  await one.run(200);
  assert.equal(one.vars['--pv-fit'], undefined, 'back at its first size it is not made smaller');
});

test('a style from another design reads a settled thumbnail again only when it moves it', async (t) => {
  const one = thumbnail(t, { w: 500, h: 200 });
  await one.run(400);
  const before = one.walks();
  one.fit.recheck();
  await one.run(100);
  assert.equal(one.walks(), before);
  Object.assign(one.grown, { w: 700, h: 200 });
  one.fit.recheck();
  await one.run(20);
  assert.ok(one.walks() > before);
  assert.ok(inTile(one.box()), JSON.stringify(one.box()));
});

test('a full height sidebar drawn at the thumbnail screen keeps its crop when it is measured again', async (t) => {
  const one = thumbnail(t, { w: 260, h: TILE.h });
  const crop = () => one.sizes.reduce((framing, seen) => frameThumb(framing, seen), startFraming(TILE)).crop;
  await one.run(200);
  one.grown.h = THUMB_SCREEN.h;
  one.resize(THUMB_SCREEN);
  await one.run(200);
  const sidebar = { left: 0, top: 0, right: 260, bottom: THUMB_SCREEN.h };
  assert.equal(one.doc.documentElement.dataset.over, 'screen');
  assert.deepEqual(crop(), sidebar);
  const before = one.sizes.length;
  one.room.remeasure();
  await one.run(400);
  assert.ok(one.sizes.length > before);
  assert.deepEqual(crop(), sidebar);
});
