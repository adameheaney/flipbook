import { shellPreviewKey, shellsStamp } from '../../shells.ts';
import { itemDrawKey } from '../../tokenShowcase.ts';
import type { Artifact, Run } from '../../types';
import { cardsOf, firstCard, nowCard, type Card } from '../flip/cards.ts';

const EMPTY: Card = { id: '', tag: '', name: '', idea: '', state: 'cut', dir: '', mark: '', away: '', error: '' };

export function nowFace(a: Artifact, artifacts: Artifact[]): Card | null {
  const now = nowCard(a);
  return now && { ...now, mark: itemDrawKey(a.spec, shellPreviewKey(a.spec, artifacts, a.kind)) };
}

export function roundFace(run: Run | undefined, a: Artifact, artifacts: Artifact[]): Card | null {
  const cards = cardsOf(run, a);
  const card = cards.find((c) => c.id === firstCard(cards, run));
  return card ? { ...card, mark: `${card.mark}-${shellsStamp(artifacts, a)}` } : null;
}

export const faceOf = (a: Artifact, run: Run | undefined, artifacts: Artifact[]): Card => nowFace(a, artifacts) ?? roundFace(run, a, artifacts) ?? EMPTY;
