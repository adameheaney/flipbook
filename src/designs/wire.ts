import { REACTIONS, type Reaction } from '../../preview/pseudo.ts';
import type { Extent, Framing } from '../preview/frameFit';
import type { Crash, LoadFailure } from '../preview/loadProblem';
import type { Force } from '../preview/previewLayers';
import type { Rect } from '../preview/rects';
import type { KeptValue, Theme } from '../types';

export type Values = Record<string, unknown>;
export type Override = { values: Values; reports: string[] };

export type Look = { state?: string; props?: Values; override?: Override; force?: Force; vars?: Record<string, string>; framed?: boolean; over?: Framing['over']; spotlight?: string; remembers?: Record<string, KeptValue> };
export type Mounting = Look & {
  dir: string;
  name: string;
  mode: 'grid' | 'single';
  theme: Theme;
  version: string;
  tokensAt?: string;
  fill?: boolean;
  thumb?: boolean;
  reset?: boolean;
  restart?: boolean;
  plays?: 'shown' | 'cued';
  shell?: boolean;
  leads?: boolean;
};

export type Measured = { w: number; h: number; widest: number; tallest: number; count: number; paper: string; reacts: Reaction[] };
export type Settled = { drawn: boolean; failure: string; height: number };
export type KeyPress = Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey' | 'repeat'>;

export type Spot = { path: string; tag: string; text: string; classes: string; part: string; label: string; html: string; shell: boolean };
export type View = { w: number; h: number };
export type Pointed = { spot: Spot; rect: Rect; view: View };
export type Place = { key: string; rect: Rect | null };
export type Tracked = { places: Place[]; view: View };
export type TrackedSpot = { key: string } & Pick<Spot, 'path' | 'tag' | 'text' | 'classes'>;

export const SPOT_MOST = { path: 600, tag: 40, text: 160, classes: 200, part: 80, label: 120, html: 600, key: 200, places: 50 };

export type ToDesigns =
  | { t: 'mount'; id: number; frame: string; away: number; opts: Mounting }
  | { t: 'look'; id: number; look: Look }
  | { t: 'drop'; id: number }
  | { t: 'away'; list: [number, number][] }
  | { t: 'bring'; id: number; part: string }
  | { t: 'scroll'; id: number; top: number }
  | { t: 'watch'; id: number; on: boolean }
  | { t: 'point'; id: number; on: boolean }
  | { t: 'track'; id: number; spots: TrackedSpot[] }
  | { t: 'keys'; combos: string[] }
  | { t: 'compiled'; files: string[] }
  | { t: 'ping'; n: number }
  | { t: 'call'; n: number; what: string; args: unknown[] }
  | { t: 'stop'; n: number };

export type FromDesigns =
  | { t: 'ready' }
  | { t: 'size'; id: number; seen: Extent }
  | { t: 'shown'; id: number; moves: boolean }
  | { t: 'drawing'; id: number; on: boolean }
  | { t: 'fail'; id: number; failure: LoadFailure | null }
  | { t: 'crash'; id: number; crash: Crash }
  | { t: 'report'; id: number; name: string; value: unknown }
  | { t: 'went'; id: number; to: string }
  | { t: 'measured'; id: number; seen: Measured }
  | { t: 'pointed'; id: number; seen: Pointed }
  | { t: 'tracked'; id: number; seen: Tracked }
  | { t: 'scrolled'; id: number; top: number }
  | { t: 'key'; id: number; press: KeyPress }
  | { t: 'pong'; n: number }
  | { t: 'answer'; n: number; ok: boolean; value: unknown };

export function packOverride(override: Values | undefined): Override | undefined {
  if (!override) return undefined;
  const values: Values = {};
  const reports: string[] = [];
  for (const [name, value] of Object.entries(override)) {
    if (typeof value === 'function') reports.push(name);
    else values[name] = value;
  }
  return { values, reports };
}

export function unpackOverride(packed: Override | undefined, report: (name: string, value: unknown) => void): Values | undefined {
  if (!packed) return undefined;
  return { ...packed.values, ...Object.fromEntries(packed.reports.map((name) => [name, (...args: unknown[]) => report(name, plainValue(args[0]))])) };
}

export const plainValue = (value: unknown): unknown => (value === null || ['string', 'number', 'boolean', 'undefined'].includes(typeof value) ? value : {});

const amount = (n: unknown, most = 100_000) => (typeof n === 'number' && Number.isFinite(n) ? Math.min(most, Math.max(0, n)) : 0);
export const LINK_MOST = 500;
export const readLink = (to: unknown) => words(to, LINK_MOST);
const words = (s: unknown, most: number) => (typeof s === 'string' ? s.slice(0, most) : '');

export function readFailure(raw: unknown): LoadFailure | null {
  if (!raw || typeof raw !== 'object') return null;
  const f = raw as Record<string, unknown>;
  return { headline: words(f.headline, 500), where: words(f.where, 500), details: words(f.details, 8000), check: words(f.check, 8000), ...(f.lost === true ? { lost: true } : {}) };
}

export function readCrash(raw: unknown): Crash | null {
  if (!raw || typeof raw !== 'object') return null;
  const c = raw as Record<string, unknown>;
  return { example: words(c.example, 200), said: words(c.said, 2000) };
}

function readRect(raw: unknown): Rect | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const place = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) ? Math.min(100_000, Math.max(-100_000, n)) : 0);
  return { left: place(r.left), top: place(r.top), right: place(r.right), bottom: place(r.bottom) };
}

export function readExtent(raw: unknown): Extent {
  const e = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const view = (e.view && typeof e.view === 'object' ? e.view : {}) as Record<string, unknown>;
  return { draw: amount(e.draw), view: { w: amount(view.w), h: amount(view.h) }, down: amount(e.down), flow: readRect(e.flow), all: readRect(e.all), whole: e.whole === true, used: e.used === true };
}

export function readMeasured(raw: unknown): Measured {
  const m = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const paper = words(m.paper, 80);
  return { w: amount(m.w), h: amount(m.h), widest: amount(m.widest), tallest: amount(m.tallest), count: amount(m.count), paper: /^(?:rgba?|color|oklch|oklab|lab|lch|hsla?)\([\w\s.,%/+-]*\)$/.test(paper) ? paper : '', reacts: REACTIONS.filter((r) => Array.isArray(m.reacts) && m.reacts.includes(r)) };
}

const fields = (raw: unknown) => (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;

function readView(raw: unknown): View {
  const v = fields(raw);
  return { w: amount(v.w), h: amount(v.h) };
}

export function readPointed(raw: unknown): Pointed | null {
  const p = fields(raw);
  const s = fields(p.spot);
  const rect = readRect(p.rect);
  const [path, tag] = [words(s.path, SPOT_MOST.path), words(s.tag, SPOT_MOST.tag)];
  if (!rect || !path || !tag) return null;
  const spot = { path, tag, text: words(s.text, SPOT_MOST.text), classes: words(s.classes, SPOT_MOST.classes), part: words(s.part, SPOT_MOST.part), label: words(s.label, SPOT_MOST.label), html: words(s.html, SPOT_MOST.html), shell: s.shell === true };
  return { spot, rect, view: readView(p.view) };
}

export function readTracked(raw: unknown): Tracked {
  const t = fields(raw);
  const places = new Map<string, Place>();
  for (const one of Array.isArray(t.places) ? t.places.slice(0, SPOT_MOST.places) : []) {
    const { key: named, rect } = fields(one);
    const key = words(named, SPOT_MOST.key);
    if (key && !places.has(key)) places.set(key, { key, rect: readRect(rect) });
  }
  return { places: [...places.values()], view: readView(t.view) };
}

export const readAmount = amount;
