export function shareStructure<T>(prev: unknown, next: T): T {
  if (Object.is(prev, next)) return next;
  if (typeof prev !== 'object' || typeof next !== 'object' || prev === null || next === null) return next;
  const prevIsArray = Array.isArray(prev);
  if (prevIsArray !== Array.isArray(next)) return next;

  if (prevIsArray) {
    const before = prev as unknown[];
    const after = next as unknown[];
    let same = before.length === after.length;
    const out = after.map((item, i) => {
      const shared = shareStructure(before[i], item);
      if (shared !== before[i]) same = false;
      return shared;
    });
    return (same ? prev : out) as T;
  }

  const before = prev as Record<string, unknown>;
  const after = next as Record<string, unknown>;
  const keys = Object.keys(after);
  let same = keys.length === Object.keys(before).length;
  const out: Record<string, unknown> = {};
  for (const key of keys) {
    const shared = shareStructure(before[key], after[key]);
    if (shared !== before[key] || !(key in before)) same = false;
    out[key] = shared;
  }
  return (same ? prev : out) as T;
}
