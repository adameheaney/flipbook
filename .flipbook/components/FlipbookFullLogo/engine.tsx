import { WORD, type LetterPart, type Pt } from './letters';

export type Ink = 'ink' | 'accent';
export type Poly = { pts: Pt[]; hole?: Pt[]; ink: Ink; shade: number; alpha?: number };
export type Colors = { ink: string; accent: string; paper: string; face: string };

const PI = Math.PI;
const MID = WORD.mid;

export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const inOut = (t: number) => {
  const c = clamp(t);
  return c < 0.5 ? 4 * c * c * c : 1 - (-2 * c + 2) ** 3 / 2;
};
export const outExpo = (t: number) => (t >= 1 ? 1 : 1 - 2 ** (-10 * clamp(t)));
export function spring(t: number, omega: number, zeta: number) {
  if (t <= 0) return 0;
  const wd = omega * Math.sqrt(1 - zeta * zeta);
  return 1 - Math.exp(-zeta * omega * t) * (Math.cos(wd * t) + ((zeta * omega) / wd) * Math.sin(wd * t));
}

const LENS = 760;
type V3 = [number, number, number];

type Turn = { hinge: number; angle: number; side: number };

const swing = ([x, y, z]: V3, { hinge, angle, side }: Turn): V3 => {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return [hinge + (x - hinge) * c + side * z * s, y, -side * (x - hinge) * s + z * c];
};

const DEPTH = 9;

function sheet(part: LetterPart, turns: Turn[], focus: Pt, tinted: boolean): Poly[] {
  const place = (x: number, y: number, z: number): Pt => {
    const p = turns.reduce(swing, [x, y, z] as V3);
    const k = LENS / (LENS - p[2]);
    return [focus[0] + (p[0] - focus[0]) * k, focus[1] + (p[1] - focus[1]) * k];
  };
  const facing = Math.cos(turns.reduce((sum, turn) => sum + turn.angle, 0));
  const lit = Math.abs(facing);
  const near = (facing >= 0 ? 1 : -1) * (DEPTH / 2);
  const out: Poly[] = [];
  if (lit < 0.985) {
    for (const loop of [part.pts, part.hole]) {
      loop?.forEach((p, i) => {
        const q = loop[(i + 1) % loop.length];
        out.push({ pts: [place(p[0], p[1], -near), place(q[0], q[1], -near), place(q[0], q[1], near), place(p[0], p[1], near)], ink: 'accent', shade: 0.14 });
      });
    }
  }
  const face = { pts: part.pts.map((p) => place(p[0], p[1], near)), hole: part.hole?.map((p) => place(p[0], p[1], near)) };
  out.push({ ...face, ink: 'ink', shade: 0 });
  const tint = tinted ? 1 - inOut((lit - 0.4) / 0.58) : 0;
  if (tint > 0.004) out.push({ ...face, ink: 'accent', shade: 0, alpha: tint });
  return out;
}

const OPEN = { slide: 0.13, every: 0.145, speed: 16, damp: 0.8 };
const LETTERS = WORD.letters;
const between = (left: number) => (LETTERS[left].x + LETTERS[left].w + LETTERS[left + 1].x) / 2;
const mirrored = (part: LetterPart, hinge: number): LetterPart => ({
  pts: part.pts.map(([x, y]): Pt => [2 * hinge - x, y]),
  hole: part.hole?.map(([x, y]): Pt => [2 * hinge - x, y]),
});
const PAGES = LETTERS.slice(1).map((to, i) => {
  const hinge = between(i);
  return { hinge, front: LETTERS[i].parts, back: to.parts.map((part) => mirrored(part, hinge)) };
});
export const UNROLLED = OPEN.slide + OPEN.every * PAGES.length + 0.3;
export const slid = (t: number) => spring(t, 11, 0.86);

export function unroll(t: number, focus: Pt): Poly[] {
  const out: Poly[] = [];
  const turned = (start: number) => spring(t - start, OPEN.speed, OPEN.damp);
  let settling: Turn[] = [];
  const pink = 1 - inOut((slid(t) - 0.25) / 0.7);
  for (const part of LETTERS[0].parts) {
    out.push({ ...part, ink: 'ink', shade: 0 });
    if (pink > 0.004) out.push({ ...part, ink: 'accent', shade: 0, alpha: pink });
  }
  PAGES.forEach(({ hinge, front, back }, i) => {
    const start = OPEN.slide + (i + 1) * OPEN.every;
    if (t <= start) return;
    const angle = turned(start) * PI;
    const turns = [{ hinge, angle, side: 1 }, ...settling];
    const behind = Math.cos(turns.reduce((sum, turn) => sum + turn.angle, 0)) < 0;
    for (const part of behind ? back : front) out.push(...sheet(part, turns, focus, behind));
    settling = [{ hinge, angle: angle - PI, side: 1 }, ...settling];
  });
  return out;
}

export function trace(ctx: CanvasRenderingContext2D, pts: Pt[]) {
  pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
  ctx.closePath();
}

const sameWay = (pts: Pt[]) => {
  const area = pts.reduce((sum, [x, y], i) => {
    const [nextX, nextY] = pts[(i + 1) % pts.length];
    return sum + x * nextY - nextX * y;
  }, 0);
  return area < 0 ? [...pts].reverse() : pts;
};

export function paint(ctx: CanvasRenderingContext2D, polys: Poly[], colors: Colors, map: (p: Pt) => Pt = (p) => p) {
  for (let i = 0; i < polys.length; i++) {
    const poly = polys[i];
    ctx.beginPath();
    if (poly.shade > 0.01) {
      trace(ctx, sameWay(poly.pts.map(map)));
      while (polys[i + 1]?.shade === poly.shade && polys[i + 1].ink === poly.ink) trace(ctx, sameWay(polys[++i].pts.map(map)));
      ctx.fillStyle = colors[poly.ink];
      ctx.fill();
      ctx.fillStyle = `rgb(0 0 0 / ${poly.shade})`;
      ctx.fill();
      continue;
    }
    trace(ctx, poly.pts.map(map));
    if (poly.hole) trace(ctx, poly.hole.map(map));
    ctx.globalAlpha = poly.alpha ?? 1;
    ctx.fillStyle = colors[poly.ink];
    ctx.fill('evenodd');
    ctx.globalAlpha = 1;
  }
}

