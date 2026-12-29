import type { MountHost, MountOptions } from './mountOptions';
import type { Extent } from './frameFit';
import { THUMB_SCREEN } from './frameFit.ts';
import { moving, reachOf, rectOf, restingRect } from './reachDom.ts';
import { untilPlayed } from './entrance.ts';
import { allInPlace, anyPast, beyond, unionRects } from './rects.ts';
import type { ThumbFit } from './thumbFit';

const SOON_MS = 16;
const CALM_MS = 120;
const LOOK_MS = 40;
const THUMB_CALM_MS = 50;
const SETTLE_MOST_MS = 1500;

export type RoomState = { dead: () => boolean; page: () => boolean; ready: () => boolean };

export function designRoom(host: MountHost, opts: MountOptions, fit: ThumbFit, { dead, page, ready }: RoomState) {
  const { win, doc } = host;
  const single = opts.mode === 'single';
  const reports = !opts.fill || Boolean(opts.thumb);
  const [calmFor, lookEvery] = opts.thumb ? [THUMB_CALM_MS, SOON_MS] : [CALM_MS, LOOK_MS];
  let draw = 0;
  let used = false;
  let pressed = false;
  let settled = false;
  let settling = 0;
  let changedAt = 0;
  let soon = 0;
  let later = 0;
  let placed = false;
  let measured = () => {};
  const entrance = untilPlayed(doc);
  const first = new Promise<void>((done) => (measured = done));
  if (!reports) measured();

  const stages = () => Array.from(doc.querySelectorAll<HTMLElement>('.pv-stage'));
  const tell = (seen: Omit<Extent, 'draw' | 'view' | 'down' | 'used'>) => opts.onSize({ draw, view: { w: win.innerWidth, h: win.innerHeight }, down: win.scrollY, used, ...seen });

  const readThumb = (stage: HTMLElement): boolean => {
    if (fit.holds()) return true;
    fit.clear();
    const { rect, whole, layers } = reachOf(stage, win);
    const rest = restingRect(stage, win);
    const onScreen = fit.onScreen();
    const dialogs = Array.from(stage.querySelectorAll('dialog[open]'));
    const middle = layers.length ? !layers.some((one) => one.backed) : !whole && allInPlace(dialogs.map((el) => win.getComputedStyle(el).position));
    if (!onScreen) placed = false;
    else if (!placed && win.innerWidth === THUMB_SCREEN.w) {
      placed = true;
      const was = doc.documentElement.dataset.over;
      fit.useScreen(middle);
      if (doc.documentElement.dataset.over !== was) return readThumb(stage);
    }
    if (!onScreen && (whole || layers.length || dialogs.length > 0 || (rest && Math.abs(rest.bottom - rest.top - win.innerHeight) <= 1))) fit.useScreen(middle);
    tell({ flow: rest, all: rect || rest, whole: fit.onScreen() });
    if (fit.onScreen()) return onScreen;
    fit.frameThumb(rect || rest);
    return true;
  };

  const look = () => {
    if (dead() || !settled || !reports || !doc.body || !win.innerWidth || !win.innerHeight) return;
    if (!pressed && entrance.playing()) return lookLater();
    const el = doc.documentElement;
    const [stage] = stages();
    if (page() && single) {
      const flow = { left: 0, top: 0, right: el.scrollWidth, bottom: el.scrollHeight };
      tell({ flow, all: flow, whole: !opts.thumb });
    } else if (opts.thumb && stage && single) {
      if (!readThumb(stage)) return;
    } else if (single && stage) {
      const { rect, whole } = reachOf(stage, win);
      tell({ flow: restingRect(stage, win), all: rect, whole });
    } else {
      const root = doc.getElementById('root');
      const reach = stages().map((one) => reachOf(one, win));
      const shown = single ? root?.firstElementChild : root;
      const flow = shown ? unionRects([rectOf(shown)]) : null;
      tell({ flow, all: unionRects([flow, ...reach.map((r) => r.rect)]), whole: reach.some((r) => r.whole) });
    }
    measured();
  };

  const lookSoon = () => {
    if (!soon) soon = window.setTimeout(() => ((soon = 0), look()), SOON_MS);
  };
  const lookLater = () => {
    window.clearTimeout(later);
    later = window.setTimeout(look, CALM_MS);
  };

  const Observer = (win as unknown as { ResizeObserver: typeof ResizeObserver }).ResizeObserver;
  const looked = new Map<Element, string>();
  const sizeOf = (el: Element) => {
    const { width, height } = el.getBoundingClientRect();
    return `${width}x${height}`;
  };
  const sizes = new Observer((entries) => {
    const same = entries.every(({ target }) => looked.get(target) === sizeOf(target));
    looked.clear();
    if (!same) lookSoon();
  });
  const padCells = () => {
    for (const stage of doc.querySelectorAll<HTMLElement>('.pv-cell > .pv-stage')) {
      stage.style.padding = '';
      const rest = restingRect(stage, win);
      const { rect, whole } = reachOf(stage, win);
      const pads = rest && !whole ? beyond(rest, rect) : null;
      if (pads && anyPast(pads)) stage.style.padding = `${pads.top}px ${pads.right}px ${pads.bottom}px ${pads.left}px`;
    }
  };
  const follow = () => {
    sizes.disconnect();
    looked.clear();
    if (doc.body) for (const el of [doc.body, ...stages()]) {
      if (opts.thumb && (placed || !fit.onScreen())) looked.set(el, sizeOf(el));
      sizes.observe(el);
    }
  };
  const settle = () => {
    if (!reports) return;
    draw += 1;
    placed = settled = false;
    window.clearTimeout(settling);
    const from = (changedAt = Date.now());
    const calm = () => ready() && Date.now() - changedAt >= calmFor && doc.fonts.status === 'loaded' && !moving(doc) && Array.from(doc.images).every((img) => img.complete || img.loading === 'lazy');
    const wait = () => {
      if (dead()) return;
      if (!calm() && Date.now() - from < SETTLE_MOST_MS) {
        settling = window.setTimeout(wait, lookEvery);
        return;
      }
      settled = true;
      used = pressed = false;
      sizes.disconnect();
      if (!single && !page() && !opts.probe) padCells();
      look();
      follow();
    };
    settling = window.setTimeout(wait, lookEvery);
  };

  let unwatch = () => {};
  const watch = () => {
    unwatch();
    if (!doc.body || (!reports && !opts.plays)) return;
    const Mutations = (win as unknown as { MutationObserver: typeof MutationObserver }).MutationObserver;
    if (!reports) {
      const plays = new Mutations(entrance.changed);
      plays.observe(doc.body, { childList: true, subtree: true, attributes: true });
      unwatch = () => plays.disconnect();
      return;
    }
    const seen = new Mutations((records) => {
      entrance.changed();
      if (records.some((r) => r.type === 'childList' || r.attributeName !== 'style')) {
        changedAt = Date.now();
        lookSoon();
      } else if (!opts.thumb) lookLater();
    });
    seen.observe(doc.body, { childList: true, subtree: true, attributes: true });
    const using = () => {
      used = true;
      lookLater();
    };
    const pressing = () => {
      pressed = true;
      using();
    };
    const events: [string, () => void][] = opts.thumb || opts.probe ? [] : [['pointerdown', pressing], ['keydown', pressing], ['pointerover', using], ['pointerout', lookLater], ['toggle', lookSoon], ['transitionend', lookLater], ['animationend', lookLater]];
    for (const [name, fn] of events) doc.addEventListener(name, fn, true);
    win.addEventListener('resize', lookSoon);
    unwatch = () => {
      seen.disconnect();
      for (const [name, fn] of events) doc.removeEventListener(name, fn, true);
      win.removeEventListener('resize', lookSoon);
      unwatch = () => {};
    };
  };

  return {
    first,
    known: () => measured(),
    watch,
    settle,
    replayed: () => {
      entrance.start();
      if (reports && settled) follow();
    },
    playing: entrance.playing,
    remeasure: () => {
      fit.leaveScreen();
      if (!settled || !used || !doc.hasFocus()) return settle();
      draw += 1;
      lookSoon();
    },
    stop: () => {
      unwatch();
      sizes.disconnect();
      for (const timer of [soon, later, settling]) window.clearTimeout(timer);
    },
  };
}
