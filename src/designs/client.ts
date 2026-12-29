import type { Extent } from '../preview/frameFit';
import type { Crash, LoadFailure } from '../preview/loadProblem';
import { distanceToView } from '../preview/drawQueue';
import type { Force } from '../preview/previewLayers';
import { COMPILED_EVENT, filesOfEvent } from '../preview/compiledDesign';
import { comboOf } from '../flipbook/shell/shortcuts';
import { hasRoom, readKept } from '../flowMemory';
import type { KeptValue } from '../types';
import { designsOrigin, FRAME_ALLOW, FRAME_SANDBOX, frameUrl, runtimeUrl } from './address';
import { packOverride, readAmount, readCrash, readExtent, readFailure, readLink, readMeasured, readPointed, readTracked, type FromDesigns, type KeyPress, type Look, type Measured, type Mounting, type Pointed, type Settled, type ToDesigns, type Tracked, type TrackedSpot, type Values } from './wire';

type Look0 = Omit<Look, 'override'> & { override?: Values };
export type DesignOptions = Omit<Mounting, 'override'> & {
  override?: Values;
  onSize: (seen: Extent) => void;
  onWait?: (waiting: boolean) => void;
  onFail?: (failure: LoadFailure | null) => void;
  onCrash?: (crash: Crash) => void;
  onKeep?: (key: string, value: KeptValue) => void;
  onLead?: (to: string) => void;
};
export type Design = {
  set: (look: Look0) => void;
  settled: (signal?: AbortSignal) => Promise<Settled>;
  measure: () => Promise<Measured>;
  moves: () => boolean;
  cue: () => Promise<boolean>;
  watch: (seen: (now: Measured) => void) => () => void;
  point: (seen: (what: Pointed) => void) => () => void;
  track: (spots: TrackedSpot[], seen: (now: Tracked) => void) => () => void;
  bring: (part: string) => void;
  top: () => number;
  onScroll: (seen: (top: number) => void) => () => void;
  scrollTo: (top: number) => void;
  destroy: () => void;
};
type Live = { id: number; frame: HTMLIFrameElement; opts: DesignOptions; look: Look0; waiting: boolean; moves: boolean; aside: boolean; top: number; back: number; loading?: () => void; watchers: Set<(now: Measured) => void>; pointers: Set<{ seen: (what: Pointed) => void }>; trackers: Set<{ spots: TrackedSpot[]; seen: (now: Tracked) => void }>; scrollers: Set<(top: number) => void> };

const PING_MS = 5_000;
const STUCK_MS = 15_000;
const AGAIN_MS = 10_000;
const FIRST_MS = 20_000;
const HELD_MS = 60_000;
const HELD_AGAIN_MS = 30_000;
const NOT_FROM_DESIGNS = new Set(['ctrl+z', 'ctrl+shift+z', 'ctrl+y']);
const CUE_MS = 1_000;
const LOST_MOST = 3;
const LOST_WITHIN_MS = 5 * 60_000;

const live = new Map<number, Live>();
const byFrame = new WeakMap<HTMLIFrameElement, Design>();
const asked = new Map<number, { answer: (value: unknown) => void; refuse: (why: Error) => void }>();
let runtime: HTMLIFrameElement | null = null;
let ready = false;
let count = 0;
let combos: string[] = [];
let heardAt = 0;
let lostAt = 0;
let triedAt = 0;
let lookedAt = 0;
let drawing = 0;
let mends = true;
let retried = false;
let losses: number[] = [];
let openedAt = 0;
let stuckBefore = false;
let waitingToSend: ToDesigns[] = [];

const STUCK_KEY = 'flipbook.designs.stuck';
function rememberStuck(stuck: boolean) {
  try {
    if (stuck) localStorage.setItem(STUCK_KEY, '1');
    else localStorage.removeItem(STUCK_KEY);
  } catch {
    return;
  }
}
function wasStuck() {
  try {
    return localStorage.getItem(STUCK_KEY) === '1';
  } catch {
    return false;
  }
}

export const designIn = (frame: HTMLIFrameElement | null | undefined): Design | null => (frame ? (byFrame.get(frame) ?? null) : null);
export const heardDesignsAt = () => heardAt;
export const leaveDesignsStuck = () => void (mends = false);
export async function designsAnswer() {
  const from = Date.now();
  while (heardAt <= from) {
    if (ready) post({ t: 'ping', n: ++count });
    await new Promise((r) => setTimeout(r, 100));
  }
}

const post = (message: ToDesigns) => runtime?.contentWindow?.postMessage(message, designsOrigin());
function send(message: ToDesigns) {
  open();
  if (ready) post(message);
  else if (!lostAt) waitingToSend.push(message);
}

const packed = ({ override, ...look }: Look0): Look => ({ ...look, ...(override ? { override: packOverride(override) } : {}) });
const awayOf = (frame: HTMLIFrameElement) => (frame.isConnected ? distanceToView(frame.getBoundingClientRect(), window.innerWidth, window.innerHeight) : Infinity);

function mounting({ opts, look }: Live, reset: boolean): Mounting {
  const { onSize: _size, onWait: _wait, onFail: _fail, onCrash: _crash, onKeep: _keep, onLead: _lead, override: _override, ...plain } = opts;
  return { ...plain, ...packed(look), reset: reset || opts.reset };
}

const mountNow = (one: Live, reset = false) => send({ t: 'mount', id: one.id, frame: one.frame.name, away: awayOf(one.frame), opts: mounting(one, reset) });

function refuseAll(why: string) {
  for (const [, call] of asked) call.refuse(new Error(why));
  asked.clear();
}

function startOver(one: Live) {
  one.back = one.top;
  if (one.waiting) return;
  one.waiting = true;
  one.frame.dataset.wait = '';
  one.opts.onWait?.(true);
}

function stopLoading(one: Live) {
  if (one.loading) one.frame.removeEventListener('load', one.loading);
  one.loading = undefined;
}

function reopen(one: Live) {
  one.aside = false;
  startOver(one);
  stopLoading(one);
  one.loading = () => {
    stopLoading(one);
    mountNow(one, true);
  };
  one.frame.addEventListener('load', one.loading);
  one.frame.src = frameUrl();
}

const tellPoint = (one: Live) => send({ t: 'point', id: one.id, on: one.pointers.size > 0 });
const tellTrack = (one: Live) => send({ t: 'track', id: one.id, spots: [...one.trackers].flatMap((t) => t.spots) });

const allowed = () => combos.filter((combo) => !NOT_FROM_DESIGNS.has(combo.toLowerCase()));
const tellKeys = () => post({ t: 'keys', combos: allowed() });

let wasReady = false;
function onReady() {
  const lost = lostAt > 0;
  const again = wasReady && !lost;
  wasReady = ready = true;
  lostAt = openedAt = drawing = 0;
  if (mends) rememberStuck(false);
  heardAt = Date.now();
  if (again) refuseAll('The designs were loaded again');
  tellKeys();
  const queued = again || lost ? [] : waitingToSend;
  waitingToSend = [];
  for (const one of again || lost ? live.values() : []) {
    if (one.aside) continue;
    if (lost) reopen(one);
    else {
      startOver(one);
      mountNow(one, true);
    }
  }
  if (lost || retried) for (const frame of document.querySelectorAll<HTMLIFrameElement>('iframe[name^="design-"]')) if (!byFrame.has(frame)) frame.src = frameUrl();
  retried = false;
  for (const message of queued) post(message);
}

function dispatchKey(frame: HTMLIFrameElement, press: KeyPress) {
  if (document.activeElement !== frame || !press || typeof press !== 'object') return;
  if (press.key !== 'Escape' && !allowed().includes(comboOf({ ...press, key: String(press.key) }))) return;
  if (press.key !== 'Escape' && navigator.userActivation && !navigator.userActivation.isActive) return;
  const { key, code, ctrlKey, metaKey, shiftKey, altKey, repeat } = press;
  frame.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: String(key), code: String(code), ctrlKey, metaKey, shiftKey, altKey, repeat }));
}

function hear(message: FromDesigns) {
  heardAt = Date.now();
  if (message.t === 'ready') return onReady();
  if (message.t === 'pong') return;
  if (message.t === 'answer') {
    const call = asked.get(message.n);
    asked.delete(message.n);
    if (message.ok) call?.answer(message.value);
    else call?.refuse(new Error(String(message.value).slice(0, 2000)));
    return;
  }
  const one = live.get(message.id);
  if (!one) return;
  if (message.t === 'size') one.opts.onSize(readExtent(message.seen));
  else if (message.t === 'shown') {
    if (!one.waiting) return;
    one.waiting = false;
    one.moves = message.moves === true;
    delete one.frame.dataset.wait;
    one.opts.onWait?.(false);
    if (one.watchers.size) send({ t: 'watch', id: one.id, on: true });
    if (one.pointers.size) tellPoint(one);
    if (one.trackers.size) tellTrack(one);
    if (one.back) send({ t: 'scroll', id: one.id, top: one.back });
    one.back = 0;
  } else if (message.t === 'fail') one.opts.onFail?.(readFailure(message.failure));
  else if (message.t === 'crash') {
    const crash = readCrash(message.crash);
    if (crash) one.opts.onCrash?.(crash);
  } else if (message.t === 'drawing') drawing = message.on ? one.id : 0;
  else if (message.t === 'scrolled') {
    one.top = readAmount(message.top, 1_000_000);
    for (const seen of one.scrollers) seen(one.top);
  }
  else if (message.t === 'measured') for (const seen of one.watchers) seen(readMeasured(message.seen));
  else if (message.t === 'pointed') {
    const what = readPointed(message.seen);
    if (what) for (const { seen } of [...one.pointers]) seen(what);
  } else if (message.t === 'tracked') {
    const { places, view } = readTracked(message.seen);
    for (const { spots, seen } of [...one.trackers]) seen({ places: places.filter((p) => spots.some((s) => s.key === p.key)), view });
  } else if (message.t === 'key') dispatchKey(one.frame, message.press);
  else if (message.t === 'went') {
    if (one.opts.leads) one.opts.onLead?.(readLink(message.to));
  } else if (message.t === 'report') {
    const kept = one.look.remembers && readKept(message.name, message.value);
    if (kept) {
      if (!hasRoom(one.look.remembers!, kept[0])) return;
      one.look.remembers = { ...one.look.remembers, [kept[0]]: kept[1] };
      one.opts.onKeep?.(...kept);
      return;
    }
    const report = one.look.override?.[message.name];
    if (typeof report === 'function') report(message.value);
  }
}

function tellAway() {
  const list = [...live.values()].filter((one) => one.waiting && one.opts.thumb).map((one): [number, number] => [one.id, awayOf(one.frame)]);
  if (list.length) send({ t: 'away', list });
}

function setAside(one: Live, sure: boolean) {
  one.aside = true;
  stopLoading(one);
  const why = sure ? 'it never stops working, so Flipbook set it aside.' : 'the designs stopped answering several times, so Flipbook set it aside.';
  one.opts.onFail?.({ headline: `${one.opts.name} can't be drawn: ${why}`, where: '', details: '', check: sure ? 'The design never stops working' : 'The designs stopped answering', ...(sure ? {} : { lost: true }) });
}

type Unopened = { name: string; onFail: (failure: LoadFailure) => void };
const unopened = new Set<Unopened>();
export function whileUnopened(one: Unopened) {
  unopened.add(one);
  return () => void unopened.delete(one);
}

const heldUp = (name: string): LoadFailure => ({ headline: `${name} didn't load: a design that never stops working holds up every preview`, where: '', details: '', check: 'The previews did not start again', lost: true, held: true });
function sayHeld() {
  for (const one of live.values()) if (!one.aside) one.opts.onFail?.(heldUp(one.opts.name));
  for (const one of unopened) one.onFail(heldUp(one.name));
}

function lose(now: number) {
  const stuck = live.get(drawing);
  lostAt = triedAt = now;
  rememberStuck(true);
  ready = false;
  drawing = 0;
  if (stuck) {
    for (const one of live.values()) if (one.opts.dir === stuck.opts.dir) setAside(one, true);
  } else {
    losses = [...losses.filter((at) => now - at < LOST_WITHIN_MS), now];
    for (const one of live.values()) if (!one.aside && (losses.length > LOST_MOST || (losses.length > 1 && one.waiting))) setAside(one, false);
  }
  refuseAll('A design stopped answering');
  runtime!.src = runtimeUrl();
}

function checkStuck() {
  const now = Date.now();
  const slept = now - lookedAt > PING_MS * 2;
  lookedAt = now;
  if (!ready) {
    if (slept || document.hidden) {
      lostAt &&= now;
      openedAt &&= now;
    }
    const waited = now - (lostAt || openedAt);
    if (mends && waited >= (lostAt ? AGAIN_MS * 2 : stuckBefore ? HELD_AGAIN_MS : HELD_MS)) sayHeld();
    if (!mends || now - triedAt < (lostAt ? AGAIN_MS : FIRST_MS)) return;
    triedAt = now;
    retried = true;
    runtime!.src = runtimeUrl();
    return;
  }
  if (mends && (slept || document.hidden)) heardAt = now;
  if (mends && now - heardAt >= STUCK_MS) return lose(now);
  post({ t: 'ping', n: ++count });
}

function followFiles(e: Event) {
  const files = filesOfEvent(e);
  send({ t: 'compiled', files });
  for (const one of live.values()) {
    if (!one.aside || !files.some((file) => file.replaceAll('\\', '/').includes(`${one.opts.dir}/`))) continue;
    if (ready) reopen(one);
    else one.aside = false;
  }
}

function open() {
  if (runtime) return;
  stuckBefore = wasStuck();
  runtime = document.createElement('iframe');
  runtime.name = 'designs';
  runtime.title = '';
  runtime.tabIndex = -1;
  runtime.setAttribute('aria-hidden', 'true');
  runtime.setAttribute('sandbox', FRAME_SANDBOX);
  runtime.allow = FRAME_ALLOW;
  runtime.style.cssText = 'position: fixed; inset: 0; inline-size: 100vw; block-size: 100vh; border: 0; pointer-events: none; z-index: 2147483647; clip-path: inset(calc(100% - 1px) calc(100% - 1px) 0 0);';
  runtime.src = runtimeUrl();
  window.addEventListener('message', (e) => {
    if (e.source !== runtime?.contentWindow || e.origin !== designsOrigin() || !e.data || typeof e.data !== 'object') return;
    hear(e.data as FromDesigns);
  });
  let moved = 0;
  const soon = () => (moved ||= requestAnimationFrame(() => ((moved = 0), tellAway())));
  window.addEventListener('scroll', soon, { capture: true, passive: true });
  window.addEventListener('resize', soon);
  window.addEventListener(COMPILED_EVENT, followFiles);
  heardAt = triedAt = lookedAt = openedAt = Date.now();
  setInterval(checkStuck, PING_MS);
  document.body.append(runtime);
}

export function callDesigns<T>(what: string, args: unknown[], signal?: AbortSignal): Promise<T> {
  const n = ++count;
  return new Promise<T>((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    if (lostAt) return reject(new Error('A design stopped answering'));
    const stop = () => {
      asked.delete(n);
      send({ t: 'stop', n });
      reject(signal!.reason);
    };
    const done = <V,>(fn: (value: V) => void) => (value: V) => {
      signal?.removeEventListener('abort', stop);
      fn(value);
    };
    signal?.addEventListener('abort', stop, { once: true });
    asked.set(n, { answer: done(resolve as (value: unknown) => void), refuse: done(reject) });
    send({ t: 'call', n, what, args });
  });
}

export function setDesignKeys(next: string[]) {
  combos = next;
  if (ready) tellKeys();
}

export const warmDesigns = () => open();

let frames = 0;
export const nextFrameName = () => `design-${++frames}`;

export function mountDesign(frame: HTMLIFrameElement, opts: DesignOptions): Design {
  const { state, props, override, force, vars, framed, over, spotlight, remembers } = opts;
  const one: Live = { id: ++count, frame, opts, look: { state, props, override, force: force as Force | undefined, vars, framed, over, spotlight, remembers }, waiting: true, moves: false, aside: false, top: 0, back: 0, watchers: new Set(), pointers: new Set(), trackers: new Set(), scrollers: new Set() };
  live.set(one.id, one);
  frame.dataset.wait = '';
  opts.onWait?.(true);
  mountNow(one);
  const design: Design = {
    set(look) {
      Object.assign(one.look, look);
      send({ t: 'look', id: one.id, look: packed(look) });
    },
    settled: (signal) => callDesigns<Settled>('settled', [one.id], signal),
    measure: () => callDesigns('measure', [one.id]).then(readMeasured),
    moves: () => one.moves,
    cue: async () => {
      if (!one.moves) return false;
      one.moves = false;
      const late = new Promise<false>((done) => setTimeout(() => done(false), CUE_MS));
      return (await Promise.race([callDesigns('cue', [one.id]), late]).catch(() => false)) === true;
    },
    watch(seen) {
      one.watchers.add(seen);
      send({ t: 'watch', id: one.id, on: true });
      return () => {
        one.watchers.delete(seen);
        if (!one.watchers.size && live.has(one.id)) send({ t: 'watch', id: one.id, on: false });
      };
    },
    point(seen) {
      const mine = { seen };
      one.pointers.add(mine);
      if (!one.waiting && live.has(one.id)) tellPoint(one);
      return () => {
        if (one.pointers.delete(mine) && !one.pointers.size && !one.waiting && live.has(one.id)) tellPoint(one);
      };
    },
    track(spots, seen) {
      const mine = { spots: spots.map(({ key, path, tag, text, classes }) => ({ key, path, tag, text, classes })), seen };
      one.trackers.add(mine);
      if (!one.waiting && live.has(one.id)) tellTrack(one);
      return () => {
        if (one.trackers.delete(mine) && !one.waiting && live.has(one.id)) tellTrack(one);
      };
    },
    bring: (part) => send({ t: 'bring', id: one.id, part }),
    top: () => one.top,
    onScroll(seen) {
      one.scrollers.add(seen);
      return () => void one.scrollers.delete(seen);
    },
    scrollTo(top) {
      one.top = top;
      send({ t: 'scroll', id: one.id, top });
    },
    destroy() {
      if (!live.delete(one.id)) return;
      stopLoading(one);
      if (byFrame.get(frame) === design) byFrame.delete(frame);
      send({ t: 'drop', id: one.id });
    },
  };
  byFrame.set(frame, design);
  return design;
}
