import { clamp, mix, paint, spring, trace, slid, unroll, UNROLLED, type Colors } from './engine';
import { WORD, type Pt } from './letters';

const PI = Math.PI;
export const W = 1200;
export const H = 420;

type Pose = { x: number; y: number; tilt: number };
const placed = (x: number, y: number, tilt: number): Pose => {
  const a = (tilt * PI) / 180;
  return { x: 50 + (x - 50) * Math.cos(a) - (y - 50) * Math.sin(a), y: 50 + (x - 50) * Math.sin(a) + (y - 50) * Math.cos(a), tilt };
};
const FRONT = placed(60, 41, 5);
const BACK = placed(41, 61, -9);
const HALF = 35;
const CUT_NOTE: Pt[] = [[-HALF, -HALF], [HALF - 18, -HALF], [HALF, -HALF + 18], [HALF, HALF], [-HALF, HALF]];
const PLAIN_NOTE: Pt[] = [[-HALF, -HALF], [HALF, -HALF], [HALF, HALF], [-HALF, HALF]];
const EYES = [-11.8, 13.8];

type Put = (p: Pt) => Pt;

function note(ctx: CanvasRenderingContext2D, put: Put, unit: number, colors: Colors, pose: Pose, look: { turn?: number; size?: number; smile?: number; halo?: boolean; black?: boolean }) {
  const { turn = 0, size = 1, smile = 1, halo = false } = look;
  const c = Math.cos(turn);
  const s = Math.sin(turn);
  const back = c < 0;
  const black = look.black || back;
  const a = (pose.tilt * PI) / 180;
  const at = ([x, y]: Pt): Pt => {
    const k = (240 / (240 + x * s)) * size;
    const u = x * c * k;
    const v = y * k;
    return put([pose.x + u * Math.cos(a) - v * Math.sin(a), pose.y + u * Math.sin(a) + v * Math.cos(a)]);
  };
  ctx.beginPath();
  trace(ctx, (black ? PLAIN_NOTE : CUT_NOTE).map(at));
  ctx.lineJoin = 'miter';
  if (halo) {
    ctx.strokeStyle = colors.paper;
    ctx.lineWidth = 6 * unit;
    ctx.stroke();
  }
  ctx.fillStyle = black ? colors.ink : colors.accent;
  ctx.fill();
  if (black || c < 0.16) return;
  ctx.strokeStyle = colors.face;
  ctx.lineWidth = 7 * unit * size * mix(0.55, 1, Math.abs(c));
  ctx.lineCap = 'round';
  for (const x of EYES) {
    const base = mix(9.4, 12.5, clamp(smile));
    ctx.beginPath();
    ctx.moveTo(...at([x - 8, base]));
    ctx.quadraticCurveTo(...at([x, base - 11.5 * smile]), ...at([x + 8, base]));
    ctx.stroke();
  }
}

export const FLIP = 0.42;
const symbolSettled = 1.5;

function symbol(ctx: CanvasRenderingContext2D, put: Put, unit: number, colors: Colors, t: number, fresh: boolean) {
  const gone = clamp(spring(t - FLIP, 8.2, 0.86), 0, 1.1);
  const smile = spring(t - FLIP - 0.3, 17, 0.42);
  const flying = t > FLIP;
  const p = clamp(gone);
  const out = Math.sin(PI * p);
  const pose: Pose = {
    x: mix(FRONT.x, BACK.x, gone) - out * 64,
    y: mix(FRONT.y, BACK.y, gone) - out * 12,
    tilt: mix(FRONT.tilt, BACK.tilt, gone) - out * 16,
  };
  const card = () => note(ctx, put, unit, colors, pose, { turn: PI * p, size: 1 + out * 0.1, smile: fresh ? 0 : 1, halo: p < 0.5 });
  if (!fresh) note(ctx, put, unit, colors, BACK, { black: true });
  if (flying && p >= 0.5) card();
  if (flying) {
    const nod = Math.max(0, Math.sin(clamp((t - FLIP - 0.3) / 0.42) * PI)) * 5;
    note(ctx, put, unit, colors, { ...FRONT, y: FRONT.y - nod }, { smile, halo: true });
  }
  if (flying && p < 0.5) card();
  if (!flying) {
    const arrive = fresh ? spring(t, 15, 0.62) : 1;
    ctx.globalAlpha = fresh ? clamp(t / 0.1) : 1;
    note(ctx, put, unit, colors, { ...FRONT, y: FRONT.y + (1 - arrive) * 26 }, { size: mix(0.8, 1, arrive), smile: fresh ? 0 : 1, halo: !fresh });
    ctx.globalAlpha = 1;
  }
}

export type Act = 'intro' | 'greet' | 'close' | 'again';
const WORD_AT = 0.86;
const CLOSING = 1.15;
export const LENGTH: Record<Act, number> = { intro: WORD_AT + UNROLLED + 0.5, greet: 1.45, close: CLOSING + 0.12, again: WORD_AT + UNROLLED + 0.5 };
const DONE = 9;
const ease = (t: number) => {
  const c = clamp(t);
  return c * c * (3 - 2 * c);
};

function scene(act: Act, t: number) {
  if (act === 'greet') return { note: FLIP + t, fresh: false, word: DONE };
  if (act === 'close') {
    const back = clamp(t / CLOSING);
    return { note: DONE, fresh: false, word: (UNROLLED + 0.22) * (1 - mix(back, ease(back), 0.6)) };
  }
  return { note: t, fresh: act === 'intro', word: t - WORD_AT };
}

const SYMBOL = 212;
const GAP = 49;
const LEFT = SYMBOL + GAP;
const TOTAL = LEFT + WORD.width;
const RISE = 60;
const TUCK = 132;
const RAISE = 29;

export function draw(ctx: CanvasRenderingContext2D, act: Act, t: number, colors: Colors) {
  ctx.globalAlpha = 1;
  ctx.fillStyle = colors.paper;
  ctx.fillRect(0, 0, W, H);
  const now = scene(act, t);
  const pan = ease(now.word / UNROLLED);
  const zoom = mix(1.22, 0.96, pan);
  const eye = mix(SYMBOL / 2, TOTAL / 2, pan);
  const screen = (x: number, y: number): Pt => [W / 2 + (x - eye) * zoom, H / 2 + (y + mix(RAISE, 6, pan)) * zoom];
  const scale = SYMBOL / 100;
  if (now.word > 0.004) {
    const out = slid(now.word);
    const size = mix(0.72, 1, clamp(out));
    const first = WORD.letters[0];
    const pivot = first.x + first.w / 2;
    const shift = (1 - out) * (TUCK - LEFT - pivot);
    const dip = Math.sin(PI * clamp(out)) * 10;
    paint(ctx, unroll(now.word, [eye - LEFT, WORD.mid]), colors, ([x, y]) => screen(LEFT + shift + pivot + (x - pivot) * size, WORD.mid + RISE + dip - (1 - out) * RAISE + (y - WORD.mid) * size));
  }
  symbol(ctx, ([x, y]) => screen(x * scale, (y - 51) * scale - RAISE), scale * zoom, colors, now.note, now.fresh);
}

const still: Record<Act, number> = { intro: WORD_AT + UNROLLED + 0.2, greet: symbolSettled, close: DONE, again: WORD_AT + UNROLLED + 0.2 };

export function drawFrame(target: CanvasRenderingContext2D, scratch: HTMLCanvasElement, act: Act, t: number, colors: Colors, scale: number, blur: number) {
  const samples = t < still[act] ? blur : 1;
  if (samples === 1) {
    target.setTransform(scale, 0, 0, scale, 0, 0);
    draw(target, act, t, colors);
    return;
  }
  const pen = scratch.getContext('2d', { alpha: false });
  if (!pen || !scratch.width || !scratch.height) return;
  for (let i = 0; i < samples; i++) {
    pen.setTransform(scale, 0, 0, scale, 0, 0);
    draw(pen, act, Math.max(0, t - (i / samples) * (0.5 / 60)), colors);
    target.setTransform(1, 0, 0, 1, 0, 0);
    target.globalAlpha = 1 / (i + 1);
    target.drawImage(scratch, 0, 0);
  }
  target.globalAlpha = 1;
}
