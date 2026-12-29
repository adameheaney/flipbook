import { calm, finishSoonOver, scrollAtOnce } from '../preview/calm';
import { untilFilled } from '../preview/filled';
import { dueWithin } from '../preview/framePage';
import { frameOn, rebase, startFraming, viewOf } from '../preview/frameFit';
import { moving } from '../preview/reachDom';
import { mountPreview, PREVIEW_DOC, type Mounted } from '../preview/previewHost';

export type ProbeTarget = {
  dir: string;
  name: string;
  version: string;
  quick?: boolean;
  look?: boolean;
};

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export async function atMost(work: Promise<unknown>, ms: number): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([work, new Promise((r) => (timer = setTimeout(r, ms)))]);
  } finally {
    clearTimeout(timer);
  }
}

export function frames(win: Window, n = 2, cap = 120): Promise<void> {
  return new Promise<void>((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(finish, cap * n);
    let left = n;
    const step = () => {
      if (done) return;
      if (--left <= 0) return finish();
      win.requestAnimationFrame(step);
    };
    try {
      win.requestAnimationFrame(step);
    } catch {
      finish();
    }
  });
}

export function waitFor(ready: () => boolean, watch: Node, ms: number, signal?: AbortSignal, filter?: string[]): Promise<boolean> {
  if (ready()) return Promise.resolve(true);
  return new Promise<boolean>((resolve) => {
    let done = false;
    const finish = (ok: boolean) => {
      if (done) return;
      done = true;
      seen.disconnect();
      clearTimeout(timer);
      signal?.removeEventListener('abort', stop);
      resolve(ok);
    };
    const stop = () => finish(false);
    const seen = new MutationObserver(() => ready() && finish(true));
    seen.observe(watch, filter ? { attributes: true, attributeFilter: filter } : { childList: true, subtree: true });
    const timer = setTimeout(() => finish(ready()), ms);
    signal?.addEventListener('abort', stop, { once: true });
  });
}

export const STAGE_MS = 8000;
const SHOW_MS = 1500;
const FONTS_MS = 1500;
const MOTION_MS = 600;
const SETTLE_FLOOR_MS = 450;
const DRAW_MS = 25_000;
export const REST_MS = 700;
const QUIET_MS = 100;

type Host = { frame: HTMLIFrameElement; doc: Document; win: Window; mounted: Mounted; restBy: number; remove: () => void };

export const stopped = (signal?: AbortSignal): Error => (signal?.reason instanceof Error ? signal.reason : new Error('The check was stopped'));

export async function atRest(doc: Document, win: Window, most: number, signal?: AbortSignal, sized = () => true): Promise<number> {
  const restBy = performance.now() + most;
  const moves = () => {
    if (signal?.aborted) return false;
    finishSoonOver(doc.getAnimations(), restBy - performance.now());
    return !sized() || moving(doc) || [win, window].some((one) => dueWithin(one, restBy - performance.now()));
  };
  await frames(win, 2);
  await calm(doc, moves, { quiet: QUIET_MS, most: Math.max(0, restBy - performance.now()) });
  await frames(win, 1);
  return restBy;
}

export async function sure<T>(win: Window, restBy: number, read: () => T, clean: (seen: T) => boolean, signal?: AbortSignal): Promise<T> {
  const seen = read();
  const left = restBy - performance.now();
  if (clean(seen) || left <= 0) return seen;
  await sleep(left);
  await frames(win, 1);
  if (signal?.aborted) throw stopped(signal);
  return read();
}

const FRAME_HIGH = 600;
const POOL_MAX = 10;
const idle: HTMLIFrameElement[] = [];
let parking: HTMLElement | null = null;
const frameStyle = (width: number) => `position: absolute; inset-inline-start: 0; inset-block-start: 0; inline-size: ${width}px; block-size: ${FRAME_HIGH}px; border: 0; opacity: 0; pointer-events: none;`;

function park(): HTMLElement {
  if (parking?.isConnected) return parking;
  parking = document.createElement('div');
  parking.setAttribute('aria-hidden', 'true');
  parking.dataset.probes = '';
  parking.style.cssText = 'position: fixed; inset: 0; inline-size: 4000px; block-size: 4000px; contain: strict; pointer-events: none;';
  document.body.appendChild(parking);
  return parking;
}

function release(frame: HTMLIFrameElement) {
  setTimeout(() => {
    if (idle.length >= POOL_MAX || !frame.isConnected || !frame.contentDocument) return frame.remove();
    for (const key of Object.keys(frame.dataset)) delete frame.dataset[key];
    frame.style.cssText = frameStyle(0);
    idle.push(frame);
  }, 0);
}

export async function takeFrame(width: number, signal?: AbortSignal): Promise<{ frame: HTMLIFrameElement; reused: boolean } | null> {
  while (idle.length) {
    const frame = idle.pop()!;
    if (!frame.isConnected || !frame.contentDocument || !frame.contentWindow) {
      frame.remove();
      continue;
    }
    frame.style.cssText = frameStyle(width);
    return { frame, reused: true };
  }
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  frame.title = '';
  frame.style.cssText = frameStyle(width);
  frame.srcdoc = PREVIEW_DOC;
  const loaded = new Promise<void>((r) => frame.addEventListener('load', () => r(), { once: true }));
  const drop = () => frame.remove();
  signal?.addEventListener('abort', drop, { once: true });
  park().appendChild(frame);
  await atMost(loaded, 3000);
  signal?.removeEventListener('abort', drop);
  if (signal?.aborted || !frame.contentDocument || !frame.contentWindow) {
    frame.remove();
    if (signal?.aborted) throw stopped(signal);
    return null;
  }
  return { frame, reused: false };
}

export async function mount(target: ProbeTarget, width: number, opts: { mode: 'grid' | 'single'; state?: string; mapProps?: (props: Record<string, unknown>) => Record<string, unknown> }, signal?: AbortSignal): Promise<Host | null> {
  if (signal?.aborted) throw stopped(signal);
  const taken = await takeFrame(width, signal);
  if (!taken) return null;
  const { frame, reused } = taken;
  const doc = frame.contentDocument!;
  const win = frame.contentWindow!;
  const host = {
    win,
    doc,
    distance: () => 0,
    wait: (on: boolean) => frame.toggleAttribute('data-wait', on),
  };
  scrollAtOnce(win);
  scrollAtOnce((win as unknown as typeof globalThis).Element.prototype);
  let sized = opts.mode !== 'grid';
  let framing = startFraming({ w: width, h: FRAME_HIGH });
  const mounted = mountPreview(host, {
    reset: reused,
    dir: target.dir,
    name: target.name,
    mode: opts.mode,
    state: opts.state,
    version: target.version,
    probe: true,
    theme: 'light',
    mapProps: opts.mapProps,
    onSize: (seen) => {
      if (opts.mode !== 'grid') return;
      sized = true;
      framing = frameOn(rebase(framing, { w: seen.view.w, h: FRAME_HIGH }), seen, { grid: true });
      frame.style.blockSize = `${viewOf(framing).h}px`;
    },
  });
  const still = doc.createElement('style');
  still.textContent = '*, *::before, *::after { transition: none !important; scroll-behavior: auto !important; }';
  doc.head.appendChild(still);
  let gone = false;
  const remove = () => {
    if (gone) return;
    gone = true;
    signal?.removeEventListener('abort', remove);
    try {
      mounted.destroy();
      release(frame);
    } catch (e) {
      setTimeout(() => frame.remove(), 0);
      throw e;
    }
  };
  signal?.addEventListener('abort', remove, { once: true });
  const live = () => {
    if (!signal?.aborted) return;
    remove();
    throw stopped(signal);
  };
  const drawn = () => Boolean(doc.querySelector('.pv-stage, .pv-error'));
  if (!target.quick) {
    await waitFor(drawn, doc, DRAW_MS, signal);
    live();
    if (!drawn()) {
      remove();
      return null;
    }
    await untilFilled(() => [doc], () => !signal?.aborted);
    live();
    try {
      await atMost(doc.fonts.ready, FONTS_MS);
    } catch {
    }
    live();
    const restBy = await atRest(doc, win, REST_MS, signal, () => sized);
    live();
    return { frame, doc, win, mounted, restBy, remove };
  }
  await waitFor(drawn, doc, STAGE_MS, signal);
  live();
  if (!drawn()) {
    remove();
    return null;
  }
  const since = Date.now();
  await waitFor(() => !('wait' in frame.dataset), frame, SHOW_MS, signal, ['data-wait']);
  live();
  try {
    await atMost(doc.fonts.ready, FONTS_MS);
  } catch {
  }
  live();
  await frames(win, 2);
  const calmBy = Date.now() + MOTION_MS;
  while (Date.now() < calmBy && moving(doc)) {
    await frames(win, 1);
    live();
  }
  const left = since + SETTLE_FLOOR_MS - Date.now();
  if (left > 0) await sleep(left);
  await frames(win, 1);
  live();
  return { frame, doc, win, mounted, restBy: 0, remove };
}
