import type { LoadFailure } from '../../preview/loadProblem.ts';

export type Failed = ReadonlyMap<string, LoadFailure>;

export function createFailures() {
  let now: Failed = new Map();
  const turns = new Map<string, number>();
  const listeners = new Set<() => void>();
  const again = (dirs: string[]) => {
    if (!dirs.length) return;
    for (const dir of dirs) turns.set(dir, (turns.get(dir) ?? 0) + 1);
    listeners.forEach((fn) => fn());
  };
  return {
    all: () => now,
    turn: (dir: string) => turns.get(dir) ?? 0,
    again: (dir: string) => again([dir]),
    back: () => again([...now].filter(([, f]) => f.lost).map(([dir]) => dir)),
    set(dir: string, failure: LoadFailure | null) {
      if (!failure && !now.has(dir)) return;
      if (failure && JSON.stringify(now.get(dir)) === JSON.stringify(failure)) return;
      const next = new Map(now);
      if (failure) next.set(dir, failure);
      else next.delete(dir);
      now = next;
      listeners.forEach((fn) => fn());
    },
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
  };
}
export type Failures = ReturnType<typeof createFailures>;

export const isBroken = (failure: LoadFailure | undefined): boolean => Boolean(failure && !failure.lost);

const MARK = "can't be drawn: ";

export function whyFailed({ headline, lost, held }: LoadFailure): string {
  if (held) return 'The previews did not start. A design that never stops working may be holding them up. Close every Flipbook tab, wait 15 seconds, then open Flipbook again.';
  if (lost) return 'Flipbook didn’t answer when asked for it.';
  const at = headline.indexOf(MARK);
  const why = at < 0 ? headline : headline.slice(at + MARK.length);
  return why.charAt(0).toUpperCase() + why.slice(1);
}

export function mendAsk(name: string, dir: string, failure: LoadFailure): string {
  if (failure.lost || dir.startsWith('versions/')) return '';
  const [, run, variant] = /^runs\/([^/]+)\/([^/]+)/.exec(dir) ?? [];
  const what = run ? `variant ${variant.toUpperCase()} of ${name}, round ${run},` : name;
  const seen = failure.details.split('\n').find((l) => l.trim())?.trim() ?? '';
  return [`Use Flipbook: ${what} can't be drawn. ${whyFailed(failure)}`, failure.where && `It is in ${failure.where}.`, seen && `The error said: ${seen}`, 'Fix it.'].filter(Boolean).join(' ');
}
