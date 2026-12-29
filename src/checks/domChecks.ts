import { routerError, swallowedErrors } from '../preview/errorScreens';
import { ALL_BLANK, backdropOf, backgroundTrace, contrastNote, controlName, cutText, DISABLED_NEED, frameOf, hiddenShare, inlineTarget, isCovered, isCutOff, isSqueezed, layerNear, layerSpill, markCell, MIN_SHOWN, neededRatio, offScreen, parseColor, pinnedPart, ratioText, roomFor, samplePoints, scrollCut, SHORT_TEXT, shownChars, slippedOff, sourceLabel, spacedEnough, spills, textContrast, widthOfDesign, withNote, type Backing, type RGBA, type Under, withoutAddress } from './renderMath';
import type { Rect } from '../preview/rects';
import { LAYER } from '../preview/openLayers';
import { rectOf } from '../preview/reachDom';
import { LOOK_MAX, LOOK_PROPS, lookLine, steadyValue } from '../tokenShowcase';

const CONTROLS = 'button, a[href], input:not([type="hidden"]), select, textarea, summary, [role="button"], [role="menuitem"], [role="switch"], [role="checkbox"], [role="radio"], [role="tab"], [role="option"], [tabindex]:not([tabindex="-1"])';
export const DISABLED = ':disabled, [aria-disabled="true"], [data-disabled], [inert]';

const cellOf = (el: Element) => el.closest('.pv-cell')?.querySelector('.pv-label')?.textContent?.trim() || 'Default';
const quoted = (text: string) => `"${text.replace(/\s+/g, ' ').trim().slice(0, 40)}"`;
const cellQ = (el: Element) => `${quoted(cellOf(el))}${markCell(el.closest('.pv-cell')?.getAttribute('data-cell'))}`;
const textsOf = (el: Element) => {
  const parts: string[] = [];
  const walker = el.ownerDocument.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let t = walker.nextNode(); t; t = walker.nextNode()) parts.push(t.textContent || '');
  return parts;
};
const nameOf = (el: Element) => controlName(el.getAttribute('aria-label'), textsOf(el));
const what = (el: Element) => {
  const role = el.getAttribute('role');
  const tag = el.tagName.toLowerCase();
  const kind = role || (tag === 'a' ? 'link' : tag === 'input' ? 'field' : tag === 'select' ? 'select' : tag === 'textarea' ? 'text area' : tag === 'summary' ? 'disclosure' : 'button');
  const name = nameOf(el);
  return name ? `the ${quoted(name)} ${kind}` : `a ${kind}`;
};

let canvas: CanvasRenderingContext2D | null = null;
const colors = new Map<string, RGBA>();
function rgba(color: string): RGBA {
  const kept = colors.get(color);
  if (kept) return kept;
  let out = parseColor(color);
  if (!out) {
    canvas ||= document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    if (!canvas) return [0, 0, 0, 0];
    canvas.clearRect(0, 0, 1, 1);
    canvas.fillStyle = '#000';
    canvas.fillStyle = color;
    canvas.fillRect(0, 0, 1, 1);
    const d = canvas.getImageData(0, 0, 1, 1).data;
    out = [d[0], d[1], d[2], d[3] / 255];
  }
  if (colors.size > 500) colors.clear();
  colors.set(color, out);
  return out;
}

export function visible(el: Element, win: Window) {
  const cs = win.getComputedStyle(el);
  if (cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) === 0) return false;
  const b = el.getBoundingClientRect();
  return b.width >= 2 && b.height >= 2;
}

const partOf = (el: Element) => {
  const part = el.getAttribute('data-part');
  if (part) return `${el.tagName.toLowerCase()}[data-part=${part}]`;
  const cls = Array.from(el.classList).find((c) => !c.startsWith('pv-'));
  return cls ? `${el.tagName.toLowerCase()}.${cls}` : el.tagName.toLowerCase();
};

export type Spill = { px: number; part: string };

export const spillText = (cell: string, { px, part }: Spill, tail: string) => `${cell} runs ${px}px past ${tail} (it starts at ${part})`;

function cutsOf(el: Element, stage: Element, win: Window): Rect[] {
  const out: Rect[] = [];
  let { position } = win.getComputedStyle(el);
  for (let n = el.parentElement; n && n !== stage && position !== 'fixed'; n = n.parentElement) {
    const cs = win.getComputedStyle(n);
    if (position === 'absolute' && cs.position === 'static' && cs.transform === 'none') continue;
    position = cs.position;
    out.push(scrollCut(rectOf(n), cs));
  }
  return out;
}

const OUT_OF_FLOW = /^(?:absolute|fixed)$/;

function openLayer(el: Element, stage: Element, win: Window): Element | null {
  const near = el.closest(LAYER);
  const layer = near && stage.contains(near) ? near : null;
  for (let n: Element | null = el; n && n !== stage; n = n.parentElement) {
    if (!OUT_OF_FLOW.test(win.getComputedStyle(n).position)) continue;
    if (layer ? n.contains(layer) : Array.from(n.querySelectorAll(LAYER)).some((l) => visible(l, win))) return layerNear(rectOf(layer || n), rectOf(stage)) ? layer || n : null;
  }
  return null;
}

type Pinned = Map<Element, Element | null>;
const pinnedIn = (el: Element, stage: Element, win: Window, known?: Pinned) => pinnedPart(el, stage, (n) => win.getComputedStyle(n), known);
function hiddenIn(el: Element, stage: Element, win: Window): boolean {
  if (el.closest('[aria-hidden="true"], [inert]')) return true;
  for (let n: Element | null = el; n && n !== stage; n = n.parentElement) if (Number(win.getComputedStyle(n).opacity) === 0) return true;
  return false;
}

export function pinnedLefts(doc: Document, win: Window): Map<Element, number> {
  const width = doc.documentElement.clientWidth;
  const out = new Map<Element, number>();
  for (const stage of Array.from(doc.querySelectorAll('.pv-stage'))) {
    const known: Pinned = new Map();
    for (const el of Array.from(stage.querySelectorAll('*'))) if (pinnedIn(el, stage, win, known) && !offScreen(rectOf(el), width) && !hiddenIn(el, stage, win)) out.set(el, rectOf(el).left);
  }
  return out;
}

const hasOwnText = (el: Element) => Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent?.trim());

export function overflowIn(doc: Document, win: Window, sideBySide = false, wideLefts?: Map<Element, number>): Map<string, Spill> {
  const out = new Map<string, Spill>();
  const width = doc.documentElement.clientWidth;
  const stages = Array.from(doc.querySelectorAll('.pv-stage'));
  const margin = Math.min(...stages.map((s) => s.getBoundingClientRect().left));
  for (const stage of stages) {
    const frame = frameOf(rectOf(stage), width, margin);
    let worst = 0;
    let part = '';
    for (const el of Array.from(stage.querySelectorAll<HTMLElement>('*'))) {
      const box = rectOf(el);
      if (box.right - box.left <= 1 || box.bottom - box.top <= 1) continue;
      if (box.right <= frame.right + 1.5 && box.left >= frame.left - 1.5) continue;
      const cs = win.getComputedStyle(el);
      if ((cs.position === 'fixed' && !hasOwnText(el)) || cs.visibility === 'hidden' || cs.display === 'none') continue;
      const pinned = pinnedIn(el, stage, win);
      if (pinned && (hiddenIn(el, stage, win) || (offScreen(box, width) && !slippedOff(box, wideLefts?.get(el), width)))) continue;
      const room = roomFor(frame, Boolean(pinned), width);
      const clips: Rect[] = [];
      for (let n = el.parentElement; n && n !== stage && n !== pinned?.parentElement; n = n.parentElement) if (win.getComputedStyle(n).overflowX !== 'visible') clips.push(rectOf(n));
      const past = spills(room, box, clips);
      const layer = past && sideBySide ? openLayer(el, stage, win) : null;
      const px = layer ? layerSpill(rectOf(layer), box, win.innerWidth) : past;
      if (px && !part) part = partOf(el);
      worst = Math.max(worst, px);
    }
    const had = out.get(cellQ(stage));
    if (worst) out.set(cellQ(stage), had && had.px >= worst ? had : { px: worst, part });
  }
  return out;
}

export function overlapIn(doc: Document, win: Window, sideBySide = false): string[] {
  const out: string[] = [];
  const width = doc.documentElement.clientWidth;
  const height = doc.documentElement.clientHeight;
  for (const stage of Array.from(doc.querySelectorAll('.pv-stage'))) {
    for (const el of Array.from(stage.querySelectorAll<HTMLElement>(CONTROLS))) {
      if (el.closest(DISABLED) || !visible(el, win) || win.getComputedStyle(el).pointerEvents === 'none') continue;
      let cover: Element | null = null;
      const cuts = cutsOf(el, stage, win);
      const open = sideBySide && openLayer(el, stage, win);
      const pinned = pinnedIn(el, stage, win);
      const hits = samplePoints(rectOf(el)).map(([x, y]) => {
        if (x < 0 || y < 0 || x >= width || y >= height || isCutOff(x, y, cuts)) return 'none' as const;
        const hit = doc.elementsFromPoint(x, y).find((n) => {
          const other = n.closest('.pv-stage');
          if (pinned) return other === stage || (!other && !n.querySelector('.pv-stage'));
          if (other && other !== stage && pinnedIn(n, other, win)) return false;
          return !sideBySide || !other || other === stage || !(open || openLayer(n, other, win));
        });
        if (!hit || hit === el || el.contains(hit) || hit.contains(el)) return 'self' as const;
        const label = hit.closest('label');
        if (label && (label.contains(el) || (el.id && label.getAttribute('for') === el.id))) return 'self' as const;
        const other = hit.closest('.pv-stage');
        const reaches = Boolean(other) && other !== stage;
        const inside = other === stage && Boolean(hit.closest(CONTROLS)) && !hit.closest(LAYER) && win.getComputedStyle(hit).position !== 'fixed';
        const counts = reaches || inside;
        if (counts) cover ||= hit;
        return counts ? ('other' as const) : ('none' as const);
      });
      if (!isCovered(hits) || !cover) continue;
      const from = (cover as Element).closest('.pv-stage');
      out.push(from && from !== stage ? `In ${cellQ(stage)}, ${what(el)} is covered by something that reaches out of ${cellQ(from)}` : `In ${cellQ(stage)}, ${what(el)} is covered by ${what((cover as Element).closest(CONTROLS) || cover)}`);
      break;
    }
  }
  return out;
}

type Contrast = { text: string; note: string; ratio: number; off?: boolean; sample: string; need: number; icon?: boolean };

const sourceName = (n: Element, measured: Element) =>
  sourceLabel({ tag: n.tagName, classes: Array.from(n.classList), attr: (k) => n.getAttribute(k), control: n.matches(CONTROLS) ? what(n) : undefined, holdsMeasured: n.contains(measured) });

export function contrastIn(doc: Document, win: Window, kind: 'component' | 'page' = 'component'): Contrast[] {
  const out: Contrast[] = [];
  const page = rgba(win.getComputedStyle(doc.body).backgroundColor);
  const base = page[3] >= 1 ? page : doc.documentElement.dataset.theme === 'dark' ? [19, 19, 20] : [255, 255, 255];
  let pills: { el: Element; box: Rect; backing: Backing }[] = [];
  const read = new Map<Element, { opacity: number; backing: Backing }>();
  const backingOf = (ns: CSSStyleDeclaration): Backing => ({ color: rgba(ns.backgroundColor), image: Boolean(ns.backgroundImage && ns.backgroundImage !== 'none') });
  const measure = (el: Element, noun: 'text' | 'icon' = 'text'): { ratio: number; note: () => string } | null => {
    const cs = win.getComputedStyle(el);
    let opacity = 1;
    const chain: Element[] = [];
    const ancestors: Backing[] = [];
    const owner = new Map<Backing, Element>();
    for (let n: Element | null = el; n; n = n.parentElement) {
      let seen = read.get(n);
      if (!seen) {
        const ns = n === el ? cs : win.getComputedStyle(n);
        read.set(n, (seen = { opacity: Number(ns.opacity), backing: backingOf(ns) }));
      }
      opacity *= seen.opacity;
      chain.push(n);
      owner.set(seen.backing, n);
      ancestors.push(seen.backing);
    }
    const box = rectOf(el);
    const x = (box.left + box.right) / 2;
    const y = (box.top + box.bottom) / 2;
    const under: Under[] = [];
    for (const p of pills) {
      if (p.el.contains(el) || el.contains(p.el) || x < p.box.left || x > p.box.right || y < p.box.top || y > p.box.bottom) continue;
      const depth = chain.findIndex((n) => n.contains(p.el));
      if (depth < 0) continue;
      const host = rectOf(chain[depth]);
      if ((p.box.right - p.box.left) * (p.box.bottom - p.box.top) >= 0.9 * (host.right - host.left) * (host.bottom - host.top)) continue;
      const backing = { ...p.backing, depth };
      owner.set(backing, p.el);
      under.push(backing);
    }
    const trace = backgroundTrace(ancestors, under);
    if (!trace) return null;
    const color = rgba(cs.color);
    const layers = trace.map((l) => l.color);
    const ratio = textContrast(color, opacity, layers, base);
    if (ratio === null) return null;
    const note = () => {
      const stage = el.closest('.pv-stage');
      const inside = trace.filter((l) => {
        const n = owner.get(l.source);
        return n && stage && n !== stage && stage.contains(n);
      });
      const last = inside[inside.length - 1];
      const sources = inside.map((l) => sourceName(owner.get(l.source) as Element, el));
      return contrastNote(noun, color, opacity, backdropOf(layers, base), sources, Boolean(last && last === trace[trace.length - 1] && last.color[3] >= 1));
    };
    return { ratio, note };
  };
  for (const stage of Array.from(doc.querySelectorAll('.pv-stage'))) {
    pills = Array.from(stage.querySelectorAll('*'))
      .filter((p) => {
        const ps = win.getComputedStyle(p);
        return ps.position === 'absolute' && visible(p, win) && (rgba(ps.backgroundColor)[3] > 0 || ps.backgroundImage !== 'none');
      })
      .reverse()
      .map((p) => {
        const ps = win.getComputedStyle(p);
        const b = backingOf(ps);
        return { el: p, box: rectOf(p), backing: { ...b, color: [b.color[0], b.color[1], b.color[2], b.color[3] * Number(ps.opacity)] as RGBA } };
      });
    const walker = doc.createTreeWalker(stage, NodeFilter.SHOW_TEXT);
    const seen = new Set<Element>();
    for (let t = walker.nextNode(); t; t = walker.nextNode()) {
      const el = t.parentElement;
      if (!el || seen.has(el) || !t.textContent?.trim()) continue;
      seen.add(el);
      if (!visible(el, win) || el.closest('.pv-error')) continue;
      const off = el.closest(DISABLED);
      if (off && kind !== 'page') continue;
      const reading = measure(el);
      if (!reading) continue;
      const { ratio, note } = reading;
      if (off) {
        if (ratio < DISABLED_NEED - 0.05) out.push({ off: true, note: note(), text: withNote(`${quoted(t.textContent)} in ${cellQ(stage)} is a disabled control's label at ${ratioText(ratio)}:1 against its background, but it tells the person something, so it needs ${DISABLED_NEED}:1: show it as a label or a badge, or give it a readable look`, note(), '. Measured: '), ratio, sample: quoted(t.textContent), need: DISABLED_NEED });
        continue;
      }
      const cs = win.getComputedStyle(el);
      const need = neededRatio(parseFloat(cs.fontSize), Number(cs.fontWeight) || 400);
      if (ratio < need - 0.05) out.push({ note: note(), text: withNote(`${quoted(t.textContent)} in ${cellQ(stage)} has ${ratioText(ratio)}:1 contrast against its background (it needs ${need}:1)`, note()), ratio, sample: quoted(t.textContent), need });
    }
    for (const el of Array.from(stage.querySelectorAll<HTMLElement>(CONTROLS))) {
      if (el.closest(DISABLED) || el.textContent?.trim() || !visible(el, win)) continue;
      const icon = el.querySelector('svg');
      if (!icon || !visible(icon, win) || !/currentcolor/i.test(`${icon.getAttribute('stroke')} ${icon.getAttribute('fill')}`)) continue;
      const reading = measure(icon, 'icon');
      if (reading && reading.ratio < 2.95) out.push({ note: reading.note(), text: withNote(`The icon of ${what(el)} in ${cellQ(stage)} has ${ratioText(reading.ratio)}:1 contrast against its background (it needs 3:1)`, reading.note()), ratio: reading.ratio, sample: what(el), need: 3, icon: true });
    }
  }
  return out.sort((a, b) => a.ratio - b.ratio);
}

let measurer: CanvasRenderingContext2D | null = null;
function ellipsisWidth(cs: CSSStyleDeclaration): number {
  measurer ||= document.createElement('canvas').getContext('2d');
  if (!measurer) return parseFloat(cs.fontSize) || 12;
  measurer.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
  return measurer.measureText('…').width || parseFloat(cs.fontSize) || 12;
}

function truncated(stage: Element, win: Window): HTMLElement[] {
  const out: HTMLElement[] = [];
  for (const el of Array.from(stage.querySelectorAll<HTMLElement>('*'))) {
    if (el.scrollWidth <= el.clientWidth + 1 || !el.textContent?.trim()) continue;
    const cs = win.getComputedStyle(el);
    if (cs.textOverflow !== 'ellipsis' || cs.overflowX === 'visible' || cs.whiteSpace === 'normal' || cs.direction === 'rtl' || !visible(el, win)) continue;
    out.push(el);
  }
  return out;
}

function shownIn(el: HTMLElement, win: Window, upTo: number): number {
  const cs = win.getComputedStyle(el);
  const box = el.getBoundingClientRect();
  const limit = box.right - parseFloat(cs.paddingRight || '0') - parseFloat(cs.borderRightWidth || '0') - ellipsisWidth(cs);
  const rights: number[] = [];
  const doc = el.ownerDocument;
  const walker = doc.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const range = doc.createRange();
  for (let t = walker.nextNode(); t && rights.length < upTo; t = walker.nextNode()) {
    const text = t.textContent || '';
    for (let i = 0; i < text.length && rights.length < upTo; i++) {
      if (!rights.length && !text[i].trim()) continue;
      range.setStart(t, i);
      range.setEnd(t, i + 1);
      const r = range.getBoundingClientRect();
      if (r.width > 0 || text[i].trim()) rights.push(r.right);
    }
  }
  return shownChars(rights, limit);
}

function holds(stage: Element, doc: Document, win: Window): boolean {
  const width = doc.documentElement.clientWidth;
  const frame = frameOf(rectOf(stage), width, 0);
  for (const el of Array.from(stage.querySelectorAll<HTMLElement>('*'))) {
    const box = rectOf(el);
    if (box.right - box.left <= 1 || (box.right <= frame.right + 1.5 && box.left >= frame.left - 1.5)) continue;
    const clips: Rect[] = [];
    for (let n = el.parentElement; n && n !== stage; n = n.parentElement) if (win.getComputedStyle(n).overflowX !== 'visible') clips.push(rectOf(n));
    if (spills(frame, box, clips)) return false;
  }
  return true;
}

function hadRoom(el: HTMLElement, stage: Element, others: HTMLElement[], doc: Document, win: Window): boolean {
  const cutBefore = others.map((o) => o.scrollWidth - o.clientWidth);
  const siblings = Array.from(el.parentElement?.children || []).filter((s) => s !== el && visible(s, win));
  const before = siblings.map((s) => rectOf(s));
  const frameBefore = rectOf(stage);
  const kept = el.getAttribute('style');
  el.style.setProperty('min-inline-size', 'max-content', 'important');
  el.style.setProperty('flex-shrink', '0', 'important');
  let room = el.scrollWidth <= el.clientWidth + 1;
  if (room) {
    const box = rectOf(el);
    for (let n = el.parentElement; n && room; n = n === stage ? null : n.parentElement) {
      const outer = rectOf(n);
      if (box.right > outer.right + 1.5 || box.left < outer.left - 1.5) room = false;
    }
    const frameAfter = rectOf(stage);
    if (frameAfter.right > doc.documentElement.clientWidth + 1 || frameAfter.right - frameAfter.left > frameBefore.right - frameBefore.left + 240) room = false;
    if (room && !holds(stage, doc, win)) room = false;
    if (room)
      siblings.forEach((s, i) => {
        const now = rectOf(s);
        const parent = s.parentElement ? rectOf(s.parentElement) : now;
        if (now.right - now.left < before[i].right - before[i].left - 1 || now.right > parent.right + 1.5) room = false;
      });
    if (room && others.some((o, i) => o.scrollWidth - o.clientWidth > cutBefore[i] + 1)) room = false;
  }
  if (kept === null) el.removeAttribute('style');
  else el.setAttribute('style', kept);
  return room;
}

export function truncationIn(doc: Document, win: Window, room: boolean): string[] {
  const out: string[] = [];
  for (const stage of Array.from(doc.querySelectorAll('.pv-stage'))) {
    const cut = truncated(stage, win);
    for (const el of cut) {
      if (cut.some((o) => o !== el && el.contains(o))) continue;
      const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
      const shown = shownIn(el, win, MIN_SHOWN + 1);
      const control = el.closest(CONTROLS);
      const where = control && control !== el && nameOf(control) !== text.slice(0, 30) ? ` on ${what(control)}` : '';
      if (shown < MIN_SHOWN) out.push(`In ${cellQ(stage)}, ${quoted(text)}${where} is cut to ${quoted(cutText(text, shown))}: fewer than three characters can be read. Give it room (let other parts shrink first, wrap, or scroll with a cue) or drop the part`);
      else if (room && text.length <= SHORT_TEXT && hadRoom(el, stage, cut.filter((o) => o !== el), doc, win)) out.push(`In ${cellQ(stage)}, ${quoted(text)}${where} is cut by an ellipsis although there is room to show it whole: let it take the width it needs (flex-shrink: 0 or a wider track) and truncate only the long part`);
    }
  }
  return out;
}

const SELECTED = '[aria-selected="true"], [aria-checked="true"], [aria-pressed="true"], [aria-current]:not([aria-current="false"])';
const MORE = /scroll|more|next|previous|show all|^\+\d/i;

function hasCue(el: HTMLElement, win: Window): boolean {
  const cs = win.getComputedStyle(el);
  const scrolls = cs.overflowX === 'auto' || cs.overflowX === 'scroll';
  if (scrolls && el.offsetHeight - el.clientHeight - parseFloat(cs.borderTopWidth || '0') - parseFloat(cs.borderBottomWidth || '0') > 2) return true;
  const around = [el, el.parentElement, el.parentElement?.parentElement].filter(Boolean) as HTMLElement[];
  for (const n of around) {
    const ns = win.getComputedStyle(n);
    const mask = ns.maskImage || (ns as unknown as Record<string, string>).webkitMaskImage;
    if (mask && mask !== 'none') return true;
    for (const pseudo of ['::before', '::after']) {
      const ps = win.getComputedStyle(n, pseudo);
      if (ps.content !== 'none' && /gradient/.test(ps.backgroundImage)) return true;
    }
  }
  const scope = el.parentElement?.parentElement || el.parentElement || el;
  for (const n of Array.from(scope.querySelectorAll<HTMLElement>('button, [role="button"], a[href], [data-more], [aria-hidden="true"]'))) {
    if (!visible(n, win)) continue;
    if (n.matches('[aria-hidden="true"]')) {
      if (!el.contains(n) && /gradient/.test(win.getComputedStyle(n).backgroundImage)) return true;
      continue;
    }
    const inside = el.contains(n);
    const pinned = inside && ['sticky', 'absolute', 'fixed'].includes(win.getComputedStyle(n).position);
    if ((!inside || pinned) && MORE.test(`${n.getAttribute('aria-label') || ''} ${n.textContent || ''}`.trim())) return true;
  }
  return false;
}

export function clippedIn(doc: Document, win: Window): string[] {
  const out: string[] = [];
  for (const stage of Array.from(doc.querySelectorAll('.pv-stage'))) {
    let said = false;
    for (const el of Array.from(stage.querySelectorAll<HTMLElement>('*'))) {
      if (el.scrollWidth <= el.clientWidth + 8 || /^(input|textarea|select)$/i.test(el.tagName)) continue;
      const cs = win.getComputedStyle(el);
      if (cs.overflowX === 'visible' || cs.textOverflow === 'ellipsis' || !visible(el, win)) continue;
      const clip = rectOf(el);
      const selected = el.querySelector<HTMLElement>(SELECTED);
      if (selected && visible(selected, win) && hiddenShare(clip, rectOf(selected)) > 0.5) {
        out.push(`In ${cellQ(stage)}, the selected item ${quoted(nameOf(selected))} is out of view inside a container that scrolls or clips: bring it into view when it is selected and again when its container changes size (scrollIntoView with block and inline "nearest", in an effect and in a ResizeObserver)`);
        said = true;
      }
      if (said) continue;
      let cutName = '';
      for (const d of Array.from(el.querySelectorAll<HTMLElement>('*'))) {
        const own = d.matches(CONTROLS) || Array.from(d.childNodes).some((n) => n.nodeType === 3 && n.textContent?.trim());
        if (!own || !visible(d, win)) continue;
        const box = rectOf(d);
        if (box.right > clip.right + 6 || box.left < clip.left - 6) {
          cutName = nameOf(d);
          break;
        }
      }
      if (!cutName || hasCue(el, win)) continue;
      out.push(`In ${cellQ(stage)}, content is cut off at the edge of its container with nothing to show there is more (${quoted(cutName)} is cut or hidden): let it wrap or shrink, or make it scroll with a visible cue (a fade at the cut edge, a scrollbar, or a "more" control)`);
      said = true;
    }
  }
  return out;
}

function designWidth(stage: Element, win: Window, inWide?: number): number {
  const roots = Array.from(stage.children).filter((c) => visible(c as HTMLElement, win));
  return widthOfDesign(roots.map((c) => c.getBoundingClientRect().width), stage.getBoundingClientRect().width, inWide);
}

export const designWidths = (doc: Document, win: Window) => new Map(Array.from(doc.querySelectorAll('.pv-stage'), (stage) => [stage, designWidth(stage, win)]));

export function squeezedIn(doc: Document, win: Window, inWide?: Map<Element, number>): string[] {
  const out: string[] = [];
  for (const stage of Array.from(doc.querySelectorAll('.pv-stage'))) {
    for (const el of Array.from(stage.querySelectorAll<HTMLElement>('*'))) {
      const own = Array.from(el.childNodes).filter((n) => n.nodeType === 3).map((n) => n.textContent || '').join(' ').trim();
      if (!own || !visible(el, win)) continue;
      const cs = win.getComputedStyle(el);
      const size = parseFloat(cs.fontSize) || 14;
      const line = parseFloat(cs.lineHeight) || size * 1.4;
      const box = el.getBoundingClientRect();
      if (!isSqueezed(box.width, Math.round(box.height / line), size, own.split(/\s+/).length, designWidth(stage, win, inWide?.get(stage)))) continue;
      out.push(`In ${cellQ(stage)}${inWide ? ' in a narrow frame' : ''}, ${quoted(own)} is squeezed into a column ${Math.round(box.width)}px wide, about a word to a line: let what sits beside it (an action, a button, a meta column) move below the text when the width runs out`);
      break;
    }
  }
  return out;
}

const TRAIL = 'nav[aria-label*="breadcrumb" i], ol[aria-label*="breadcrumb" i], [class*="breadcrumb"]';

function textBeside(el: Element, win: Window): boolean {
  let n: Element = el;
  for (let i = 0; i < 3 && n.parentElement; i++) {
    const parent: Element = n.parentElement;
    if (Array.from(parent.childNodes).some((c) => c !== n && c.nodeType === 3 && /[A-Za-z0-9]/.test(c.textContent || ''))) return true;
    if (!/^inline/.test(win.getComputedStyle(parent).display)) return false;
    n = parent;
  }
  return false;
}

export function smallIn(doc: Document, win: Window): string[] {
  const out: string[] = [];
  for (const stage of Array.from(doc.querySelectorAll('.pv-stage'))) {
    for (const el of Array.from(stage.querySelectorAll<HTMLElement>(CONTROLS))) {
      if (el.closest(DISABLED) || !visible(el, win) || el.closest('p, li > span') || /^(input)$/i.test(el.tagName)) continue;
      const box = el.getBoundingClientRect();
      if (box.width >= 23.5 && box.height >= 23.5) continue;
      const inTrail = Boolean(el.closest(TRAIL));
      const spaced = inTrail && spacedEnough(rectOf(el), Array.from(stage.querySelectorAll<HTMLElement>(CONTROLS)).filter((o) => o !== el && !o.contains(el) && !el.contains(o) && visible(o, win)).map(rectOf));
      if (inlineTarget({ tag: el.tagName.toLowerCase(), display: win.getComputedStyle(el).display, textBeside: textBeside(el, win), inTrail, spaced })) continue;
      out.push(`${what(el).replace(/^the|^a/, (m) => (m === 'the' ? 'The' : 'A'))} in ${cellQ(stage)} is ${Math.round(box.width)} by ${Math.round(box.height)}px: a target needs 24px each way (enlarge the hit area, not the icon)`);
      break;
    }
  }
  return out;
}

export function shapeIn(doc: Document, win: Window): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  const r1 = (n: number) => Math.round(n * 10) / 10;
  let origin = { left: 0, top: 0 };
  let index = 0;
  let room = 0;
  const walk = (el: Element, depth: number) => {
    if (room <= 0) return;
    const cs = win.getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.05) return;
    const b = el.getBoundingClientRect();
    const tag = el.tagName.toLowerCase();
    if (b.width > 1 && b.height > 1) {
      const own = Array.from(el.childNodes).filter((n) => n.nodeType === 3).map((n) => n.textContent || '').join('').replace(/\s+/g, ' ').trim();
      const bg = cs.backgroundImage && cs.backgroundImage !== 'none' ? null : rgba(cs.backgroundColor);
      const digits = own.replace(/[^0-9]/g, '').length;
      room--;
      out.push({
        ...(index ? { s: index } : {}),
        d: depth,
        t: tag,
        x: r1(b.left - origin.left),
        y: r1(b.top - origin.top),
        w: r1(b.width),
        h: r1(b.height),
        ...(own ? { tx: own.length, fs: r1(parseFloat(cs.fontSize) || 14), fw: Number(cs.fontWeight) || 400, c: rgba(cs.color).slice(0, 3).map(Math.round), al: cs.textAlign } : {}),
        ...(own && digits > 0 && digits >= own.replace(/[\s$€£¥.,%]/g, '').length * 0.6 ? { num: true } : {}),
        ...(bg && bg[3] > 0.02 ? { bg: [Math.round(bg[0]), Math.round(bg[1]), Math.round(bg[2]), r1(bg[3])] } : {}),
        ...(el.matches(CONTROLS) ? { ctl: true } : {}),
        ...(parseFloat(cs.borderTopLeftRadius) > 0 ? { br: r1(parseFloat(cs.borderTopLeftRadius)) } : {}),
        ...(parseFloat(cs.borderTopWidth) > 0 && cs.borderTopStyle !== 'none' ? { bd: 1 } : {}),
        ...(cs.boxShadow && cs.boxShadow !== 'none' ? { sh: true } : {}),
      });
    }
    if (tag === 'svg') return;
    for (const child of Array.from(el.children)) walk(child, depth + 1);
  };
  for (const stage of Array.from(doc.querySelectorAll('.pv-stage')).slice(0, 6)) {
    origin = stage.getBoundingClientRect();
    room = index ? 60 : 300;
    for (const child of Array.from(stage.children)) walk(child, 0);
    index++;
  }
  return out;
}

const MARKS = /^(?:img|svg|canvas|video|input|textarea|select|iframe|progress|meter|hr|object|embed)$/i;
const SIDES = ['Top', 'Right', 'Bottom', 'Left'] as const;

function shown(el: Element, win: Window) {
  const cs = win.getComputedStyle(el);
  if (cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) === 0) return false;
  const b = el.getBoundingClientRect();
  return b.width >= 1 && b.height >= 1;
}

function paints(cs: CSSStyleDeclaration) {
  if (rgba(cs.backgroundColor)[3] > 0 || cs.backgroundImage !== 'none' || cs.boxShadow !== 'none') return true;
  if (SIDES.some((s) => parseFloat(cs.getPropertyValue(`border-${s.toLowerCase()}-width`)) > 0 && cs.getPropertyValue(`border-${s.toLowerCase()}-style`) !== 'none' && rgba(cs.getPropertyValue(`border-${s.toLowerCase()}-color`))[3] > 0)) return true;
  return cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0;
}

function pseudoPaints(el: Element, win: Window) {
  for (const which of ['::before', '::after']) {
    const cs = win.getComputedStyle(el, which);
    if (!cs.content || cs.content === 'none' || cs.content === 'normal' || cs.display === 'none' || cs.visibility === 'hidden') continue;
    if (/^["'].*\S.*["']$/.test(cs.content) || /url\(/.test(cs.content) || paints(cs)) return true;
  }
  return false;
}

function drawsIn(root: Element, win: Window): boolean {
  const doc = root.ownerDocument;
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (n.nodeType === Node.TEXT_NODE) {
      if (!n.textContent?.trim() || !n.parentElement || !shown(n.parentElement, win)) continue;
      const range = doc.createRange();
      range.selectNodeContents(n);
      const box = range.getBoundingClientRect();
      if (box.width >= 1 && box.height >= 1) return true;
      continue;
    }
    const el = n as Element;
    if (!shown(el, win)) {
      if (pseudoPaints(el, win) && win.getComputedStyle(el).display !== 'none') return true;
      continue;
    }
    if (MARKS.test(el.tagName) || paints(win.getComputedStyle(el)) || pseudoPaints(el, win)) return true;
  }
  return false;
}

const outsideStages = (doc: Document) => Array.from(doc.body.children).filter((c) => !c.querySelector('.pv-cell') && !c.matches('script, style, link, template'));

const emptied = (v: unknown) => v === '' || v === null || (Array.isArray(v) && !v.length);
const emptyEdges = (spec: any) => {
  const states = new Set<string>((Array.isArray(spec?.states) ? spec.states : []).map((st: any) => String(st?.id)));
  return new Set<string>((Array.isArray(spec?.examples) ? spec.examples : []).filter((e: any) => !states.has(String(e?.id)) && e?.kind === 'edge' && e.props && Object.keys(e.props).length && Object.values(e.props).every(emptied)).map((e: any) => String(e.id)));
};

export function blankIn(doc: Document, win: Window, spec: any): string[] {
  const stages = Array.from(doc.querySelectorAll('.pv-cell > .pv-stage'));
  const empty = stages.filter((s) => !s.querySelector('.pv-error') && !drawsIn(s, win));
  if (!empty.length) return [];
  if (empty.length === stages.length && outsideStages(doc).some((c) => drawsIn(c, win))) return [];
  if (empty.length === stages.length) return [`${ALL_BLANK}: the demo most likely leaves out the data the component draws (a prop it needs, a list it maps over), or the component stays hidden until something happens. Give the demo sample data from how the app uses it, so it shows what it is for`];
  const meant = emptyEdges(spec);
  return empty.filter((s) => !meant.has(s.closest('.pv-cell')?.getAttribute('data-cell') || '')).map((s) => `${cellQ(s)} draws nothing: give this example the data it needs, or drop it if there is nothing to show there`);
}

const MISSING_VALUE = /of (?:undefined|null)\b|is (?:undefined|null|not a function)\b/;

const failedIn = (el: Element) => Boolean(el.querySelector('.pv-error')) || routerError(el) !== null;
const routerScreens = (doc: Document) => Array.from(doc.querySelectorAll('.pv-stage')).flatMap((stage) => {
  const said = routerError(stage);
  return said ? [`${cellQ(stage)} could not render: ${said}`] : [];
});

export const errorsIn = (doc: Document) => Array.from(doc.querySelectorAll('.pv-error')).map((e) => {
  const message = (e.getAttribute('data-check') || e.textContent || '').trim().slice(0, 140);
  return `${cellQ(e)} could not render: ${message}${MISSING_VALUE.test(message) ? ' (an example renders the design with only its own props: give each prop the code reads a default)' : ''}`;
}).concat(routerScreens(doc), routerScreens(doc).length ? [] : swallowedErrors(doc));

export function drawnIn(doc: Document, win: Window): number {
  const drawn = Array.from(doc.querySelectorAll('.pv-cell > .pv-stage')).filter((s) => !failedIn(s) && drawsIn(s, win)).length;
  return drawn || outsideStages(doc).filter((c) => !failedIn(c) && !c.matches('.pv-error') && drawsIn(c, win)).length;
}

const CONTENT = ['d', 'src', 'href', 'points', 'viewBox', 'placeholder'];

const ALSO_SEEN = ['textAlign', 'textTransform', 'textDecorationLine', 'whiteSpace', 'visibility', 'transform', 'rotate', 'scale', 'translate', 'clipPath', 'maskImage', 'backdropFilter', 'backgroundPosition', 'backgroundSize', 'backgroundRepeat', 'objectFit', 'objectPosition', 'overflowX', 'overflowY', 'zIndex', 'strokeWidth', 'strokeDasharray', 'listStyleType', 'mixBlendMode', 'borderBottomStyle', 'borderLeftStyle', 'borderRightStyle'] as const;

export function drawnLines(doc: Document, win: Window): string[] {
  const stages = Array.from(doc.querySelectorAll('.pv-stage'));
  const inside = (root: Element) => Array.from(root.querySelectorAll('*'));
  const outside = outsideStages(doc).filter((c) => !stages.some((s) => c.contains(s))).flatMap((c) => [c, ...inside(c)]);
  const [address = ''] = /^[a-z][\w+.-]*:\/\/[^/]*/i.exec(doc.baseURI) ?? [];
  return [...stages.map((s) => [inside(s), s] as const), [outside, doc.documentElement] as const].flatMap(([els, from]) => [...lookOf(els, from, win), ...saidBy(els, from, win)]).map((line) => withoutAddress(line, address));
}

function saidBy(els: Element[], from: Element, win: Window): string[] {
  const origin = from.getBoundingClientRect();
  const range = from.ownerDocument.createRange();
  const values = (cs: CSSStyleDeclaration) => ALSO_SEEN.map((k) => cs[k]);
  return els.slice(0, LOOK_MAX).map((el) => {
    const texts = Array.from(el.childNodes).filter((n) => n.nodeType === 3 && n.textContent?.trim()).map((n) => {
      range.selectNodeContents(n);
      const b = range.getBoundingClientRect();
      return `${n.textContent!.trim()}@${Math.round(b.left - origin.left)},${Math.round(b.top - origin.top)}`;
    });
    const pseudo = ['::before', '::after'].map((p) => win.getComputedStyle(el, p)).filter((ps) => ps.content && ps.content !== 'none' && ps.content !== 'normal').map((ps) => `${ps.content} ${values(ps).join('|')}`);
    const typed = `${'value' in el ? String(el.value) : ''}${'checked' in el && el.checked ? ' checked' : ''}`;
    return [...texts, typed, ...CONTENT.map((name) => el.getAttribute(name) ?? ''), ...values(win.getComputedStyle(el)), ...pseudo].join('|');
  });
}

export const lookLines = (stage: Element, win: Window): string[] => lookOf(Array.from(stage.querySelectorAll('*')), stage, win);

function lookOf(els: Element[], from: Element, win: Window): string[] {
  const origin = from.getBoundingClientRect();
  const values = (cs: CSSStyleDeclaration) => LOOK_PROPS.map((k) => cs[k]);
  const out: string[] = [];
  for (const el of els.slice(0, LOOK_MAX)) {
    const cs = win.getComputedStyle(el);
    if (cs.display === 'none') continue;
    const b = el.getBoundingClientRect();
    out.push(lookLine(el.tagName, { x: b.left - origin.left, y: b.top - origin.top, w: b.width, h: b.height }, values(cs)));
    for (const pseudo of ['::before', '::after']) {
      const ps = win.getComputedStyle(el, pseudo);
      if (ps.content && ps.content !== 'none' && ps.content !== 'normal') out.push(`${pseudo} ${values(ps).map(steadyValue).join('|')}`);
    }
  }
  return out;
}
