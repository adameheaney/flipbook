import { framedLayers, layersIn, type OpenLayer } from './openLayers.ts';
import { clipRect, NO_CLIP, unionRects, viewReach, viewSpans, type Rect } from './rects.ts';

export const rectOf = (el: Element): Rect => {
  const b = el.getBoundingClientRect();
  return { left: b.left, top: b.top, right: b.right, bottom: b.bottom };
};

const OUT_OF_FLOW = (position: string) => position === 'absolute' || position === 'fixed';

export const inFlow = (stage: Element, win: Window): Element[] =>
  Array.from(stage.children).filter((el) => {
    const cs = win.getComputedStyle(el);
    return cs.display !== 'none' && !OUT_OF_FLOW(cs.position);
  });

export const restingRect = (stage: Element, win: Window): Rect | null => unionRects(inFlow(stage, win).map(rectOf));

const SOLID = new Set(['img', 'svg', 'canvas', 'video', 'iframe', 'input', 'textarea', 'select', 'progress', 'meter', 'object', 'embed']);
const CLEAR = /^transparent$|^rgba\(0, 0, 0, 0\)$|\/ 0\)$/;
const EDGES = ['borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth'] as const;

function paints(el: Element, cs: CSSStyleDeclaration, win: Window): boolean {
  if (SOLID.has(el.tagName.toLowerCase())) return true;
  if (!CLEAR.test(cs.backgroundColor) || cs.backgroundImage !== 'none' || cs.boxShadow !== 'none') return true;
  if (EDGES.some((k) => parseFloat(cs[k]) > 0)) return true;
  if (Array.from(el.childNodes).some((n) => n.nodeType === 3 && (n.textContent || '').trim())) return true;
  return ['::before', '::after'].some((p) => {
    const content = win.getComputedStyle(el, p).content;
    return Boolean(content) && content !== 'none' && content !== 'normal';
  });
}

const sameRect = (a: Rect, b: Rect) => Math.abs(a.left - b.left) <= 1 && Math.abs(a.top - b.top) <= 1 && Math.abs(a.right - b.right) <= 1 && Math.abs(a.bottom - b.bottom) <= 1;
const isModal = (el: Element) => el.tagName.toLowerCase() === 'dialog' && el.matches(':modal');

const REACH_MAX = 2500;
const FAR = 3000;

function portalsOf(stage: Element): Element[] {
  const doc = stage.ownerDocument;
  if (!doc?.body || doc.querySelectorAll('.pv-stage').length !== 1) return [];
  return Array.from(doc.body.children).filter((el) => el.id !== 'root' && !el.contains(stage) && !el.hasAttribute('data-spotlight') && !/^(?:SCRIPT|STYLE|LINK)$/.test(el.tagName));
}

export type Reach = { rect: Rect | null; whole: boolean; layers: OpenLayer[] };

export function reachOf(stage: Element, win: Window): Reach {
  const out: Rect[] = [];
  let whole = false;
  let painted = 0;
  let room = REACH_MAX;
  const home = rectOf(stage);
  const portals = portalsOf(stage);
  const layers = layersIn(stage, portals, win, (el, cs) => paints(el, cs, win));
  const loose = new Set(layers.filter((one) => one.kind === 'anchored').flatMap((one) => one.pins));
  const view = { w: win.innerWidth, h: win.innerHeight, anchor: restingRect(stage, win) || home };
  const near = (r: Rect) => r.right - r.left > 0.5 && r.bottom - r.top > 0.5 && r.left < home.right + FAR && r.right > home.left - FAR && r.top < home.bottom + FAR && r.bottom > home.top - FAR;
  const walk = (el: Element, clip: Rect, layer: Rect | null) => {
    if (room-- <= 0) return;
    const cs = win.getComputedStyle(el);
    if (cs.display === 'none' || (Number(cs.opacity) === 0 && !el.getAnimations().length)) return;
    const box = rectOf(el);
    if (isModal(el)) {
      whole = true;
      return;
    }
    const pinned = cs.position === 'fixed';
    const size = pinned && 'offsetWidth' in el ? { w: (el as HTMLElement).offsetWidth, h: (el as HTMLElement).offsetHeight } : undefined;
    const spans = pinned && !loose.has(el) ? viewSpans(box, view, size) : { wide: false, tall: false };
    const reach = pinned && !loose.has(el) ? viewReach(box, view, size) : box;
    const inside = pinned ? NO_CLIP : clip;
    const cover = spans.wide && spans.tall ? box : layer;
    const before = painted;
    if (cs.visibility !== 'hidden' && paints(el, cs, win)) {
      painted += 1;
      if (reach && !(layer && sameRect(box, layer)) && near(reach)) out.push(clipRect(reach, inside));
    }
    if (el.tagName.toLowerCase() !== 'svg') {
      let next = inside;
      if (cs.overflowX !== 'visible') next = { ...next, left: Math.max(next.left, box.left), right: Math.min(next.right, box.right) };
      if (cs.overflowY !== 'visible') next = { ...next, top: Math.max(next.top, box.top), bottom: Math.min(next.bottom, box.bottom) };
      for (const child of Array.from(el.children)) walk(child, next, cover);
    }
    if ((spans.wide || spans.tall) && painted > before) whole = true;
  };
  for (const child of [...Array.from(stage.children), ...portals]) walk(child, NO_CLIP, null);
  const framed = framedLayers(layers, view);
  return { rect: unionRects(framed ?? out), whole: whole || Boolean(framed), layers };
}

export const framedRect = (stage: Element, win: Window): Rect | null => reachOf(stage, win).rect || restingRect(stage, win);

export const moving = (doc: Document) => doc.getAnimations().some((a) => (a.playState === 'running' || a.pending) && a.effect?.getComputedTiming().endTime !== Infinity);
