export type Paper = 'light' | 'dark' | 'both';
export type Tab = 'details' | 'rounds' | 'versions';
export type Look = { paper: Paper; panel: boolean; tab: Tab; scene: number; part: number };
const KEY = 'flipbook.look';
const FIRST: Look = { paper: 'light', panel: true, tab: 'details', scene: 1440, part: 0 };

export const papersOf = (paper: Paper): ('light' | 'dark')[] => (paper === 'both' ? ['light', 'dark'] : [paper]);

function read(store: Pick<Storage, 'getItem'>): Look {
  try {
    const kept = JSON.parse(store.getItem(KEY) || '{}') as Partial<Look>;
    return {
      paper: ['light', 'dark', 'both'].includes(kept.paper!) ? kept.paper! : FIRST.paper,
      panel: typeof kept.panel === 'boolean' ? kept.panel : FIRST.panel,
      tab: ['details', 'rounds', 'versions'].includes(kept.tab!) ? kept.tab! : FIRST.tab,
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
