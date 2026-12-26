export type Ahead = ReturnType<typeof createAhead>;

export function createAhead(soon: (run: () => void) => void) {
  const inView = new Set<object>();
  const held = new Map<object, () => void>();
  let asked = false;
  const look = () => {
    if (asked || inView.size || !held.size) return;
    asked = true;
    soon(() => {
      asked = false;
      if (inView.size) return;
      const go = [...held.values()];
      held.clear();
      for (const run of go) run();
    });
  };
  return {
    waits(key: object) {
      inView.add(key);
      held.delete(key);
    },
    settles(key: object) {
      if (inView.delete(key)) look();
    },
    hold(key: object, go: () => void) {
      if (inView.has(key)) return;
      held.set(key, go);
      look();
    },
    leaves(key: object) {
      held.delete(key);
      if (inView.delete(key)) look();
    },
  };
}
