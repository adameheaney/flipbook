import type { Kind } from '../../types.ts';
import { isWide } from '../../kinds.ts';
import { viewSays, type Paper } from './look.ts';

export type Place = 'phone' | 'laptop';
type Single = 'light' | 'dark';
export type OtherLook = { place: Place | ''; width: number; paper: Single; label: string };

export const WIDTHS: Record<Place, number> = { phone: 390, laptop: 1440 };

export function otherLooks({ kind, width, paper, dark, without }: { kind: Kind; width: number; paper: Paper; dark: boolean; without: readonly Place[] }): OtherLook[] {
  const same: Single = paper === 'dark' ? 'dark' : 'light';
  const other: Single | '' = paper === 'both' || (paper === 'light' && !dark) ? '' : same === 'dark' ? 'light' : 'dark';
  if (!isWide(kind)) return other ? [{ place: '', width, paper: other, label: viewSays({ paper: other }).text }] : [];
  const small = width === WIDTHS.phone;
  const laptop = small || (!other && width !== WIDTHS.laptop) ? same : other;
  const looks: [Place, Single | ''][] = [['phone', small ? other : same], ['laptop', laptop]];
  return looks.flatMap(([place, theme]) => (theme && !without.includes(place) ? [{ place, width: WIDTHS[place], paper: theme, label: viewSays({ paper: theme, width: WIDTHS[place] }).text }] : []));
}

export type TokenChange = { name: string; was: string; now?: string; dark?: boolean };

export const mainFirst = (changes: TokenChange[]) => [...changes].sort((a, b) => Number(b.name.startsWith('color-')) - Number(a.name.startsWith('color-')) || a.name.split('-').length - b.name.split('-').length);

export function createLeftOut(store: Pick<Storage, 'getItem' | 'setItem'>, root: () => string) {
  const KEY = 'flipbook.look.leftOut';
  const NONE: readonly Place[] = [];
  const listeners = new Set<() => void>();
  const read = (): Record<string, Place[]> => {
    try {
      const kept = JSON.parse(store.getItem(KEY) || '{}');
      return kept && typeof kept === 'object' && !Array.isArray(kept) ? kept : {};
    } catch {
      return {};
    }
  };
  let all = read();
  const get = (): readonly Place[] => (Array.isArray(all[root()]) ? all[root()] : NONE);
  return {
    get,
    set(place: Place, out: boolean) {
      const now = get();
      if (now.includes(place) === out) return;
      all = { ...read(), [root()]: out ? [...now, place] : now.filter((p) => p !== place) };
      try {
        store.setItem(KEY, JSON.stringify(all));
      } catch {
      }
      listeners.forEach((fn) => fn());
    },
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
  };
}

export function wantedAgain(look: { get: () => { scene: number }; subscribe: (fn: () => void) => unknown }, out: { set: (place: Place, out: boolean) => void }) {
  let was = look.get().scene;
  look.subscribe(() => {
    const now = look.get().scene;
    if (now === was) return;
    was = now;
    for (const place of ['phone', 'laptop'] as const) if (WIDTHS[place] === now) out.set(place, false);
  });
}

export type LeftOut = ReturnType<typeof createLeftOut>;
