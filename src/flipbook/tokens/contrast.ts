import { parseAnyColor } from '../../anyColor.ts';
import { contrastRatio } from '../../checks/renderMath.ts';
import { nearestOn } from '../../contrastFix.ts';
import type { Token } from '../../types';
import { failingPairs, measuredPairs, worstOf } from '../../../server/contrastPairs.js';
import { ownValue, type Mode } from './edits.ts';
import { indexOf, perFlat, rolesOf } from './perFlat.ts';
import { hexOf, niceName } from './sheets.ts';

type Pair = { fg: string; bg: string; under: string; ratio: number };
export type HardPair = Pair & { fix: string };
type In<T> = T & { mode: Mode };
export type HardIn = In<HardPair>;
export type Paint = (value: string) => string;
type Get = (path: string) => string;

function measured(get: Get, dark: boolean) {
  const seen = new Map<string, ReturnType<typeof parseAnyColor>>();
  const read = (path: string) => {
    if (!seen.has(path)) seen.set(path, parseAnyColor(get(path)));
    return seen.get(path)!;
  };
  const pairs = measuredPairs(read, dark);
  return { read, pairs, failing: failingPairs(pairs, contrastRatio).map(({ fg, bg, under, ratio }): Pair => ({ fg, bg, under, ratio })) };
}

export const tooFaint = (get: Get, dark: boolean) => measured(get, dark).failing;

export function hardToRead(get: Get, dark: boolean, only = ''): HardPair[] {
  const { read, pairs, failing } = measured(get, dark);
  const fixes = new Map<string, string>();
  const fixOf = (fg: string) => {
    const ink = read(fg);
    if (!fixes.has(fg)) fixes.set(fg, ink[3] === 1 ? (nearestOn(ink.slice(0, 3), pairs.filter((p) => p.fg === fg).map((p) => p.ground))?.value ?? '') : '');
    return fixes.get(fg)!;
  };
  return failing.filter((p) => !only || p.fg === only || p.bg === only).map((p) => ({ ...p, fix: fixOf(p.fg) }));
}

export const worseThan = (before: Pair[], after: Pair[]) =>
  worstOf(after.filter((p) => {
    const was = before.find((x) => x.fg === p.fg && x.bg === p.bg && x.under === p.under);
    return !was || p.ratio < was.ratio - 0.1;
  }));

export const modesOf = (flat: Token[]): Mode[] => (flat.some((t) => t.dark !== undefined) ? ['light', 'dark'] : ['light']);
export function darkNote(flat: Token[]): string {
  if (modesOf(flat).length > 1) return '';
  return flat.length ? 'Your tokens have no dark colors yet, so dark may be hard to read.' : 'You have no tokens, so dark is only what a design does itself.';
}

const eachMode = <T>(flat: Token[], paint: Paint, find: (get: Get, dark: boolean) => T[]): In<T>[] => {
  const { resolve, resolveDark } = indexOf(flat);
  const roles = rolesOf(flat);
  return modesOf(flat).flatMap((mode) => {
    const get = (p: string) => (roles.has(p) ? paint((mode === 'dark' ? resolveDark : resolve)(ownValue(roles.get(p), mode))) : '');
    return find(get, mode === 'dark').map((p) => ({ ...p, mode }));
  });
};

export const hardIn = (flat: Token[], paint: Paint = hexOf, only = ''): HardIn[] => eachMode(flat, paint, (get, dark) => hardToRead(get, dark, only));

const pairsBy = perFlat(() => new Map<Paint, In<Pair>[]>());
export function hardPairs(flat: Token[], paint: Paint = hexOf): In<Pair>[] {
  const kept = pairsBy(flat);
  let pairs = kept.get(paint);
  if (!pairs) kept.set(paint, (pairs = eachMode(flat, paint, tooFaint)));
  return pairs;
}

export function hardTokens(flat: Token[], paint?: Paint): Set<string> {
  const roles = rolesOf(flat);
  return new Set(hardPairs(flat, paint).flatMap((p) => [p.fg, p.bg]).map((p) => roles.get(p)!.path));
}

export type HardRow = { path: string; title: string; note: string };
export const listed = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

export function hardRows(flat: Token[], paint?: Paint): HardRow[] {
  const roles = rolesOf(flat);
  const hard = hardPairs(flat, paint);
  return [...new Set(hard.map((p) => p.fg))].map((fg) => {
    const own = hard.filter((p) => p.fg === fg);
    const modes = [...new Set(own.map((p) => p.mode))];
    const fills = [...new Set(own.map((p) => niceName(p.bg)))];
    const on = fills.length > 2 ? `${fills[0]} and ${fills.length - 1} more` : listed(fills);
    return { path: roles.get(fg)!.path, title: niceName(fg), note: modes.length < modesOf(flat).length ? `In ${modes[0]}, on ${on}` : `On ${on}` };
  });
}
