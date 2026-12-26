import { useCallback, useRef, useState, useSyncExternalStore } from 'react';
import type { LoadFailure } from '../../preview/loadProblem';
import { useTools } from '../shell/context';
import { spoken } from '../shell/places';
import { drawEndlessAgain } from '../../designs/client';
import { Sheets, Trouble, TryAgain, useSlow } from '../shell/States';
import { mendAsk, whyFailed } from './failures';
import { ForAgent, useToAgent } from '../shell/ForAgent';

export function useFailure(dir: string) {
  const { failures } = useTools();
  return useSyncExternalStore(failures.subscribe, () => failures.all().get(dir));
}

export function useTurn(dir: string) {
  const { failures } = useTools();
  return useSyncExternalStore(failures.subscribe, () => failures.turn(dir));
}

export function useDrawing(dir: string) {
  const { failures, toasts } = useTools();
  const failed = useFailure(dir);
  const [waiting, setWaiting] = useState(true);
  const turn = useTurn(dir);
  const tried = useRef(false);
  const asked = useRef<(() => void) | null>(null);
  const onFail = useCallback(
    (failure: LoadFailure | null) => {
      failures.set(dir, failure);
      if (asked.current && failure) toasts.show({ text: failure.lost ? 'It still didn’t load' : 'It still can’t be drawn' });
      asked.current?.();
      asked.current = null;
    },
    [failures, toasts, dir],
  );
  const again = () =>
    new Promise<void>((done) => {
      asked.current = done;
      tried.current = true;
      drawEndlessAgain(dir);
      failures.again(dir);
    });
  return { failed, waiting, turn, tried, again, onWait: setWaiting, onFail };
}

function Waiting({ name }: { name: string }) {
  const slow = useSlow();
  return (
    <div className="fb-cover" role="status">
      <Sheets />
      <p>Loading {spoken(name)}</p>
      <small>{slow && 'Still going. The first time takes longest.'}</small>
    </div>
  );
}

export function Cover({ name, dir, drawing }: { name: string; dir: string; drawing: ReturnType<typeof useDrawing> }) {
  const toAgent = useToAgent();
  const { failed, waiting, again } = drawing;
  if (!failed) return waiting && <Waiting name={name} />;
  const ask = mendAsk(name, dir, failed);
  return (
    <div className="fb-cover" data-failed>
      <Trouble title={`${spoken(name)} ${failed.lost ? 'didn’t load' : 'can’t be drawn'}`} line={whyFailed(failed)} where={failed.where} said={failed.details}>
        {ask && <ForAgent look="main" onClick={() => void toAgent(ask)} />}
        <TryAgain then={again} main={!ask} />
      </Trouble>
    </div>
  );
}
