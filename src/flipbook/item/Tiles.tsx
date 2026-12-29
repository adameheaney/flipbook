import { memo, useRef, useState, useSyncExternalStore } from 'react';
import type { Artifact, Run } from '../../types';
import { examplesOf } from '../flip/cards';
import { Thumb } from '../flip/Design';
import { addressOf, itemPlace } from '../shell/address';
import { useLive, useTools } from '../shell/context';
import { spoken, waitingRounds } from '../shell/places';
import { faceOf } from './face';
import { StageChip } from './StageChip';

type TileProps = { a: Artifact; run?: Run; artifacts: Artifact[]; tokens: string; paper: 'light' | 'dark'; current: boolean; open: () => void };

const Tile = memo(function Tile({ a, run, artifacts, tokens, paper, current, open }: TileProps) {
  return (
    <a className="fb-tile" href={addressOf(itemPlace(a.kind, a.name)!)} aria-current={current ? 'page' : undefined} onClick={open}>
      <Thumb card={faceOf(a, run, artifacts)} kind={a.kind} name={a.name} tokens={tokens} example={examplesOf(a.spec)[0]?.id ?? ''} paper={paper} />
      <span>
        <b>{spoken(a.name)}</b>
        <StageChip artifact={a} inList />
      </span>
    </a>
  );
});

export function Tiles({ items, current, onOpen }: { items: Artifact[]; current: string; onOpen?: () => void }) {
  const { look: looks } = useTools();
  const { project, runs } = useLive();
  const { paper } = useSyncExternalStore(looks.subscribe, looks.get);
  const { artifacts, tokens } = project!;
  const waiting = waitingRounds(runs);
  const opened = useRef(onOpen);
  opened.current = onOpen;
  const [open] = useState(() => () => opened.current?.());
  return (
    <div className="fb-tiles" data-kind={items.every((a) => a.kind === items[0].kind) ? items[0]?.kind : undefined}>
      {items.map((a) => <Tile key={`${a.kind}/${a.name}`} a={a} run={waiting.find((r) => r.kind === a.kind && r.name === a.name)} artifacts={artifacts} tokens={tokens.hash} paper={paper === 'dark' ? 'dark' : 'light'} current={a.name === current} open={open} />)}
    </div>
  );
}
