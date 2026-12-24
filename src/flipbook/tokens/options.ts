import { isDecided, tokenVars, varsFor, currentVars } from '../../tokenRound.ts';
import type { Run, Theme, Token, Variant } from '../../types';
import { roleOf } from '../../../server/tokenRoles.js';
import { NOW, cardsOf, type Card } from '../flip/cards.ts';

type Vars = Record<string, string>;
export type Values = Record<string, string>;

export function tokenCards(run: Run, past: Variant[], flat: Token[]): Card[] {
  const cards = cardsOf(run, undefined, past);
  if (!flat.length && !isDecided(run)) return cards;
  const before = isDecided(run);
  return [...cards, { id: NOW, tag: before ? 'Before' : 'Now', name: before ? 'What you had before' : 'What you have now', idea: '', state: 'ready', dir: '', mark: '', away: '', error: '' }];
}

export const variantIn = (run: Run, past: Variant[], id: string) => run.variants.find((v) => v.id === id) ?? past.find((v) => v.id === id) ?? null;

export const drawVars = (run: Run, v: Variant | null, theme: Theme): Vars => (v ? varsFor(v, theme, false) : currentVars(run, theme));

const VAR = /var\((--[\w-]+)\)/g;
export function resolved(vars: Vars): Values {
  const read = (value: string, depth = 0): string => (depth > 10 ? value : value.replace(VAR, (whole, n: string) => (n in vars ? read(vars[n], depth + 1) : whole)));
  return Object.fromEntries(Object.entries(vars).map(([n, v]) => [n.slice(2), read(v)]));
}

export function valuesOf(run: Run, v: Variant | null, flat: Token[], theme: Theme): Values {
  const full = v ? v.fullVars?.[theme] : isDecided(run) ? run.beforeFull?.[theme] : undefined;
  return resolved(full ?? { ...tokenVars(flat, theme), ...drawVars(run, v, theme) });
}

export type Change = { name: string; type: string; before: Values; after: Values; follows: boolean };

export function changesIn(run: Run, v: Variant, flat: Token[]): Change[] {
  const at = (x: Variant | null) => ({ light: valuesOf(run, x, flat, 'light'), dark: valuesOf(run, x, flat, 'dark') });
  const before = at(null);
  const after = at(v);
  const set = new Set([...Object.keys(v.tokens?.set ?? {}), ...Object.keys(v.tokens?.dark ?? {})].map((p) => p.replaceAll('.', '-')));
  const typeOf = (name: string) => flat.find((t) => t.name === name)?.type ?? roleOf(name)?.type ?? (/^color-/.test(name) ? 'color' : 'other');
  return Object.keys(after.light)
    .filter((n) => before.light[n] !== after.light[n] || before.dark[n] !== after.dark[n])
    .map((name) => {
      const pick = (x: typeof before): Values => ({ light: x.light[name] ?? '', dark: x.dark[name] ?? '' });
      return { name, type: typeOf(name), before: pick(before), after: pick(after), follows: !set.has(name) };
    })
    .sort((a, b) => Number(a.follows) - Number(b.follows));
}
