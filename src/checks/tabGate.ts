import { makeStreak, mayStart, whoseFault, type TabState, type Watch } from './tabClock.ts';

type Held = { key: string };

export type GateEnv = {
  state: () => TabState;
  hidden: () => boolean;
  othersInView: () => Promise<boolean>;
  drawSample: () => Promise<boolean>;
  later: (fn: () => void, ms: number) => void;
  onFree: () => void;
};

export const SAMPLE_AGAIN_MS = 30_000;
export const TAB_BLAMES = 3;

export function makeGate<J extends Held>({ state, hidden, othersInView, drawSample, later, onFree }: GateEnv) {
  const held = new Map<string, J>();
  const triedAway = new Set<string>();
  const blamed = new Map<string, number>();
  const streak = makeStreak();
  let suspect = false;
  let sampling: Promise<boolean> | null = null;

  const now = (): TabState => (suspect ? 'stalled' : state());
  const sample = () =>
    (sampling ??= Promise.resolve()
      .then(drawSample)
      .catch(() => false)
      .then((drew) => drew && !hidden())
      .finally(() => {
        sampling = null;
      }));
  const free = () => {
    suspect = false;
    triedAway.clear();
    streak.reset();
    onFree();
  };
  const askAgain = () =>
    later(async () => {
      if (!suspect) return;
      const drew = await sample();
      if (!suspect) return;
      if (drew) free();
      else askAgain();
    }, SAMPLE_AGAIN_MS);

  return {
    state: now,
    waiting: () => held.size,
    async mayRun(key: string): Promise<boolean> {
      if (now() === 'view') return true;
      if (now() === 'stalled' || triedAway.has(key)) return false;
      return mayStart(now(), { othersInView: await othersInView(), triedAway: triedAway.has(key) });
    },
    async fault(key: string, name: string, watch: Watch): Promise<'tab' | 'design'> {
      const who = await whoseFault({ hidden: watch.hidden(), worst: watch.worst(), slipped: watch.slipped(), streak: streak.failed(name) }, sample);
      if (who === 'tab') {
        if (!watch.hidden()) {
          const times = (blamed.get(key) || 0) + 1;
          blamed.set(key, times);
          if (times > TAB_BLAMES) return 'design';
        }
        triedAway.add(key);
        if (!watch.hidden() && state() === 'view' && !suspect) {
          suspect = true;
          askAgain();
        }
      } else if (streak.full()) streak.reset();
      return who;
    },
    drew: () => streak.reset(),
    leave: (key: string) => void triedAway.add(key),
    hold: (job: J) => void held.set(job.key, job),
    started: (key: string) => void held.delete(key),
    keepOnly(keys: Set<string>) {
      for (const key of held.keys()) if (!keys.has(key)) held.delete(key);
    },
    take(others: boolean): J[] {
      const out = [...held.values()].filter((j) => mayStart(now(), { othersInView: others, triedAway: triedAway.has(j.key) }));
      for (const j of out) held.delete(j.key);
      return out;
    },
    free,
  };
}

