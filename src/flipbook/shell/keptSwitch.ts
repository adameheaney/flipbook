type Store = Pick<Storage, 'getItem' | 'setItem'>;

export function createKeptSwitch(store: Store, name: string, about: string) {
  const listeners = new Set<() => void>();
  const kept = () => {
    try {
      return store.getItem(name) !== 'off';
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
      if (key === name) put(kept());
    },
    turn(next: boolean) {
      try {
        store.setItem(name, next ? 'on' : 'off');
      } catch {
        console.warn(`Flipbook could not keep your choice about ${about}.`);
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
export type KeptSwitch = ReturnType<typeof createKeptSwitch>;
