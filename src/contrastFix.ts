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

export function nearestPassing(color: string, against: string, need = 4.5): { value: string; ratio: number } | null {
  const fg = parseColor(color);
  const bg = parseColor(against);
  if (!fg || !bg || fg[3] < 1 || bg[3] < 1) return null;
  if (contrastRatio(fg, bg) >= need) return null;
  const [L, C, h] = toOklch(fg);
  const reach = (toward: 0 | 1): { rgb: RGB; step: number } | null => {
    if (contrastRatio(atLightness(toward, C, h), bg) < need) return null;
    let lo = L;
    let hi: number = toward;
    for (let i = 0; i < 22; i++) {
      const mid = (lo + hi) / 2;
      if (contrastRatio(atLightness(mid, C, h), bg) >= need) hi = mid;
      else lo = mid;
    }
    return { rgb: atLightness(hi, C, h), step: Math.abs(hi - L) };
  };
  const options = [reach(0), reach(1)].filter((o): o is { rgb: RGB; step: number } => o !== null).sort((a, b) => a.step - b.step);
  if (!options.length) return null;
  return { value: toHex(options[0].rgb), ratio: contrastRatio(options[0].rgb, bg) };
}

