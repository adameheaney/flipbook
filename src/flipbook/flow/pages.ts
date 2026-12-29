import { isDecisionRound } from '../../decisions.ts';
import { tuneKey } from '../../tuning.ts';
import type { Artifact, Flow, FlowPage, KnobValues, Run } from '../../types';
import { NOW, examplesOf, type Card } from '../flip/cards.ts';
import { nowFace, roundFace } from '../item/face.ts';
import { drawingRounds, spoken, waitingRounds, type Data } from '../shell/places.ts';
import { isMenu } from './plan.ts';

export type PageState = 'approved' | 'waiting' | 'drawing' | 'broken' | 'missing';
export type Shown = { page: FlowPage; n: number; label: string; state: PageState; said: string; card: Card | null; example: string; artifact?: Artifact; run?: Run };
export const SAID: Record<PageState, string> = { approved: 'Approved', waiting: 'Waiting for you', drawing: 'Being drawn', broken: 'Never finished', missing: 'Not drawn yet' };

export const labelOf = (page: FlowPage) => page.label || spoken(page.scene);
export const inFlows = (flows: Flow[]) => new Set(flows.flatMap((f) => f.pages.map((p) => p.scene)));

function stateOf(artifact: Artifact | undefined, waiting: Run | undefined, drawing: Run | undefined, artifacts: Artifact[]): { state: PageState; card: Card | null; run?: Run } {
  if (!artifact) return { state: 'missing', card: null };
  const now = nowFace(artifact, artifacts);
  const fresh = waiting && roundFace(waiting, artifact, artifacts);
  if (waiting && fresh) return fresh.state === 'ready' && fresh.id !== NOW ? { state: 'waiting', card: fresh, run: waiting } : { state: 'broken', card: now ?? fresh, run: waiting };
  if (drawing) return { state: 'drawing', card: now, run: drawing };
  return now ? { state: 'approved', card: now } : { state: 'missing', card: null };
}

export function shownPages(flow: Flow, { project, runs }: Data): Shown[] {
  const named = (list: Run[]) => new Map(list.filter((r) => r.kind === 'page').toReversed().map((r) => [r.name, r]));
  const [waiting, drawing] = [named(waitingRounds(runs)), named(drawingRounds(runs))];
  const items = new Map(project.artifacts.filter((a) => a.kind === 'page').map((a) => [a.name, a]));
  return flow.pages.map((page, i) => {
    const artifact = items.get(page.scene);
    const at = stateOf(artifact, waiting.get(page.scene), drawing.get(page.scene), project.artifacts);
    return { page, n: i + 1, label: labelOf(page), said: SAID[at.state], example: page.state || (examplesOf(artifact?.spec)[0]?.id ?? ''), artifact, ...at };
  });
}

export type Pick = { runId: string; variant: string; label: string; artifact: Artifact };

export function picksOf(shown: Shown[], tuned: Record<string, KnobValues>): Pick[] {
  const picks = new Map<string, Pick>();
  for (const { page, run, card, state, label, artifact } of shown) {
    if (state !== 'waiting' || !run || !card || !artifact || picks.has(page.scene) || isDecisionRound(run)) continue;
    const live = run.variants.filter((v) => !v.dropped && !v.dismissed);
    if (live.some((v) => v.status === 'generating') || live.filter((v) => v.status === 'ready').length !== 1) continue;
    if (Object.keys(tuned[tuneKey({ runId: run.id, variant: card.id })] ?? {}).length) continue;
    picks.set(page.scene, { runId: run.id, variant: card.id, label, artifact });
  }
  return [...picks.values()];
}

export const waitingIn = (shown: Shown[]) => new Set(shown.filter((s) => s.state === 'waiting').map((s) => s.page.scene)).size;

export function flowSays(flow: Flow): string {
  const n = flow.pages.length;
  if (n === 1) return `1 ${flow.size} page`;
  return `${n} ${flow.size} pages${isMenu(flow.pages) ? ', each one opens the others' : ''}`;
}
