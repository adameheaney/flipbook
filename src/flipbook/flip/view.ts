export type View = { x: number; y: number; k: number };
export type Rect = { x: number; y: number; w: number; h: number };
export type Room = { w: number; h: number };

export const LEAST = 0.08;
export const MOST = 3;
export const STEP = 1.3;
const EDGE = 24;
const CLOSEST = 1.2;
const READABLE = 0.2;
const held = (k: number, least = LEAST, most = MOST) => Math.max(least, Math.min(most, k));

export function zoomBy(v: View, by: number, at: { x: number; y: number }): View {
  const k = held(v.k * by);
  return { k, x: at.x - (at.x - v.x) * (k / v.k), y: at.y - (at.y - v.y) * (k / v.k) };
}

export function viewOn(rect: Rect, room: Room, how: 'fit' | 'center', now: number): View {
  const k = how === 'center' ? Math.max(now, READABLE) : held(Math.min((room.w - 2 * EDGE) / rect.w, (room.h - 2 * EDGE) / rect.h), LEAST, CLOSEST);
  return { k, x: room.w / 2 - (rect.x + rect.w / 2) * k, y: room.h / 2 - (rect.y + rect.h / 2) * k };
}

export const wheelZoom = (deltaY: number) => Math.exp(-Math.max(-40, Math.min(40, deltaY)) * 0.006);

type Box = { x: number; y: number; w: number; h: number };
export function around(boxes: Box[]): Box {
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  return { x, y, w: Math.max(...boxes.map((b) => b.x + b.w)) - x, h: Math.max(...boxes.map((b) => b.y + b.h)) - y };
}
