import { parseAnyColor as parseColor } from './anyColor.ts';
import { contrastRatio } from './checks/renderMath.ts';
import { type RGB, toOklch, fromOklch, toHex } from './colorMath.ts';

function atLightness(L: number, C: number, h: number): RGB {
  let chroma = C;
  for (let i = 0; i < 24; i++) {
    const out = fromOklch(L, chroma, h);
    if (out.inside) return out.rgb;
    chroma *= 0.9;
  }
  return fromOklch(L, 0, h).rgb;
}

const STEPS = 256;

export function nearestOn(fg: number[], grounds: number[][], need = 4.5): { value: string; ratio: number } | null {
  const [L, C, h] = toOklch(fg);
  const worst = (rgb: number[]) => Math.min(...grounds.map((g) => contrastRatio(rgb, g)));
  const passes = (at: number) => worst(atLightness(at, C, h)) >= need;
  const reach = (toward: 0 | 1): { rgb: RGB; step: number } | null => {
    let lo = L;
    while (lo !== toward) {
      let hi = toward ? Math.min(1, lo + 1 / STEPS) : Math.max(0, lo - 1 / STEPS);
      if (!passes(hi)) {
        lo = hi;
        continue;
      }
      for (let i = 0; i < 14; i++) {
        const mid = (lo + hi) / 2;
        if (passes(mid)) hi = mid;
        else lo = mid;
      }
      return { rgb: atLightness(hi, C, h), step: Math.abs(hi - L) };
    }
    return null;
  };
  const best = [reach(0), reach(1)].filter((o) => o !== null).sort((a, b) => a.step - b.step)[0];
  return best ? { value: toHex(best.rgb), ratio: worst(best.rgb) } : null;
}

export function nearestPassing(color: string, against: string, need = 4.5): { value: string; ratio: number } | null {
  const fg = parseColor(color);
  const bg = parseColor(against);
  if (!fg || !bg || fg[3] < 1 || bg[3] < 1) return null;
  return contrastRatio(fg, bg) >= need ? null : nearestOn(fg, [bg], need);
}
