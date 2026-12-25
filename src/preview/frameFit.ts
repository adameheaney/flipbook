import { DEFAULT_DEVICE, screenHeight } from '../devices.ts';
import { beyond, clipRect, expand, fitScale, NO_PADS, outset, unionRects, type Pads, type Rect, type Size } from './rects.ts';

export const EDGE = 14;
export const HIGH_MAX = 20_000;
export const WIDE_MAX = 2400;
export const FIT_LEAST = 600;
export const ROOM_ABOVE = 24;
const NEAR = 2;

export const THUMB_SCREEN: Size = { w: DEFAULT_DEVICE, h: screenHeight(DEFAULT_DEVICE) };

export function screenFor(width: number, device = 0): Size {
  if (device) return { w: device, h: screenHeight(device) };
  return { w: width, h: Math.min(screenHeight(width), Math.max(FIT_LEAST, Math.round((width * THUMB_SCREEN.h) / THUMB_SCREEN.w))) };
}

export type Extent = { draw: number; view: Size; down: number; flow: Rect | null; all: Rect | null; whole: boolean; used: boolean };

type Seen = Pick<Extent, 'flow' | 'all' | 'whole'>;
type Axis = 'free' | 'asked' | 'held' | 'tied';
export type Framing = { base: Size; draw: number; wide: number; high: number; across: Axis; tall: Axis; over: '' | 'screen' | 'scroll'; pads: Pads; crop: Rect | null; float: Rect | null; placing: boolean; seen: Seen | null };

export const startFraming = (base: Size): Framing => ({ base, draw: 0, wide: 0, high: 0, across: 'free', tall: 'free', over: '', pads: NO_PADS, crop: null, float: null, placing: false, seen: null });
export const restartFraming = (f: Framing): Framing => ({ ...startFraming(f.base), crop: f.crop });

export const nextFraming = (f: Framing, kept?: Framing): Framing => ({ ...(kept && kept.base.w === f.base.w && kept.base.h === f.base.h ? kept : f), draw: -1, placing: false });

const near = (a: Rect | null, b: Rect | null) => a === b || Boolean(a && b && !off(a.left, b.left) && !off(a.top, b.top) && !off(a.right, b.right) && !off(a.bottom, b.bottom));
const alike = (a: Seen | null, b: Seen) => Boolean(a && a.whole === b.whole && near(a.flow, b.flow) && near(a.all, b.all));

export function rebase(f: Framing, base: Size): Framing {
  if (f.base.w === base.w && f.base.h === base.h) return f;
  return { ...f, base, draw: -1, wide: 0, across: 'free' };
}

export const viewOf = (f: Framing): Size => ({ w: f.wide || f.base.w, h: f.high || f.base.h });

const off = (a: number, b: number) => Math.abs(a - b) > NEAR;
const all = ({ w, h }: Size): Rect => ({ left: 0, top: 0, right: w, bottom: h });
const same = (a: Framing, b: Framing) => (JSON.stringify(a) === JSON.stringify(b) ? a : b);

function neededWidth(w: number, flow: Rect | null, reach: Rect): number {
  if (flow && flow.right > w + 1) return Math.ceil(Math.max(flow.right, reach.right) + EDGE);
  return Math.ceil(w + 2 * (Math.max(-reach.left, reach.right - w) + EDGE));
}

export type FrameRules = { tight?: boolean; grid?: boolean; fixed?: boolean };

export function frameOn(was: Framing, e: Extent, { tight = false, grid = false, fixed = grid }: FrameRules = {}): Framing {
  const view = viewOf(was);
  if (off(e.view.w, view.w) || off(e.view.h, view.h)) return was;
  const fresh = e.draw !== was.draw;
  if (fresh && !e.used && (was.wide || was.high)) return alike(was.seen, e) ? { ...was, draw: e.draw, placing: false } : { ...startFraming(was.base), draw: e.draw, crop: was.crop, placing: true };
  const asking = !e.used && (fresh || was.placing);
  const seen = !asking ? was.seen : { flow: e.flow, all: e.all, whole: e.whole };
  const f: Framing = fresh ? { ...was, draw: e.draw, across: 'free', tall: was.high ? 'held' : 'free', over: '', placing: false, seen } : { ...was, over: '', placing: false, seen };
  const screen = all(view);
  const shown = (change: Partial<Framing>) => same(was, { ...f, crop: screen, float: null, ...change });
  const rest = e.used ? e.flow : unionRects([e.flow, e.all]);
  const height = e.flow ? e.flow.bottom - e.flow.top : 0;

  if (!grid && f.tall === 'free' && height && !off(height, view.h)) f.tall = 'tied';

  if (!fixed && !e.used && rest && !e.whole) {
    const width = e.flow ? e.flow.right - e.flow.left : 0;
    if (rest.left < -1 || rest.right > view.w + 1) {
      if (f.across === 'free' && off(width, view.w)) {
        const wide = Math.min(WIDE_MAX, neededWidth(view.w, e.flow, rest));
        if (wide > view.w) return { ...f, wide, across: wide === WIDE_MAX ? 'held' : 'asked', placing: asking, seen: null };
      } else if (f.across === 'asked') return { ...f, wide: 0, across: 'tied', placing: asking, seen: null };
    } else if (f.across === 'asked') f.across = 'held';
  }

  const bottom = rest ? rest.bottom + e.down : 0;
  const past = bottom > view.h + 1;
  const filled = !fresh && was.over === 'screen';
  if (f.tall === 'tied' && (filled || past || height >= view.h - 2 * EDGE)) return shown({ over: 'screen' });
  if (past && (!e.whole || grid)) {
    if (fresh && f.high) return shown({ high: 0, tall: 'free', crop: all(f.base), placing: asking, seen: null });
    if (f.tall === 'free') {
      const high = Math.min(HIGH_MAX, Math.ceil(bottom + EDGE));
      return shown({ high, tall: high === HIGH_MAX ? 'held' : 'asked', crop: all({ w: view.w, h: high }), placing: asking, seen: null });
    }
    if (f.tall === 'asked') return shown({ high: 0, tall: 'tied', over: 'screen', crop: all(f.base), placing: asking, seen: null });
  } else if (!past && f.tall === 'asked') f.tall = 'held';
  if (past || (e.whole && !(tight && e.all))) return shown({ over: past ? 'scroll' : '' });

  const anchor = e.whole ? e.all : e.flow || e.all;
  if (!anchor) return same(was, { ...f, crop: null, float: null });
  if (!e.used) f.pads = e.whole ? NO_PADS : beyond(anchor, e.all);
  else if (e.all) {
    const above = Math.ceil(anchor.top - f.pads.top - e.all.top);
    if (above > ROOM_ABOVE) f.pads = { ...f.pads, top: f.pads.top + above };
  }
  const held = clipRect(outset(expand(anchor, f.pads), EDGE), screen);
  const crop = { ...held, left: 0, right: view.w };
  const reach = e.used && e.all ? clipRect(outset(e.all, EDGE), screen) : null;
  return same(was, { ...f, crop, float: reach && (reach.top < crop.top || reach.bottom > crop.bottom) ? reach : null });
}

export function frameThumb(f: Framing, e: Extent, device = 0): Framing {
  const view = viewOf(f);
  if (off(e.view.w, view.w)) return f;
  if (device) {
    if (f.across !== 'free' || !e.flow || e.flow.right <= view.w + 1) return f;
    return { ...f, across: 'held', wide: Math.min(WIDE_MAX, Math.ceil(e.flow.right)) };
  }
  if (!e.whole) return f.high ? startFraming(f.base) : f;
  if (!f.high) return { ...f, across: 'held', tall: 'held', wide: THUMB_SCREEN.w, high: THUMB_SCREEN.h };
  return same(f, { ...f, crop: clipRect(e.all || all(view), all(view)) });
}

export type Placed = { width: number | null; height: number | null; scale: number; x: number; y: number };

export function fillFrame({ box, device = 0, need = 0 }: { box: Size; device?: number; need?: number }): Placed {
  const width = Math.max(device, need);
  if (!width || !box.w || (!device && width <= box.w)) return { width: device || null, height: null, scale: 1, x: 0, y: 0 };
  const scale = Math.min(1, box.w / width);
  return { width, height: box.h ? Math.round(box.h / scale) : null, scale, x: Math.max(0, Math.round((box.w - width * scale) / 2)), y: 0 };
}

export function thumbFrame(box: Size, f: Framing): Placed {
  const view = viewOf(f);
  const rect = f.crop || all(view);
  const scale = fitScale(box, rect);
  return { width: view.w, height: view.h, scale, x: box.w / 2 - ((rect.left + rect.right) / 2) * scale, y: box.h / 2 - ((rect.top + rect.bottom) / 2) * scale };
}

export type FrameLook = { zoom?: number; inlineSize?: number; transform?: string; transformOrigin?: string };

export function frameLook({ width, scale, x, y }: Placed, passive: boolean, density = 1): FrameLook {
  if (passive || !width || scale >= 1) return scale < 1 || x || y ? { transform: `translate(${x}px, ${y}px) scale(${scale})`, transformOrigin: '0 0' } : {};
  const drawn = Math.max(1, Math.round(width * scale));
  const zoom = Math.ceil(drawn * density - 0.001) / (width * density);
  return { zoom, inlineSize: drawn / zoom, ...(x || y ? { transform: `translate(${x / zoom}px, ${y / zoom}px)` } : null) };
}

export type Cropped = Placed & { boxHeight: number; window: { x: number; y: number; w: number; h: number }; cut: string };

export function cropFrame(boxWidth: number, f: Framing, least = 0): Cropped {
  const view = viewOf(f);
  const scale = Math.min(1, boxWidth / view.w || 1);
  const middle = f.crop ? (f.crop.top + f.crop.bottom) / 2 : view.h / 2;
  const height = Math.max(least, f.crop ? f.crop.bottom - f.crop.top : 0);
  const top = middle - height / 2;
  const boxHeight = Math.ceil(height * scale);
  const width = view.w * scale;
  const x = Math.max(0, Math.round((boxWidth - width) / 2));
  const up = f.float ? Math.min(0, Math.floor((f.float.top - top) * scale)) : 0;
  const down = f.float ? Math.max(boxHeight, Math.ceil((f.float.bottom - top) * scale)) : boxHeight;
  const block = (l: number, t: number, r: number, b: number) => `M${l} ${t}H${r}V${b}H${l}Z`;
  const cut = f.float ? `path("${block(0, -up, Math.ceil(width), boxHeight - up)}${block(Math.floor(f.float.left * scale), 0, Math.ceil(f.float.right * scale), down - up)}")` : '';
  return { width: view.w, height: view.h, scale, x: 0, y: Math.round(-top * scale) - up, boxHeight, window: { x, y: up, w: width, h: down - up }, cut };
}
