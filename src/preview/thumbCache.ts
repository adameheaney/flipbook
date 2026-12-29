export type ThumbLook = {
  root: string;
  dir: string;
  name: string;
  state: string;
  version: string;
  tokensAt: string;
  theme: string;
  vars: Record<string, string>;
  mode: string;
  fill: boolean;
  framed: boolean;
  shell: boolean;
};

export const THUMB_COUNT_MAX = 600;
export const THUMB_BYTES_MAX = 8 * 1024 * 1024;

const sortedVars = (vars: Record<string, string> | undefined) =>
  Object.entries(vars || {})
    .filter(([, value]) => typeof value === 'string' && value !== '')
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));

export const looseKey = (dir: string, name: string, state: string, version: string, theme: string, vars?: Record<string, string>): string => JSON.stringify([dir, name, state, version, theme, sortedVars(vars)]);

export const thumbKey = (look: ThumbLook): string =>
  JSON.stringify([looseKey(look.dir, look.name, look.state, look.version, look.theme, look.vars), look.root, look.tokensAt, look.theme, look.mode, look.fill, look.framed, look.shell]);

export type Room = { w: number; h: number };
export const sameRoom = (a: Room, b: Room, within = 1): boolean => a.w > 0 && a.h > 0 && Math.abs(a.w - b.w) <= within && Math.abs(a.h - b.h) <= within;

type Kept<T> = { loose: string; bytes: number; value: T; texts: Set<string>; at: number };

export type ThumbCache<T> = {
  get: (key: string) => T | undefined;
  older: (key: string) => T | undefined;
  sure: (key: string, same: (value: T) => boolean) => boolean;
  doubt: () => void;
  set: (key: string, loose: string, value: T, bytes: number, texts?: Iterable<string>) => boolean;
  hasLoose: (loose: string) => boolean;
  clear: () => void;
  generation: () => number;
  size: () => number;
  bytes: () => number;
};

export function createThumbCache<T>({ maxCount = THUMB_COUNT_MAX, maxBytes = THUMB_BYTES_MAX }: { maxCount?: number; maxBytes?: number } = {}): ThumbCache<T> {
  const entries = new Map<string, Kept<T>>();
  const loose = new Map<string, number>();
  const users = new Map<string, number>();
  const sizeOf = (text: string) => text.length * 2;
  let total = 0;
  let gen = 0;
  const drop = (key: string) => {
    const had = entries.get(key);
    if (!had) return;
    entries.delete(key);
    total -= had.bytes;
    for (const text of had.texts) {
      const left = (users.get(text) || 0) - 1;
      if (left > 0) users.set(text, left);
      else {
        users.delete(text);
        total -= sizeOf(text);
      }
    }
    const n = (loose.get(had.loose) || 0) - 1;
    if (n > 0) loose.set(had.loose, n);
    else loose.delete(had.loose);
  };
  return {
    get: (key) => {
      const had = entries.get(key);
      if (!had || had.at !== gen) return undefined;
      entries.delete(key);
      entries.set(key, had);
      return had.value;
    },
    older: (key) => {
      const had = entries.get(key);
      return had && had.at !== gen ? had.value : undefined;
    },
    sure: (key, same) => {
      const had = entries.get(key);
      if (!had || !same(had.value)) return false;
      had.at = gen;
      return true;
    },
    doubt: () => {
      gen += 1;
    },
    set: (key, looseOf, value, bytes, given = []) => {
      drop(key);
      const texts = new Set(given);
      const alone = [...texts].reduce((n, text) => n + sizeOf(text), bytes);
      if (!(alone >= 0) || alone > maxBytes || maxCount < 1) return false;
      entries.set(key, { loose: looseOf, bytes, value, texts, at: gen });
      loose.set(looseOf, (loose.get(looseOf) || 0) + 1);
      total += bytes;
      for (const text of texts) {
        const n = users.get(text) || 0;
        if (!n) total += sizeOf(text);
        users.set(text, n + 1);
      }
      while (entries.size > maxCount || total > maxBytes) drop(entries.keys().next().value as string);
      return true;
    },
    hasLoose: (looseOf) => loose.has(looseOf),
    clear: () => {
      entries.clear();
      loose.clear();
      users.clear();
      total = 0;
      gen += 1;
    },
    generation: () => gen,
    size: () => entries.size,
    bytes: () => total,
  };
}
