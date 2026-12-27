import type { Spec } from '../../types';
import { examplesOf, listed } from './cards.ts';

type Has = Pick<Spec, 'examples' | 'states'> | null | undefined;

const MOST = 6;
export const UNREAD = 'Flipbook couldn’t read which examples this option has, so approving it may drop some the design has now.';
export type Going = { names: string[]; had: number };

function shownOf(spec: Has) {
  const skipped = new Set((spec?.states ?? []).filter((s) => s?.id === 'default' || (s?.via?.pseudo && !s.via.props)).map((s) => s.id));
  return examplesOf(spec).filter((x) => !skipped.has(x.id));
}

export function goingWith(now: Has, next: Has): Going {
  const had = shownOf(now);
  if (!next) return { names: [], had: had.length };
  const kept = shownOf(next);
  const ids = new Set(kept.map((x) => x.id));
  const labels = new Set(kept.map((x) => x.label.toLowerCase()));
  const persons = new Set((now?.examples ?? []).filter((x) => x?.by === 'person').map((x) => x.id));
  return { names: had.filter((x) => !persons.has(x.id) && !ids.has(x.id) && !labels.has(x.label.toLowerCase())).map((x) => x.label), had: had.length };
}

export function goingSaid(now: Has, next: Has): string {
  return next || !shownOf(now).length ? goingLine(goingWith(now, next)) : UNREAD;
}

export function goingLine({ names, had }: Going): string {
  if (!names.length) return '';
  const list = listed(names.length > MOST ? [...names.slice(0, MOST - 1), `${names.length - MOST + 1} more`] : names);
  const count = names.length < had ? `${names.length} of its ${had} examples` : had === 1 ? 'its only example' : had === 2 ? 'both its examples' : `all ${had} of its examples`;
  return `This drops ${count}: ${list}.`;
}
