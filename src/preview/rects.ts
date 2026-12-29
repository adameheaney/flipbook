export type Rect = { left: number; top: number; right: number; bottom: number };
export type Pads = { top: number; right: number; bottom: number; left: number };
export type Size = { w: number; h: number };

export const NO_PADS: Pads = { top: 0, right: 0, bottom: 0, left: 0 };

const whole = (n: number) => (Number.isFinite(n) && n > 0 ? Math.ceil(n - 0.01) : 0);

export function unionRects(rects: (Rect | null | undefined)[]): Rect | null {
  let out: Rect | null = null;
  for (const r of rects) {
    if (!r || r.right - r.left <= 0 || r.bottom - r.top <= 0) continue;
    out = out ? { left: Math.min(out.left, r.left), top: Math.min(out.top, r.top), right: Math.max(out.right, r.right), bottom: Math.max(out.bottom, r.bottom) } : { ...r };
  }
  return out;
}

export function clipRect(rect: Rect, clip: Rect): Rect {
  return { left: Math.max(rect.left, clip.left), top: Math.max(rect.top, clip.top), right: Math.min(rect.right, clip.right), bottom: Math.min(rect.bottom, clip.bottom) };
}

export const NO_CLIP: Rect = { left: -Infinity, top: -Infinity, right: Infinity, bottom: Infinity };

export type View = Size & { anchor: Rect };

export const viewSpans = (box: Rect, view: Size, size?: Size) => ({
  wide: (box.left <= 1 && box.right >= view.w - 1) || (size !== undefined && size.w >= view.w - 1),
  tall: (box.top <= 1 && box.bottom >= view.h - 1) || (size !== undefined && size.h >= view.h - 1),
});

export function viewReach(box: Rect, view: View, size?: Size): Rect | null {
  const { wide, tall } = viewSpans(box, view, size);
  if (wide && tall) return null;
  const { anchor } = view;
  return { left: wide ? anchor.left : box.left, right: wide ? anchor.right : box.right, top: tall ? anchor.top : box.top, bottom: tall ? anchor.bottom : box.bottom };
}

export function beyond(base: Rect, rect: Rect | null): Pads {
  if (!rect) return NO_PADS;
  return { top: whole(base.top - rect.top), right: whole(rect.right - base.right), bottom: whole(rect.bottom - base.bottom), left: whole(base.left - rect.left) };
}

export const anyPast = (p: Pads) => p.top > 0 || p.right > 0 || p.bottom > 0 || p.left > 0;
export const expand = (rect: Rect, pads: Pads): Rect => ({ left: rect.left - pads.left, top: rect.top - pads.top, right: rect.right + pads.right, bottom: rect.bottom + pads.bottom });
export const outset = (rect: Rect, by: number): Rect => expand(rect, { top: by, right: by, bottom: by, left: by });

export const FRAME_EDGE_MAX = 12;
export const FRAME_EDGE_SHARE = 0.04;
export const frameEdge = (side: number) => Math.min(FRAME_EDGE_MAX, Math.max(0, side) * FRAME_EDGE_SHARE);

export function fitScale(room: Size, rect: Rect): number {
  const w = rect.right - rect.left;
  const h = rect.bottom - rect.top;
  const freeW = room.w - 2 * frameEdge(room.w);
  const freeH = room.h - 2 * frameEdge(room.h);
  if (!(w > 0) || !(h > 0) || !(freeW > 0) || !(freeH > 0)) return 1;
  return Math.min(1, freeW / w, freeH / h);
}

const hundredths = (n: number) => Math.round(n * 100) / 100 || 0;

export function centerShift(room: Size, rect: Rect): { x: number; y: number } {
  return { x: hundredths(room.w / 2 - (rect.left + rect.right) / 2), y: hundredths(room.h / 2 - (rect.top + rect.bottom) / 2) };
}

export const allInPlace = (positions: string[]) => positions.length > 0 && positions.every((at) => at === 'static' || at === 'relative');
