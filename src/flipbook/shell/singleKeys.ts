type Store = Pick<Storage, 'getItem' | 'setItem'>;

const KEY = 'flipbook.singleKeys';

export const isSingle = (keys: string) => keys.length === 1;

export function createSingleKeys(store: Store) {
  const listeners = new Set<() => void>();
  const kept = () => {
    try {
      return store.getItem(KEY) !== 'off';
    } catch {
      return true;
    }
  };
  let on = kept();
  const put = (next: boolean) => {
    on = next;
    listeners.forEach((fn) => fn());
  };
  return {
    get: () => on,
    reread: (key: string | null) => {
      if (key === KEY) put(kept());
    },
    turn(next: boolean) {
      try {
        store.setItem(KEY, next ? 'on' : 'off');
      } catch {
        console.warn('Flipbook could not keep your choice about single-key shortcuts.');
      }
      put(next);
    },
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
  };
}
export type SingleKeys = ReturnType<typeof createSingleKeys>;
