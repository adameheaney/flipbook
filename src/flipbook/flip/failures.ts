import { KINDS, kindOfDirPath } from '../../kinds.ts';
import type { Crash, LoadFailure } from '../../preview/loadProblem.ts';
import { VERSION_PICK } from '../../versions.ts';

export type Failed = ReadonlyMap<string, LoadFailure>;
export type Crashes = ReadonlyMap<string, string>;
const NONE: Crashes = new Map();

export function createFailures() {
  let now: Failed = new Map();
  const crashes = new Map<string, Crashes>();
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
    crashes: (dir: string): Crashes => crashes.get(dir) ?? NONE,
    crash(dir: string, { example, said }: Crash) {
      const was = crashes.get(dir) ?? NONE;
      if ((was.get(example) ?? '') === said) return;
      const next = new Map(was);
      if (said) next.set(example, said);
      else next.delete(example);
      if (next.size) crashes.set(dir, next);
      else crashes.delete(dir);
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

export const crashFailure = (name: string, { example, said }: Crash): LoadFailure => ({ headline: `${name} ${MARK}its code stops with an error on this example.`, where: '', details: said, check: said, crashedOn: example });

const EARLIER = /^versions\/\.view\/([^/]+\/)[^/]+\/v(\d+)$/;

export function troubleSays(title: string, dir: string, failure: LoadFailure): { title: string; line: string; where: string; said: string } {
  if (failure.lost || !EARLIER.test(dir)) return { title: `${title} ${failure.lost ? 'didn’t load' : 'can’t be drawn'}`, line: whyFailed(failure), where: failure.where, said: failure.details };
  const crashed = failure.crashedOn !== undefined;
  return {
    title: crashed ? 'This version can’t be drawn here anymore' : 'This version can’t be drawn anymore',
    line: `The parts it uses have most likely changed since.${crashed ? ' Another example may still work.' : ''}`,
    where: '',
    said: crashed ? failure.details : [whyFailed(failure), failure.where, failure.details].filter(Boolean).join('\n\n'),
  };
}

export function whyFailed({ headline, lost }: LoadFailure): string {
  if (lost) return 'Flipbook didn’t answer when asked for it.';
  const at = headline.indexOf(MARK);
  const why = at < 0 ? headline : headline.slice(at + MARK.length);
  return why.charAt(0).toUpperCase() + why.slice(1);
}

export function mendAsk(name: string, dir: string, failure: LoadFailure): string {
  if (failure.lost) return '';
  const [, run, variant] = /^runs\/([^/]+)\/([^/]+)/.exec(dir) ?? [];
  const what = run ? `variant ${variant.toUpperCase()} of ${name}, round ${run},` : name;
  const seen = failure.details.split('\n').find((l) => l.trim())?.trim() ?? '';
  const why = failure.crashedOn ? `Its code stops with an error on the example "${failure.crashedOn}".` : failure.crashedOn === '' ? 'Its code stops with an error.' : whyFailed(failure);
  const [, folder = '', n] = EARLIER.exec(dir) ?? [];
  if (n) {
    const kind = kindOfDirPath(folder);
    return [
      `Use Flipbook: version ${n} of ${name}${kind ? ` (${KINDS[kind].noun})` : ''} can't be drawn anymore, most likely because the parts it uses have changed since. ${why}`,
      seen && `The error said: ${seen}`,
      `Bring it back in a new round: start it with picks [{ runId: "${VERSION_PICK}", variant: "v${n}" }], keep how it looked, and make it work with today's components and tokens. Do not restore the version as it is.`,
    ].filter(Boolean).join(' ');
  }
  return [`Use Flipbook: ${what} can't be drawn. ${why}`, failure.where && `It is in ${failure.where}.`, seen && `The error said: ${seen}`, 'Fix it.'].filter(Boolean).join(' ');
}
