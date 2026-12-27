import type { AgentPick } from '../../agentSelection';
import type { Run } from '../../types';
import { waitingRounds } from '../shell/places.ts';
import { pickOf, questionsOf } from './cards.ts';

export const NOTE_MOST = 2000;
export const noteOf = (run: Run | undefined, id: string) => run?.yourNotes?.[id] ?? '';

export function picksIn(run: Run): AgentPick[] {
  const questions = questionsOf(run);
  const ready = run.variants.filter((v) => v.status === 'ready' && !v.dropped && !v.dismissed).map((v) => v.id);
  const ids = questions.length ? questions.map((q) => pickOf(run, {}, q.n)).filter(Boolean) : ready.filter((id) => noteOf(run, id));
  return ids.map((variant) => ({ runId: run.id, variant, note: noteOf(run, variant) }));
}

export const canCombine = (run: Run) => {
  const questions = questionsOf(run);
  return questions.length > 1 && questions.every((q) => q.fidelity !== 'layout' && pickOf(run, {}, q.n));
};

export function whyCopied(run: Run, agent: boolean): '' | 'layout' | 'agent' {
  const questions = questionsOf(run);
  if (questions.length < 2 || questions.some((q) => !pickOf(run, {}, q.n))) return '';
  return questions.some((q) => q.fidelity === 'layout') ? 'layout' : agent ? '' : 'agent';
}

export const combinedInto = (runs: Run[], id: string) => runs.find((r) => r.combine?.state === 'working' && r.combine.into === id);

export const picksNow = (runs: Run[]) => waitingRounds(runs).flatMap(picksIn);

export const notesRequest = (run: Pick<Run, 'kind' | 'name'>, round: number) => `Draw the next round of ${run.kind === 'tokens' ? 'tokens' : run.name} from my notes on round ${round}.`;
