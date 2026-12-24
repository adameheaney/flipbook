import { hexOf, shortValue } from './sheets';

const seen = new Map<string, string>();
let brush: CanvasRenderingContext2D | null = null;

export function painted(value: string): string {
  const read = hexOf(value);
  if (read || !value || !CSS.supports('color', value)) return read;
  const had = seen.get(value);
  if (had !== undefined) return had;
  brush ??= Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  if (!brush) return '';
  brush.clearRect(0, 0, 1, 1);
  brush.fillStyle = value;
  brush.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = brush.getImageData(0, 0, 1, 1).data;
  const hex = `#${(a < 255 ? [r, g, b, a] : [r, g, b]).map((n) => n.toString(16).padStart(2, '0')).join('')}`;
  seen.set(value, hex);
  return hex;
}

export const sayValue = (type: string, value: string) => (type === 'color' ? painted(value) : '') || shortValue(type, value);
export const supports = (property: string, value: string) => CSS.supports(property, value);
