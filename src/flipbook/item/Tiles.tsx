import { useSyncExternalStore } from 'react';
import type { Artifact, Run } from '../../types';
import { cardsOf, examplesOf, firstCard, nowCard, type Card } from '../flip/cards';
import { Thumb } from '../flip/Design';
import { shellPreviewKey, shellsStamp } from '../../shells';
import { itemDrawKey } from '../../tokenShowcase';
import { addressOf, itemPlace } from '../shell/address';
import { useLive, useTools } from '../shell/context';
import { spoken, waitingRounds } from '../shell/places';
import { StageChip } from './StageChip';

const EMPTY: Card = { id: '', tag: '', name: '', idea: '', state: 'cut', dir: '', mark: '', away: '', error: '' };

export function Tiles({ items, current, onOpen }: { items: Artifact[]; current: string; onOpen?: () => void }) {
  const { look: looks } = useTools();
  const { project, runs } = useLive();
  const { paper } = useSyncExternalStore(looks.subscribe, looks.get);
  const { artifacts, tokens } = project!;
  const waiting = waitingRounds(runs);
  const faceOf = (a: Artifact, run: Run | undefined): Card => {
    const now = nowCard(a);
    if (now) return { ...now, mark: itemDrawKey(a.spec, shellPreviewKey(a.spec, artifacts, a.kind)) };
    const cards = cardsOf(run, a);
    const card = cards.find((c) => c.id === firstCard(cards, run));
    return card ? { ...card, mark: `${card.mark}-${shellsStamp(artifacts, a)}` } : EMPTY;
  };
  return (
    <div className="fb-tiles" data-kind={items.every((a) => a.kind === items[0].kind) ? items[0]?.kind : undefined}>
      {items.map((a) => {
        const run = waiting.find((r) => r.kind === a.kind && r.name === a.name);
        return (
          <a key={`${a.kind}/${a.name}`} className="fb-tile" href={addressOf(itemPlace(a.kind, a.name)!)} aria-current={a.name === current ? 'page' : undefined} onClick={onOpen}>
            <Thumb card={faceOf(a, run)} kind={a.kind} name={a.name} tokens={tokens.hash} example={examplesOf(a.spec)[0]?.id ?? ''} paper={paper === 'dark' ? 'dark' : 'light'} />
            <span>
              <b>{spoken(a.name)}</b>
              <StageChip artifact={a} inList />
            </span>
          </a>
        );
      })}
    </div>
  );
}
