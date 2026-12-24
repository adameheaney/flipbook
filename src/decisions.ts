import type { Decision, Run } from './types';

export function isDecisionRound(run: Pick<Run, 'decisions'>): boolean {
  return Boolean(run.decisions && run.decisions.length > 0);
}

export function decisionOf(run: Pick<Run, 'decisions'>, id: string): Decision | null {
  return run.decisions?.find((d) => d.options.includes(id)) || null;
}

export function codeOf(id: string): string {
  return id.toUpperCase();
}

export function canApprove(run: Pick<Run, 'decisions'>, id: string): boolean {
  if (!isDecisionRound(run)) return true;
  if (run.decisions!.length > 1) return false;
  const d = decisionOf(run, id);
  return Boolean(d && d.fidelity === 'design');
}

export function chosenOf(run: Pick<Run, 'decisions' | 'chosen'>, n: number): string {
  const id = run.chosen?.[String(n)] || '';
  const d = run.decisions?.find((x) => x.n === n);
  return d && d.options.includes(id) ? id : '';
}

export type PickLine = { n: number; name: string; code: string; layout: boolean };

export function picksOf(run: Pick<Run, 'decisions' | 'chosen'>): PickLine[] {
  return [...(run.decisions || [])].sort((a, b) => a.n - b.n).map((d) => ({ n: d.n, name: d.name, code: codeOf(chosenOf(run, d.n)), layout: d.fidelity === 'layout' }));
}

export function copyRequest(run: Pick<Run, 'decisions' | 'chosen'>, name: string, round: number): string {
  const picked = picksOf(run).filter((p) => p.code);
  const open = picksOf(run).filter((p) => !p.code);
  const list = picked.map((p) => `${p.code} (${p.name}${p.layout ? ', a layout to design in full' : ''})`).join(', ');
  const verb = picksOf(run).length > 1 ? 'Combine my picks' : 'Design my pick in full';
  const rest = open.length ? ` Still open: ${open.map((p) => `${p.n} (${p.name})`).join(', ')}.` : '';
  return `${verb} for ${name}, round ${round}: ${list}.${rest}`;
}

export function groupTiles(run: Pick<Run, 'decisions'>, ids: string[]): { decision: Decision | null; ids: string[] }[] {
  if (!isDecisionRound(run)) return [{ decision: null, ids }];
  const loose = ids.filter((id) => !decisionOf(run, id));
  const groups: { decision: Decision | null; ids: string[] }[] = loose.length ? [{ decision: null, ids: loose }] : [];
  for (const d of [...run.decisions!].sort((a, b) => a.n - b.n)) {
    const own = d.options.filter((id) => ids.includes(id));
    if (own.length) groups.push({ decision: d, ids: own });
  }
  return groups;
}

export function orderTiles(run: Pick<Run, 'decisions'>, ids: string[]): string[] {
  return groupTiles(run, ids).flatMap((g) => g.ids);
}

