export function createCheer() {
  let count = 0;
  const listeners = new Set<() => void>();
  return {
    get: () => count,
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    now() {
      count += 1;
      listeners.forEach((fn) => fn());
    },
  };
}
export type Cheer = ReturnType<typeof createCheer>;
