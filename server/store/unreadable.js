import path from 'node:path';
import { nounOf } from '../kinds.js';
import { getRoot, HttpError } from './root.js';
import { heldShut, jsonEntry, listDir, readText } from './files.js';
import { KIND_DIR, NAME_RE, RUN_RE } from './names.js';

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

function problemIn(rel, sound = isObject) {
  const file = path.join(getRoot(), ...rel.split('/'));
  const entry = jsonEntry(file);
  if (!entry || (entry.ok && sound(entry.value))) return null;
  const text = readText(file);
  if (text === null) return heldShut(file) ? { file: rel, error: 'it cannot be opened. Another program may hold it, or the folder may not allow it' } : null;
  return readsNow(text, sound) ? null : { file: rel, error: whyNot(text) };
}

export const unreadableText = ({ file, error }) => `${file} cannot be read: ${error}. Flipbook changes nothing in it until it can. Fix that by hand first.`;

export function refuseUnreadable(rel, sound) {
  const problem = problemIn(rel, sound);
  if (problem) throw new HttpError(409, unreadableText(problem));
}

export const specRel = (kind, name) => `${KIND_DIR[kind]}/${name}/spec.json`;
export const runRel = (id) => `runs/${id}/run.json`;

export const unreadableSpec = (kind, name) => problemIn(specRel(kind, name));

export function unreadableFiles() {
  const out = [];
  const look = (rel, what, sound, mayBeEmpty) => {
    const problem = problemIn(rel, sound);
    if (problem && !(mayBeEmpty && !readText(path.join(getRoot(), rel))?.trim())) out.push({ ...problem, what });
  };
  look('tokens.json', 'the tokens', isObject, true);
  look('standards.json', 'the rules', Array.isArray, true);
  look('board.json', 'the mood board', (x) => Array.isArray(x?.pins), true);
  for (const kind of Object.keys(KIND_DIR)) {
    for (const name of listDir(path.join(getRoot(), KIND_DIR[kind]))) if (NAME_RE.test(name)) look(specRel(kind, name), `the ${nounOf(kind)} ${name}`);
  }
  for (const id of listDir(path.join(getRoot(), 'runs'))) if (RUN_RE.test(id)) look(runRel(id), 'a round', isRound);
  return out;
}
