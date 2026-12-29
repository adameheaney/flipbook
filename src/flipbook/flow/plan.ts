import { pageAt } from '../../../server/flowPath.js';
import { DEVICES } from '../../devices.ts';
import type { Flow, FlowPage } from '../../types';

export type Room = { w: number; h: number };
export type Box = { path: string; n: number; x: number; y: number };
export type Line = { d: string; words: string; x: number; y: number; end: [number, number, number] };
export type Plan = { cols: number; pw: number; ph: number; w: number; h: number; unit: number; boxes: Box[]; lines: Line[] };

const WIDTHS: Record<Flow['size'], number> = { phone: 300, tablet: 420, laptop: 640, monitor: 720 };
const EDGE = 24;
const NAME = 60;
const GAP = 84;
const NEAR = 28;
const ABOVE = 60;
const BETWEEN = 34;
const MENU_LINKS = 0.6;

export const deviceFor = (size: Flow['size']) => DEVICES.find((d) => d.id === size)!;

export function isMenu(pages: FlowPage[]): boolean {
  if (pages.length < 4) return false;
  const links = pages.reduce((sum, p) => sum + p.next.filter((n) => ![undefined, p].includes(pageAt(pages, n.to))).length, 0);
  return links >= pages.length * (pages.length - 1) * MENU_LINKS;
}

export function linesOf(boxes: Box[], pages: FlowPage[], pw: number, ph: number, u: number): Line[] {
  const at = new Map(boxes.map((b) => [b.path, b]));
  return pages.flatMap((page) =>
    page.next.flatMap(({ to, when = '' }): Line[] => {
      const [a, b] = [at.get(page.path), at.get(pageAt(pages, to)?.path ?? '')];
      if (!a || !b || a === b) return [];
      if (a.y === b.y && b.n === a.n + 1) {
        const [x1, y1, x2, y2] = [a.x + pw + 3 * u, a.y + ph * 0.86, b.x - 7 * u, b.y + ph * 0.5];
        const bend = (x2 - x1) * 0.6;
        return [{ d: `M${x1} ${y1}C${x1 + bend} ${y1} ${x2 - bend} ${y2} ${x2} ${y2}`, words: when, x: (x1 + x2) / 2, y: (y1 + y2) / 2, end: [x2, y2, 0] }];
      }
      const side = (b.x > a.x ? 1 : -1) * pw * 0.12;
      const [x1, x2] = [a.x + pw / 2 + side, b.x + pw / 2 - side];
      if (a.y === b.y) {
        const [y, lift] = [a.y - 4 * u, a.y - ABOVE * u];
        return [{ d: `M${x1} ${y}C${x1} ${lift} ${x2} ${lift} ${x2} ${y}`, words: when, x: (x1 + x2) / 2, y: a.y - (ABOVE * 0.75 + 1) * u, end: [x2, y, 90] }];
      }
      const down = b.y > a.y;
      const [y1, y2] = down ? [a.y + ph + NAME * u, b.y - 7 * u] : [a.y - 4 * u, b.y + ph + (NAME + 4) * u];
      const bend = (y2 - y1) * 0.6;
      return [{ d: `M${x1} ${y1}C${x1} ${y1 + bend} ${x2} ${y2 - bend} ${x2} ${y2}`, words: when, x: (x1 + x2) / 2, y: (y1 + y2) / 2, end: [x2, y2, down ? 90 : -90] }];
    }),
  );
}

export function planOf({ size, pages }: Pick<Flow, 'size' | 'pages'>, room: Room): Plan {
  const device = deviceFor(size);
  const pw = WIDTHS[size];
  const ph = Math.round((pw * device.height) / device.width);
  const menu = isMenu(pages);
  const linked = !menu && pages.some((p) => p.next.length);
  const gap = linked ? GAP : NEAR;
  const sky = linked ? ABOVE : 0;
  const between = linked ? ABOVE + BETWEEN : BETWEEN;
  const fit = (cols: number) => {
    const rows = Math.ceil(pages.length / cols);
    return Math.min((room.w - EDGE * 2 - gap * (cols - 1)) / (cols * pw), (room.h - EDGE * 2 - sky - rows * NAME - (rows - 1) * between) / (rows * ph));
  };
  let cols = 1;
  for (let c = 2; c <= pages.length; c++) if (fit(c) > fit(cols)) cols = c;
  const unit = Math.min(3.4, 1 / Math.max(0.1, Math.min(1.2, fit(cols))));
  const [x, y] = [pw + gap * unit, ph + (NAME + between) * unit];
  const boxes = pages.map((p, i): Box => ({ path: p.path, n: i + 1, x: (i % cols) * x, y: sky * unit + Math.floor(i / cols) * y }));
  const rows = Math.ceil(pages.length / cols);
  return { cols, pw, ph, unit, boxes, lines: menu ? [] : linesOf(boxes, pages, pw, ph, unit), w: cols * x - gap * unit, h: sky * unit + rows * y - between * unit };
}
