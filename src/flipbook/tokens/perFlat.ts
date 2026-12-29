import { refsOf, tokenIndex } from '../../tokenRowView.ts';
import type { Token } from '../../types';
import { rolesIn } from '../../../server/tokenRoles.js';

export function perFlat<T>(make: (flat: Token[]) => T): (flat: Token[]) => T {
  const kept = new WeakMap<Token[], { made: T }>();
  return (flat) => {
    let had = kept.get(flat);
    if (!had) kept.set(flat, (had = { made: make(flat) }));
    return had.made;
  };
}

export const indexOf = perFlat(tokenIndex);
export const rolesOf = perFlat((flat): Map<string, Token> => rolesIn(flat));
export const linksOf = perFlat((flat) => flat.flatMap((t) => {
  const to = [t.value, t.dark ?? ''].flatMap((v) => (v.includes('{') ? refsOf(v) : []));
  return to.length ? [{ path: t.path, to }] : [];
}));
