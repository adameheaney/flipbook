import { SPOT_MOST, type TrackedSpot, type View } from '../designs/wire.ts';
import type { Rect } from './rects.ts';

export type Elem = {
  readonly tagName: string;
  readonly id: string;
  readonly textContent: string | null;
  readonly parentElement: Elem | null;
  readonly children: ArrayLike<Elem>;
  getAttribute(name: string): string | null;
};
export type Fiber = { return: Fiber | null; type?: unknown; elementType?: unknown; stateNode?: unknown; memoizedProps?: unknown };

const READ_MOST = 4000;
const WALK_MOST = 20_000;
const WRAPPER = /(?:^|\s)pv-(?:stage|single|grid|cell|label|groups?|group-label|shell-slot|error|failed[\w-]*)(?:\s|$)/;
const STEP = /^([^\s>:]+)(?::nth-of-type\((\d+)\))?$/;

const squeezed = (s: string | null, most: number) => (s ?? '').slice(0, READ_MOST).replace(/\s+/g, ' ').trim().slice(0, most);

export const tagOf = (el: Elem) => el.tagName.toLowerCase().slice(0, SPOT_MOST.tag);
export const textOf = (el: Elem) => squeezed(el.textContent, SPOT_MOST.text);
export const classesOf = (el: Elem) => squeezed(el.getAttribute('class'), SPOT_MOST.classes);
export const isWrapper = (el: Elem) => /^(?:html|body)$/i.test(el.tagName) || el.id === 'root' || WRAPPER.test(el.getAttribute('class') ?? '');

const sameTag = (a: Elem, b: Elem) => a.tagName.toLowerCase() === b.tagName.toLowerCase();

function placesOf(el: Elem, body: Elem): number[] {
  const out: number[] = [];
  for (let at: Elem | null = el; at && at !== body; at = at.parentElement) out.unshift(at.parentElement ? Array.prototype.indexOf.call(at.parentElement.children, at) : 0);
  return out;
}

export function pathOf(el: Elem, body: Elem): string {
  const steps: string[] = [];
  for (let at: Elem | null = el; at && at !== body; at = at.parentElement) {
    const here = at;
    const alike = Array.from(at.parentElement?.children ?? []).filter((other) => sameTag(other, here));
    steps.unshift(alike.length > 1 ? `${tagOf(at)}:nth-of-type(${alike.indexOf(at) + 1})` : tagOf(at));
  }
  while (steps.length && steps.join(' > ').length > SPOT_MOST.path) steps.pop();
  return steps.join(' > ');
}

function along(path: string, body: Elem): { trail: Elem[]; whole: boolean } {
  const trail: Elem[] = [];
  let at = body;
  for (const step of path.split('>')) {
    const [, tag, nth] = STEP.exec(step.trim()) ?? [];
    const next = tag ? Array.from(at.children).filter((el) => tagOf(el) === tag.toLowerCase())[Number(nth ?? 1) - 1] : undefined;
    if (!next) return { trail, whole: false };
    trail.push(next);
    at = next;
  }
  return { trail, whole: true };
}

function nearest(found: Elem[], old: number[], body: Elem): Elem | null {
  let best: Elem | null = null;
  let least = [Infinity, Infinity];
  for (const el of found) {
    const places = placesOf(el, body);
    let shared = 0;
    while (shared < places.length && shared < old.length && places[shared] === old[shared]) shared += 1;
    const far = [places.length + old.length - 2 * shared, Math.abs((places[shared] ?? 0) - (old[shared] ?? 0))];
    if (far[0] < least[0] || (far[0] === least[0] && far[1] < least[1])) [best, least] = [el, far];
  }
  return best;
}

function placesAlong(path: string, trail: Elem[], body: Elem): number[] {
  const known = trail.length ? placesOf(trail[trail.length - 1], body) : [];
  const missing = path.split('>').slice(trail.length).map((step) => Number(STEP.exec(step.trim())?.[2] ?? 1) - 1);
  return [...known, ...missing];
}

function tagged(body: Elem, tag: string): Elem[] {
  const out: Elem[] = [];
  const left = Array.from(body.children).reverse();
  for (let seen = 0; left.length && seen < WALK_MOST; seen += 1) {
    const el = left.pop()!;
    if (tagOf(el) === tag && !isWrapper(el)) out.push(el);
    for (let i = el.children.length - 1; i >= 0; i -= 1) left.push(el.children[i]);
  }
  return out;
}

export type Found = { el: Elem; sure: boolean };

export function findSpot(spot: Omit<TrackedSpot, 'key'>, body: Elem): Found | null {
  const tag = spot.tag.toLowerCase();
  const { path, text, classes } = spot;
  const { trail, whole } = along(path, body);
  const last = whole ? trail[trail.length - 1] : undefined;
  const there = last && tagOf(last) === tag && !isWrapper(last) ? last : null;
  if (there) {
    const [t, c] = [textOf(there) === text, classesOf(there) === classes];
    if ((t && c) || (t && text) || (c && classes)) return { el: there, sure: true };
  }
  if (text || classes) {
    const old = placesAlong(path, trail, body);
    const alike = tagged(body, tag).map((el) => ({ el, t: textOf(el) === text, c: classesOf(el) === classes }));
    const pick = (keep: (one: { t: boolean; c: boolean }) => unknown) => nearest(alike.filter(keep).map((one) => one.el), old, body);
    const same = pick((one) => one.t && one.c);
    if (same) return { el: same, sure: true };
    const close = pick((one) => one.c && classes) ?? pick((one) => one.t && text);
    if (close) return { el: close, sure: false };
  }
  if (there) return { el: there, sure: false };
  const above = [...trail].reverse().find((el) => !isWrapper(el));
  return above ? { el: above, sure: false } : null;
}

export function inShell(from: Fiber | null | undefined, stage: unknown): boolean {
  const chain: Fiber[] = [];
  let at = from ?? null;
  while (at && at.stateNode !== stage && chain.length < WALK_MOST) {
    chain.push(at);
    at = at.return;
  }
  if (!at || at.stateNode !== stage || chain.length < 2) return false;
  const shell = chain[chain.length - 2].memoizedProps as { children?: { type?: unknown } } | null | undefined;
  const scene = shell?.children?.type;
  return Boolean(scene) && !chain.slice(0, -2).some((f) => f.type === scene || f.elementType === scene);
}

export function boxIn(rect: Rect, view: View): Rect {
  const within = (n: number, most: number) => Math.min(most, Math.max(0, n));
  return { left: within(rect.left, view.w), top: within(rect.top, view.h), right: within(rect.right, view.w), bottom: within(rect.bottom, view.h) };
}

export const STEP_KEYS = ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'];

const within = <E extends Elem>(el: E, outer: E) => {
  for (let at: Elem | null = el.parentElement; at; at = at.parentElement) if (at === outer) return true;
  return false;
};

export function stepFrom<E extends Elem>(list: E[], at: E | null, key: string): E | null {
  const i = at ? list.indexOf(at) : -1;
  if (i < 0) return list[0] ?? null;
  const next = list[i + 1];
  if (key === 'ArrowRight') return next ?? list[i];
  if (key === 'ArrowLeft') return list[i - 1] ?? list[i];
  if (key === 'ArrowDown') return next && within(next, list[i]) ? next : list[i];
  return list.slice(0, i).findLast((el) => within(list[i], el)) ?? list[i];
}

export const spokenSpot = (el: Elem, label: string) => {
  const said = label || textOf(el);
  return said ? `${tagOf(el)}, ${said.slice(0, 80)}` : tagOf(el);
};
