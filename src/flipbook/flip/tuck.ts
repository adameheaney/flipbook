export const TUCK = 400;
const STEPS = 32;

export type TuckFrame = { transform: string; clipPath: string; zIndex: number };

export function tuck(width: number): TuckFrame[] {
  const reach = Math.min(width * 0.36, 380);
  return Array.from({ length: STEPS + 1 }, (_, n) => {
    const p = (1 - Math.cos((Math.PI * n) / STEPS)) / 2;
    const x = reach * Math.sin(Math.PI * p);
    const y = -12 * Math.sin(2 * Math.PI * p);
    const c = Math.min(1, 2 * p);
    const hidden = width * c * c * (3 - 2 * c) - x;
    const front = p < 0.5;
    return { transform: `translate(${-x}px, ${y}px)`, clipPath: `inset(-80px ${front && hidden > 0 ? hidden : -80}px -80px -80px)`, zIndex: front ? 3 : 1 };
  });
}

export function goesBack(ids: string[], from: string, to: string): boolean {
  const i = ids.indexOf(from);
  const j = ids.indexOf(to);
  const end = ids.length - 1;
  if (end > 1 && i === 0 && j === end) return true;
  if (end > 1 && i === end && j === 0) return false;
  return j < i;
}
