import { useCallback, useRef, useState, useSyncExternalStore } from 'react';
import type { Crash, LoadFailure } from '../../preview/loadProblem';
import { useTools } from '../shell/context';
import { spoken } from '../shell/places';
import { Sheets, Trouble, TryAgain, useSlow } from '../shell/States';
import { crashFailure, mendAsk, troubleSays } from './failures';
import { ForAgent, useToAgent } from '../shell/ForAgent';

export function useFailure(dir: string) {
  const { failures } = useTools();
  return useSyncExternalStore(failures.subscribe, () => failures.all().get(dir));
}

export function useTurn(dir: string) {
  const { failures } = useTools();
  return useSyncExternalStore(failures.subscribe, () => failures.turn(dir));
}

export function useCrashes(dir: string) {
  const { failures } = useTools();
  return useSyncExternalStore(failures.subscribe, () => failures.crashes(dir));
}

export function useDrawing(dir: string, name: string, example: string, override?: Record<string, unknown>) {
  const options = override ? JSON.stringify(override).slice(0, 300) : '';
  const { failures, toasts } = useTools();
  const unloaded = useFailure(dir);
  const [crash, setCrash] = useState<(Crash & { options: string }) | null>(null);
  const failed = unloaded ?? (crash?.said && crash.example === example ? crashFailure(name, crash) : undefined);
  const [waiting, setWaiting] = useState(true);
  const turn = useTurn(dir);
  const tried = useRef(false);
  const asked = useRef<(() => void) | null>(null);
  const onFail = useCallback(
    (failure: LoadFailure | null) => {
      failures.set(dir, failure);
      if (!failure) return;
      if (asked.current) toasts.show({ text: failure.lost ? 'It still didn’t load' : 'It still can’t be drawn' });
      asked.current?.();
      asked.current = null;
    },
    [failures, toasts, dir],
  );
  const onCrash = useCallback(
    (now: Crash) => {
      setCrash({ ...now, options });
      if (!options) failures.crash(dir, now);
      if (asked.current && now.said) toasts.show({ text: 'It still can’t be drawn' });
      asked.current?.();
      asked.current = null;
    },
    [failures, toasts, dir, options],
  );
  const again = () =>
    new Promise<void>((done) => {
      asked.current = done;
      tried.current = true;
      failures.again(dir);
    });
  return { failed, waiting, turn, tried, again, onWait: setWaiting, onFail, onCrash };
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
  const says = troubleSays(spoken(name), dir, failed);
  return (
    <div className="fb-cover" data-failed>
      <Trouble {...says}>
        {ask && <ForAgent look="main" onClick={() => void toAgent(ask)} />}
        <TryAgain then={again} main={!ask} />
      </Trouble>
    </div>
  );
}
