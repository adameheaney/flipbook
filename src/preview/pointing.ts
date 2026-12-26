import { SPOT_MOST, type Pointed, type Spot, type Tracked, type TrackedSpot } from '../designs/wire.ts';
import { rectOf } from './reachDom.ts';
import { STEP_KEYS, boxIn, classesOf, findSpot, inShell, isWrapper, pathOf, spokenSpot, stepFrom, tagOf, textOf, type Elem, type Fiber } from './spots.ts';

const SHOW_MS = 120;
const MOVING_MS = 1000;
const TAG_HIGH = 18;
const HOW = 'Pick what you want changed. Arrow keys move through the design, Enter picks.';
const HELD = ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'dblclick', 'auxclick'] as const;
const CROSSHAIR = 'html, html *, html *::before, html *::after { cursor: crosshair !important; }';
const LOOK = `
  .box { position: absolute; box-sizing: border-box; border: 2px solid #1f2023; border-radius: 3px; box-shadow: 0 0 0 1.5px #fff, inset 0 0 0 1.5px #fff; }
  .tag { position: absolute; box-sizing: border-box; block-size: ${TAG_HIGH}px; max-inline-size: 100%; padding: 0 6px; border-radius: 3px; background: #1f2023; box-shadow: 0 0 0 1.5px #fff; color: #fff; font: 600 11px/${TAG_HIGH}px system-ui, sans-serif; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
`;

const viewOf = (win: Window) => ({ w: win.innerWidth, h: win.innerHeight });

function usefulOf(from: EventTarget | null, win: Window): Element | null {
  let el = from && (from as Node).nodeType === 1 ? (from as Element) : null;
  while (el) {
    const svg: SVGSVGElement | null = (el as SVGElement).ownerSVGElement ?? null;
    if (svg) el = svg;
    else if (win.getComputedStyle(el).display === 'contents') el = el.parentElement;
    else break;
  }
  return !el || !el.isConnected || isWrapper(el) || el.closest('.pv-error, [data-spotlight]') ? null : el;
}

function fiberOf(el: Element): Fiber | null {
  for (let at: Element | null = el; at; at = at.parentElement) {
    const key = Object.keys(at).find((name) => name.startsWith('__reactFiber$'));
    if (key) return (at as unknown as Record<string, Fiber>)[key];
  }
  return null;
}

const shellOf = (el: Element, doc: Document) => Array.from(doc.querySelectorAll('.pv-stage[data-shell]')).some((stage) => inShell(fiberOf(el), stage));
const labelOf = (el: Element) => ['aria-label', 'alt', 'title', 'placeholder'].map((name) => el.getAttribute(name)?.trim()).find(Boolean) ?? '';

function spotOf(el: Element, doc: Document): Spot {
  return {
    path: pathOf(el, doc.body),
    tag: tagOf(el),
    text: textOf(el),
    classes: classesOf(el),
    part: (el.closest('[data-part]')?.getAttribute('data-part') ?? '').slice(0, SPOT_MOST.part),
    label: labelOf(el).slice(0, SPOT_MOST.label),
    html: el.outerHTML.slice(0, SPOT_MOST.html),
    shell: shellOf(el, doc),
  };
}

function eachChange(win: Window, doc: Document, run: (redrawn: boolean) => void) {
  let tick = 0;
  let redrawn = false;
  let until = 0;
  const soon = () => {
    tick ||= win.requestAnimationFrame(() => {
      tick = 0;
      const was = redrawn;
      redrawn = false;
      run(was);
      if (Date.now() < until) soon();
    });
  };
  const moving = () => {
    until = Date.now() + MOVING_MS;
    soon();
  };
  const { MutationObserver: Mutations, ResizeObserver: Sizes } = win as unknown as typeof globalThis;
  const changes = new Mutations((records) => {
    redrawn ||= records.some((r) => r.type !== 'attributes' || r.attributeName === 'class');
    soon();
  });
  changes.observe(doc.documentElement, { childList: true, subtree: true, attributes: true, characterData: true });
  const sizes = new Sizes(soon);
  if (doc.body) sizes.observe(doc.body);
  const events: [string, () => void][] = [['scroll', soon], ['resize', soon], ['load', soon], ['transitionend', soon], ['animationend', soon], ['transitionrun', moving], ['animationstart', moving]];
  for (const [name, fn] of events) win.addEventListener(name, fn, { capture: true, passive: true });
  return {
    soon,
    stop: () => {
      changes.disconnect();
      sizes.disconnect();
      for (const [name, fn] of events) win.removeEventListener(name, fn, true);
      if (tick) win.cancelAnimationFrame(tick);
      tick = until = 0;
    },
  };
}

function outlineIn(win: Window, doc: Document) {
  let host: HTMLElement | null = null;
  let layer: Element | null = null;
  let box: HTMLElement;
  let tag: HTMLElement;
  const drop = () => {
    host?.remove();
    host = layer = null;
  };
  const raise = () => {
    try {
      if (host!.matches(':popover-open')) host!.hidePopover();
      host!.showPopover();
    } catch {
      return;
    }
  };
  const open = () => {
    host = doc.createElement('flipbook-pointer');
    host.dataset.spotlight = '';
    host.setAttribute('aria-hidden', 'true');
    host.setAttribute('popover', 'manual');
    host.style.cssText = 'all: initial !important; display: block !important; position: fixed !important; inset: 0 !important; overflow: clip !important; pointer-events: none !important; z-index: 2147483647 !important;';
    const inside = host.attachShadow({ mode: 'closed' });
    const style = doc.createElement('style');
    style.textContent = LOOK;
    box = doc.createElement('div');
    box.className = 'box';
    tag = doc.createElement('div');
    tag.className = 'tag';
    inside.append(style, box, tag);
    doc.body.append(host);
    raise();
    if (!win.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) for (const el of [box, tag]) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: SHOW_MS, easing: 'ease-out' });
  };
  return {
    drop,
    show: (el: Element | null) => {
      if (!el) return drop();
      if (!host?.isConnected) {
        drop();
        open();
      }
      const over = el.closest('dialog:modal, :popover-open');
      if (over && over !== layer) raise();
      layer = over;
      const view = viewOf(win);
      const r = boxIn(rectOf(el), view);
      Object.assign(box.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.right - r.left}px`, height: `${r.bottom - r.top}px` });
      if (tag.textContent !== tagOf(el)) tag.textContent = tagOf(el);
      const above = r.top >= TAG_HIGH + 4;
      const below = !above && r.bottom + TAG_HIGH + 4 <= view.h;
      Object.assign(tag.style, { left: `${Math.max(2, Math.min(r.left, view.w - tag.offsetWidth - 2))}px`, top: `${above ? r.top - TAG_HIGH - 3 : below ? r.bottom + 3 : r.top + 4}px` });
    },
  };
}

function speakerIn(doc: Document) {
  const host = doc.createElement('flipbook-keys');
  host.dataset.spotlight = '';
  host.tabIndex = 0;
  host.setAttribute('role', 'application');
  host.setAttribute('aria-label', HOW);
  host.style.cssText = 'all: initial !important; position: fixed !important; inset: 0 auto auto 0 !important; inline-size: 1px !important; block-size: 1px !important; overflow: hidden !important; clip-path: inset(50%) !important; white-space: nowrap !important;';
  const words = doc.createElement('span');
  words.setAttribute('aria-live', 'assertive');
  host.append(words);
  doc.body.prepend(host);
  return { host, say: (text: string) => void (words.textContent !== text && (words.textContent = text)) };
}

export function pointingIn(win: Window, doc: Document, tell: { pointed: (what: Pointed) => void; tracked: (now: Tracked) => void; left: () => void }) {
  let on = false;
  let at: { x: number; y: number } | null = null;
  let chosen: Element | null = null;
  let speaker: ReturnType<typeof speakerIn> | null = null;
  let told = false;
  let sheet: CSSStyleSheet | null = null;
  let spots: TrackedSpot[] = [];
  let sent = '';
  let changes: ReturnType<typeof eachChange> | null = null;
  const kept = new Map<string, { el: Element; sure: boolean }>();
  const outline = outlineIn(win, doc);

  const elementOf = (spot: TrackedSpot, redrawn: boolean): Element | null => {
    const was = kept.get(spot.key);
    if (was?.el.isConnected && (was.sure || !redrawn)) return was.el;
    if (!was && !redrawn && sent) return null;
    const found = findSpot(spot, doc.body as Elem);
    if (found) kept.set(spot.key, { el: found.el as Element, sure: found.sure });
    else kept.delete(spot.key);
    return (found?.el as Element) ?? null;
  };
  const report = (redrawn: boolean) => {
    if (!spots.length || !doc.body) return;
    const places = spots.map((spot) => {
      const el = elementOf(spot, redrawn);
      return { key: spot.key, rect: el?.getClientRects().length ? rectOf(el) : null };
    });
    const now = { places, view: viewOf(win) };
    const text = JSON.stringify(now, (_, value) => (typeof value === 'number' ? Math.round(value * 10) / 10 : value));
    if (text === sent) return;
    sent = text;
    tell.tracked(now);
  };
  const run = (redrawn: boolean) => {
    if (on && doc.body) outline.show(chosen?.isConnected ? chosen : at ? usefulOf(doc.elementFromPoint(at.x, at.y), win) : null);
    report(redrawn);
  };
  const follow = () => {
    if (on || spots.length) {
      changes ??= eachChange(win, doc, run);
      changes.soon();
    } else {
      changes?.stop();
      changes = null;
    }
  };

  const point = (from: EventTarget | null) => {
    const el = usefulOf(from, win);
    if (el) tell.pointed({ spot: spotOf(el, doc), rect: rectOf(el), view: viewOf(win) });
  };
  const hold = (e: Event) => {
    if (!e.isTrusted) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const { button } = e as MouseEvent;
    if (e.type === 'pointerdown') told = false;
    if (button !== 0) return;
    const disabled = e.type === 'pointerup' && (e.target as Element | null)?.closest?.(':disabled');
    if (told || !(disabled || e.type === 'click')) return;
    told = Boolean(disabled);
    point(e.target);
  };
  const move = (e: Event) => {
    if (!e.isTrusted) return;
    const { clientX: x, clientY: y } = e as PointerEvent;
    chosen = null;
    at = { x, y };
    changes?.soon();
  };
  const leave = (e: Event) => {
    if (!e.isTrusted || (e as PointerEvent).relatedTarget) return;
    at = null;
    changes?.soon();
  };
  const choices = () => Array.from(doc.body.querySelectorAll('*')).filter((el) => usefulOf(el, win) === el && el.checkVisibility({ visibilityProperty: true }) && el.getClientRects().length > 0);
  const press = (e: Event) => {
    const { key, ctrlKey, metaKey, altKey } = e as KeyboardEvent;
    if (!e.isTrusted || ctrlKey || metaKey || altKey) return;
    const picks = key === 'Enter' || key === ' ';
    const leaves = key === 'Escape' && !(e as KeyboardEvent).isComposing;
    if (!picks && !leaves && !STEP_KEYS.includes(key)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (leaves) return void ((e as KeyboardEvent).repeat || tell.left());
    if (picks) return void ((e as KeyboardEvent).repeat || point(chosen?.isConnected ? chosen : doc.activeElement));
    settle();
    chosen = stepFrom(choices(), chosen, key);
    if (!chosen) return;
    chosen.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    speaker?.say(spokenSpot(chosen, labelOf(chosen)));
    changes?.soon();
  };
  const focused = (e: Event) => {
    const el = usefulOf(e.target, win);
    if (!e.isTrusted || !el || !(e.target as Element).matches(':focus-visible')) return;
    chosen = el;
    changes?.soon();
  };
  const settle = () => {
    if (doc.hasFocus() && (!doc.activeElement || doc.activeElement === doc.body)) speaker?.host.focus({ preventScroll: true });
  };
  const listen = (how: 'addEventListener' | 'removeEventListener') => {
    for (const name of HELD) win[how](name, hold, { capture: true });
    win[how]('pointermove', move, { capture: true });
    win[how]('pointerout', leave, { capture: true });
    win[how]('keydown', press, { capture: true });
    win[how]('focusin', focused, { capture: true });
  };
  const setOn = (next: boolean) => {
    if (next === on) return;
    on = next;
    at = null;
    chosen = null;
    told = false;
    listen(on ? 'addEventListener' : 'removeEventListener');
    if (on) {
      sheet = new (win as unknown as typeof globalThis).CSSStyleSheet();
      sheet.replaceSync(CROSSHAIR);
      doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, sheet];
      speaker = speakerIn(doc);
    } else {
      speaker?.host.remove();
      speaker = null;
      doc.adoptedStyleSheets = doc.adoptedStyleSheets.filter((one) => one !== sheet);
      sheet = null;
      outline.drop();
    }
    follow();
  };
  const track = (list: TrackedSpot[]) => {
    spots = list.slice(0, SPOT_MOST.places);
    sent = '';
    kept.clear();
    follow();
  };
  return {
    point: setOn,
    track,
    stop: () => {
      setOn(false);
      track([]);
    },
  };
}
