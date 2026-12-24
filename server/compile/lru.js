export function lru(most, sizeOf = () => 1, mostSize = Infinity) {
  const map = new Map();
  let size = 0;
  const drop = (k) => {
    if (!map.has(k)) return;
    size -= sizeOf(map.get(k));
    map.delete(k);
  };
  return {
    get(k) {
      if (!map.has(k)) return undefined;
      const v = map.get(k);
      map.delete(k);
      map.set(k, v);
      return v;
    },
    peek: (k) => map.get(k),
    has: (k) => map.has(k),
    set(k, v) {
      drop(k);
      map.set(k, v);
      size += sizeOf(v);
      for (const old of map.keys()) {
        if (map.size <= most && size <= mostSize) break;
        if (old !== k) drop(old);
      }
    },
    delete: drop,
    entries: () => [...map.entries()],
    clear() {
      map.clear();
      size = 0;
    },
    get size() {
      return map.size;
    },
    get bytes() {
      return size;
    },
  };
}
