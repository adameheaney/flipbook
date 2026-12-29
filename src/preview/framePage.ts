import { oncePerRefresh } from '../designs/clock.ts';
import { blockedCalls } from './networkGuard.ts';

const LEAVES = new Set(['assign', 'replace', 'reload']);

export function frameLocation(win: Window): Location {
  const real = win.location;
  const lead = (to: unknown) => (win as Window & { __flipbookLead?: (to: string) => void }).__flipbookLead?.(String(to));
  const stopped = (to: unknown) => void blockedCalls.push({ kind: 'navigation', method: 'GET', url: String(to) });
  const hashOf = (to: unknown) => (/^#/.test(String(to)) ? String(to) : null);
  const go = (to: unknown) => {
    const hash = hashOf(to);
    if (hash !== null) real.hash = hash;
    else {
      stopped(to);
      lead(to);
    }
  };
  return new Proxy({} as Location, {
    get: (_, key) => {
      if (LEAVES.has(String(key))) return key === 'reload' ? () => stopped(real.href) : go;
      if (key === 'toString' || key === 'valueOf' || key === Symbol.toPrimitive) return () => real.href;
      const value = (real as unknown as Record<PropertyKey, unknown>)[key];
      return typeof value === 'function' ? value.bind(real) : value;
    },
    set: (_, key, value) => {
      if (key === 'hash') real.hash = String(value);
      else if (key === 'href') go(value);
      else stopped(value);
      return true;
    },
    has: (_, key) => key in real,
  });
}

const OWN = 'flipbook-app:';

export function frameStorage(win: Record<string, unknown>, which: 'localStorage' | 'sessionStorage'): Storage | undefined {
  let real: Storage;
  try {
    real = win[which] as Storage;
    if (!real) return undefined;
  } catch {
    return undefined;
  }
  const keys = () => Array.from({ length: real.length }, (_, i) => real.key(i) ?? '').filter((k) => k.startsWith(OWN)).map((k) => k.slice(OWN.length));
  const api = {
    getItem: (k: string) => real.getItem(OWN + k),
    setItem: (k: string, v: string) => real.setItem(OWN + k, String(v)),
    removeItem: (k: string) => real.removeItem(OWN + k),
    clear: () => keys().forEach((k) => real.removeItem(OWN + k)),
    key: (i: number) => keys()[i] ?? null,
  };
  return new Proxy(api as unknown as Storage, {
    get: (target, key) => (key === 'length' ? keys().length : key in target ? (target as unknown as Record<PropertyKey, unknown>)[key] : typeof key === 'string' ? (api.getItem(key) ?? undefined) : undefined),
    set: (_, key, value) => {
      api.setItem(String(key), value);
      return true;
    },
    deleteProperty: (_, key) => {
      api.removeItem(String(key));
      return true;
    },
    has: (target, key) => key in target || (typeof key === 'string' && api.getItem(key) !== null),
    ownKeys: () => keys(),
    getOwnPropertyDescriptor: (_, key) => (typeof key === 'string' && api.getItem(key) !== null ? { configurable: true, enumerable: true, writable: true, value: api.getItem(key) } : undefined),
  });
}

type Timed = Window & typeof globalThis & { __flipbookTimers?: () => void; __flipbookDue?: Map<number, number> };

export function dueWithin(win: Window, ms: number): boolean {
  const by = performance.now() + ms;
  return [...((win as Timed).__flipbookDue?.values() ?? [])].some((at) => at <= by);
}

const OWN_POLL_MS = 150;

export function watchDue(win: Window, least = OWN_POLL_MS): void {
  const page = win as Timed;
  if (page.__flipbookDue) return;
  const due = (page.__flipbookDue = new Map<number, number>());
  const [setTimeout, clearTimeout] = [page.setTimeout, page.clearTimeout];
  page.setTimeout = ((fn: TimerHandler, ms?: number, ...rest: unknown[]) => {
    if (typeof fn !== 'function' || !(Number(ms) >= least)) return setTimeout.call(page, fn, ms, ...rest);
    const id: number = setTimeout.call(page, (...args: unknown[]) => (due.delete(id), (fn as (...a: unknown[]) => void)(...args)), ms, ...rest) as unknown as number;
    due.set(id, performance.now() + Number(ms));
    return id;
  }) as unknown as typeof page.setTimeout;
  page.clearTimeout = (id) => {
    due.delete(Number(id));
    clearTimeout.call(page, id);
  };
}

export function trackTimers(win: Window): () => void {
  const page = win as Timed;
  if (page.__flipbookTimers) return page.__flipbookTimers;
  oncePerRefresh(page);
  const timers = new Set<number>();
  const frames = new Set<number>();
  const due = (page.__flipbookDue = new Map<number, number>());
  const [setTimeout, setInterval, raf] = [page.setTimeout, page.setInterval, page.requestAnimationFrame];
  page.setTimeout = ((fn: TimerHandler, ms?: number, ...rest: unknown[]) => {
    const id: number = setTimeout.call(page, typeof fn === 'function' ? (...args: unknown[]) => (timers.delete(id), due.delete(id), (fn as (...a: unknown[]) => void)(...args)) : fn, ms, ...rest) as unknown as number;
    timers.add(id);
    if (typeof fn === 'function') due.set(id, performance.now() + (Number(ms) || 0));
    return id;
  }) as unknown as typeof page.setTimeout;
  page.setInterval = ((fn: TimerHandler, ms?: number, ...rest: unknown[]) => {
    const id = setInterval.call(page, fn, ms, ...rest) as unknown as number;
    timers.add(id);
    return id;
  }) as unknown as typeof page.setInterval;
  page.requestAnimationFrame = (fn) => {
    const id = raf.call(page, (at) => {
      frames.delete(id);
      fn(at);
    });
    frames.add(id);
    return id;
  };
  const forgetting = <T>(ids: Set<number>, cancel: (id: T) => void) => (id: T) => {
    ids.delete(Number(id));
    if (ids === timers) due.delete(Number(id));
    cancel.call(page, id);
  };
  const [clearTimeout, clearInterval, cancelFrame] = [page.clearTimeout, page.clearInterval, page.cancelAnimationFrame];
  page.clearTimeout = forgetting(timers, clearTimeout);
  page.clearInterval = forgetting(timers, clearInterval);
  page.cancelAnimationFrame = forgetting(frames, cancelFrame);
  page.__flipbookTimers = () => {
    for (const id of timers) clearInterval.call(page, id);
    for (const id of frames) cancelFrame.call(page, id);
    timers.clear();
    due.clear();
    frames.clear();
  };
  return page.__flipbookTimers;
}
