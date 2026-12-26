import { moving } from './reachDom.ts';

type Styled = Pick<MutationRecord, 'target'>;

const HOLD_MS = 40;
const JUST_BEFORE_MS = 0.1;
export const CUE_MOST_MS = 1500;
const PLAY_MOST_MS = 1500;
const PLAY_CALM_MS = 120;

export function holdAtEnd(doc: Pick<Document, 'getAnimations' | 'timeline'>): boolean {
  let held = false;
  for (const one of doc.getAnimations()) {
    const end = one.effect?.getComputedTiming().endTime;
    if ((one.playState !== 'running' && !one.pending) || one.timeline !== doc.timeline || typeof end !== 'number' || !Number.isFinite(end)) continue;
    one.pause();
    one.currentTime = Math.max(0, end - JUST_BEFORE_MS);
    held = true;
  }
  return held;
}

export function stylesMove() {
  const before = new WeakSet<Node>();
  let moves = false;
  return {
    seen(records: Styled[]) {
      const now = new Set(records.map((r) => r.target));
      for (const el of now) {
        if (before.has(el)) moves = true;
        before.add(el);
      }
    },
    moves: () => moves,
  };
}

export type Entrance = { begin: () => void; plays: () => boolean; stop: () => void };

export function entranceIn(win: Window, doc: Document, root: Element): Entrance {
  const styles = stylesMove();
  const Observer = (win as unknown as { MutationObserver: typeof MutationObserver }).MutationObserver;
  const changes = new Observer((records) => styles.seen(records));
  let held = false;
  let timer = 0;
  const hold = () => {
    held = holdAtEnd(doc) || held;
    timer = win.setTimeout(hold, HOLD_MS);
  };
  const stop = () => {
    win.clearTimeout(timer);
    changes.disconnect();
  };
  return {
    begin() {
      stop();
      changes.observe(root, { subtree: true, attributes: true, attributeFilter: ['style'] });
      hold();
    },
    plays() {
      styles.seen(changes.takeRecords());
      held = holdAtEnd(doc) || held;
      return held || styles.moves();
    },
    stop,
  };
}

export function untilPlayed(doc: Document, now: () => number = Date.now) {
  let from = 0;
  let changed = 0;
  return {
    start: () => void (from = changed = now()),
    changed: () => void (changed = now()),
    playing() {
      if (from && (now() - from >= PLAY_MOST_MS || (now() - changed >= PLAY_CALM_MS && !moving(doc)))) from = 0;
      return from > 0;
    },
  };
}
