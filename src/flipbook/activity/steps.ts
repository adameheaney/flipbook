import type { Artifact, Project, Run } from '../../types';
import { staysOpen, type Begin } from '../setup/begin.ts';
import { countLine } from '../setup/look.ts';
import { drawingRounds, settledRounds, waitingRounds } from '../shell/places.ts';

export type FirstStep = 'ask' | 'approve';
export type StepRow = { name: string; line: string; at: 'done' | 'now' | 'next'; href?: string };

const designs = (runs: Run[]) => runs.filter((r) => r.kind !== 'tokens');
const chosen = (a: Artifact) => Boolean(a.spec.approvedFrom) || (a.kind === 'page' && a.hasCode);

const canApprove = (run: Run) => run.variants.some((v) => v.status === 'ready' && !v.dropped && !v.dismissed);

export const inSetup = (begin: Begin, { artifacts }: Pick<Project, 'artifacts'>, runs: Run[]) => staysOpen(begin) && !(artifacts.length > 0 && settledRounds(runs, 1).length > 0);

export function firstStep({ artifacts, approvedOnce }: Pick<Project, 'artifacts' | 'approvedOnce'>, runs: Run[]): FirstStep | null {
  const rounds = designs(runs);
  if (approvedOnce || !artifacts.some((a) => a.spec.link) || artifacts.some(chosen) || settledRounds(rounds, 1).length) return null;
  return waitingRounds(rounds).some(canApprove) ? 'approve' : 'ask';
}

export function stepRows(step: FirstStep, artifacts: Artifact[], runs: Run[], asked: boolean): StepRow[] {
  const drawing = drawingRounds(designs(runs)).length > 0;
  const ask = drawing ? 'Your agent is drawing' : asked ? 'Waiting for your agent' : 'Say what you need, and your agent draws it';
  const past = step === 'approve';
  return [
    { name: 'Link your app', line: countLine(artifacts.filter((a) => a.hasCode)), at: 'done' },
    { name: 'Ask for a design', line: past ? 'Your first round is in' : ask, at: past ? 'done' : 'now' },
    { name: 'Approve one', line: 'Flip through the options and pick', at: past ? 'now' : 'next' },
  ];
}
