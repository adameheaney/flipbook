import type { Kind, Theme } from '../../types';
import { NOW, type Card } from './cards.ts';

export type Scope = 'one' | 'all';
export type Sharing = { kind: Kind; name: string; title: string; runId: string; cards: Card[]; at: string; state: string; theme: Theme; width: number; varsOf: (card: Card) => Record<string, string> };

export const canShare = (card: Card | undefined) => card?.state === 'ready' && card.away !== 'dismissed';
export const shareable = (cards: Card[]) => cards.filter(canShare);

export const designOf = (card: Card, { kind, name, runId, varsOf }: Pick<Sharing, 'kind' | 'name' | 'runId' | 'varsOf'>) => ({
  kind, name, ...(card.id === NOW ? {} : { runId, variant: card.id }), tag: card.tag, label: card.name, idea: card.idea, vars: varsOf(card),
});

export function fileAsk(sharing: Sharing, scope: Scope) {
  const cards = scope === 'all' ? shareable(sharing.cards) : sharing.cards.filter((c) => c.id === sharing.at);
  const { title, state, theme, width } = sharing;
  return { title, state, theme, width, at: Math.max(0, cards.findIndex((c) => c.id === sharing.at)), designs: cards.map((c) => designOf(c, sharing)) };
}

export function pictureAsk(sharing: Sharing) {
  const { state, theme, width } = sharing;
  return { state, theme, width, design: designOf(sharing.cards.find((c) => c.id === sharing.at)!, sharing) };
}

export const fileName = (title: string, ending: string) => `${title.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').replace(/^[ .]+|[ .]+$/g, '').slice(0, 80) || 'Design'}.${ending}`;

export function lostLine(missing: string[]): string {
  if (!missing.length) return '';
  const names = missing.slice(0, 3).join(', ');
  return `Saved, but ${missing.length === 1 ? `${names} is` : `${missing.length} files are`} not in it${missing.length === 1 ? '' : `: ${names}${missing.length > 3 ? ' and more' : ''}`}`;
}
