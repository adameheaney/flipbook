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

export const collectingDecisions = (lines, action) => collecting.run(lines, action);

export function takeBackDecisions(lines) {
  if (!lines.length) return;
  try {
    const file = decisionsFile();
    const text = fs.readFileSync(file, 'utf8');
    const taken = lines.join('');
    if (text.endsWith(taken)) fs.truncateSync(file, fs.statSync(file).size - Buffer.byteLength(taken));
  } catch {
    return;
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
