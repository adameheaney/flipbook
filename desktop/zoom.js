export const ACTUAL = -0.51;
export const ACTUAL_FACTOR = 1.2 ** ACTUAL;
const STEP = 0.5;
const LEAST = -3;
const MOST = 5;
const WAYS = { '+': STEP, '=': STEP, '-': -STEP, _: -STEP, 0: 0 };

export function zoomAfter(level, { type, key, control, meta, alt }, mac = false) {
  if (type !== 'keyDown' || alt || !(mac ? meta : control) || !Object.hasOwn(WAYS, key)) return null;
  return key === '0' ? ACTUAL : Math.min(MOST, Math.max(LEAST, level + WAYS[key]));
}
