type Keep = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export function createDrafts(keep: Keep, space: () => string) {
  const held = new Map<string, unknown>();
  const listeners = new Set<() => void>();
  const placeOf = (key: string) => `flipbook.draft/${space()}/${key}`;
  return {
    get<T>(key: string): T | null {
      const place = placeOf(key);
      if (!held.has(place)) {
        let kept: unknown = null;
        try {
          kept = JSON.parse(keep.getItem(place) ?? 'null');
        } catch {
          kept = null;
        }
        held.set(place, kept);
      }
      return held.get(place) as T | null;
    },
    set<T>(key: string, draft: T | null) {
      const place = placeOf(key);
      held.set(place, draft);
      try {
        if (draft === null) keep.removeItem(place);
        else keep.setItem(place, JSON.stringify(draft));
      } catch {}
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
export type Drafts = ReturnType<typeof createDrafts>;
