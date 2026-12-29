import { screenHeight } from '../../devices.ts';
import { isWide } from '../../kinds.ts';
import type { Artifact, Kind, Run, Theme } from '../../types';
import { isCurrent } from '../item/tunes.ts';
import { NOW, type Card } from './cards.ts';

export type Scope = 'one' | 'all';
export type Sharing = { kind: Kind; name: string; title: string; runId: string; cards: Card[]; choices: Card[]; at: string; state: string; theme: Theme; width: number; varsOf: (card: Card) => Record<string, string> };

export const canShare = (card: Card | undefined) => card?.state === 'ready' && card.away !== 'dismissed';
export const shareable = (cards: Card[]) => cards.filter(canShare);

export const designOf = (card: Card, { kind, name, runId, varsOf }: Pick<Sharing, 'kind' | 'name' | 'runId' | 'varsOf'>) => ({
  kind, name, ...(card.id === NOW ? {} : { runId, variant: card.id }), tag: card.tag, label: card.id === NOW ? '' : card.name, vars: varsOf(card),
});

export type Build = 'ask' | 'first' | 'built' | '';

export function buildOf(card: Card | undefined, artifact: Artifact | undefined, run: Run | undefined): Build {
  if (!card) return '';
  if (!isCurrent(card, artifact, run?.id)) return run?.approved === card.id ? '' : 'first';
  if (!artifact?.hasCode || artifact.inApp === 'gone') return '';
  if (artifact.spec.link || artifact.spec.builtInApp) return 'built';
  if (artifact.spec.status !== 'approved') return 'first';
  return artifact.kind === 'shell' && !artifact.spec.approvedFrom ? '' : 'ask';
}

export function fileAsk(sharing: Sharing, scope: Scope, credit: boolean) {
  const cards = scope === 'all' ? shareable(sharing.cards) : sharing.cards.filter((c) => c.id === sharing.at);
  const { title, state, theme, width } = sharing;
  return { title, state, theme, width, credit, at: Math.max(0, cards.findIndex((c) => c.id === sharing.at)), designs: cards.map((c) => designOf(c, sharing)) };
}

const pictureOf = (sharing: Sharing, card: Card) => ({ state: sharing.state, theme: sharing.theme, width: sharing.width, design: designOf(card, sharing) });
export const pictureAsk = (sharing: Sharing) => pictureOf(sharing, sharing.cards.find((c) => c.id === sharing.at)!);
const PART_WIDTH = 640;
export function choiceAsks(sharing: Sharing) {
  const width = sharing.width || (isWide(sharing.kind) ? 1440 : PART_WIDTH);
  return shareable(sharing.choices).map((card) => ({ tag: card.tag, name: card.name, ask: { ...pictureOf(sharing, card), width, screen: screenHeight(width) } }));
}

export function drawnChoices<T>(results: PromiseSettledResult<T>[], tags: string[]): { drawn: T[]; left: string[] } {
  const drawn = results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
  if (!drawn.length) throw (results[0] as PromiseRejectedResult).reason;
  if (drawn.length === 1) throw new Error(`Only ${tags[results.findIndex((r) => r.status === 'fulfilled')]} could be drawn, so there is nothing to choose between.`);
  return { drawn, left: tags.filter((_, i) => results[i].status === 'rejected') };
}

export const fileName = (title: string, ending: string) => `${title.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').replace(/^[ .]+|[ .]+$/g, '').slice(0, 80) || 'Design'}.${ending}`;

const some = (names: string[]) => `${names.slice(0, 3).join(', ')}${names.length > 3 ? ' and more' : ''}`;

export function lostLine({ missing, left }: { missing: string[]; left: string[] }): string {
  const lines = [
    ...(left.length ? [`${some(left)} cannot be drawn`] : []),
    ...(missing.length === 1 ? [`${missing[0]} is not in it`] : missing.length ? [`${missing.length} files are not in it: ${some(missing)}`] : []),
  ];
  return lines.length ? `Saved, but ${lines.join(', and ')}` : '';
}
