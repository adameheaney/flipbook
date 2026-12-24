export type TabState = 'view' | 'slow' | 'stalled';

export const TICK_MS = 500;
export const SLOW_GAP_MS = 900;
export const STALLED_GAP_MS = 5_000;
export const STREAK = 3;
export const SLOW_FACTOR = 3;
const KEEP = 5;
const RANK: Record<TabState, number> = { view: 0, slow: 1, stalled: 2 };

export function tabStateOf(hidden: boolean, gaps: number[], sinceTick: number): TabState {
  if (hidden) return Math.max(sinceTick, gaps.at(-1) || 0) >= STALLED_GAP_MS ? 'stalled' : 'slow';
  if (gaps.length < KEEP) return 'view';
  const gap = Math.min(...gaps);
  return gap >= STALLED_GAP_MS ? 'stalled' : gap >= SLOW_GAP_MS ? 'slow' : 'view';
}

export type ClockEnv = { now: () => number; hidden: () => boolean };
export type Watch = { worst: () => TabState; hidden: () => boolean; slipped: () => boolean; end: () => void };

export function makeClock({ now, hidden }: ClockEnv) {
  let gaps: number[] = [];
  let last = now();
  const watches = new Set<{ worst: TabState; gap: number; hidden: boolean }>();
  const state = () => tabStateOf(hidden(), gaps, now() - last);
  const note = (gap = 0) => {
    const at = state();
    for (const w of watches) {
      if (RANK[at] > RANK[w.worst]) w.worst = at;
      w.gap = Math.max(w.gap, gap);
      w.hidden ||= hidden();
    }
  };
  return {
    state,
    tick() {
      const gap = now() - last;
      last = now();
      gaps = [...gaps, gap].slice(-KEEP);
      note(gap);
    },
    turned() {
      note(now() - last);
      gaps = [];
      last = now();
      note();
    },
    watch(): Watch {
      const w = { worst: state(), gap: 0, hidden: hidden() };
      watches.add(w);
      return {
        worst: () => w.worst,
        hidden: () => w.hidden,
        slipped: () => w.gap >= STALLED_GAP_MS,
        end: () => {
          note(now() - last);
          watches.delete(w);
        },
      };
    },
  };
}

export function makeStreak(limit = STREAK) {
  const names = new Set<string>();
  return {
    failed: (name: string) => {
      names.add(name);
      return names.size >= limit;
    },
    full: () => names.size >= limit,
    reset: () => names.clear(),
  };
}

export const mayStart = (state: TabState, { othersInView, triedAway }: { othersInView: boolean; triedAway: boolean }) => state === 'view' || (state === 'slow' && !othersInView && !triedAway);

export async function whoseFault({ hidden, worst, slipped, streak }: { hidden: boolean; worst: TabState; slipped: boolean; streak: boolean }, drawSample: () => Promise<boolean>): Promise<'tab' | 'design'> {
  if (hidden) return 'tab';
  if (worst === 'view' && !slipped && !streak) return 'design';
  return (await drawSample()) ? 'design' : 'tab';
}

