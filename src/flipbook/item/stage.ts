import type { Artifact, Kind, Run } from '../../types';
import { itemKey } from '../../status.ts';
import { drawingRounds, waitingRounds } from '../shell/places.ts';

export type Stage = 'designing' | 'unbuilt' | 'built';
export type StageOn = { stage: Stage; word: string; why: string };

const WORDS: Record<Stage, string> = { designing: 'Designing', unbuilt: 'Not built', built: 'In the app' };
const undecided = new WeakMap<Run[], Map<string, string>>();

function roundsOn(runs: Run[]): Map<string, string> {
  let on = undecided.get(runs);
  if (!on) {
    const each = (list: Run[], why: string) => list.map((r): [string, string] => [itemKey(r.kind, r.name), why]);
    on = new Map([...each(drawingRounds(runs), 'its round is being drawn'), ...each(waitingRounds(runs), 'its round is waiting for you')]);
    undecided.set(runs, on);
  }
  return on;
}

export function stageOf({ kind, name, inApp }: Pick<Artifact, 'kind' | 'name' | 'inApp'>, runs: Run[]): StageOn | null {
  const as = (stage: Stage, why: string) => ({ stage, word: WORDS[stage], why });
  const round = roundsOn(runs).get(itemKey(kind, name));
  if (round) return as('designing', round);
  if (!inApp) return null;
  if (inApp === 'gone') return as('unbuilt', 'your app no longer has its file');
  if (inApp === 'waiting') return as('unbuilt', 'approved, but not in your app yet');
  return as('built', 'your app has it');
}

export const listsStage = (kind: Kind, on: StageOn) => kind === 'page' || on.stage !== 'built';
