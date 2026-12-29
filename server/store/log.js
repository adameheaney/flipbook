import fs from 'node:fs';
import path from 'node:path';
import { AsyncLocalStorage } from 'node:async_hooks';
import { getRoot } from './root.js';

const collecting = new AsyncLocalStorage();
export const decisionsFile = () => path.join(getRoot(), 'decisions.jsonl');

function endsMidLine(file) {
  let fd;
  try {
    fd = fs.openSync(file, 'r');
    const { size } = fs.fstatSync(fd);
    const last = Buffer.alloc(1);
    return size > 0 && fs.readSync(fd, last, 0, 1, size - 1) === 1 && last[0] !== 10;
  } catch {
    return false;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

export function logDecision(entry) {
  fs.mkdirSync(getRoot(), { recursive: true });
  const line = (endsMidLine(decisionsFile()) ? '\n' : '') + JSON.stringify({ at: new Date().toISOString(), ...entry }) + '\n';
  fs.appendFileSync(decisionsFile(), line);
  collecting.getStore()?.push(line);
}

export function collectingDecisions(lines, action) {
  const outer = collecting.getStore();
  return collecting.run({ push: (line) => void (lines.push(line), outer?.push(line)) }, action);
}

export function takeBackDecisions(lines) {
  if (!lines.length) return;
  const file = decisionsFile();
  const next = `${file}.tmp`;
  try {
    let text = fs.readFileSync(file, 'latin1');
    const whole = text;
    for (const line of [...lines].reverse()) {
      const bytes = Buffer.from(line).toString('latin1');
      const at = text.lastIndexOf(bytes);
      if (at >= 0) text = text.slice(0, at) + text.slice(at + bytes.length);
    }
    if (whole.startsWith(text)) return fs.truncateSync(file, text.length);
    fs.writeFileSync(next, text, 'latin1');
    try {
      fs.renameSync(next, file);
    } catch {
      fs.writeFileSync(file, text, 'latin1');
    }
  } catch {
    return;
  } finally {
    fs.rmSync(next, { force: true });
  }
}

const MAX_DECISIONS = 200;
let decisionsMemo = null;

const ENTRY_STARTS = /(?=\{"at":")/;
function entriesIn(line) {
  try {
    return [JSON.parse(line)];
  } catch {
  }
  return line.split(ENTRY_STARTS).flatMap((piece) => {
    try {
      return [JSON.parse(piece)];
    } catch {
      return [];
    }
  });
}

function decisionsNow() {
  const file = decisionsFile();
  let stamp;
  try {
    const st = fs.statSync(file);
    stamp = `${st.size}:${st.mtimeMs}`;
  } catch {
    return { left: [], list: [] };
  }
  if (decisionsMemo?.file !== file || decisionsMemo.stamp !== stamp) decisionsMemo = { file, stamp, left: fs.readFileSync(file, 'utf8').split('\n'), list: [] };
  return decisionsMemo;
}

function* newestFirst() {
  const { left, list } = decisionsNow();
  for (let i = 0; ; i += 1) {
    while (i >= list.length && left.length) {
      const line = left.pop().trim();
      if (line) list.push(...entriesIn(line).reverse().filter((e) => e && typeof e === 'object' && typeof e.action === 'string' && typeof e.at === 'string'));
    }
    if (i >= list.length) return;
    yield list[i];
  }
}

export function findDecisions(pred, limit = Infinity) {
  const out = [];
  if (limit < 1) return out;
  for (const d of newestFirst()) if (pred(d) && out.push(d) >= limit) break;
  return out;
}

export function recentDecisions(limit = 80) {
  return findDecisions(() => true, Math.max(1, Math.min(MAX_DECISIONS, Number(limit) || 80)));
}

export const hasApproved = () => findDecisions((d) => d.action === 'approved' && d.kind !== 'tokens', 1).length > 0;
