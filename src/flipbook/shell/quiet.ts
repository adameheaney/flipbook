import type { Run } from '../../types';
import { drawingRounds, waitingRounds } from './places.ts';

export const ASK_EVERY = 15000;
const NONE: string[] = [];

const isDrawing = (runs: Run[]) => [...drawingRounds(runs), ...waitingRounds(runs)].some((run) => run.variants.some((v) => v.status === 'generating' && !v.dropped && !v.dismissed));

export function createQuiet(ask: () => Promise<{ quiet: string[] }>, later: (fn: () => void, ms: number) => unknown = (fn, ms) => setTimeout(fn, ms), clear: (id: any) => void = (id) => clearTimeout(id)) {
  let now = NONE;
  let timer: unknown = null;
  let turn = 0;
  const listeners = new Set<() => void>();
  const put = (next: string[]) => {
    if (next.join() === now.join()) return;
    now = next.length ? next : NONE;
    listeners.forEach((fn) => fn());
  };
  const stop = () => {
    turn++;
    if (timer !== null) clear(timer);
    timer = null;
  };
  const look = async () => {
    const mine = ++turn;
    timer = null;
    const answer = await ask().catch(() => null);
    if (mine !== turn) return;
    if (answer) put(answer.quiet);
    timer = later(look, ASK_EVERY);
  };
  return {
    get: () => now,
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    watch(runs: Run[]) {
      stop();
      if (isDrawing(runs)) void look();
      else put(NONE);
    },
    stop,
  };
}
export type Quiet = ReturnType<typeof createQuiet>;
