export type ToastAsk = { text: string; detail?: string; bad?: boolean; stays?: boolean; action?: { label: string; run: () => unknown; step?: string } };
export type ToastShown = ToastAsk & { key: number };

export const QUICK = 3000;
export const SLOW = 7000;
export const staysFor = (t: ToastAsk) => (t.stays ? Infinity : t.bad || t.action || t.detail ? SLOW : QUICK);

const PREVIEW = 600;
export const previewOf = (detail: string) => detail.trim().replace(/\s*\n\s*/g, '\n').slice(0, PREVIEW);
export const heardOf = ({ text, action }: ToastAsk) => (action ? `${text}. ${action.label}` : text);

type Clock = { set: (fn: () => void, ms: number) => unknown; clear: (id: any) => void; now: () => number };
const real: Clock = { set: (fn, ms) => setTimeout(fn, ms), clear: (id) => clearTimeout(id), now: () => Date.now() };

export function createToasts(clock: Clock = real) {
  let shown: ToastShown | null = null;
  let key = 0;
  let timer: unknown = null;
  let ends = 0;
  let left = 0;
  const held = new Set<'pointer' | 'focus'>();
  const listeners = new Set<() => void>();
  const tell = () => listeners.forEach((fn) => fn());
  const stop = () => {
    if (timer !== null) clock.clear(timer);
    timer = null;
  };
  const run = () => {
    stop();
    if (left === Infinity) return;
    ends = clock.now() + left;
    timer = clock.set(close, left);
  };
  function close() {
    stop();
    held.clear();
    if (!shown) return;
    shown = null;
    tell();
  }
  return {
    show(ask: ToastAsk) {
      shown = { ...ask, key: ++key };
      left = staysFor(ask);
      held.clear();
      run();
      tell();
    },
    close,
    hold(by: 'pointer' | 'focus') {
      if (!shown || held.has(by)) return;
      if (!held.size && left !== Infinity) left = Math.max(ends - clock.now(), 1000);
      held.add(by);
      stop();
    },
    release(by: 'pointer' | 'focus') {
      if (held.delete(by) && !held.size && shown) run();
    },
    get: () => shown,
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
  };
}

export type Toasts = ReturnType<typeof createToasts>;
