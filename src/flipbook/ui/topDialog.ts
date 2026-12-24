const open: HTMLDialogElement[] = [];
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((fn) => fn());

export const topDialog = {
  get: () => open.at(-1) ?? null,
  add(el: HTMLDialogElement) {
    open.push(el);
    tell();
  },
  remove(el: HTMLDialogElement) {
    const at = open.indexOf(el);
    if (at < 0) return;
    open.splice(at, 1);
    tell();
  },
  subscribe(fn: () => void) {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  },
};
