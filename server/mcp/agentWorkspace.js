import fs from 'node:fs';
import path from 'node:path';
import * as S from '../store.js';
import { openWorkspace, workspaceInfo } from '../workspace.js';

const IN_USE_MS = 5 * 60 * 1000;
const MOST_SESSIONS = 200;
const FREE = new Set(['flipbook_overview', 'flipbook_guide', 'flipbook_open_workspace']);
const sessions = new Map();

const placeOf = () => S.repoRoot() ?? S.getRoot();
const key = (p) => (process.platform === 'win32' ? p.toLowerCase() : p);

export function forgetSessions() {
  sessions.clear();
}

function note(session, now) {
  if (!session) return;
  sessions.delete(session);
  sessions.set(session, { root: S.getRoot(), place: placeOf(), at: now });
  if (sessions.size > MOST_SESSIONS) sessions.delete(sessions.keys().next().value);
}

export function movedUnder(session, tool, now = Date.now()) {
  const had = session ? sessions.get(session) : null;
  if (had && had.root !== S.getRoot() && !FREE.has(tool)) {
    return `The workspace open in Flipbook changed since your last call, from ${had.place} to ${placeOf()}: the person or another agent switched it. Nothing was done. If you work in ${had.place}, call flipbook_open_workspace with it; to go on in ${placeOf()}, call flipbook_overview first.`;
  }
  if (!had || had.root === S.getRoot() || tool === 'flipbook_overview') note(session, now);
  return null;
}

const has = (dir, name) => fs.existsSync(path.join(dir, name));
const hasFlipbook = S.hasDataRoot;

function setUpAbove(folder) {
  let at = folder;
  while (!has(at, '.git')) {
    const up = path.dirname(at);
    if (up === at) return null;
    at = up;
    if (hasFlipbook(at)) return at;
  }
  return null;
}

export function openFor(session, { folder, evenIfInUse = false } = {}, now = Date.now()) {
  const asked = String(folder ?? '').trim();
  if (!asked) throw new S.HttpError(400, 'Give folder: the full path of the app you work in.');
  const dir = path.isAbsolute(asked) ? path.resolve(asked) : null;
  if (dir && S.repoRoot() && key(dir) === key(S.repoRoot())) {
    note(session, now);
    return { workspace: S.getRoot(), switched: false };
  }
  if (dir && S.isDirectory(dir) && !hasFlipbook(dir)) {
    const above = setUpAbove(dir);
    if (above) throw new S.HttpError(400, `Flipbook is already set up for ${above}, which holds this folder. Open that one.`);
    if (!has(dir, 'package.json') && !has(dir, '.git')) throw new S.HttpError(400, `${dir} has no package.json and is not a Git repository, so it does not look like an app. Give the app's own folder.`);
  }
  const other = [...sessions].find(([id, s]) => id !== session && s.root === S.getRoot() && now - s.at < IN_USE_MS);
  if (other && !evenIfInUse) throw new S.HttpError(409, `Another agent used ${placeOf()} in Flipbook less than 5 minutes ago, and switching stops its work there. Ask the person, and pass evenIfInUse only when they agree.`);
  const fresh = Boolean(dir) && !hasFlipbook(dir);
  const from = placeOf();
  openWorkspace(asked);
  note(session, now);
  return { workspace: workspaceInfo().current.root, switched: true, from, ...(fresh ? { new: 'Nothing is set up here yet.' } : {}) };
}
