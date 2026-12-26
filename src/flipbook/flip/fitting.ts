const GROW = 1.7;
const LEAST = 0.1;
const EDGES = 28;
const SCROLLBAR = 24;

type Size = { w: number; h: number };

export const growIn = (room: Size, { w, h }: Size) => (w && h ? Math.max(1, Math.min(GROW, (room.w * 0.6) / w, (room.h * 0.6) / h)) : 1);
export const cutOff = (room: number, zoom: number, wide: number) => wide + EDGES > room / zoom + 1;
export const zoomToFit = (room: number, wide: number) => (room && wide ? Math.max(LEAST, room / (wide + EDGES + SCROLLBAR)) : Infinity);

const BETWEEN = 16;
const PHONE = 600;

export function deckFit(width: number, tall: number, both: boolean): { maxInlineSize: number; maxBlockSize?: string; aspectRatio?: string } | undefined {
  if (!width || width >= 1000) return undefined;
  const wide = both ? width * 2 + BETWEEN : width;
  if (!tall || width >= PHONE) return { maxInlineSize: wide };
  return { maxInlineSize: wide, maxBlockSize: `min(${tall}px, (100cqi - 2 * var(--page-padding)) * ${tall} / ${wide})`, aspectRatio: `${wide} / ${tall}` };
}

export type Wide = { of: string; w: number };

export function nextWide(was: Wide, of: string, seen: number, cut: boolean): Wide {
  if (was.of !== of && was.w) return { of, w: Math.abs(seen - was.w) <= 1 ? was.w : 0 };
  return cut && !was.w ? { of, w: seen } : was;
}
