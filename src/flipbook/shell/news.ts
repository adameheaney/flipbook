export type News = { id: string; text: string; link: { label: string; url: string } | null };
export type NewsChoice = { on: boolean; closed: string[] };
type Store = Pick<Storage, 'getItem' | 'setItem'>;

const KEY = 'flipbook.news';
const MOST = 20;

function kept(store: Store): NewsChoice {
  try {
    const { on, closed } = JSON.parse(store.getItem(KEY) ?? '{}') as Partial<NewsChoice>;
    return { on: on !== false, closed: Array.isArray(closed) ? closed.filter((id) => typeof id === 'string') : [] };
  } catch {
    return { on: true, closed: [] };
  }
}

export function createNews(store: Store) {
  const listeners = new Set<() => void>();
  let now = kept(store);
  let keeps = true;
  const tell = () => listeners.forEach((fn) => fn());
  const latest = () => (keeps ? kept(store) : now);
  const put = (next: NewsChoice) => {
    now = next;
    try {
      store.setItem(KEY, JSON.stringify(now));
    } catch {
      keeps = false;
      console.warn('Flipbook could not keep your choice about news.');
    }
    tell();
  };
  return {
    get: () => now,
    reread(key: string | null) {
      if (key !== KEY) return;
      now = latest();
      tell();
    },
    turn: (on: boolean) => put({ ...latest(), on }),
    close(id: string) {
      const { on, closed } = latest();
      put({ on, closed: [...closed.filter((x) => x !== id), id].slice(-MOST) });
    },
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
  };
}
export type NewsStore = ReturnType<typeof createNews>;
