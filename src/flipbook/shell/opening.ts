import type { Run } from '../../types';
import { addressOf, parsePlace, placeOf } from './address.ts';
import { resting, shownAt, type Data } from './places.ts';

export type Start = 'activity' | 'last';
export type Last = { root: string; hash: string };
type Store = Pick<Storage, 'getItem' | 'setItem'>;

const KEY = 'flipbook.start';
const LAST = 'flipbook.last';
const TODAY = 'studio.start';

export function createStart(store: Store) {
  const listeners = new Set<() => void>();
  let start: Start = (store.getItem(KEY) ?? store.getItem(TODAY)) === 'last' ? 'last' : 'activity';
  const write = (key: string, value: string) => {
    try {
      store.setItem(key, value);
    } catch {
      return;
    }
  };
  return {
    get: () => start,
    set(next: Start) {
      start = next;
      write(KEY, next);
      listeners.forEach((fn) => fn());
    },
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    note(last: Last) {
      write(LAST, JSON.stringify(last));
    },
    opening(hash: string): Last | null {
      if (start !== 'last' || hash.replace(/^#?\/?/, '')) return null;
      try {
        const last = JSON.parse(store.getItem(LAST) ?? 'null') as Last | null;
        return typeof last?.root === 'string' && typeof last.hash === 'string' && last.hash.startsWith('#/') ? last : null;
      } catch {
        return null;
      }
    },
  };
}

const has = (runs: Run[], id: string) => runs.some((r) => r.id === id);
export function landing(last: Last, root: string, data: Data): string {
  const { place } = parsePlace(last.hash);
  const at = { ...place, version: '', round: place.room !== 'activity' && !has(data.runs, place.round) ? '' : place.round };
  return addressOf(last.root !== root || shownAt(at, data).lost ? placeOf('activity') : resting(at, data.runs));
}
export type StartStore = ReturnType<typeof createStart>;
