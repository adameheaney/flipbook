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
type Frame = Clock & Pick<typeof globalThis, 'MutationObserver' | 'Element'>;

const EVERYTHING = { subtree: true, childList: true, attributes: true, characterData: true };
const frames = new Set<unknown>();
const canvasRoots = new Set<WeakRef<ShadowRoot>>();
const woken = new WeakMap<Clock, number>();

function wake(win: Clock) {
  const before = woken.get(win);
  if (before !== undefined) win.cancelAnimationFrame(before);
  woken.set(win, win.requestAnimationFrame(() => {}));
}

function frameOf({ host }: ShadowRoot): Clock | null {
  const win = host.isConnected ? host.ownerDocument.defaultView : null;
  return frames.has(win) ? win : null;
}

export function canvasWaker(shown: () => Iterable<Shown>) {
  return () => {
    const drawn = new Set<Clock>();
    for (const { win, doc } of shown()) if (doc.getElementsByTagName('canvas').length) drawn.add(win);
    for (const one of canvasRoots) {
      const root = one.deref();
      const win = root && frameOf(root);
      if (!root) canvasRoots.delete(one);
      else if (win) drawn.add(win);
    }
    for (const win of drawn) wake(win);
  };
}

export function watchShadows(win: Frame) {
  const elements = win.Element.prototype;
  const attach = elements.attachShadow;
  elements.attachShadow = function (options) {
    const root = attach.call(this, options);
    const self = new WeakRef(root);
    const changes = new win.MutationObserver((records) => {
      if (records.some((r) => r.type === 'childList')) {
        if (root.querySelector('canvas')) canvasRoots.add(self);
        else canvasRoots.delete(self);
      }
      const frame = frameOf(root);
      if (frame) wake(frame);
    });
    changes.observe(root, EVERYTHING);
    return root;
  };
  return () => void (elements.attachShadow = attach);
}

export function wakeOnChange(win: Frame, doc: Node) {
  const changes = new win.MutationObserver(() => wake(win));
  changes.observe(doc, EVERYTHING);
  frames.add(win);
  const unwatch = watchShadows(win);
  return () => {
    changes.disconnect();
    frames.delete(win);
    unwatch();
  };
}
