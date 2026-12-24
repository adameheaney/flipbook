export const READ_LIMIT = 40000;
export const ANSWER_LIMIT = 30000;

export const sizeOf = (content) => JSON.stringify(content).length;

export const joinParts = (parts, sep = '\n\n') => parts.map((p, i) => (i ? (p.sep ?? sep) : '') + p.text).join('');

export function fitParts(parts, measure, limit = ANSWER_LIMIT) {
  const out = parts.map((p) => ({ ...p, cut: false }));
  const textOf = () => out.map((p) => (p.cut ? p.short : p.text)).filter(Boolean);
  const order = out
    .map((p, i) => ({ p, i }))
    .filter(({ p }) => typeof p.short === 'string' && p.short.length < p.text.length)
    .sort((a, b) => a.p.order - b.p.order || b.p.text.length - a.p.text.length);
  const cut = [];
  for (const { p } of order) {
    if (measure(textOf()) <= limit) break;
    p.cut = true;
    cut.push(p);
  }
  for (const p of cut.reverse()) {
    p.cut = false;
    if (measure(textOf()) > limit) p.cut = true;
  }
  const kept = out.map((p) => ({ text: p.cut ? p.short : p.text, sep: p.sep, label: p.label })).filter((p) => p.text);
  return { parts: kept.map((p) => p.text), kept, cut: out.filter((p) => p.cut).map((p) => p.label).filter(Boolean) };
}

export function lineRange(text, args, limit = READ_LIMIT) {
  const lines = text.replace(/\n$/, '').split('\n');
  const from = Math.max(1, Math.floor(Number(args.offset) || 1));
  const want = Math.max(1, Math.floor(Number(args.limit) || lines.length));
  if (from > lines.length) return { lines: lines.length, error: `It has ${lines.length} lines, so there is no line ${from}.` };
  const budget = limit - 1500;
  const cost = (line) => JSON.stringify(line).length;
  const column = Math.max(1, Math.floor(Number(args.column) || 1));
  const head = lines[from - 1].slice(column - 1);
  if (cost(head) > budget) {
    let lo = 1;
    let hi = head.length;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (cost(head.slice(0, mid)) <= budget) lo = mid;
      else hi = mid - 1;
    }
    const end = column + lo - 1;
    return { lines: lines.length, from, to: from, column, text: head.slice(0, lo), cut: `Line ${from} is ${lines[from - 1].length} characters long; this is characters ${column} to ${end} of it.`, next: from, nextColumn: end + 1 };
  }
  const out = [head];
  let size = cost(head);
  for (let i = from; i < lines.length && out.length < want; i++) {
    if (size + cost(lines[i]) > budget) break;
    out.push(lines[i]);
    size += cost(lines[i]);
  }
  const to = from + out.length - 1;
  return { lines: lines.length, from, to, ...(column > 1 ? { column } : {}), text: out.join('\n'), ...(to < lines.length ? { next: to + 1 } : {}) };
}

export const readOn = (part, lead = '') => (part.nextColumn ? `Read on with ${lead}offset ${part.next} and column ${part.nextColumn}.` : `Read on with ${lead}offset ${part.next}.`);

const json = (value) => JSON.stringify(value, null, 1);

export function fitFiles(result, how, { tool = 'flipbook_read' } = {}) {
  if (json(result).length <= READ_LIMIT) return result;
  const out = { ...result, files: { ...result.files } };
  const left = [];
  const sizes = Object.entries(result.files).sort((a, b) => b[1].length - a[1].length);
  if (result.spec) sizes.push(['spec.json', JSON.stringify(result.spec, null, 2)]);
  for (const [file, text] of sizes) {
    if (json(out).length <= READ_LIMIT - 300 * (left.length + 1) - 400) break;
    if (file === 'spec.json' && result.spec) delete out.spec;
    else delete out.files[file];
    left.push({ file, characters: text.length, lines: text.split('\n').length });
  }
  return { ...out, notShown: { why: `The answer would be over ${READ_LIMIT} characters, so these files are left out of it. Read each with ${tool} (${how}, file), in parts with offset and limit (lines) when it is long.`, files: left } };
}

export function fitList(lines, { limit = ANSWER_LIMIT, rest }) {
  const kept = [];
  let size = 0;
  for (const line of lines) {
    const cost = JSON.stringify(line).length + 2;
    if (kept.length && size + cost > limit) break;
    kept.push(line);
    size += cost;
  }
  const left = lines.slice(kept.length);
  return left.length ? [...kept, rest(left)] : kept;
}
