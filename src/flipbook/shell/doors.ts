export type Door = 'new-scene' | 'new-component' | 'new-rule' | 'save-system' | 'share' | 'history' | 'one';
const SOON = 10_000;

export function createDoors(clock: () => number = Date.now) {
  let asked: { door: Door; at: number } | null = null;
  const listeners = new Set<() => void>();
  return {
    get: () => asked,
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    ask(door: Door) {
      asked = { door, at: clock() };
      listeners.forEach((fn) => fn());
    },
    take(door: Door): boolean {
      if (asked?.door !== door) return false;
      const soon = clock() - asked.at < SOON;
      asked = null;
      return soon;
    },
  };
}
export type Doors = ReturnType<typeof createDoors>;
