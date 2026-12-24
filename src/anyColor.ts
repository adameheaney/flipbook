import { parseColor as parseBasic } from './checks/renderMath.ts';
import { fromOklab, fromOklch } from './colorMath.ts';

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => Math.round((l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))) * 255);
  return [f(0), f(8), f(4)];
}

function part(p: string | undefined, full: number): number {
  if (p === undefined || p === 'none') return p === 'none' ? 0 : NaN;
  const n = parseFloat(p);
  if (Number.isNaN(n)) return NaN;
  return p.endsWith('%') ? (n / 100) * full : n;
}

function hueOf(p: string | undefined): number {
  if (p === undefined) return NaN;
  if (p === 'none') return 0;
  const n = parseFloat(p);
  if (Number.isNaN(n)) return NaN;
  if (p.endsWith('grad')) return n * 0.9;
  if (p.endsWith('turn')) return n * 360;
  if (p.endsWith('rad')) return (n * 180) / Math.PI;
  return n;
}

export function parseAnyColor(input: string): [number, number, number, number] | null {
  const text = String(input ?? '').trim().toLowerCase();
  const basic = parseBasic(text);
  if (basic) return [basic[0], basic[1], basic[2], basic[3]];
  const m = /^(hsla?|oklch|oklab)\(([^)]+)\)$/.exec(text);
  if (!m) return null;
  const parts = m[2].split(/[\s,/]+/).filter(Boolean);
  if (parts.length < 3 || parts.length > 4) return null;
  let alpha = 1;
  if (parts[3] !== undefined) {
    alpha = parts[3] === 'none' ? 0 : parseFloat(parts[3]);
    if (Number.isNaN(alpha)) return null;
    if (parts[3].endsWith('%')) alpha /= 100;
    alpha = clamp(alpha, 0, 1);
  }
  let rgb: [number, number, number];
  if (m[1] === 'oklch') {
    const L = part(parts[0], 1);
    const C = part(parts[1], 0.4);
    const h = hueOf(parts[2]);
    if ([L, C, h].some(Number.isNaN)) return null;
    const r = (h * Math.PI) / 180;
    rgb = fromOklch(L, C, r).rgb;
  } else if (m[1] === 'oklab') {
    const L = part(parts[0], 1);
    const A = part(parts[1], 0.4);
    const B = part(parts[2], 0.4);
    if ([L, A, B].some(Number.isNaN)) return null;
    rgb = fromOklab(L, A, B).rgb;
  } else {
    const h = hueOf(parts[0]);
    const s = part(parts[1], 1);
    const l = part(parts[2], 1);
    if ([h, s, l].some(Number.isNaN)) return null;
    const sat = parts[1].endsWith('%') || parts[1] === 'none' ? s : s / 100;
    const lig = parts[2].endsWith('%') || parts[2] === 'none' ? l : l / 100;
    rgb = hslToRgb(((h % 360) + 360) % 360, clamp(sat, 0, 1), clamp(lig, 0, 1));
  }
  return [rgb[0], rgb[1], rgb[2], alpha];
}

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
