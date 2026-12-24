import { contrastRatio as ratioOf } from './checks/renderMath.ts';
import { parseAnyColor } from './anyColor.ts';

const parseColor = parseAnyColor;

export function contrastRatio(a: string, b: string): number {
  const ca = parseColor(a);
  const cb = parseColor(b);
  if (!ca || !cb) return 0;
  return ratioOf(ca.slice(0, 3), cb.slice(0, 3));
}

