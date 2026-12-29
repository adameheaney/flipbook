export type Kept<T> = { data: T | null; error: string };

const today = () => new Date().toDateString();

export function createKept<T>(read: () => Promise<T>) {
  let now: Kept<T> = { data: null, error: '' };
  let day = today();
  let asked = 0;
  const listeners = new Set<() => void>();
  const put = (next: Kept<T>) => {
    now = next;
    day = today();
    listeners.forEach((fn) => fn());
  };
  return {
    get: () => now,
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    async load() {
      const mine = ++asked;
      try {
        const data = await read();
        if (mine === asked && (data !== now.data || now.error || day !== today())) put({ data, error: '' });
      } catch (e) {
        if (mine === asked) put({ ...now, error: e instanceof TypeError ? 'Flipbook didn’t answer.' : e instanceof Error ? e.message : String(e) });
      }
    },
  };
}
export type KeptStore<T> = ReturnType<typeof createKept<T>>;
