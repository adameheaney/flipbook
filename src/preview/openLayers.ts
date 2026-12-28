import type { Rect, Size } from './rects.ts';

export const LAYER = '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [role="tooltip"], [popover], [aria-modal="true"]';
const OPEN = `${LAYER}, dialog[open]`;
const POPUP = new Set(['menu', 'listbox', 'tooltip']);
const SIDE_GAP = 24;
const LEAST = 4;
const DEEP = 6;
const HELD_OPEN = '[data-state$="open"], [data-open]';

export type LayerKind = 'dialog' | 'sheet' | 'anchored';
export type LayerTraits = { role: string; backed: boolean; placed: boolean };
export type OpenLayer = { kind: LayerKind; box: Rect; backed: boolean; shown: boolean; pins: Element[] };

export function fillsSide(box: Rect, view: Size): boolean {
  const near = { left: box.left <= SIDE_GAP, right: box.right >= view.w - SIDE_GAP, top: box.top <= SIDE_GAP, bottom: box.bottom >= view.h - SIDE_GAP };
  return (near.top && near.bottom && (near.left || near.right)) || (near.left && near.right && (near.top || near.bottom));
}

export function kindOfLayer(box: Rect, view: Size, { role, backed, placed }: LayerTraits): LayerKind {
  if (POPUP.has(role)) return 'anchored';
  if ((backed || placed) && fillsSide(box, view)) return 'sheet';
  return backed ? 'dialog' : 'anchored';
}

export function framedLayers(layers: OpenLayer[], view: Size): Rect[] | null {
  const shown = layers.filter((one) => one.shown);
  if (shown.some((one) => one.kind === 'sheet')) return [{ left: 0, top: 0, right: view.w, bottom: view.h }];
  if (!shown.some((one) => one.kind === 'dialog')) return null;
  return shown.map((one) => one.box).filter(sized);
}

const is = (el: Element, selector: string) => {
  try {
    return el.matches(selector);
  } catch {
    return false;
  }
};

type Paints = (el: Element, cs: CSSStyleDeclaration) => boolean;

const sized = (box: Rect) => box.right - box.left >= LEAST && box.bottom - box.top >= LEAST;
const covers = (box: Rect, view: Size) => box.left <= 1 && box.top <= 1 && box.right >= view.w - 1 && box.bottom >= view.h - 1;
const boxOf = (el: Element): Rect => {
  const { left, top, right, bottom } = el.getBoundingClientRect();
  return { left, top, right, bottom };
};
const unseen = (el: Element, cs: CSSStyleDeclaration) => cs.display === 'none' || cs.visibility === 'hidden' || (Number(cs.opacity) === 0 && !el.getAnimations().length);

export function seeThrough(color: string, opacity = '1'): boolean {
  if (Number(opacity) < 1 || color === 'transparent') return true;
  const alpha = /\/\s*([\d.]+)\)$/.exec(color) || /^rgba\(.*,\s*([\d.]+)\)$/.exec(color);
  return Boolean(alpha && Number(alpha[1]) < 1);
}

function panelIn(layer: Element, win: Window, view: Size, paints: Paints): { el: Element; box: Rect; scrim: boolean } {
  const own = boxOf(layer);
  if (sized(own) && !covers(own, view)) return { el: layer, box: own, scrim: false };
  let scrim = false;
  let full = false;
  let best: { el: Element; box: Rect } | null = null;
  const area = (box: Rect) => (box.right - box.left) * (box.bottom - box.top);
  const look = (el: Element, depth: number) => {
    const cs = win.getComputedStyle(el);
    if (unseen(el, cs)) return;
    const box = boxOf(el);
    const painted = paints(el, cs);
    if (covers(box, view)) {
      if (painted && !seeThrough(cs.backgroundColor, cs.opacity)) {
        full = true;
        return;
      }
      scrim ||= painted;
    } else if (painted && sized(box)) {
      if (!best || area(box) > area(best.box)) best = { el, box };
      return;
    }
    if (depth > 0) for (const child of Array.from(el.children)) look(child, depth - 1);
  };
  look(layer, DEEP);
  return { ...(full || !best ? { el: layer, box: own } : (best as { el: Element; box: Rect })), scrim };
}

function backdropIn(roots: Element[], win: Window, paints: Paints): Element | null {
  const view = { w: win.innerWidth, h: win.innerHeight };
  const look = (el: Element, depth: number): Element | null => {
    if (is(el, OPEN)) return null;
    const cs = win.getComputedStyle(el);
    if (unseen(el, cs)) return null;
    if (/^(?:fixed|absolute)$/.test(cs.position) && covers(boxOf(el), view) && paints(el, cs)) return el;
    if (depth <= 0) return null;
    for (const child of Array.from(el.children)) {
      const found = look(child, depth - 1);
      if (found) return found;
    }
    return null;
  };
  for (const root of roots) {
    const found = look(root, 4);
    if (found) return found;
  }
  return null;
}

export function layersIn(stage: Element, portals: Element[], win: Window, paints: Paints): OpenLayer[] {
  const roots = [...Array.from(stage.children), ...portals];
  const view = { w: win.innerWidth, h: win.innerHeight };
  const taken: Element[] = [];
  const out: OpenLayer[] = [];
  let backdrop: Element | null | undefined;
  for (const root of roots) {
    const portal = !stage.contains(root);
    for (const el of [...(root.matches(OPEN) ? [root] : []), ...Array.from(root.querySelectorAll(OPEN))]) {
      if (taken.some((one) => one.contains(el)) || !el.getClientRects().length) continue;
      const modal = is(el, 'dialog:modal');
      const top = modal || is(el, ':popover-open');
      const role = el.getAttribute('role') || '';
      const panel = POPUP.has(role) ? { el, box: boxOf(el), scrim: false } : panelIn(el, win, view, paints);
      const pins: Element[] = [];
      let held = false;
      let clear = false;
      for (let n: Element | null = panel.el; n; n = n === root ? null : n.parentElement) {
        const cs = win.getComputedStyle(n);
        if (cs.position === 'fixed') {
          pins.push(n);
          held ||= n === panel.el || (cs.transform === 'none' && fillsSide(boxOf(n), view));
        }
        if (Number(cs.opacity) === 0 && !n.getAnimations().length) clear = true;
      }
      if (!portal && !top && !pins.length) continue;
      const shown = !clear && win.getComputedStyle(panel.el).visibility !== 'hidden';
      if (!shown && !(portal && el.closest(HELD_OPEN))) continue;
      if (backdrop === undefined) backdrop = backdropIn(roots, win, paints);
      const backed = modal || panel.scrim || Boolean(backdrop && !POPUP.has(role));
      taken.push(el);
      out.push({ kind: kindOfLayer(panel.box, view, { role, backed, placed: held }), box: panel.box, backed, shown, pins });
    }
  }
  return out;
}
