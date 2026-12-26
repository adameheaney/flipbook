import fs from 'node:fs';
import path from 'node:path';
import { AsyncLocalStorage } from 'node:async_hooks';
import { getRoot } from './root.js';

const collecting = new AsyncLocalStorage();
export const decisionsFile = () => path.join(getRoot(), 'decisions.jsonl');

export function logDecision(entry) {
  fs.mkdirSync(getRoot(), { recursive: true });
  const line = JSON.stringify({ at: new Date().toISOString(), ...entry }) + '\n';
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

function allDecisions() {
  const file = decisionsFile();
  let stamp;
  try {
    const st = fs.statSync(file);
    stamp = `${st.size}:${st.mtimeMs}`;
  } catch {
    return [];
  }
  if (decisionsMemo?.file === file && decisionsMemo.stamp === stamp) return decisionsMemo.list;
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  const list = [];
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const line = lines[i].trim();
    if (!line) continue;
    try {
      const entry = JSON.parse(line);
      if (entry && typeof entry === 'object' && typeof entry.action === 'string' && typeof entry.at === 'string') list.push(entry);
    } catch {
    }
  }
  decisionsMemo = { file, stamp, list };
  return list;
}

export function findDecisions(pred, limit = Infinity) {
  const out = [];
  for (const d of allDecisions()) {
    if (out.length >= limit) break;
    if (pred(d)) out.push(d);
  }
  return out;
}

export function recentDecisions(limit = 80) {
  const want = Math.max(1, Math.min(MAX_DECISIONS, Number(limit) || 80));
  return allDecisions().slice(0, want);
}

export const hasApproved = () => findDecisions((d) => d.action === 'approved' && d.kind !== 'tokens', 1).length > 0;
