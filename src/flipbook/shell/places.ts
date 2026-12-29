import type { Artifact, Flow, Kind, Project, Run } from '../../types';
import { isDesign, isOpenTokenRound, itemKey, openRound, runsByItem } from '../../status.ts';
import { approvedName, cardsOf, isDone, pickOf, questionsOf } from '../flip/cards.ts';
import { COMPARE, ROOM_NAMES, TABS, addressOf, placeOf, type Place, type Room } from './address.ts';

export const TOKEN_GROUPS = ['color', 'type', 'space', 'motion', 'other'];
export type Data = { project: Project; runs: Run[] };

export const spoken = (name: string) => {
  const s = name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z])([A-Z][a-z])/g, '$1 $2').split(' ').map((w) => (/^[A-Z]{2,}$/.test(w) ? w : w.toLowerCase())).join(' ');
  return s ? s[0].toUpperCase() + s.slice(1) : s;
};

const ready = (run: Run) => run.variants.filter((v) => v.status === 'ready' && !v.dropped && !v.dismissed);
const count = (run: Run, status: string) => run.variants.filter((v) => v.status === status && !v.dropped && !v.dismissed).length;

const askedAt = (run: Run) => run.requestedAt ?? (Date.parse(run.createdAt) || 0);
const settledAt = (run: Run) => (run.approved ? (run.approvedAt ?? askedAt(run)) : 0);
const cutShort = (run: Run | undefined) => Boolean(run && !run.approved && !run.dismissed && run.variants.length && run.variants.every((v) => v.status === 'stopped'));

function openRounds(runs: Run[]): Run[] {
  const open = new Set<Run>();
  for (const [, list] of runsByItem(runs)) {
    const run = list[0].kind === 'tokens' ? null : openRound(list);
    if (run) open.add(run);
    else if (cutShort(list[0]) && !list.some((r) => settledAt(r) > askedAt(list[0]))) open.add(list[0]);
  }
  return runs.filter((r) => (open.has(r) || isOpenTokenRound(r, runs)) && !r.dismissed);
}
const hasSomething = (run: Run) => run.variants.some((v) => v.status !== 'generating' && !v.dropped && !v.dismissed);
export const waitingRounds = (runs: Run[]) => openRounds(runs).filter(hasSomething);
export const drawingRounds = (runs: Run[]) => openRounds(runs).filter((r) => !hasSomething(r));

export const settledRounds = (runs: Run[], most = 7) => runs.filter((r) => r.approved).sort((a, b) => settledAt(b) - settledAt(a)).slice(0, most);

export function roundLine(run: Run, quiet = false): string {
  const done = ready(run).length;
  const drawing = count(run, 'generating');
  const broken = count(run, 'error') + count(run, 'stopped');
  if (run.approved) return `Approved ${approvedName(run)}`;
  if (drawing && quiet) return done ? `${done} ready, then your agent went quiet` : 'Your agent went quiet';
  if (drawing) return done ? `${done} ready, ${drawing} still being drawn` : 'Your agent is drawing';
  if (broken) return done ? `${done} ready, ${broken} never finished` : 'It never finished';
  const questions = questionsOf(run);
  if (questions.length) {
    const left = questions.filter((q) => !pickOf(run, {}, q.n)).length;
    if (run.combine?.state === 'working') return 'Combining your picks';
    return !left ? (questions.length > 1 ? 'Picks ready to combine' : 'Pick ready, tell your agent') : left === 1 ? '1 question to settle' : `${left} questions to settle`;
  }
  const only = done === 1 ? cardsOf(run, undefined).find((c) => c.state === 'ready') : undefined;
  if (only && only.name !== `Option ${only.tag}`) return only.name;
  return done === 1 ? 'One design to look at' : `${done} directions to choose from`;
}

export const roundName = (run: Run) => (run.kind === 'tokens' ? 'Tokens' : spoken(run.name));

export const kindOfPlace = (p: Place): Kind | null => (p.room === 'scenes' ? 'page' : p.room !== 'system' || p.tab === 'tokens' || p.tab === 'saved' ? null : p.tab === 'shells' ? 'shell' : 'component');

export function itemsOf(data: Data, kind: Kind): { waiting: Artifact[]; rest: Artifact[] } {
  const all = data.project.artifacts.filter((a) => a.kind === kind).sort((a, b) => a.name.localeCompare(b.name));
  const names = new Set(waitingRounds(data.runs).filter((r) => r.kind === kind).map((r) => r.name));
  return { waiting: all.filter((a) => names.has(a.name)), rest: all.filter((a) => !names.has(a.name)) };
}

export type Shown = { place: Place; run?: Run; artifact?: Artifact; flow?: Flow; lost: string; empty: boolean };

export function shownAt(p: Place, data: Data): Shown {
  const at = (place: Place, more: Partial<Shown> = {}): Shown => ({ place, lost: '', empty: false, ...more });
  if (p.room === 'activity') {
    if (!p.round) {
      const run = waitingRounds(data.runs)[0] ?? drawingRounds(data.runs)[0];
      return run ? at({ ...p, round: run.id }, { run }) : at(p, { empty: true });
    }
    const run = data.runs.find((r) => r.id === p.round);
    return run ? at(p, { run }) : at(p, { lost: 'That round' });
  }
  if (p.flow) {
    const flow = data.project.flows?.find((f) => f.id === p.flow);
    return flow ? at(p, { flow }) : at(p, { lost: 'That flow' });
  }
  const kind = kindOfPlace(p);
  if (kind) {
    const { waiting, rest } = itemsOf(data, kind);
    const artifact = p.item ? data.project.artifacts.find((a) => a.kind === kind && a.name === p.item) : (waiting[0] ?? rest[0]);
    if (artifact) return at({ ...p, item: artifact.name }, { artifact });
    return p.item ? at(p, { lost: spoken(p.item) }) : at(p, { empty: true });
  }
  if (p.tab === 'tokens' && !p.round) {
    if (!p.item) return at({ ...p, item: TOKEN_GROUPS[0] });
    return TOKEN_GROUPS.includes(p.item) ? at(p) : at(p, { lost: spoken(p.item) });
  }
  return at(p);
}

export const sameShown = (last: Shown | null, next: Shown): Shown =>
  last && last.run === next.run && last.artifact === next.artifact && last.flow === next.flow && last.lost === next.lost && last.empty === next.empty && addressOf(last.place) === addressOf(next.place) ? last : next;

export const PAGE_NAMES: Record<string, string> = {
  product: 'Product', brief: 'Design brief', rules: 'Rules', mood: 'Mood board',
  how: 'How a round works', together: 'Working with someone', told: 'What your agent is told', fix: 'When something’s wrong', words: 'Words', keys: 'Keys',
  agent: 'Your agent', app: 'App', space: 'Workspace', tokens: 'Tokens', saved: 'Saved systems',
};

export function titleOf(shown: Shown): string {
  const { place, run, artifact, flow } = shown;
  if (flow) return flow.name;
  if (artifact) return spoken(artifact.name);
  if (run) return roundName(run);
  if (place.room === 'direction' && place.item === 'explore') return place.tab === 'mood' ? 'Explore ideas' : 'Explore rules';
  return (!kindOfPlace(place) && PAGE_NAMES[place.tab]) || ROOM_NAMES[place.room];
}

function isOver(run: Run, runs: Run[]): boolean {
  if (isDone(run)) return true;
  if (run.kind === 'tokens') return isDesign(run) && !isOpenTokenRound(run, runs);
  const list = runsByItem(runs).get(itemKey(run.kind, run.name)) ?? [];
  return list.slice(0, list.indexOf(run)).some(isDesign);
}
export function resting(p: Place, runs: Run[]): Place {
  const run = runs.find((r) => r.id === p.round);
  if (p.room === 'activity') return run && isOver(run, runs) ? placeOf('activity') : p;
  return { ...p, version: p.version === COMPARE ? COMPARE : '', round: run && !isOver(run, runs) ? run.id : '' };
}

export function createTrail() {
  const last = new Map<Room, Place>();
  return {
    note: (p: Place) => void last.set(p.room, p),
    hrefOf(room: Room, data: Data | null): string {
      const p = last.get(room);
      if (!p || (data && shownAt(p, data).lost)) return addressOf(placeOf(room));
      return addressOf(data ? resting(p, data.runs) : p);
    },
  };
}

export const tabsOf = (room: Room) => TABS[room];

export function shortPath(path: string, most = 34): string {
  if (path.length <= most) return path;
  const cut = /[\\/]/.exec(path)?.[0] ?? '/';
  const parts = path.split(cut);
  let out = parts.pop()!;
  while (parts.length && out.length + parts.at(-1)!.length + 3 <= most) out = parts.pop() + cut + out;
  return `…${cut}${out}`;
}

export function initialsOf(name: string): string {
  const words = name.match(/[\p{L}\p{N}]+/gu) ?? [];
  const main = words.length > 2 ? words.filter((w) => !/^(the|a|an|of|and)$/i.test(w)) : words;
  const from = main.length > 1 ? main : words;
  return (from.length > 1 ? from[0][0] + from[1][0] : (from[0] ?? '?').slice(0, 2)).toUpperCase();
}
