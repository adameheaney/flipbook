import path from 'node:path';
import { nounOf } from '../kinds.js';
import { isPlainName } from '../paths.js';
import { getRoot, HttpError } from './root.js';
import { forget, heldShut, jsonEntry, linkOutside, linkSaid, listDir, readText } from './files.js';
import { FLOW_DIR, FLOW_ID, KIND_DIR, NAME_RE, RUN_RE, VARIANT_ID_RE } from './names.js';

export const isObject = (x) => Boolean(x) && typeof x === 'object' && !Array.isArray(x);

const TOKEN = /\s*(?:"(?:[^"\\\n]|\\.)*"|-?\d[\d.eE+-]*|true\b|false\b|null\b|([{}[\],:]))/y;

function mistakeAt(text) {
  let before = '';
  let at = 0;
  while (text.slice(at).trim()) {
    TOKEN.lastIndex = at;
    const found = TOKEN.exec(text);
    const mark = found?.[1] ?? '';
    if (!found || (mark && '}],:'.includes(mark) && before && ',:'.includes(before))) return at + text.slice(at).search(/\S/);
    before = mark;
    at = TOKEN.lastIndex;
  }
  return -1;
}

const lineAt = (text, at) => text.slice(0, at).split('\n').length;

function whyNot(text) {
  try {
    JSON.parse(text);
    return 'it is JSON, but not in the shape Flipbook writes';
  } catch (e) {
    const said = String(e.message);
    if (!text.trim()) return 'it is empty';
    if (/line \d+/.test(said)) return said;
    const at = Number(/position (\d+)/.exec(said)?.[1] ?? mistakeAt(text));
    return at >= 0 ? `${said} (line ${lineAt(text, at)})` : said;
  }
}

export const isRound = (x) => isObject(x) && (x.kind === 'system' || (Array.isArray(x.variants) && x.variants.every(isObject)));

function readsNow(text, sound) {
  try {
    return sound(JSON.parse(text));
  } catch {
    return false;
  }
}

const foundSound = new WeakMap();
function isSound(entry, sound) {
  if (foundSound.get(entry) === sound) return true;
  if (!sound(entry.value)) return false;
  foundSound.set(entry, sound);
  return true;
}

export function problemIn(rel, sound = isObject) {
  const file = path.join(getRoot(), ...rel.split('/'));
  const link = linkOutside(file);
  if (link) return { file: rel, error: linkSaid(link), link: true };
  const entry = jsonEntry(file);
  if (!entry || (entry.ok && isSound(entry, sound))) return null;
  const text = readText(file);
  if (text === null) return heldShut(file) ? { file: rel, error: 'it cannot be opened. Another program may hold it, or the folder may not allow it' } : null;
  if (!readsNow(text, sound)) return { file: rel, error: whyNot(text) };
  forget(file);
  return null;
}

export const unreadableText = ({ file, error }) => `${file} cannot be read: ${error}. Flipbook changes nothing in it until it can. Fix that by hand first.`;

export function refuseUnreadable(rel, sound) {
  const problem = problemIn(rel, sound);
  if (problem) throw new HttpError(409, unreadableText(problem));
}

export const flowIds = () => listDir(path.join(getRoot(), FLOW_DIR)).filter((f) => f.endsWith('.json') && FLOW_ID.test(f.slice(0, -5))).map((f) => f.slice(0, -5));

export const specRel = (kind, name) => `${KIND_DIR[kind]}/${name}/spec.json`;
export const runRel = (id) => `runs/${id}/run.json`;

export const versionsRel = (kind, name) => `versions/${KIND_DIR[kind] ? `${KIND_DIR[kind]}/${name}` : kind}/index.json`;
export const trashedRel = (kind, folder) => `versions/.trash/${KIND_DIR[kind]}/${folder}/index.json`;
const SET_ASIDE = /Deleted\d{17,}$/;
export const deletedName = (folder) => folder.replace(SET_ASIDE, '');
export const UNDO_REL = 'runs/.history/index.json';
export const VERSION_ID = /^v[1-9][0-9]{0,5}$/;
const HASH = /^[0-9a-f]{64}$/;
const isVersion = (v) => VERSION_ID.test(v?.id || '') && (!v.files || (isObject(v.files) && Object.entries(v.files).every(([f, hash]) => isPlainName(f) && HASH.test(hash))));
export const isVersions = (x) => Array.isArray(x?.versions) && x.versions.every(isVersion);
export const isUndo = (x) => Array.isArray(x?.entries) && x.entries.every((e) => /^[a-z0-9]+$/.test(e?.id || '')) && Number.isInteger(x.at) && x.at >= -1 && x.at < x.entries.length;

export const unreadableSpec = (kind, name) => problemIn(specRel(kind, name));

export function unreadableFiles() {
  const out = [];
  const look = (rel, what, sound, mayBeEmpty) => {
    const problem = problemIn(rel, sound);
    if (problem && !(mayBeEmpty && !readText(path.join(getRoot(), rel))?.trim())) out.push({ ...problem, what });
  };
  const lookAtFolder = (rel, what) => {
    const link = linkOutside(path.join(getRoot(), ...rel.split('/')));
    if (link) out.push({ file: rel, error: linkSaid(link), link: true, what });
  };
  look('tokens.json', 'the tokens', isObject, true);
  look('standards.json', 'the rules', Array.isArray, true);
  look('board.json', 'the mood board', (x) => Array.isArray(x?.pins), true);
  lookAtFolder(FLOW_DIR, 'the flows folder');
  for (const id of flowIds()) look(`${FLOW_DIR}/${id}.json`, `the flow ${id}`);
  for (const kind of Object.keys(KIND_DIR)) {
    lookAtFolder(KIND_DIR[kind], `the ${KIND_DIR[kind]} folder`);
    for (const name of listDir(path.join(getRoot(), KIND_DIR[kind]))) if (NAME_RE.test(name)) look(specRel(kind, name), `the ${nounOf(kind)} ${name}`);
    for (const name of listDir(path.join(getRoot(), 'versions', KIND_DIR[kind]))) if (NAME_RE.test(name)) look(versionsRel(kind, name), `the list of versions of the ${nounOf(kind)} ${name}`, isVersions);
    for (const name of listDir(path.join(getRoot(), 'versions', '.trash', KIND_DIR[kind]))) if (NAME_RE.test(name)) look(trashedRel(kind, name), `the list of versions of the deleted ${nounOf(kind)} ${deletedName(name)}`, isVersions);
  }
  for (const kind of ['tokens', 'rules', 'product', 'design-brief']) look(versionsRel(kind), `the list of versions of the ${kind.replace('-', ' ')}`, isVersions);
  look(UNDO_REL, 'the Undo history', isUndo);
  lookAtFolder('runs', 'the runs folder');
  for (const id of listDir(path.join(getRoot(), 'runs'))) {
    if (!RUN_RE.test(id)) continue;
    look(runRel(id), 'a round', isRound);
    const run = jsonEntry(path.join(getRoot(), 'runs', id, 'run.json'))?.value;
    if (isRound(run)) for (const v of run.variants ?? []) if (VARIANT_ID_RE.test(v.id)) lookAtFolder(`runs/${id}/${v.id}`, 'an option of a round');
  }
  return out;
}
