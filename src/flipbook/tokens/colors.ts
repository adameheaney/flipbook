import { parseAnyColor } from '../../anyColor.ts';
import { contrastRatio } from '../../checks/renderMath.ts';
import { fromOklch, toHex, toOklch } from '../../colorMath.ts';
import { tokenIndex } from '../../tokenRowView.ts';
import type { Token } from '../../types';
import { NEED } from '../../../server/contrastPairs.js';
import { roleOf, rolesIn } from '../../../server/tokenRoles.js';
import { hardIn, listed, modesOf, worseThan, type Paint } from './contrast.ts';
import { couldFollow, draftOf, followersOf, keepingDark, ownValue, withDrafts, type Draft, type Mode } from './edits.ts';
import { PALETTE, hexOf } from './sheets.ts';

const READY = 5;
const DEEP = 0.6;

export function readyColors(flat: Token[], path: string): Token[] {
  const { resolve } = tokenIndex(flat);
  const ramps = new Map<string, { t: Token; step: number }[]>();
  for (const t of couldFollow(flat, path, 'color')) {
    const [, ramp, step] = PALETTE.exec(t.name) ?? [];
    if (ramp) ramps.set(ramp, [...(ramps.get(ramp) ?? []), { t, step: Number(step) }]);
  }
  const best = [...ramps.values()].map((steps) => {
    const list = steps.sort((a, b) => a.step - b.step).map((s) => s.t);
    const at = Math.floor(list.length * DEEP);
    const far = (t: Token) => Math.abs(list.indexOf(t) - at);
    return [...list].sort((a, b) => far(a) - far(b));
  });
  const seen = new Set<string>();
  const out: Token[] = [];
  for (let turn = 0; out.length < READY && best.some((list) => turn < list.length); turn++) {
    for (const list of best) {
      const t = list[turn];
      const looks = t && (hexOf(resolve(t.value)) || t.value);
      if (!looks || seen.has(looks)) continue;
      seen.add(looks);
      out.push(t);
    }
  }
  return out.slice(0, READY);
}

const INKS = ['#ffffff', '#111111', '#000000'];
const STEP = 0.06;
const rgb = (hex: string) => parseAnyColor(hex)!.slice(0, 3);
const reads = (ink: string, on: string) => contrastRatio(rgb(ink), rgb(on)) >= NEED;
const inkOn = (hex: string) => INKS.find((ink) => reads(ink, hex)) ?? INKS[0];

function shadeOf(hex: string, ink: string, by = STEP): string {
  const [L, C, h] = toOklch(rgb(hex));
  const lightInk = toOklch(rgb(ink))[0] > L;
  const to = lightInk ? (L > 0.3 ? L - by : L + by) : L < 0.9 ? Math.min(1, L + by) : L - by;
  let c = C;
  let next = fromOklch(to, c, h);
  for (let i = 0; i < 24 && !next.inside; i++) next = fromOklch(to, (c *= 0.9), h);
  return toHex(next.rgb);
}

function gap(a: string, b: string): number {
  const lab = (hex: string) => {
    const [L, C, h] = toOklch(rgb(hex));
    return [L, C * Math.cos(h), C * Math.sin(h)];
  };
  const [x, y] = [lab(a), lab(b)];
  return Math.hypot(...x.map((n, i) => n - y[i]));
}
const goesWithHover = (now: string, accent: string) => gap(now, accent) > STEP / 4 && gap(now, accent) < STEP * 2;

export type Match = { what: string; drafts: Draft[]; to: string };

export function matchAccent(flat: Token[], path: string, was: Token | null | undefined, paint?: Paint): Match | null {
  const roles: Map<string, Token> = rolesIn(flat);
  const accent = roles.get('color.accent');
  if (was === undefined || roleOf(path)?.path !== 'color.accent' || accent?.path !== path) return null;
  const { resolve, resolveDark } = tokenIndex(flat);
  const hex = (t: Token, mode: Mode) => hexOf(mode === 'dark' ? resolveDark(ownValue(t, mode)) : resolve(ownValue(t, mode)));
  const moved = (mode: Mode) => ownValue(accent, mode) !== ownValue(was ?? undefined, mode);
  if ([hex(accent, 'light'), hex(accent, 'dark')].some((h) => h.length !== 7)) return null;
  const following = new Set(followersOf(flat, path).map((t) => t.path));
  const partner = (role: string) => {
    const t = roles.get(role);
    return t && !following.has(t.path) ? t : undefined;
  };
  const text = partner('color.on-accent');
  const hover = partner('color.accent-hover');
  const pressed = partner('color.accent-pressed');
  const textIn = (mode: Mode, own = roles.get('color.on-accent')) => {
    const now = own ? hex(own, mode) : '';
    return now.length === 7 && reads(now, hex(accent, mode)) ? now : inkOn(hex(accent, mode));
  };
  const fillIn = (by: number, fits: (now: string, mode: Mode, to: string) => boolean) => (mode: Mode, own: Token) => {
    const now = hex(own, mode);
    const ink = textIn(mode);
    const to = shadeOf(hex(accent, mode), ink, by);
    return now.length === 7 && reads(ink, now) && fits(now, mode, to) ? now : to;
  };
  const fit = (own: Token | undefined, want: (mode: Mode, own: Token) => string): Draft[] => {
    if (!own) return [];
    const next = (mode: Mode) => {
      const to = moved(mode) ? want(mode, own) : '';
      return to && to !== hex(own, mode) ? to : ownValue(own, mode);
    };
    const [light, dark] = [next('light'), next('dark')];
    const draft = (mode: Mode, value: string): Draft => ({ path: own.path, type: own.type, mode, value });
    return [...(light === own.value ? [] : [draft('light', light)]), ...(dark === (own.dark ?? light) ? [] : [draft('dark', dark)])];
  };
  const parts: [string, Draft[]][] = [['hover', fit(hover, fillIn(STEP, (now, mode) => goesWithHover(now, hex(accent, mode))))], ['pressed', fit(pressed, fillIn(STEP * 2, (now, _mode, to) => gap(now, to) < STEP))], ['text', fit(text, textIn)]];
  const drafts = parts.flatMap(([, list]) => list);
  if (!drafts.length || !modesOf(flat).filter(moved).every((mode) => settles(flat, drafts, mode, 'color.on-accent', paint))) return null;
  return { what: listed(parts.filter(([, list]) => list.length).map(([word]) => word)), drafts, to: path };
}

function settles(flat: Token[], drafts: Draft[], mode: Mode, ink: string, paint?: Paint): boolean {
  const [before, after] = [hardIn(flat, paint), hardIn(withDrafts(flat, drafts), paint)];
  if (after.some((p) => p.mode === mode && p.fg === ink)) return false;
  return modesOf(flat).every((m) => !worseThan(before.filter((p) => p.mode === m), after.filter((p) => p.mode === m)).length);
}

const FILLS: Record<string, { base: string; moves: [string, string, number][] }> = {
  'color.on-accent': { base: 'color.accent', moves: [['hover', 'color.accent-hover', STEP], ['pressed', 'color.accent-pressed', STEP * 2]] },
  'color.on-danger': { base: 'color.danger', moves: [['hover', 'color.danger-hover', STEP]] },
};

export type Fix = { use: string; drafts: Draft[] } | (Match & { use?: undefined });

export function fixFor(flat: Token[], ink: string, mode: Mode, paint: Paint = hexOf): Fix | null {
  const roles: Map<string, Token> = rolesIn(flat);
  const own = roles.get(ink);
  if (!own) return null;
  const { resolve, resolveDark } = tokenIndex(flat);
  const hex = (t: Token) => paint((mode === 'dark' ? resolveDark : resolve)(ownValue(t, mode)));
  const draft = (t: Token, value: string) => keepingDark(flat, draftOf({ path: t.path, type: t.type === 'other' ? 'color' : t.type }, mode, value));
  const keeping = (d: Draft): Draft => {
    const t = flat.find((x) => x.path === d.path)!;
    return d.mode === 'light' && t.dark === undefined ? { ...d, keepDark: d.keepDark ?? t.value } : d;
  };
  const twoWays = modesOf(flat).length > 1;
  const saved = (drafts: Draft[], apart = false) => {
    const tries = !twoWays ? [drafts] : apart ? [drafts.map(keeping)] : [drafts, drafts.map(keeping)];
    return tries.find((list) => settles(flat, list, mode, ink, paint));
  };

  const use = hardIn(flat, paint).find((p) => p.mode === mode && p.fg === ink)?.fix;
  const one = use && saved([draft(own, use)]);
  if (one) return { use, drafts: one };

  const { base, moves } = FILLS[ink] ?? {};
  const main = base && roles.get(base);
  const on = main ? hex(main) : '';
  if (!main || on.length !== 7) return null;
  const now = hex(own);
  for (const text of [now, ...INKS]) {
    if (text.length !== 7 || !reads(text, on)) continue;
    const parts = moves!.flatMap(([word, role, by]) => {
      const t = roles.get(role);
      const fill = t ? hex(t) : '';
      return !t || !fill || (fill.length === 7 && reads(text, fill)) ? [] : [{ word, draft: draft(t, shadeOf(on, text, by)) }];
    });
    if (text !== now) parts.push({ word: 'text', draft: draft(own, text) });
    const drafts = parts.length ? saved(parts.map((p) => p.draft), main.dark !== undefined) : undefined;
    if (drafts) return { what: listed(parts.map((p) => p.word)), drafts, to: main.path };
  }
  return null;
}
