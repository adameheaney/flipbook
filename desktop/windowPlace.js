export const FIRST = { width: 1440, height: 920 };
const SMALLEST = { width: 720, height: 480 };
const GRAB = 80;

const number = (n) => (Number.isFinite(n) ? Math.round(n) : null);

export function windowPlace(kept, areas) {
  const main = areas[0];
  const fit = (area, width, height) => ({ width: Math.min(area.width, Math.max(SMALLEST.width, width)), height: Math.min(area.height, Math.max(SMALLEST.height, height)) });
  const [x, y, width, height] = ['x', 'y', 'width', 'height'].map((k) => number(kept?.[k]));
  const maximized = kept?.maximized === true;
  if ([x, y, width, height].includes(null)) return { ...fit(main, FIRST.width, FIRST.height), maximized };
  const on = areas.find((a) => x + width - GRAB > a.x && x + GRAB < a.x + a.width && y >= a.y - 8 && y + GRAB < a.y + a.height);
  if (!on) return { ...fit(main, width, height), maximized };
  return { x, y, ...fit(on, width, height), maximized };
}
