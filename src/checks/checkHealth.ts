import type { Finding } from './renderMath';
import { SLOW_FACTOR } from './tabClock.ts';

const BROKEN = [
  /Cannot read properties of null \(reading 'use[A-Z]\w*'\)/,
  /\bInvalid hook call\b/,
  /\bA hook is called outside a component\b/,
  /Failed to fetch dynamically imported module/i,
  /error loading dynamically imported module/i,
  /Importing a module script failed/i,
  /Outdated Optimize Dep/i,
  /Failed to load module script/i,
  /\bNetworkError\b|Failed to fetch\b/,
];

export const checkWasBroken = (findings: Finding[]) => findings.some((f) => f.rule === 'render-error' && BROKEN.some((re) => re.test(f.text)));

export const NOT_RENDERED = 'It did not render when it was checked';
export const neverDrew = (findings: Finding[]) => findings.some((f) => f.rule === 'render-error' && f.text.startsWith(NOT_RENDERED));

export const CHECK_TRIES = 4;
export const IMPORT_TRIES = 2;
export const triesFor = (imported?: boolean) => (imported ? IMPORT_TRIES : CHECK_TRIES);
export const CHECK_POOL = 4;
export const couldNotCheck = (tries = CHECK_TRIES): Finding => ({ rule: 'render-error', text: `Flipbook could not draw it to check it, ${tries} times in a row. Open it in Flipbook to see what fails, or write it again.` });
export const retryDelay = (tries: number) => Math.min(30_000, 4_000 * 2 ** Math.max(0, tries - 1));

export const PROBE_LIMIT_MS = 180_000;
export const IMPORT_LIMIT_MS = 25_000;
export const IMPORT_HEAVY_MS = 60_000;
export const BUSY_WAIT_MS = 1_000;
export const limitFor = (kind: string, imported?: boolean, slow?: boolean) => (!imported ? PROBE_LIMIT_MS : (kind === 'page' || kind === 'shell' ? IMPORT_HEAVY_MS : IMPORT_LIMIT_MS) * (slow ? SLOW_FACTOR : 1));

export class ProbeTimedOut extends Error {
  constructor(ms: number) {
    super(`The check took longer than ${Math.round(ms / 1000)} seconds`);
    this.name = 'ProbeTimedOut';
  }
}

export function withinLimit<T>(run: (signal: AbortSignal) => Promise<T>, ms = PROBE_LIMIT_MS): Promise<T> {
  const stop = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const err = new ProbeTimedOut(ms);
      stop.abort(err);
      reject(err);
    }, ms);
  });
  return Promise.race([Promise.resolve().then(() => run(stop.signal)), late]).finally(() => clearTimeout(timer));
}

export async function waitWhile(busy: () => boolean, pause: () => Promise<unknown>, ms = PROBE_LIMIT_MS, now = () => Date.now()): Promise<boolean> {
  const end = now() + ms;
  while (busy()) {
    if (now() >= end) return false;
    await pause();
  }
  return true;
}

export const idleFirst = (waiting: number, running: number) => waiting === 0 && running <= 1;

export type PoolJob = { key: string; at?: number; imported?: boolean };

export function makeChecks<J extends PoolJob>(size: number, run: (job: J) => Promise<unknown>) {
  let design: J[] = [];
  let ported: J[] = [];
  const active = new Set<string>();
  let designing = false;
  const go = (job: J, after?: () => void) => {
    active.add(job.key);
    Promise.resolve()
      .then(() => run(job))
      .catch(() => {})
      .finally(() => {
        active.delete(job.key);
        after?.();
        pump();
      });
  };
  const pump = () => {
    if (designing) return;
    if (design.length) {
      if (active.size) return;
      designing = true;
      go(design.shift()!, () => {
        designing = false;
      });
      return;
    }
    while (active.size < size && ported.length) go(ported.shift()!);
  };
  const fresh = (list: J[]) => {
    const seen = new Set(active);
    return list.filter((j) => !seen.has(j.key) && Boolean(seen.add(j.key)));
  };
  const oldestFirst = (list: J[]) => list.sort((a, b) => (a.at || 0) - (b.at || 0));
  const newestFirst = (list: J[]) => list.sort((a, b) => (b.at || 0) - (a.at || 0));
  return {
    set(jobs: J[]) {
      const list = fresh(jobs);
      design = newestFirst(list.filter((j) => !j.imported));
      ported = oldestFirst(list.filter((j) => j.imported));
      pump();
    },
    add(job: J) {
      if (active.has(job.key) || design.some((j) => j.key === job.key) || ported.some((j) => j.key === job.key)) return;
      if (job.imported) ported = oldestFirst([...ported, job]);
      else design.push(job);
      pump();
    },
    running: () => active.size,
    waiting: () => ported.length,
    designBusy: () => designing || design.length > 0,
    busy: () => active.size > 0 || design.length > 0 || ported.length > 0,
  };
}
