import { useSyncExternalStore } from 'react';
import { ArrowRight, Check, LoaderCircle, TriangleAlert } from '../icons';
import { roundPlace } from '../item/history';
import type { Place } from '../shell/address';
import { useTools } from '../shell/context';
import { go } from '../shell/useAddress';
import { Button } from '../ui';
import { newerSays, type Newer } from './newer';

export function NewerNotice({ newer, place }: { newer: Newer; place: Place }) {
  const { quiet } = useTools();
  const { state, title, line } = newerSays(newer, useSyncExternalStore(quiet.subscribe, quiet.get).includes(newer.run.id));
  return (
    <div className="fb-newer" data-state={state}>
      <p role="status">
        {state === 'drawing' ? <LoaderCircle className="fb-spin" aria-hidden /> : state === 'ready' ? <Check aria-hidden /> : <TriangleAlert aria-hidden />}
        <b>{title}</b>
        {line && <span>{line}</span>}
      </p>
      <div>
        <Button look="main" icon={ArrowRight} onClick={() => go(roundPlace(place, newer.run))}>Open round {newer.n}</Button>
      </div>
    </div>
  );
}
