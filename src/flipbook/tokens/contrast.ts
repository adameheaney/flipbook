import { parseAnyColor } from '../../anyColor.ts';
import { contrastRatio } from '../../checks/renderMath.ts';
import { nearestPassing } from '../../contrastFix.ts';
import { NEED, SPECIMEN_PAIRS } from '../../../server/contrastPairs.js';

type RGBA = number[];
const over = (top: RGBA, under: number[]) => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3]));

export type HardPair = { fg: string; bg: string; ratio: number; fix: string };

export function hardToRead(get: (path: string) => string, dark: boolean, only = ''): HardPair[] {
  const color = (p: string) => parseAnyColor(get(p));
  const base = dark ? [0, 0, 0] : [255, 255, 255];
  const page = color('color.bg');
  const paper = page ? over(page, base) : base;
  const behind = (p: string, under?: string): number[] | null => {
    const c = color(p);
    if (!c) return null;
    return p === 'color.bg' ? paper : over(c, (under && behind(under)) || paper);
  };
  const out: HardPair[] = [];
  for (const { fg, bg, over: under, tint, seeThrough } of SPECIMEN_PAIRS) {
    if (tint || seeThrough || (only && fg !== only && bg !== only)) continue;
    const ink = color(fg);
    const ground = behind(bg, under);
    if (!ink || !ground) continue;
    const ratio = contrastRatio(over(ink, ground), ground);
    if (ratio >= NEED) continue;
    const fix = ink[3] === 1 ? nearestPassing(get(fg), `rgb(${ground.map(Math.round).join(' ')})`)?.value : '';
    out.push({ fg, bg, ratio: Math.floor(ratio * 10 + 1e-9) / 10, fix: fix ?? '' });
  }
  return out;
}

export const worseThan = (before: HardPair[], after: HardPair[]) =>
  after.filter((p) => {
    const was = before.find((x) => x.fg === p.fg && x.bg === p.bg);
    return !was || p.ratio < was.ratio - 0.1;
  });
