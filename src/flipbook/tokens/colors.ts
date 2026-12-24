import { parseAnyColor } from '../../anyColor.ts';
import { contrastRatio } from '../../checks/renderMath.ts';
import { fromOklch, toHex, toOklch } from '../../colorMath.ts';
import { tokenIndex } from '../../tokenRowView.ts';
import type { Token } from '../../types';
import { NEED } from '../../../server/contrastPairs.js';
import { roleOf, rolesIn } from '../../../server/tokenRoles.js';
import { couldFollow, followersOf, ownValue, type Draft, type Mode } from './edits.ts';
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

function hoverOf(hex: string, ink: string): string {
  const [L, C, h] = toOklch(rgb(hex));
  const lightInk = toOklch(rgb(ink))[0] > L;
  const to = lightInk ? (L > 0.3 ? L - STEP : L + STEP) : L < 0.9 ? L + STEP : L - STEP;
  let c = C;
  let next = fromOklch(to, c, h);
  for (let i = 0; i < 24 && !next.inside; i++) next = fromOklch(to, (c *= 0.9), h);
  return toHex(next.rgb);
}

function near(a: string, b: string): boolean {
  const lab = (hex: string) => {
    const [L, C, h] = toOklch(rgb(hex));
    return [L, C * Math.cos(h), C * Math.sin(h)];
  };
  const [x, y] = [lab(a), lab(b)];
  const far = Math.hypot(...x.map((n, i) => n - y[i]));
  return far > STEP / 4 && far < STEP * 2;
}

export function matchAccent(flat: Token[], path: string, was: Token | null | undefined): { what: string; drafts: Draft[] } | null {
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
  const textIn = (mode: Mode, own = roles.get('color.on-accent')) => {
    const now = own ? hex(own, mode) : '';
    return now.length === 7 && reads(now, hex(accent, mode)) ? now : inkOn(hex(accent, mode));
  };
  const hoverIn = (mode: Mode, own: Token) => {
    const now = hex(own, mode);
    const ink = textIn(mode);
    return now.length === 7 && reads(ink, now) && near(now, hex(accent, mode)) ? now : hoverOf(hex(accent, mode), ink);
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
  const [hovers, texts] = [fit(hover, hoverIn), fit(text, textIn)];
  if (!hovers.length && !texts.length) return null;
  return { what: [hovers.length && 'hover', texts.length && 'text'].filter(Boolean).join(' and '), drafts: [...hovers, ...texts] };
}
