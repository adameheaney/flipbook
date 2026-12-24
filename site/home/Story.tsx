import type { Pick } from '../shared/Example';

export const ASK = 'Design a settings screen for my app in Flipbook. Give me three.';
export const NOTE = 'Make this the full width';
export const LAST = 7.999;

export type Moment = {
  step: number;
  pinned: boolean;
  accent: number;
  typed: number;
  lines: number;
  drawn: number;
  reveal: number;
  at: Pick;
  noting: '' | 'open' | 'sent' | 'done';
  noted: number;
  wide: boolean;
  approved: boolean;
};

export const blend = (a: number, b: number, t: number) => a + (b - a) * t;
export const ease = (t: number) => t * t * (3 - 2 * t);
const part = (t: number, from: number, to: number) => Math.min(1, Math.max(0, (t - from) / (to - from)));
const pick = <T,>(t: number, first: T, ...rest: [number, T][]) => rest.reduce((now, [from, value]) => (t >= from ? value : now), first);

const DRAW = 0.27;

export function frameAt(p: number): Moment {
  const step = Math.min(7, Math.max(0, Math.floor(p)));
  const t = p - step;
  const coming = Math.floor((t - 0.08) / DRAW);
  return {
    step,
    pinned: step !== 1 || t >= 0.72,
    accent: step < 2 ? 0 : step > 2 ? 1 : pick(t, 0, [0.24, 4], [0.42, 3], [0.58, 2], [0.74, 1]),
    typed: step === 3 ? Math.round(ASK.length * part(t, 0.12, 0.66)) : ASK.length,
    lines: step === 4 ? pick(t, 2, [0.08, 3], [0.08 + DRAW, 4], [0.08 + DRAW * 2, 5], [0.91, 7]) : 0,
    drawn: step === 4 ? Math.min(3, Math.max(0, coming + 1)) : 3,
    reveal: step === 4 ? (coming > 2 ? 1 : Math.round(part((t - 0.08) / DRAW - coming, 0, 0.85) * 200) / 200) : 1,
    at: step === 4 ? (['a', 'b', 'c'] as const)[Math.min(2, Math.max(0, coming))] : step === 5 ? pick<Pick>(t, 'a', [0.3, 'b'], [0.54, 'c'], [0.8, 'b']) : step > 5 ? 'b' : 'a',
    noting: step === 6 ? pick<Moment['noting']>(t, '', [0.24, 'open'], [0.62, 'sent'], [0.76, 'done']) : '',
    noted: step === 6 ? Math.round(NOTE.length * part(t, 0.28, 0.5)) : 0,
    wide: step === 7 || (step === 6 && t >= 0.76),
    approved: step === 7 && t >= 0.28,
  };
}

type Stop = [target: string, size: number];
const ROUTE: [at: number, ...Stop][] = [
  [0, 'stage', 1.9], [0.75, 'stage', 1.9], [1.22, 'look', 0.9], [1.32, 'look', 0.9], [1.72, 'slot', 0.9], [1.95, 'slot', 0.9],
  [2.22, 'color4', 0.8], [2.28, 'color4', 0.8], [2.4, 'color3', 0.8], [2.45, 'color3', 0.8], [2.56, 'color2', 0.8], [2.61, 'color2', 0.8], [2.72, 'color1', 0.8], [2.95, 'color1', 0.8],
  [3.2, 'term', 1.1], [3.62, 'term', 1.1], [3.78, 'enter', 0.9], [3.95, 'enter', 0.9], [4.1, 'term', 1], [4.95, 'term', 1],
  [5.2, 'next', 0.8], [5.6, 'next', 0.8], [5.74, 'prev', 0.8], [5.95, 'prev', 0.8],
  [6.2, 'save', 0.8], [6.52, 'save', 0.8], [6.59, 'send', 0.8], [6.7, 'send', 0.8], [6.84, 'stage', 1], [7, 'stage', 1],
  [7.2, 'approve', 0.9], [7.34, 'approve', 0.9], [7.5, 'stage', 1.5], [8, 'stage', 1.5],
];
const PRESSES = [2.24, 2.42, 2.58, 2.74, 3.86, 5.3, 5.54, 5.8, 6.24, 6.62, 7.27];

export function flightOf(p: number): { from: Stop; to: Stop; t: number } {
  const i = Math.max(1, ROUTE.findIndex(([at]) => at >= p));
  const [a, b] = [ROUTE[i - 1], ROUTE[i]];
  return { from: [a[1], a[2]], to: [b[1], b[2]], t: part(p, a[0], b[0]) };
}

export const pressAt = (p: number) => Math.max(0, ...PRESSES.map((at) => 1 - Math.abs(p - at) / 0.03));
