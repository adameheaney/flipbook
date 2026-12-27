import { SPINE, WORD, type LetterPart, type Pt } from './letters';

export type Ink = 'ink' | 'accent';
export type Poly = { pts: Pt[]; hole?: Pt[]; ink: Ink; shade: number; alpha?: number };
export type Colors = { ink: string; accent: string; paper: string; sheet: string };

const PI = Math.PI;
const MID = WORD.mid;
const PAPER = 'paper';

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
export const CENTER: Pt = [WORD.width / 2, WORD.mid];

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

const OPEN = { at: 0.42, every: 0.235, speed: 12.5, damp: 0.78 };
const LETTERS = WORD.letters;
const between = (left: number) => (LETTERS[left].x + LETTERS[left].w + LETTERS[left + 1].x) / 2;
const mirrored = (part: LetterPart, hinge: number): LetterPart => ({
  pts: part.pts.map(([x, y]): Pt => [2 * hinge - x, y]),
  hole: part.hole?.map(([x, y]): Pt => [2 * hinge - x, y]),
});
const SIDES = [-1, 1].map((side) => {
  const order = side < 0 ? [3, 2, 1, 0] : [4, 5, 6, 7];
  return {
    side,
    first: LETTERS[order[0]].parts,
    hops: order.slice(1).map((to, i) => {
      const hinge = between(Math.min(to, order[i]));
      return { hinge, front: LETTERS[order[i]].parts, back: LETTERS[to].parts.map((part) => mirrored(part, hinge)) };
    }),
  };
});

export function unfold(t: number, focus: Pt): Poly[] {
  const out: Poly[] = [];
  const turned = (start: number) => spring(t - start, OPEN.speed, OPEN.damp);
  for (const { side, first, hops } of SIDES) {
    let settling: Turn[] = [{ hinge: between(SPINE), angle: (turned(OPEN.at) - 1) * (PI / 2), side }];
    for (const part of first) out.push(...sheet(part, settling, focus, true));
    hops.forEach(({ hinge, front, back }, i) => {
      const start = OPEN.at + (i + 1) * OPEN.every;
      if (t <= start) return;
      const angle = turned(start) * PI;
      const turns = [{ hinge, angle, side }, ...settling];
      const behind = Math.cos(turns.reduce((sum, turn) => sum + turn.angle, 0)) < 0;
      for (const part of behind ? back : front) out.push(...sheet(part, turns, focus, behind));
      settling = [{ hinge, angle: angle - PI, side }, ...settling];
    });
  }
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

export const W = 960;
export const H = 540;
export type Film = { length: number; cycle: number; shut: number; settled: number; blur: number; draw: (ctx: CanvasRenderingContext2D, t: number, colors: Colors) => void };

const ground = (ctx: CanvasRenderingContext2D, colors: Colors) => {
  ctx.fillStyle = colors[PAPER];
  ctx.fillRect(0, 0, W, H);
};

const OPENED = 2;
const SHUT = 0.36;
const CLOSE = { at: 3.3, takes: 1, from: 1.46 };
export const spineFilm: Film = {
  length: CLOSE.at,
  cycle: CLOSE.at + CLOSE.takes + 0.22,
  shut: SHUT,
  settled: OPENED,
  blur: 4,
  draw(ctx, now, colors) {
    ground(ctx, colors);
    const back = clamp((now - CLOSE.at) / CLOSE.takes);
    const t = now <= CLOSE.at ? now : mix(CLOSE.from, SHUT, mix(back, back * back * (3 - 2 * back), 0.7));
    const pan = inOut((t - OPEN.at) / 0.95);
    const spine = between(SPINE);
    const focus: Pt = [mix(spine, CENTER[0], pan), CENTER[1]];
    const zoom = (mix(1.5, 1, pan) * 620) / WORD.width;
    const grown = outExpo(t / 0.32);
    ctx.globalAlpha = 1;
    if (t < 0.005) return;
    paint(ctx, unfold(t, focus), colors, ([x, y]) => [W / 2 + (x - focus[0]) * zoom, H / 2 + (y - focus[1]) * zoom * grown]);
  },
};

export function drawFrame(target: CanvasRenderingContext2D, scratch: HTMLCanvasElement, film: Film, t: number, colors: Colors, scale: number, moving: boolean, blur = film.blur) {
  const samples = moving && (t < film.settled || t > film.length) ? blur : 1;
  if (samples === 1) {
    target.setTransform(scale, 0, 0, scale, 0, 0);
    film.draw(target, t, colors);
    return;
  }
  const pen = scratch.getContext('2d', { alpha: false });
  if (!pen) return;
  for (let i = 0; i < samples; i++) {
    pen.setTransform(scale, 0, 0, scale, 0, 0);
    film.draw(pen, Math.max(0, t - (i / samples) * (0.5 / 60)), colors);
    target.setTransform(1, 0, 0, 1, 0, 0);
    target.globalAlpha = 1 / (i + 1);
    target.drawImage(scratch, 0, 0);
  }
  target.globalAlpha = 1;
}
