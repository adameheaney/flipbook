export function parts(from: number, to: number, end: number, count: number) {
  const each = end / count;
  const before = Math.max(0, Math.round(from / each));
  const after = Math.max(0, Math.round((end - to) / each));
  const start = before ? from : 0;
  const stop = after ? to : end;
  return { from: start, to: stop, many: [before, Math.max(1, Math.round((stop - start) / each)), after] };
}
