import { canApprove, chosenOf, codeOf, isDecisionRound, orderTiles } from '../../decisions.ts';
import { recommendedOf, recommendsOf } from '../../recommend.ts';
import type { Artifact, Decision, Run, ScreenSize, Spec, Variant } from '../../types';
import { splitNotes } from '../../variantNotes.ts';

export const NOW = 'now';
const PUT_AWAY = { '': '', dismissed: 'dismissed', unpicked: 'not picked' };
export type CardState = 'ready' | 'drawing' | 'broken' | 'cut';
export type Away = '' | 'dismissed' | 'unpicked';
export type Found = { text: string; rule?: string; cells?: string[] };
export type Card = { id: string; tag: string; name: string; idea: string; state: CardState; dir: string; mark: string; away: Away; error: string; found?: Found[]; size?: ScreenSize };

export const tagOf = (c: Card) => (c.away === 'unpicked' ? `${c.tag}, not picked` : c.tag);
export const spokenCard = (c: Card) => [c.id === NOW ? c.name : `${c.tag}, ${c.name}`, PUT_AWAY[c.away]].filter(Boolean).join(', ');
export const leftBehind = (run: Run, c: Card): Card => (isDone(run) && !c.away && c.id !== NOW && c.id !== run.approved ? { ...c, away: 'unpicked' } : c);
export const isDone = (run: Run | undefined) => Boolean(run?.approved) && !run!.dismissed;
export function approvedName(run: Run): string {
  const code = codeOf(run.approved!);
  const name = cardsOf(run, undefined).find((c) => c.id === run.approved)?.name;
  return !name || name === `Option ${code}` ? code : name;
}
export function recordTitle(run: Run | undefined, cards: Card[]): string {
  if (!isDone(run) || cards.length < 2) return '';
  if (cards.filter((c) => c.id !== NOW).length > 1) return 'Options from this round';
  return run!.kind === 'tokens' ? 'Before and after' : 'Then and now';
}

const STATES: Record<Variant['status'], CardState> = { ready: 'ready', generating: 'drawing', error: 'broken', stopped: 'cut' };

function cardOf(run: Run, v: Variant, away: Away): Card {
  const plan = run.plan?.find((p) => p.id === v.id);
  const said = splitNotes(v.notes, codeOf(v.id));
  const named = said.title !== `Variant ${codeOf(v.id)}`;
  return {
    id: v.id,
    tag: codeOf(v.id),
    name: (v.status === 'ready' && named && said.title) || plan?.name || `Option ${codeOf(v.id)}`,
    idea: (v.status === 'ready' && said.body) || plan?.idea || '',
    state: STATES[v.status],
    dir: `runs/${run.id}/${v.id}`,
    mark: `${v.agentWrites ?? 0}.${v.writtenAt ?? v.finishedAt ?? 0}`,
    away,
    error: v.error ?? '',
    found: v.warnings ?? [],
    size: v.size,
  };
}

export function nowCard(artifact: Artifact | undefined): Card | null {
  if (!artifact?.hasCode) return null;
  const from = artifact.spec.approvedFrom;
  return { id: NOW, tag: 'Now', name: 'What you have now', idea: artifact.spec.description ?? '', state: 'ready', dir: artifact.dir, mark: from ? `${from.run}.${from.variant}` : '', away: '', error: '', size: artifact.spec.size };
}

export function cardsOf(run: Run | undefined, artifact: Artifact | undefined, past: Variant[] = []): Card[] {
  const now = nowCard(artifact);
  if (!run) return now ? [now] : [];
  const here = new Set(run.variants.map((v) => v.id));
  const all = [...run.variants.map((v) => cardOf(run, v, '')), ...past.filter((v) => !here.has(v.id)).map((v) => cardOf(run, v, v.left ?? 'dismissed'))];
  const order = orderTiles(run, all.map((c) => c.id).sort());
  const sorted = order.map((id) => all.find((c) => c.id === id)!);
  const own = artifact?.spec.approvedFrom?.run === run.id && run.variants.some((v) => v.id === artifact.spec.approvedFrom!.variant);
  return now && !own ? [...sorted, now] : sorted;
}

export function putAside(run: Run, last: Variant[], past: Variant[] | null): Variant[] {
  if (past) return past;
  const here = new Set(run.variants.map((v) => v.id));
  const once = new Map(last.filter((v) => !here.has(v.id)).map((v) => [v.id, v]));
  return [...once.values()].map((v) => ({ ...v, left: v.left ?? (run.approved ? 'unpicked' : 'dismissed') }));
}

export function questionsOf(run: Run | undefined): Decision[] {
  if (!run || !isDecisionRound(run)) return [];
  if (run.decisions!.length === 1 && run.decisions![0].options.some((id) => canApprove(run, id))) return [];
  return [...run.decisions!].sort((a, b) => a.n - b.n);
}

export const inQuestion = (cards: Card[], q: Decision | undefined) => (q ? cards.filter((c) => c.id === NOW || q.options.includes(c.id)) : cards);

export function firstCard(cards: Card[], run: Run | undefined, picked = ''): string {
  if (run?.approved && cards.some((c) => c.id === run.approved)) return run.approved;
  const mine = cards.filter((c) => c.id !== NOW && !c.away);
  return (mine.find((c) => c.id === picked) ?? mine.find((c) => c.state === 'ready' && isAgentsPick(run, c.id)) ?? mine.find((c) => c.state === 'ready') ?? mine[0] ?? cards[0])?.id ?? '';
}

const ALL_LIVE = 8;
export const liveOnes = (ids: string[], at: string, was: string) => (ids.length <= ALL_LIVE ? ids : ids.filter((id, i) => id === was || id === NOW || Math.abs(i - ids.indexOf(at)) < 2));

export function stepCard(cards: Card[], at: string, by: number): string {
  if (!cards.length) return at;
  const i = cards.findIndex((c) => c.id === at);
  if (i < 0) return cards[0].id;
  return cards[(((i + by) % cards.length) + cards.length) % cards.length].id;
}

export function nextLeft(cards: Card[], at: string): string {
  const i = cards.findIndex((c) => c.id === at);
  return [...cards.slice(i + 1), ...cards.slice(0, Math.max(i, 0))].find((c) => c.id !== NOW && !c.away)?.id ?? at;
}

export function agentsPick(run: Run | undefined, q: Decision | undefined): { variant: string; why: string } | null {
  if (!run || run.approved) return null;
  return q ? (recommendsOf(run)[String(q.n)] ?? null) : recommendedOf(run);
}

export function isAgentsPick(run: Run | undefined, id: string): boolean {
  if (!run) return false;
  const questions = questionsOf(run);
  return (questions.length ? questions : [undefined]).some((q) => agentsPick(run, q)?.variant === id);
}

export const pickOf = (run: Run, choosing: Record<string, string>, n: number) => chosenOf({ ...run, chosen: { ...run.chosen, ...choosing } }, n);

export const nextUnpicked = (questions: Decision[], picked: (n: number) => string) => questions.find((q) => !picked(q.n));

export type Example = { id: string; label: string; about: string };

export function examplesOf(spec: Pick<Spec, 'examples' | 'states'> | undefined | null): Example[] {
  const out: Example[] = [];
  const add = (id: unknown, label: string | undefined, about = '') => {
    if (typeof id === 'string' && id && !out.some((x) => x.id === id)) out.push({ id, label: label || id, about });
  };
  const states = new Set((spec?.states ?? []).map((s) => s?.id));
  for (const e of spec?.examples ?? []) if (e && !states.has(e.id)) add(e.id, e.label, e.when);
  for (const s of spec?.states ?? []) if (s && (s.id !== 'default' || !out.length)) add(s.id, s.label);
  return out;
}

export const roundsOfItem = (runs: Run[], run: Pick<Run, 'kind' | 'name'>): Run[] => runs.filter((r) => r.kind === run.kind && r.name === run.name).sort((a, b) => (a.id < b.id ? -1 : 1));

export const listed = (tags: string[]) => (tags.length < 2 ? tags.join('') : `${tags.slice(0, -1).join(', ')} and ${tags.at(-1)}`);
export const landed = (before: string[], cards: Card[]) => cards.filter((c) => c.id !== NOW && !c.away && c.state === 'ready' && !before.includes(c.id)).map((c) => c.id);

export type Ask = { label: string; text: string };
export function askFor(run: Run | undefined, card: Card, what: string, quiet: boolean): Ask | null {
  if (!run || run.approved || run.dismissed || card.away || card.state === 'ready' || (card.state === 'drawing' && !quiet)) return null;
  const where = `variant ${card.tag} of ${what}, round ${run.id}`;
  return card.state === 'broken' ? { label: `Ask it to fix ${card.tag}`, text: `Use Flipbook: fix ${where}. It could not be drawn.` } : { label: `Ask it to finish ${card.tag}`, text: `Use Flipbook: finish ${where}. It stopped partway.` };
}
export function othersReady(cards: Card[], id: string): string {
  const tags = cards.filter((c) => c.id !== id && c.id !== NOW && !c.away && c.state === 'ready').map((c) => c.tag);
  return tags.length ? `${listed(tags)} ${tags.length > 1 ? 'are' : 'is'} ready to look at.` : '';
}

export type ThumbCard = Pick<Card, 'dir' | 'mark' | 'state' | 'size'>;
type Bag = Record<string, unknown>;
const sameKeys = (a: Bag, b: Bag, same: (key: string) => boolean) => {
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((k) => k in b && same(k));
};
const sameVars = (a: Bag = {}, b: Bag = {}) => a === b || sameKeys(a, b, (k) => a[k] === b[k]);
const sameCard = (a: ThumbCard, b: ThumbCard) => a === b || (a.dir === b.dir && a.mark === b.mark && a.state === b.state && a.size === b.size);

export function sameThumb<P extends { card: ThumbCard; vars?: Record<string, string> }>(a: P, b: P): boolean {
  const [was, now] = [a as unknown as Bag, b as unknown as Bag];
  return sameCard(a.card, b.card) && sameVars(a.vars, b.vars) && [...new Set([...Object.keys(was), ...Object.keys(now)])].every((k) => k === 'card' || k === 'vars' || was[k] === now[k]);
}
