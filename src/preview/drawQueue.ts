export type Box = { left: number; top: number; right: number; bottom: number };

export function distanceToView(box: Box | null, width: number, height: number): number {
  if (!box || box.right - box.left <= 0 || box.bottom - box.top <= 0) return Infinity;
  const dx = box.right < 0 ? -box.right : box.left > width ? box.left - width : 0;
  const dy = box.bottom < 0 ? -box.bottom : box.top > height ? box.top - height : 0;
  return dx + dy;
}

export function nearestIndex<T>(items: T[], distance: (item: T) => number): number {
  let best = 0;
  let least = Infinity;
  for (let i = 0; i < items.length; i++) {
    const d = distance(items[i]);
    if (d < least) {
      least = d;
      best = i;
    }
  }
  return best;
}

export type DrawQueue<K> = { add: (key: K, run: () => unknown) => () => void; size: () => number };

export function createDrawQueue<K>(opts: { schedule: (tick: () => void) => void; distance: (key: K) => number; all?: () => boolean; spend?: number; now?: () => number }): DrawQueue<K> {
  const { spend = 0, now = () => performance.now() } = opts;
  const waiting: { key: K; run: () => unknown }[] = [];
  let planned = false;
  const plan = () => {
    if (planned || !waiting.length) return;
    planned = true;
    opts.schedule(tick);
  };
  const runOne = (item: { run: () => unknown }): unknown => {
    try {
      return item.run();
    } catch (e) {
      queueMicrotask(() => {
        throw e;
      });
    }
  };
  const rest = () => {
    planned = false;
    plan();
  };
  const drawNext = (until: number) => {
    const [next] = waiting.splice(nearestIndex(waiting, (w) => opts.distance(w.key)), 1);
    const drawn = runOne(next);
    const after = () => (waiting.length && now() < until ? drawNext(until) : rest());
    if (drawn instanceof Promise) void drawn.then(after, after);
    else after();
  };
  const tick = () => {
    if (!waiting.length || opts.all?.()) {
      planned = false;
      for (const item of waiting.splice(0)) runOne(item);
      return;
    }
    drawNext(now() + spend);
  };
  return {
    add: (key, run) => {
      const item = { key, run };
      waiting.push(item);
      plan();
      return () => {
        const i = waiting.indexOf(item);
        if (i >= 0) waiting.splice(i, 1);
      };
    },
    size: () => waiting.length,
  };
}
