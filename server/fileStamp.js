import fs from 'node:fs';
import path from 'node:path';

export const NONE = '-';
export const CHANGED = 'changed while it was read';

export const inFolder = (dir) => path.join(dir, '*');
export const underFolder = (dir) => path.join(dir, '**');

function namesUnder(dir, out = []) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
    const at = path.join(dir, e.name);
    if (e.isDirectory()) namesUnder(at, out);
    else out.push(at);
  }
  return out;
}

export function stampOf(file) {
  const last = path.basename(file);
  if (last === '**') return `tree:${namesUnder(path.dirname(file)).sort().join('|')}`;
  try {
    if (last === '*') return `in:${fs.readdirSync(path.dirname(file)).filter((n) => /\.(?:[cm]?[jt]sx?|json|s?css)$/i.test(n)).sort().join('|')}`;
    const s = fs.statSync(file);
    return `${s.mtimeMs}:${s.size}`;
  } catch {
    return NONE;
  }
}

export function stampRead(file, began) {
  const s = fs.statSync(file, { throwIfNoEntry: false });
  if (!s) return NONE;
  return s.mtimeMs > began ? CHANGED : `${s.mtimeMs}:${s.size}`;
}

const MOST_KEPT = 64 * 1024 * 1024;
const kept = new Map();
let keptSize = 0;
function drop(k) {
  keptSize -= kept.get(k)?.value.length ?? 0;
  kept.delete(k);
}
export function readStamped(file, read = (f) => fs.readFileSync(f, 'utf8'), as = 'text') {
  const k = `${as}\n${file}`;
  const stamp = stampOf(file);
  const had = kept.get(k);
  if (had && stamp !== NONE && had.stamp === stamp) {
    kept.delete(k);
    kept.set(k, had);
    return had;
  }
  drop(k);
  const made = { stamp, value: read(file) };
  if (stamp === NONE || stampOf(file) !== stamp) return made;
  kept.set(k, made);
  keptSize += made.value.length;
  for (const old of kept.keys()) {
    if (keptSize <= MOST_KEPT) break;
    drop(old);
  }
  return made;
}

export function onceEach() {
  const seen = new Map();
  return (key, make) => {
    if (!seen.has(key)) seen.set(key, make());
    return seen.get(key);
  };
}
