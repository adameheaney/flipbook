import type { Artifact, Run } from '../../types';
import { roundLine, waitingRounds } from '../shell/places.ts';
import { roundsOfItem } from './cards.ts';

export type Newer = { run: Run; n: number };

const left = (run: Run) => run.variants.filter((v) => v.status !== 'stopped' && !v.dropped && !v.dismissed);

export function newerRound(runs: Run[], seen: Run | undefined): Newer | null {
  const rounds = seen ? roundsOfItem(runs, seen) : [];
  const at = rounds.findIndex((r) => r.id === seen?.id);
  if (at < 0) return null;
  for (let i = rounds.length - 1; i > at; i--) {
    const run = rounds[i];
    if (run.approved) return null;
    if (!run.variants.length || left(run).length) return { run, n: i + 1 };
  }
  return null;
}

export function newerSays({ run, n }: Newer, quiet = false): { state: 'drawing' | 'ready' | 'broken'; title: string; line: string } {
  const has = (status: string) => left(run).some((v) => v.status === status);
  if (!run.variants.length || has('generating')) {
    const line = run.variants.length && (quiet || has('ready')) ? roundLine(run, quiet) : '';
    return quiet ? { state: 'broken', title: `Round ${n} isn’t finished`, line } : { state: 'drawing', title: `Round ${n} is being drawn`, line };
  }
  return has('ready') ? { state: 'ready', title: `Round ${n} is ready`, line: roundLine(run) } : { state: 'broken', title: `Round ${n} never finished`, line: '' };
}

export function restingRound(runs: Run[], item: Pick<Artifact | Run, 'kind' | 'name'>, held: string): Run | undefined {
  const rounds = roundsOfItem(runs, item);
  const was = rounds.find((r) => r.id === held);
  if (was && !was.approved && newerRound(runs, was)) return was;
  return waitingRounds(runs).find((r) => r.kind === item.kind && r.name === item.name);
}
