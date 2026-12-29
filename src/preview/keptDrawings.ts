type Drawing = { getExtension?: (name: string) => { loseContext: () => void } | null };
type Canvas = { getContext: (this: object, kind: string, options?: object) => unknown };
export type CanvasPage = { HTMLCanvasElement: { prototype: Canvas } };

export const DRAWINGS_MAX = 8;
const isWebGL = (kind: string) => /^(experimental-)?webgl2?$/.test(kind);

export function createDrawings(most = DRAWINGS_MAX) {
  const held = new Map<object, Set<Drawing>>();
  const booked = new Map<object, number>();
  const waiting = new Map<object, () => boolean>();
  const asked = new WeakMap<object, Set<object>>();
  const refused = new WeakSet<object>();
  const resting = new WeakSet<object>();
  const kept = new WeakSet<object>();
  const drawn = new WeakSet<object>();
  const live = () => [...new Set([...held.keys(), ...booked.keys()])].reduce((n, page) => n + Math.max(held.get(page)?.size ?? 0, booked.get(page) ?? 0), 0);
  const next = () => {
    for (const [page, start] of [...waiting]) {
      const wants = Math.max(1, asked.get(page)?.size ?? 0);
      const now = live();
      if (waiting.get(page) !== start || (now && now + wants > most)) continue;
      waiting.delete(page);
      asked.delete(page);
      refused.delete(page);
      resting.delete(page);
      booked.set(page, wants);
      if (!start()) booked.delete(page);
    }
  };
  const release = (page: object) => {
    for (const drawing of held.get(page) ?? []) drawing.getExtension?.('WEBGL_lose_context')?.loseContext();
    held.delete(page);
    booked.delete(page);
    refused.delete(page);
    waiting.delete(page);
  };
  return {
    keep(page: CanvasPage) {
      if (kept.has(page)) return;
      kept.add(page);
      const canvas = page.HTMLCanvasElement.prototype;
      const real = canvas.getContext;
      canvas.getContext = function (kind, options) {
        if (!isWebGL(String(kind)) || drawn.has(this)) return real.call(this, kind, options);
        asked.set(page, (asked.get(page) ?? new Set<object>()).add(this));
        const own = held.get(page) ?? new Set<Drawing>();
        const full = own.size >= (booked.get(page) ?? 0) && live() >= most && live() > own.size;
        if (resting.has(page) || full) {
          refused.add(page);
          return null;
        }
        const drawing = real.call(this, kind, { ...options, preserveDrawingBuffer: true }) as Drawing | null;
        if (!drawing) return drawing;
        drawn.add(this);
        held.set(page, own.add(drawing));
        return drawing;
      };
    },
    refused: (page: object) => refused.has(page),
    settled(page: object) {
      if (booked.delete(page)) next();
    },
    rest(page: object) {
      release(page);
      resting.add(page);
      next();
    },
    letGo(page: object) {
      release(page);
      resting.delete(page);
      asked.delete(page);
      next();
    },
    whenRoom(page: object, start: () => boolean) {
      waiting.set(page, start);
      next();
    },
  };
}

export const drawings = createDrawings();
