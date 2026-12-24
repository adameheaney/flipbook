import fs from 'node:fs';
import path from 'node:path';

export const QUIET_MS = 3 * 60 * 1000;
const MOST = 200;
const heard = new Map();
const workers = new Map();
let lastHeard = 0;

const keep = (map, key, value) => {
  map.delete(key);
  map.set(key, value);
  if (map.size > MOST) map.delete(map.keys().next().value);
};

export function noteHeard(session, now = Date.now()) {
  lastHeard = now;
  if (session) keep(heard, session, now);
}

export function noteWork(session, runId, now = Date.now()) {
  noteHeard(session, now);
  if (session && runId) keep(workers, runId, new Set([...(workers.get(runId) ?? []), session]));
}

export function resetQuiet() {
  heard.clear();
  workers.clear();
  lastHeard = 0;
}

function lastWrite(folder) {
  let at = 0;
  let entries;
  try {
    entries = fs.readdirSync(folder, { withFileTypes: true, recursive: true });
  } catch {
    return 0;
  }
  for (const e of entries) {
    if (!e.isFile() || e.name === 'run.json') continue;
    try {
      at = Math.max(at, fs.statSync(path.join(e.parentPath, e.name)).mtimeMs);
    } catch {
    }
  }
  return at;
}

const isDrawing = (run) => !run.approved && !run.dismissed && (run.variants || []).some((v) => v.status === 'generating' && !v.dropped);

export function quietRounds(runs, root, now = Date.now()) {
  const out = [];
  for (const run of runs) {
    if (!isDrawing(run)) continue;
    const by = [...(workers.get(run.id) ?? [])].map((s) => heard.get(s) ?? 0);
    const said = by.length ? Math.max(...by) : lastHeard;
    const wrote = run.variants.flatMap((v) => [v.startedAt, v.writtenAt, v.finishedAt]).filter(Number.isFinite);
    const last = Math.max(said, Date.parse(run.createdAt) || 0, run.requestedAt || 0, ...wrote);
    if (now - last <= QUIET_MS) continue;
    if (now - lastWrite(path.join(root, 'runs', run.id)) > QUIET_MS) out.push(run.id);
  }
  return out;
}
