export function bezier(value: string): number[] | null {
  const m = /^cubic-bezier\(([^)]+)\)$/.exec(value.trim());
  const n = m ? m[1].split(',').map(Number) : [];
  return n.length === 4 && n.every(Number.isFinite) ? n : null;
}

