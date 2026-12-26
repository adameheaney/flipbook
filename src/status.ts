import type { Run } from './types';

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

