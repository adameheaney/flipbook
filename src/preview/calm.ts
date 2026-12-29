type Clock = { now: () => number; sleep: (ms: number) => Promise<unknown> };
type Playing = Pick<Animation, 'playState' | 'pending' | 'currentTime' | 'effect' | 'finish'>;

export const LOOK_AGAIN_MS = 20;
const CALM_FRAMES = 5;

const realClock: Clock = { now: () => performance.now(), sleep: (ms) => new Promise((r) => setTimeout(r, ms)) };

export async function untilCalm({ changedAt, moving = () => false, quiet, most }: { changedAt: () => number; moving?: () => boolean; quiet: number; most: number }, clock: Clock = realClock): Promise<boolean> {
  const end = clock.now() + most;
  for (;;) {
    const now = clock.now();
    if (now - changedAt() >= quiet && !moving()) return true;
    if (now >= end) return false;
    await clock.sleep(Math.min(LOOK_AGAIN_MS, end - now));
  }
}

const EVERYTHING = { subtree: true, childList: true, attributes: true, characterData: true };

export async function calm(doc: Document, moving: () => boolean, { quiet, most }: { quiet: number; most: number }): Promise<boolean> {
  const win = doc.defaultView ?? window;
  let changed = performance.now();
  let drawn = 0;
  let over = false;
  const change = () => {
    changed = performance.now();
    drawn = 0;
  };
  const frame = () => {
    drawn += 1;
    if (!over) win.requestAnimationFrame(frame);
  };
  const seen = new MutationObserver(change);
  seen.observe(doc, EVERYTHING);
  doc.addEventListener('scroll', change, true);
  win.addEventListener('resize', change);
  win.requestAnimationFrame(frame);
  try {
    return await untilCalm({ changedAt: () => changed, moving: () => drawn < CALM_FRAMES || moving(), quiet, most });
  } finally {
    over = true;
    seen.disconnect();
    doc.removeEventListener('scroll', change, true);
    win.removeEventListener('resize', change);
  }
}

export function finishSoonOver(animations: Playing[], within: number): void {
  for (const one of animations) {
    if (one.playState !== 'running' && !one.pending) continue;
    const end = Number(one.effect?.getComputedTiming().endTime);
    if (!(end - Number(one.currentTime ?? 0) <= within)) continue;
    try {
      one.finish();
    } catch {
    }
  }
}

type Scrolls = Record<'scroll' | 'scrollTo' | 'scrollBy', (...args: unknown[]) => unknown>;
const scrollsNow = new WeakSet<object>();

export function scrollAtOnce(on: object): void {
  if (scrollsNow.has(on)) return;
  scrollsNow.add(on);
  const target = on as Scrolls;
  for (const name of ['scroll', 'scrollTo', 'scrollBy'] as const) {
    const real = target[name];
    target[name] = function (this: unknown, ...args: unknown[]) {
      const [to] = args;
      return real.apply(this, to && typeof to === 'object' ? [{ ...(to as ScrollToOptions), behavior: 'instant' }] : args);
    };
  }
}
