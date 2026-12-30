import type { Artifact, Kind, Run } from '../../types';
import { chosenOf, isDecisionRound } from '../../decisions.ts';
import { sourceText, versionPreviewDir, type Version } from '../../versions.ts';
import { NOW, listed, nowCard, roundsOfItem, type Card } from '../flip/cards.ts';
import { placeOf, placeOfRound, type Place } from '../shell/address.ts';
import { drawingRounds, waitingRounds } from '../shell/places.ts';

const DAY = 864e5;
const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

export function dayOf(at: string | number | undefined, now = Date.now()): string {
  const then = new Date(at ?? NaN);
  if (Number.isNaN(then.getTime())) return '';
  const today = new Date(now);
  const ago = Math.round((startOf(today) - startOf(then)) / DAY);
  if (ago === 0) return 'Today';
  if (ago === 1) return 'Yesterday';
  return then.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(then.getFullYear() === today.getFullYear() ? {} : { year: 'numeric' }) });
}

export const plainLabel = (label: string) => label.replace(/\s*\(variant [A-H0-9]+\)/gi, '');
export const versionTitle = (v: Pick<Version, 'title' | 'label'>) => v.title || plainLabel(v.label);

export type HistoryRound = { run: Run; n: number; gone: boolean };

export const putAwayRounds = (past: Run[], item: Pick<Run, 'kind' | 'name'>, runs: Run[]) => past.filter((r) => r.dismissed && r.kind === item.kind && r.name === item.name && !runs.some((x) => x.id === r.id));

export const standIn = (run: Run): Run => ({ ...run, variants: [] });
export const roundPlace = (place: Place, run: Run): Place => (place.room === 'activity' && !run.dismissed ? placeOf('activity', { round: run.id }) : placeOfRound(run));

export function historyOf(runs: Run[], past: Run[], item: Pick<Run, 'kind' | 'name'>): HistoryRound[] {
  const kept = roundsOfItem(runs, item).map((run, i) => ({ run, n: i + 1, gone: false }));
  const gone = putAwayRounds(past, item, runs).sort((a, b) => (a.id < b.id ? 1 : -1)).map((run) => ({ run, n: 0, gone: true }));
  return [...kept.reverse(), ...gone];
}

export type Unsettled = { waiting: Set<string>; drawing: Set<string> };
export const unsettledIn = (runs: Run[]): Unsettled => ({ waiting: new Set(waitingRounds(runs).map((r) => r.id)), drawing: new Set(drawingRounds(runs).map((r) => r.id)) });

export function roundSays({ run, gone }: HistoryRound, { waiting, drawing }: Unsettled, versions: Version[]): string {
  if (gone) return 'Dismissed';
  if (run.approved) {
    const made = versions.filter((v) => v.source.type === 'approved' && v.source.run === run.id && v.source.variant === run.approved).sort((a, b) => b.n - a.n)[0];
    return made ? `Approved, became version ${made.n}` : 'Approved';
  }
  if (waiting.has(run.id)) return 'Waiting for you';
  if (drawing.has(run.id)) return 'Still being drawn';
  const picks = isDecisionRound(run) ? run.decisions!.map((d) => chosenOf(run, d.n)).filter(Boolean) : [];
  return picks.length ? `You picked ${listed(picks.map((p) => p.toUpperCase()))}` : 'Nothing approved';
}

export type Moment = { id: string; at: number } & ({ row: HistoryRound; made: Version[] } | { version: Version });

const timeOf = (at: string | number | undefined) => new Date(at ?? NaN).getTime() || 0;

export function timelineOf(rounds: HistoryRound[], versions: Version[]): Moment[] {
  const kept = rounds.filter((r) => !r.gone);
  const from = (v: Version, r: HistoryRound) => v.source.type === 'approved' && v.source.run === r.run.id;
  return [
    ...kept.map((row) => ({ id: row.run.id, at: timeOf(row.run.createdAt), row, made: versions.filter((v) => from(v, row)).sort((a, b) => b.n - a.n) })),
    ...versions.filter((v) => !kept.some((r) => from(v, r))).map((version) => ({ id: version.id, at: timeOf(version.at), version })),
  ].sort((a, b) => b.at - a.at);
}

export const becameLine = (v: Pick<Version, 'n' | 'live' | 'source' | 'title'>) => `${v.source.variant ? `${v.source.variant.toUpperCase()} became` : 'Became'} version ${v.n}${v.title ? `, ${v.title}` : ''}${v.live ? ', what you have now' : ''}`;

export function versionCards(versions: Version[], artifact: Artifact | undefined, kind: Kind, name: string): Card[] {
  const now = nowCard(artifact);
  return [...versions]
    .sort((a, b) => Number(a.live) - Number(b.live) || a.n - b.n)
    .flatMap((v) => {
      if (v.live) return now ? [now] : [];
      return [{ id: v.id, tag: `v${v.n}`, name: versionTitle(v), idea: '', state: 'ready' as const, dir: versionPreviewDir(kind, name, v.id), mark: v.hash, away: '' as const, error: '', size: v.size }];
    });
}

export const cardOfVersion = (v: Pick<Version, 'id' | 'live'> | undefined) => (!v ? '' : v.live ? NOW : v.id);

export function versionSays(v: Version, now = Date.now()): string {
  const day = dayOf(v.at, now);
  const back = v.source.type === 'restore';
  return [back ? plainLabel(v.label) : sourceText(v), /^(Today|Yesterday)$/.test(day) ? day.toLowerCase() : day].filter(Boolean).join(', ');
}
