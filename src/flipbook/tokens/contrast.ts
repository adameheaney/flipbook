import { parseAnyColor } from '../../anyColor.ts';
import { contrastRatio } from '../../checks/renderMath.ts';
import { nearestOn } from '../../contrastFix.ts';
import { tokenIndex } from '../../tokenRowView.ts';
import type { Token } from '../../types';
import { failingPairs, measuredPairs, worstOf } from '../../../server/contrastPairs.js';
import { rolesIn } from '../../../server/tokenRoles.js';
import { ownValue, type Mode } from './edits.ts';
import { hexOf, niceName } from './sheets.ts';

export type HardPair = { fg: string; bg: string; under: string; ratio: number; fix: string };
export type HardIn = HardPair & { mode: Mode };
export type Paint = (value: string) => string;

export function hardToRead(get: (path: string) => string, dark: boolean, only = ''): HardPair[] {
  const pairs = measuredPairs((p) => parseAnyColor(get(p)), dark);
  const fixes = new Map<string, string>();
  const fixOf = (fg: string) => {
    const ink = parseAnyColor(get(fg))!;
    if (!fixes.has(fg)) fixes.set(fg, ink[3] === 1 ? (nearestOn(ink.slice(0, 3), pairs.filter((p) => p.fg === fg).map((p) => p.ground))?.value ?? '') : '');
    return fixes.get(fg)!;
  };
  return failingPairs(pairs, contrastRatio)
    .filter((p) => !only || p.fg === only || p.bg === only)
    .map(({ fg, bg, under, ratio }) => ({ fg, bg, under, ratio, fix: fixOf(fg) }));
}

export const worseThan = (before: HardPair[], after: HardPair[]) =>
  worstOf(after.filter((p) => {
    const was = before.find((x) => x.fg === p.fg && x.bg === p.bg && x.under === p.under);
    return !was || p.ratio < was.ratio - 0.1;
  }));

export const modesOf = (flat: Token[]): Mode[] => (flat.some((t) => t.dark !== undefined) ? ['light', 'dark'] : ['light']);
export function darkNote(flat: Token[]): string {
  if (modesOf(flat).length > 1) return '';
  return flat.length ? 'Your tokens have no dark colors yet, so dark may be hard to read.' : 'You have no tokens, so dark is only what a design does itself.';
}

export function hardIn(flat: Token[], paint: Paint = hexOf, only = ''): HardIn[] {
  const { resolve, resolveDark } = tokenIndex(flat);
  const roles: Map<string, Token> = rolesIn(flat);
  return modesOf(flat).flatMap((mode) => {
    const get = (p: string) => (roles.has(p) ? paint((mode === 'dark' ? resolveDark : resolve)(ownValue(roles.get(p), mode))) : '');
    return hardToRead(get, mode === 'dark', only).map((p) => ({ ...p, mode }));
  });
}

export function hardTokens(flat: Token[], paint?: Paint): Set<string> {
  const roles: Map<string, Token> = rolesIn(flat);
  return new Set(hardIn(flat, paint).flatMap((p) => [p.fg, p.bg]).map((p) => roles.get(p)!.path));
}

export type HardRow = { path: string; title: string; note: string };
export const listed = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

export function hardRows(flat: Token[], paint?: Paint): HardRow[] {
  const roles: Map<string, Token> = rolesIn(flat);
  const hard = hardIn(flat, paint);
  return [...new Set(hard.map((p) => p.fg))].map((fg) => {
    const own = hard.filter((p) => p.fg === fg);
    const modes = [...new Set(own.map((p) => p.mode))];
    const fills = [...new Set(own.map((p) => niceName(p.bg)))];
    const on = fills.length > 2 ? `${fills[0]} and ${fills.length - 1} more` : listed(fills);
    return { path: roles.get(fg)!.path, title: niceName(fg), note: modes.length < modesOf(flat).length ? `In ${modes[0]}, on ${on}` : `On ${on}` };
  });
}
