export type Choice = { label: string; disabled?: boolean };

const STEP: Record<string, number> = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 };

export function moveTo(key: string, at: number, items: { disabled?: boolean }[]): number {
  const open = items.flatMap((x, i) => (x.disabled ? [] : [i]));
  if (!open.length) return -1;
  if (key === 'Home') return open[0];
  if (key === 'End') return open[open.length - 1];
  const step = STEP[key];
  if (!step) return -1;
  if (at < 0) return step > 0 ? open[0] : open[open.length - 1];
  const next = step > 0 ? open.find((i) => i > at) : open.findLast((i) => i < at);
  return next ?? (step > 0 ? open[0] : open[open.length - 1]);
}

export function typedTo(letter: string, at: number, items: Choice[]): number {
  if (letter.length !== 1 || !letter.trim()) return -1;
  const starts = (i: number) => !items[i].disabled && items[i].label.trim().toLowerCase().startsWith(letter.toLowerCase());
  for (let n = 1; n <= items.length; n++) {
    const i = (Math.max(at, -1) + n) % items.length;
    if (starts(i)) return i;
  }
  return -1;
}
