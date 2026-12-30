export const DEVICES = [
  { id: 'phone', name: 'Phone', width: 390, height: 844 },
  { id: 'tablet', name: 'Tablet', width: 768, height: 1024 },
  { id: 'laptop', name: 'Laptop', width: 1440, height: 900 },
  { id: 'monitor', name: 'Monitor', width: 1920, height: 1080 },
] as const;

export type Device = (typeof DEVICES)[number];
export type DeviceWidth = Device['width'];

export const DEVICE_WIDTHS: readonly DeviceWidth[] = DEVICES.map((d) => d.width);
export const DEFAULT_DEVICE: DeviceWidth = 1440;

export function nearestDevice(n: unknown): DeviceWidth | null {
  const v = typeof n === 'string' && n.trim() ? Number(n) : n;
  if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0) return null;
  let best: DeviceWidth = DEVICE_WIDTHS[0];
  for (const w of DEVICE_WIDTHS) if (Math.abs(w - v) <= Math.abs(best - v)) best = w;
  return best;
}

export type DeviceId = Device['id'];
export const isDevice = (id: unknown): id is DeviceId => DEVICES.some((d) => d.id === id);
export const deviceWidth = (id: unknown): DeviceWidth => DEVICES.find((d) => d.id === id)?.width ?? DEFAULT_DEVICE;

export const deviceOf = (width: number): Device => DEVICES.find((d) => d.width === (nearestDevice(width) ?? DEFAULT_DEVICE))!;

export function screenHeight(width: number): number {
  if (!(width > 0)) return deviceOf(DEFAULT_DEVICE).height;
  const d = DEVICES.find((x) => x.width === width) || (width < 600 ? DEVICES[0] : width < 1100 ? DEVICES[1] : width < 1680 ? DEVICES[2] : DEVICES[3]);
  return Math.round((width * d.height) / d.width);
}

