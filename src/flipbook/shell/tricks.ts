export type Key = [at: number, x?: number, y?: number, turn?: number, wide?: number, tall?: number];
export type Face = 'smile' | 'flat' | 'wide' | 'wink';
export type Trick = {
  long: number;
  flippy: Key[];
  booky: Key[];
  over?: [from: number, to: number][];
  seen: [from: number, to: number];
  faces: { flippy: [at: number, face: Face][]; booky: [at: number, face: Face][] };
  looks?: { flippy?: Key[]; booky?: Key[] };
};
export type Who = 'flippy' | 'booky';

const REST = [0, 0, 0, 1, 1];
const STEPS = 72;
const MORPH = 0.025;
export const FEET: Record<Who, [number, number]> = { flippy: [57.6, 78], booky: [48.2, 97] };

export const TRICKS = {
  pop: {
    long: 2100,
    flippy: [[0], [0.1, 0, -3, 0, 0.98, 1.04], [0.24, 0, 8, 0, 1.08, 0.82], [0.46, -2, 7, -4, 1.06, 0.85], [0.66, 2, 7, 4, 1.06, 0.85], [0.8, 0, 7, 0, 1.07, 0.83], [0.9, 0, -5, 0, 0.96, 1.06], [1]],
    booky: [[0], [0.1, 0, 6, 0, 1.03, 0.95], [0.26, 14, -59, 14, 0.78, 0.88], [0.36, 14, -58, 9, 0.86, 0.8], [0.5, 4, -60, -1, 0.83, 0.83], [0.66, 24, -58, 17, 0.83, 0.83], [0.76, 15, -58, 10, 0.81, 0.86], [0.9, 0, 5, 0, 1.03, 0.96], [1]],
    seen: [0.14, 0.86],
    faces: { flippy: [[0.24, 'wide'], [0.42, 'smile']], booky: [[0, 'wide'], [0.42, 'flat'], [0.47, 'wide'], [0.62, 'smile']] },
    looks: { flippy: [[0], [0.2], [0.28, 0, -5], [0.46, -4, -4], [0.66, 5, -4], [0.82, 0, -3], [1]] },
  },
  bump: {
    long: 1500,
    flippy: [[0], [0.1, -3, 1, -2], [0.32, 35, 2, 5, 0.98, 1.02], [0.42, 36, 5, 7], [0.52, 25, 10, -9, 0.86, 1.1], [0.66, 37, -10, 6, 1.02, 1], [0.86, -3, 1, -2, 1.03, 0.97], [1]],
    booky: [[0], [0.1, 3, 0, 2], [0.32, -36, -17, -5, 0.98, 1.02], [0.42, -36, -14, -6], [0.52, -25, -10, 13, 0.86, 1.1], [0.66, -35, -28, -2, 1.02, 1], [0.86, 3, 0, 2, 1.03, 0.97], [1]],
    seen: [0.12, 0.82],
    faces: { flippy: [[0.24, 'wide'], [0.5, 'smile']], booky: [[0, 'wide'], [0.5, 'smile']] },
  },
  wake: {
    long: 2500,
    flippy: [[0], [0.14, 27, 3, 4], [0.3, 27, 4, 2], [0.36, 27, 7, 0, 1.1, 0.84], [0.44, 18, -24, -8, 0.95, 1.08], [0.51, 23, 9, 0, 1.14, 0.78], [0.58, 27, 0, 3, 0.97, 1.04], [0.64, 28, 3, 9], [0.7, 26, 3, -3], [0.76, 28, 3, 8], [0.92, -2, 0, -1], [1]],
    booky: [[0], [0.14, -28, 0, 3], [0.24, -28, 2, 1, 1.03, 0.96], [0.34, -28, 0, 3, 0.99, 1.02], [0.51, -28, 1, 2], [0.59, -31, -35, -6, 0.92, 1.12], [0.67, -28, 3, 4, 1.1, 0.86], [0.75, -28, 0, 6], [0.92, 2, 0, 1], [1]],
    seen: [0.05, 0.92],
    faces: { flippy: [[0.5, 'smile']], booky: [[0, 'flat'], [0.52, 'wide'], [0.76, 'flat']] },
    looks: { flippy: [[0], [0.14], [0.2, -7, 1], [0.32, -7, 1], [0.44, -5, 4], [0.58, -5, 0], [0.78, -4, 0], [0.9], [1]] },
  },
  dance: {
    long: 2700,
    flippy: [[0], [0.13, 33, 7, 6], [0.24, 34, -9, 8, 0.97, 1.04], [0.35, 30, 10, -14, 1.05, 0.93], [0.46, 34, -9, 8, 0.97, 1.04], [0.57, 30, 10, -14, 1.05, 0.93], [0.68, 34, -9, 8, 0.97, 1.04], [0.78, 33, 7, 0, 1.03, 0.96], [0.93, -2, 0, -1], [1]],
    booky: [[0], [0.13, -33, -8, 4], [0.24, -28, -5, 22, 1.05, 0.93], [0.35, -35, -24, -4, 0.97, 1.04], [0.46, -28, -5, 22, 1.05, 0.93], [0.57, -35, -24, -4, 0.97, 1.04], [0.68, -28, -5, 22, 1.05, 0.93], [0.78, -33, -8, 8, 1.03, 0.96], [0.93, 2, 0, 1], [1]],
    seen: [0.05, 0.9],
    faces: { flippy: [[0.62, 'wink'], [0.76, 'smile']], booky: [[0, 'flat'], [0.3, 'smile']] },
  },
  hide: {
    long: 3100,
    flippy: [[0], [0.04, -3, 1, -1], [0.12, 35, 8, 6], [0.23, -14, 11, -7, 0.86, 0.86], [0.55, -14, 11, -7, 0.86, 0.86], [0.6, -12, 14, -5, 0.9, 0.8], [0.7, 35, -8, 7, 1, 1.05], [0.79, 34, 8, 6, 1.04, 0.95], [0.93, -2, 0, -1], [1]],
    booky: [[0], [0.04, 3, 0, 1], [0.12, -36, -10, -4], [0.23, 9, -9, 10], [0.34, 7, -8, 4], [0.45, 12, -8, 15], [0.55, 9, -9, 10], [0.62, 7, -8, 10], [0.7, -38, -30, 0, 0.93, 1.1], [0.79, -34, -4, 6, 1.09, 0.88], [0.93, 2, 0, 1], [1]],
    over: [[0.12, 0.7]],
    seen: [0.06, 0.92],
    faces: { flippy: [[0.62, 'wide'], [0.76, 'smile']], booky: [[0, 'flat'], [0.28, 'wide'], [0.4, 'flat'], [0.43, 'wide'], [0.86, 'flat']] },
    looks: { booky: [[0], [0.27], [0.32, -9, 1], [0.38, -9, 1], [0.45, 9, 1], [0.52, 9, 1], [0.58, 0, 2], [0.68, 6, 0], [0.8, 5, 0], [0.9], [1]] },
  },
  whirl: {
    long: 2300,
    flippy: [[0], [0.05, -3, 1, -2], [0.16, 35, 6, 6], [0.25, -9, 1, -5, 0.92, 0.92], [0.34, -50, 10, -9], [0.42, -9, 19, -5, 1.06, 1.06], [0.49, 35, 6, 6], [0.56, -9, 1, -5, 0.92, 0.92], [0.63, -50, 10, -9], [0.74, 6, 4, 13, 1.04, 0.95], [0.82, -3, 0, -9], [0.9, 2, 0, 5], [1]],
    booky: [[0], [0.05, 3, 0, 2], [0.16, -36, -8, -5], [0.25, 9, -3, 9, 1.06, 1.06], [0.34, 48, -10, 13], [0.42, 9, -20, 9, 0.92, 0.92], [0.49, -36, -8, -5], [0.56, 9, -3, 9, 1.06, 1.06], [0.63, 48, -10, 13], [0.74, -7, 0, -10, 1.04, 0.95], [0.82, 3, 0, 8], [0.9, -2, 0, -4], [1]],
    over: [[0.16, 0.34], [0.49, 0.63]],
    seen: [0.06, 0.72],
    faces: { flippy: [[0.12, 'wide'], [0.68, 'flat'], [0.92, 'smile']], booky: [[0, 'wide']] },
  },
} satisfies Record<string, Trick>;
export type TrickName = keyof typeof TRICKS;

export function poseAt(keys: Key[], t: number): number[] {
  const last = keys.length - 1;
  const n = Math.min(last, Math.max(1, keys.findIndex(([at]) => at >= t)));
  return REST.map((rest, c) => {
    const at = (i: number) => (keys[i][c + 1] as number | undefined) ?? rest;
    const step = (i: number) => (at(i) - at(i - 1)) / (keys[i][0] - keys[i - 1][0]);
    const speed = (i: number) => {
      if (i === 0 || i === last) return 0;
      const [a, b] = [step(i), step(i + 1)];
      return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
    };
    const long = keys[n][0] - keys[n - 1][0];
    const k = Math.min(1, Math.max(0, (t - keys[n - 1][0]) / long));
    return at(n - 1) * (1 + 2 * k) * (1 - k) ** 2 + speed(n - 1) * long * k * (1 - k) ** 2 + at(n) * k * k * (3 - 2 * k) + speed(n) * long * k * k * (k - 1);
  });
}

export function moving(keys: Key[], [px, py]: [number, number]): { transform: string }[] {
  return Array.from({ length: STEPS + 1 }, (_, n) => {
    const [x, y, turn, wide, tall] = poseAt(keys, n / STEPS);
    return { transform: `translate(${px + x}px, ${py + y}px) rotate(${turn}deg) scale(${wide}, ${tall}) translate(${-px}px, ${-py}px)` };
  });
}

export function eye(x: number, face: Face, right: boolean): string {
  if (face === 'wide') return `path("M${x} 46Q${x} 49.5 ${x} 53")`;
  const flat = face === 'flat' || (face === 'wink' && right);
  return `path("M${x - 8} ${flat ? 51 : 53.5}Q${x} ${flat ? 51 : 42} ${x + 8} ${flat ? 51 : 53.5}")`;
}

export function looking(faces: [at: number, face: Face][], x: number, right: boolean): { d: string; offset: number }[] {
  const all: [number, Face][] = faces[0]?.[0] === 0 ? faces : [[0, 'smile'], ...faces];
  const frames = all.flatMap(([at, face], i) => (i ? [{ d: eye(x, all[i - 1][1], right), offset: at }, { d: eye(x, face, right), offset: at + MORPH }] : [{ d: eye(x, face, right), offset: 0 }]));
  return [...frames, { d: eye(x, all.at(-1)![1], right), offset: 1 }];
}

export function shown([from, to]: [number, number], fade = 0): { opacity: number; offset: number }[] {
  return [
    { opacity: 0, offset: 0 },
    { opacity: 0, offset: from },
    { opacity: 1, offset: from + fade },
    { opacity: 1, offset: to - fade },
    { opacity: 0, offset: to },
    { opacity: 0, offset: 1 },
  ];
}

export function perform(note: SVGSVGElement, name: TrickName) {
  const trick: Trick = TRICKS[name];
  const run = (part: string, frames: Keyframe[]) => {
    for (const el of note.querySelectorAll(part)) el.animate(frames, trick.long);
  };
  for (const who of ['flippy', 'booky'] as const) {
    const at = `[data-who='${who}']`;
    run(at, moving(trick[who], FEET[who]));
    run(`${at} .fb-note-eyes > :first-child`, looking(trick.faces[who], 48.2, false));
    run(`${at} .fb-note-eyes > :last-child`, looking(trick.faces[who], 73.8, true));
    const look = trick.looks?.[who];
    if (look) run(`${at} .fb-note-eyes`, moving(look, [0, 0]));
  }
  run('.fb-booky-face', shown(trick.seen, 0.05));
  const over = trick.over ?? [];
  const flip = (on: number) => {
    const frames: Keyframe[] = [{ opacity: 1 - on, offset: 0 }];
    for (const [from, to] of over) frames.push({ opacity: 1 - on, offset: from }, { opacity: on, offset: from }, { opacity: on, offset: to }, { opacity: 1 - on, offset: to });
    return [...frames, { opacity: 1 - on, offset: 1 }];
  };
  if (over.length) {
    run('.fb-booky-over', flip(1));
    run('.fb-booky-under', flip(0));
  }
}
