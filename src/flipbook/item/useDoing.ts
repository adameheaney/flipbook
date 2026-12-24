import { useRef, useState } from 'react';
import { useTools } from '../shell/context';
import { undoSaid } from '../shell/undoing';
import { failed } from '../ui/failed';

export type Undo = (() => Promise<unknown>) & { step?: string };
export const said = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function useDoing(again: () => Promise<void>) {
  const { api, live, toasts } = useTools();
  const [busy, setBusy] = useState('');
  const working = useRef(false);
  const doing = async (what: string, act: (from: string) => Promise<void>, from = window.location.hash): Promise<void> => {
    if (working.current) return;
    working.current = true;
    setBusy(what);
    try {
      await act(from);
    } catch (e) {
      const tell = (): void => toasts.show(failed(e, async () => ((await live.retry()) ? doing(what, act, from) : tell())));
      tell();
    } finally {
      working.current = false;
      setBusy('');
    }
  };
  const back = (text: string, undo: Undo, then?: () => void, anywhere = false) => {
    const here = window.location.hash;
    toasts.show({
      text,
      action: {
        label: 'Undo',
        step: undo.step,
        run: async () => {
          try {
            await undo();
          } catch (e) {
            toasts.show({ text: undoSaid(e), bad: true });
            return false;
          }
          await live.retry();
          await again();
          if (anywhere || window.location.hash === here) then?.();
          return true;
        },
      },
    });
  };
  const undoStep = (step: string | undefined, or?: () => Promise<unknown>): Undo => {
    const undo = () => (step ? api.post('history/undo', { step }) : Promise.reject(new Error('There is nothing to undo.')));
    return Object.assign(() => (or ? undo().catch(or) : undo()), { step });
  };
  return { busy, doing, back, undoStep };
}
