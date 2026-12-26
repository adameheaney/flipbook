import type { Run, StaleReason } from './types';
import { plural } from './names.ts';

export const isDesign = (r: Run) => r.variants.some((v) => v.status === 'ready' || v.status === 'generating' || v.status === 'error');

const grouped = new WeakMap<Run[], Map<string, Run[]>>();
export const itemKey = (kind: string, name: string) => `${kind}\u0000${name}`;

export function runsByItem(runs: Run[]): Map<string, Run[]> {
  let map = grouped.get(runs);
  if (map) return map;
  map = new Map();
  for (const r of runs) {
    const key = itemKey(r.kind, r.name);
    const list = map.get(key);
    if (list) list.push(r);
    else map.set(key, [r]);
  }
  grouped.set(runs, map);
  return map;
}

export function openRound(list: Run[]): Run | null {
  const newest = list.find(isDesign);
  return newest && !newest.approved ? newest : null;
}

export function isOpenTokenRound(run: Run, runs: Run[]): boolean {
  if (run.kind !== 'tokens' || !isDesign(run) || run.approved) return false;
  return !runs.some((r) => r.kind === 'tokens' && r.id !== run.id && (r.picks || []).some((p) => p.runId === run.id));
}

export const openTokenRounds = (runs: Run[]) => runs.filter((r) => isOpenTokenRound(r, runs));

export function staleLine(stale: StaleReason[], spoken = (name: string) => name): string {
  if (!stale.length) return '';
  const [first] = stale;
  const said = first.type === 'component' ? first.text.replace(`Component ${first.id}`, spoken(first.id)) : first.text;
  return stale.length === 1 ? said : `${said}, and ${plural(stale.length - 1, 'more change')}`;
}

