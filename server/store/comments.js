import fs from 'node:fs';
import path from 'node:path';
import { getRoot, HttpError } from './root.js';
import { checkRunId } from './names.js';
import { hash, listDir, readJson, refuseOutside, writeJson, writeText } from './files.js';

const folder = () => path.join(getRoot(), 'runs', '.comments');
const fileOf = (runId) => path.join(folder(), `${checkRunId(runId)}.json`);
const FILE = /^([a-z0-9-]+)\.json$/;
const GOING = new Set(['waiting', 'working']);

export const isGoing = (comment) => GOING.has(comment?.state);

export function readComments(runId) {
  const list = readJson(fileOf(runId), null)?.comments;
  return Array.isArray(list) ? list.filter((c) => c && typeof c === 'object' && Array.isArray(c.messages)) : [];
}

function dropOrphans() {
  for (const name of listDir(folder())) {
    const id = FILE.exec(name)?.[1];
    if (id && !fs.existsSync(path.join(getRoot(), 'runs', id, 'run.json'))) fs.rmSync(path.join(folder(), name), { force: true });
  }
}

export function saveComments(runId, comments) {
  const file = fileOf(runId);
  refuseOutside(file);
  if (comments.length) writeJson(file, { comments }, { compact: true });
  else fs.rmSync(file, { force: true });
  dropOrphans();
}

const HIDDEN = /^\./;
const filesIn = (dir) => fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isFile() && !HIDDEN.test(e.name)).map((e) => e.name).sort();

export function readFolderWhole(dir) {
  refuseOutside(dir);
  return Object.fromEntries(filesIn(dir).map((name) => [name, fs.readFileSync(path.join(dir, name), 'utf8')]));
}

export function writeFolderWhole(dir, files) {
  if (!fs.existsSync(dir)) return;
  refuseOutside(dir);
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) if (!Object.hasOwn(files, e.name)) fs.rmSync(path.join(dir, e.name), { recursive: true, force: true });
  for (const [name, text] of Object.entries(files)) writeText(path.join(dir, name), text);
}

export const printOf = (files) => hash(JSON.stringify(Object.entries(files).sort(([a], [b]) => (a < b ? -1 : 1))));

const changing = new Set();
const letterOf = (variant) => String(variant).toLowerCase();

export function markChanging(runId, variant) {
  const mark = { root: getRoot(), runId, variant: letterOf(variant) };
  changing.add(mark);
  return () => changing.delete(mark);
}

const changingIn = (runId, variant = '') => [...changing].find((c) => c.root === getRoot() && c.runId === runId && (!variant || c.variant === letterOf(variant)));
export const isChanging = (runId, variant) => Boolean(changingIn(runId, variant));

export function refuseWhileChanging(runId, variant, more = '') {
  const now = changingIn(runId, variant);
  if (now) throw new HttpError(409, `Variant ${now.variant.toUpperCase()} is being changed by an agent Flipbook started. Wait until that is done, or stop it in Flipbook.${more}`);
}
