import { deviceOf } from '../../devices.ts';

export type Paper = 'light' | 'dark' | 'both';
export type Look = { paper: Paper; panel: boolean; scene: number; part: number };
const KEY = 'flipbook.look';
const FIRST: Look = { paper: 'light', panel: true, scene: 1440, part: 0 };

export const papersOf = (paper: Paper): ('light' | 'dark')[] => (paper === 'both' ? ['light', 'dark'] : [paper]);
export const paperDrawn = (paper: Paper, one: boolean): Paper => (one && paper === 'both' ? 'light' : paper);

const THEMES: Record<Paper, string> = { light: 'light', dark: 'dark', both: 'light and dark' };

export function viewSays({ paper, one = false, board = false, width }: { paper: Paper; one?: boolean; board?: boolean; width?: number }): { text: string; short: string } {
  const theme = THEMES[paperDrawn(paper, one || board)];
  const size = board ? 'All' : width === undefined ? '' : width ? deviceOf(width).name : 'Fit';
  const text = size ? `${size}, ${theme}` : theme[0].toUpperCase() + theme.slice(1);
  return { text, short: size || text };
}

function read(store: Pick<Storage, 'getItem'>): Look {
  try {
    const kept = JSON.parse(store.getItem(KEY) || '{}') as Partial<Look>;
    return {
      paper: ['light', 'dark', 'both'].includes(kept.paper!) ? kept.paper! : FIRST.paper,
      panel: typeof kept.panel === 'boolean' ? kept.panel : FIRST.panel,
      scene: [390, 768, 1440, 1920].includes(kept.scene!) ? kept.scene! : FIRST.scene,
      part: [0, 390, 768, 1440, 1920].includes(kept.part!) ? kept.part! : FIRST.part,
    };
  } catch {
    return FIRST;
  }
}

export function createLook(store: Pick<Storage, 'getItem' | 'setItem'>) {
  let now = read(store);
  const listeners = new Set<() => void>();
  return {
    get: () => now,
    set(next: Partial<Look>) {
      now = { ...now, ...next };
      try {
        store.setItem(KEY, JSON.stringify(now));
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
export type LookStore = ReturnType<typeof createLook>;
