import type { Run } from './types';

export type RunsAnswer = { version?: string; runs?: Run[]; ids?: string[]; changed?: Run[]; unchanged?: boolean };

export function mergeRuns(prev: Run[], answer: RunsAnswer): Run[] | null {
  if (answer.unchanged) return prev;
  if (Array.isArray(answer.runs)) return answer.runs;
  if (!Array.isArray(answer.ids)) return null;
  const byId = new Map(prev.map((r) => [r.id, r]));
  for (const r of answer.changed || []) byId.set(r.id, r);
  const next: Run[] = [];
  for (const id of answer.ids) {
    const run = byId.get(id);
    if (!run) return null;
    next.push(run);
  }
  return next.length === prev.length && next.every((r, i) => r === prev[i]) ? prev : next;
}
