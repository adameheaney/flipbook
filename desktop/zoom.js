export const ACTUAL = -0.51;
export const ACTUAL_FACTOR = 1.2 ** ACTUAL;
const STEP = 0.5;
const LEAST = ACTUAL - 5 * STEP;
const MOST = ACTUAL + 11 * STEP;
const WAYS = { '+': 1, '=': 1, '-': -1, _: -1, 0: 0 };

export function zoomBy(level, steps) {
  const near = ACTUAL + Math.round((level - ACTUAL) / STEP) * STEP;
  return steps ? Math.min(MOST, Math.max(LEAST, near + steps * STEP)) : ACTUAL;
}

export function zoomAfter(level, { type, key, control, meta, alt }, mac = false) {
  if (type !== 'keyDown' || alt || !(mac ? meta : control) || !Object.hasOwn(WAYS, key)) return null;
  return zoomBy(level, WAYS[key]);
}
