type Drawing = { getExtension?: (name: string) => { loseContext: () => void } | null };
type Canvas = { getContext: (this: unknown, kind: string, options?: object) => unknown };
export type CanvasPage = { HTMLCanvasElement: { prototype: Canvas } };

export const DRAWINGS_MAX = 8;
const isWebGL = (kind: string) => /^(experimental-)?webgl2?$/.test(kind);

export function createDrawings(most = DRAWINGS_MAX) {
  const held = new Map<object, Set<Drawing>>();
  const refused = new WeakSet<object>();
  const kept = new WeakSet<object>();
  let waiting: (() => boolean)[] = [];
  const live = () => [...held.values()].reduce((n, own) => n + own.size, 0);
  const next = () => {
    while (waiting.length && live() < most) if (waiting.shift()!()) return;
  };
  return {
    keep(page: CanvasPage) {
      if (kept.has(page)) return;
      kept.add(page);
      const canvas = page.HTMLCanvasElement.prototype;
      const real = canvas.getContext;
      canvas.getContext = function (kind, options) {
        if (!isWebGL(String(kind))) return real.call(this, kind, options);
        const own = held.get(page) ?? new Set<Drawing>();
        if (live() >= most && live() > own.size) {
          refused.add(page);
          return null;
        }
        const drawing = real.call(this, kind, { ...options, preserveDrawingBuffer: true }) as Drawing | null;
        if (drawing) held.set(page, own.add(drawing));
        return drawing;
      };
    },
    holds: (page: object) => held.has(page),
    refused: (page: object) => refused.has(page),
    letGo(page: object) {
      for (const drawing of held.get(page) ?? []) drawing.getExtension?.('WEBGL_lose_context')?.loseContext();
      held.delete(page);
      refused.delete(page);
      next();
    },
    whenRoom(start: () => boolean) {
      waiting.push(start);
      next();
    },
  };
}

export const drawings = createDrawings();
