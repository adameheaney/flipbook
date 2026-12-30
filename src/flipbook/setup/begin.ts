import type { Workspace } from '../shell/live.ts';

export type Path = '' | 'new' | 'app';
export type StepId = 'agent' | 'start' | 'product' | 'feeling' | 'look' | 'folder' | 'link';
export type Begin = { full: boolean; path: Path; step: number; fresh: boolean; linking: boolean; asked: number; waited: number; at: string; name: string; words: string; parent: string; system: string; told: string; bad: boolean };

export const BEGIN: Begin = { full: false, path: '', step: 0, fresh: false, linking: false, asked: 0, waited: 0, at: '', name: '', words: '', parent: '', system: '', told: '', bad: false };
export const STEPS: Record<'new' | 'app', [StepId, string][]> = {
  new: [['agent', 'Your agent'], ['product', 'Your product'], ['feeling', 'The feeling'], ['look', 'First look']],
  app: [['agent', 'Your agent'], ['folder', 'Your app'], ['link', 'Link it']],
};
const START: [StepId, string] = ['start', 'Starting point'];
const NEEDS_PLACE = 2;

export const stepsOf = (path: 'new' | 'app', offers: boolean) => (offers && path === 'new' ? STEPS.new.toSpliced(1, 0, START) : STEPS[path]);
export const lastOpen = (path: 'new' | 'app', making: boolean, offers = false) => (making ? NEEDS_PLACE + Number(offers && path === 'new') : STEPS[path].length);

export function stepOf(begin: Begin, making: boolean, offers = false): { id: StepId | 'hello'; step: number } {
  if (!begin.path) return { id: 'hello', step: 0 };
  const step = Math.min(Math.max(1, begin.step), lastOpen(begin.path, making, offers));
  return { id: stepsOf(begin.path, offers)[step - 1][0], step };
}

export const staysOpen = ({ path, asked, linking }: Pick<Begin, 'path' | 'asked' | 'linking'>) => path === 'app' && (asked > 0 || linking);

export const isMaking = (begin: Begin, workspace: Workspace) => begin.fresh || workspace.current.isDefault;

type Keep = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const PLACE = 'flipbook.setup/';
const NEXT = 'flipbook.setup.next';
const SEEN = 'flipbook.begun';

export function createSetup(tab: Keep, browser: Keep, space: () => string) {
  const held = new Map<string, Begin>();
  const listeners = new Set<() => void>();
  let seen = read(browser, SEEN) === true;
  function read(keep: Keep, key: string): unknown {
    try {
      return JSON.parse(keep.getItem(key) ?? 'null');
    } catch {
      return null;
    }
  }
  const write = (keep: Keep, key: string, value: unknown) => {
    try {
      if (value === null) keep.removeItem(key);
      else keep.setItem(key, JSON.stringify(value));
    } catch {}
  };
  const clean = (x: unknown): Begin => {
    const given = x && typeof x === 'object' ? (x as Record<string, unknown>) : {};
    const own = Object.entries(BEGIN).map(([k, v]) => [k, typeof given[k] === typeof v ? given[k] : v]);
    const begin = Object.fromEntries(own) as Begin;
    return ['', 'new', 'app'].includes(begin.path) ? begin : BEGIN;
  };
  const tell = () => listeners.forEach((fn) => fn());
  const get = (): Begin => {
    const root = space();
    if (!root) return BEGIN;
    const known = held.get(root);
    const next = known ? null : (read(tab, NEXT) as { from?: string; begin?: unknown } | null);
    if (known) return known;
    if (next && next.from !== root) {
      write(tab, NEXT, null);
      write(tab, PLACE + (next.from ?? ''), null);
      write(tab, PLACE + root, next.begin);
    }
    const begin = clean(read(tab, PLACE + root));
    held.set(root, begin);
    return begin;
  };
  const set = (more: Partial<Begin>) => {
    const root = space();
    if (!root) return;
    const next = { ...get(), ...more };
    held.set(root, next);
    write(tab, PLACE + root, next);
    tell();
  };
  return {
    get,
    set,
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    clear: () => set(BEGIN),
    carry: (more: Partial<Begin>) => write(tab, NEXT, { from: space(), begin: { ...get(), ...more } }),
    stay: () => write(tab, NEXT, null),
    seen: () => seen,
    see() {
      seen = true;
      write(browser, SEEN, true);
      tell();
    },
  };
}
export type SetupStore = ReturnType<typeof createSetup>;

export const firstStart = (workspace: Workspace, seen: boolean) => !seen && workspace.current.isDefault && !workspace.recent.length && !workspace.missing;
