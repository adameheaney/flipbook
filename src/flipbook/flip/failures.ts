import { KINDS, kindOfDirPath } from '../../kinds.ts';
import type { Crash, LoadFailure } from '../../preview/loadProblem.ts';
import { VERSION_PICK } from '../../versions.ts';
import { plainFailure } from '../../plainWords.ts';

export const plainWhy = (failure: LoadFailure) => (failure.lost || failure.crashedOn !== undefined ? whyFailed(failure) : plainFailure(whyFailed(failure)));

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
      const next = new Map(said ? was : NONE);
      if (said) next.set(example, said);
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

export const crashFailure = (name: string, { example, said, options }: Crash & { options?: string }): LoadFailure => ({ headline: `${name} ${MARK}its code stops with an error on this example.`, where: '', details: said, check: said, crashedOn: example, ...(options ? { options } : {}) });

export type VersionTrouble = { broken?: LoadFailure; failing: string[]; whole: boolean };

export function versionTrouble(name: string, unloaded: LoadFailure | undefined, crashes: Crashes, examples: { id: string; label: string }[]): VersionTrouble {
  if (unloaded && isBroken(unloaded)) return { broken: unloaded, failing: [], whole: true };
  const known = examples.length ? examples.filter((x) => crashes.has(x.id)) : [...crashes.keys()].slice(0, 1).map((id) => ({ id, label: '' }));
  if (!known.length) return { failing: [], whole: false };
  return { broken: crashFailure(name, { example: examples.length ? known[0].id : '', said: crashes.get(known[0].id) ?? '' }), failing: known.map((x) => x.label).filter(Boolean), whole: !examples.length };
}

const EARLIER = /^versions\/\.view\/([^/]+\/)[^/]+\/v(\d+)$/;

export function troubleSays(title: string, dir: string, failure: LoadFailure): { title: string; line: string; where: string; said: string } {
  if (failure.options) return { title: `${title} can’t be drawn with these options`, line: 'It stops with an error with the options you chose. Other options may still work.', where: '', said: failure.details };
  if (failure.lost || !EARLIER.test(dir)) {
    const [line, why] = [plainWhy(failure), whyFailed(failure)];
    return { title: `${title} ${failure.lost ? 'didn’t load' : 'can’t be drawn'}`, line, where: failure.where, said: [line === why ? '' : why, failure.details].filter(Boolean).join('\n\n') };
  }
  const crashed = failure.crashedOn !== undefined;
  return {
    title: crashed ? 'This version can’t be drawn here anymore' : 'This version can’t be drawn anymore',
    line: `The parts it uses have most likely changed since.${crashed ? ' Another example may still work.' : ''}`,
    where: '',
    said: crashed ? failure.details : [whyFailed(failure), failure.where, failure.details].filter(Boolean).join('\n\n'),
  };
}

export function whyFailed({ headline, lost, held }: LoadFailure): string {
  if (held) return 'The previews did not start. A design that never stops working may be holding them up. Close every Flipbook tab, wait 15 seconds, then open Flipbook again.';
  if (lost) return 'Flipbook didn’t answer when asked for it.';
  const at = headline.indexOf(MARK);
  const why = at < 0 ? headline : headline.slice(at + MARK.length);
  return why.charAt(0).toUpperCase() + why.slice(1);
}

export function mendAsk(name: string, dir: string, failure: LoadFailure): string {
  if (failure.lost || (failure.options && EARLIER.test(dir))) return '';
  const [, run, variant] = /^runs\/([^/]+)\/([^/]+)/.exec(dir) ?? [];
  const what = run ? `variant ${variant.toUpperCase()} of ${name}, round ${run},` : name;
  const seen = failure.details.split('\n').find((l) => l.trim())?.trim() ?? '';
  const why = failure.options ? `Its code stops with an error${failure.crashedOn ? ` on the example "${failure.crashedOn}"` : ''} with these options: ${failure.options}.` : failure.crashedOn ? `Its code stops with an error on the example "${failure.crashedOn}".` : failure.crashedOn === '' ? 'Its code stops with an error.' : whyFailed(failure);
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
