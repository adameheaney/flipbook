type Clock = { requestAnimationFrame: (step: FrameRequestCallback) => number; cancelAnimationFrame: (id: number) => void };

export function oncePerRefresh(clock: Clock, report: (e: unknown) => void = (e) => setTimeout(() => { throw e; }), after: () => void = () => {}) {
  const ask = clock.requestAnimationFrame.bind(clock);
  let waiting = new Map<number, FrameRequestCallback>();
  let running = new Map<number, FrameRequestCallback>();
  let count = 0;
  let last = -1;
  let asked = false;
  const tick = (now: number) => {
    if (now === last) return void ask(tick);
    asked = false;
    last = now;
    running = waiting;
    waiting = new Map();
    for (const [id, step] of running) {
      running.delete(id);
      try {
        step(now);
      } catch (e) {
        report(e);
      }
    }
    after();
  };
  clock.requestAnimationFrame = (step) => {
    waiting.set(++count, step);
    if (!asked) ask(tick);
    asked = true;
    return count;
  };
  clock.cancelAnimationFrame = (id) => {
    waiting.delete(id);
    running.delete(id);
  };
}

export type Shown = { win: Clock; doc: Pick<Document, 'getElementsByTagName'> };

const woken = new WeakMap<Clock, number>();

function wake(win: Clock) {
  const before = woken.get(win);
  if (before !== undefined) win.cancelAnimationFrame(before);
  woken.set(win, win.requestAnimationFrame(() => {}));
}

export function canvasWaker(shown: () => Iterable<Shown>) {
  return () => {
    for (const { win, doc } of shown()) if (doc.getElementsByTagName('canvas').length) wake(win);
  };
}

export function wakeOnChange(win: Clock & { MutationObserver: typeof MutationObserver }, doc: Node) {
  const changes = new win.MutationObserver(() => wake(win));
  changes.observe(doc, { subtree: true, childList: true, attributes: true, characterData: true });
  return () => changes.disconnect();
}
