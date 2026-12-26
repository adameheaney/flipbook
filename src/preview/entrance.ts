import { moving } from './reachDom.ts';

type Styled = Pick<MutationRecord, 'target'>;

const HOLD_MS = 40;
const JUST_BEFORE_MS = 0.1;
const LEAST_SEEN = 0.01;
const COLLAPSED = 2;
export const CUE_MOST_MS = 1500;
const PLAY_MOST_MS = 1500;
const PLAY_CALM_MS = 120;

const targetOf = (one: Animation) => (one.effect as KeyframeEffect | null)?.target;

function sizeOf(el: Element) {
  const { width, height } = el.getBoundingClientRect();
  return Math.min(width, height) < 1 ? 0 : width * height;
}

function isGone(el: Element) {
  const style = el.ownerDocument.defaultView!.getComputedStyle(el);
  return Number(style.opacity) < LEAST_SEEN || style.visibility === 'hidden' || !sizeOf(el);
}

function holdLargest(one: Animation) {
  const el = targetOf(one);
  if (!el?.isConnected || !isGone(el)) return;
  let best = { at: one.currentTime, size: sizeOf(el) * COLLAPSED };
  const { delay = 0, activeDuration = 0, duration } = one.effect!.getComputedTiming();
  const from = Number(delay) + Number(activeDuration) - Number(duration);
  const offsets = new Set((one.effect as KeyframeEffect).getKeyframes().flatMap(({ computedOffset: at }) => [at, 1 - at]));
  for (const offset of [...offsets].sort((a, b) => b - a)) {
    const at = Math.max(0, from + Number(duration) * offset - (offset === 1 ? JUST_BEFORE_MS : 0));
    one.currentTime = at;
    const size = sizeOf(el);
    if (size > best.size) best = { at, size };
  }
  one.currentTime = best.at;
}

export function holdAtEnd(doc: Pick<Document, 'getAnimations' | 'timeline'>): Animation[] {
  const held: Animation[] = [];
  for (const one of doc.getAnimations()) {
    if (targetOf(one)?.closest('[data-spotlight]')) continue;
    const end = one.effect?.getComputedTiming().endTime;
    if ((one.playState !== 'running' && !one.pending) || one.timeline !== doc.timeline || typeof end !== 'number' || !Number.isFinite(end) || end <= HOLD_MS) continue;
    one.pause();
    one.currentTime = Math.max(0, end - JUST_BEFORE_MS);
    held.push(one);
  }
  held.forEach(holdLargest);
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

export function playAgain(held: Iterable<Animation>) {
  for (const one of held) {
    if (!targetOf(one)?.isConnected) continue;
    one.currentTime = 0;
    one.play();
  }
}

export type Entrance = { begin: () => void; plays: () => boolean; release: () => void; stop: () => void };

export function entranceIn(win: Window, doc: Document, root: Element): Entrance {
  const styles = stylesMove();
  const Observer = (win as unknown as { MutationObserver: typeof MutationObserver }).MutationObserver;
  const changes = new Observer((records) => styles.seen(records));
  const held = new Set<Animation>();
  let timer = 0;
  const holdNow = () => {
    for (const one of holdAtEnd(doc)) held.add(one);
  };
  const hold = () => {
    holdNow();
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
      holdNow();
      return held.size > 0 || styles.moves();
    },
    release: () => playAgain(held),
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
