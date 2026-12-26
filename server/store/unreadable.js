import path from 'node:path';
import { nounOf } from '../kinds.js';
import { getRoot, HttpError } from './root.js';
import { jsonEntry, listDir, readText } from './files.js';
import { KIND_DIR, NAME_RE, RUN_RE } from './names.js';

export const isObject = (x) => Boolean(x) && typeof x === 'object' && !Array.isArray(x);

function whyNot(text) {
  if (text === null) return 'Flipbook could not open it';
  try {
    JSON.parse(text);
    return 'it is not one JSON object';
  } catch (e) {
    const said = String(e.message);
    const at = /position (\d+)/.exec(said)?.[1];
    return !text.trim() ? 'it is empty' : at && !/line \d+/.test(said) ? `${said} (line ${text.slice(0, Number(at)).split('\n').length})` : said;
  }
}

function problemIn(rel, sound = isObject) {
  const file = path.join(getRoot(), ...rel.split('/'));
  const entry = jsonEntry(file);
  return !entry || (entry.ok && sound(entry.value)) ? null : { file: rel, error: whyNot(readText(file)) };
}

export const unreadableText = ({ file, error }) => `${file} cannot be read: ${error}. Flipbook changes nothing in it until it can. Fix the mistake in the file by hand.`;

export function refuseUnreadable(rel) {
  const problem = problemIn(rel);
  if (problem) throw new HttpError(409, unreadableText(problem));
}

export const specRel = (kind, name) => `${KIND_DIR[kind]}/${name}/spec.json`;
export const runRel = (id) => `runs/${id}/run.json`;

export function unreadableFiles() {
  const out = [];
  const look = (rel, what, sound) => {
    const problem = problemIn(rel, sound);
    if (problem) out.push({ ...problem, what });
  };
  look('tokens.json', 'the tokens');
  look('standards.json', 'the rules', Array.isArray);
  look('board.json', 'the mood board');
  for (const kind of Object.keys(KIND_DIR)) {
    for (const name of listDir(path.join(getRoot(), KIND_DIR[kind]))) if (NAME_RE.test(name)) look(specRel(kind, name), `the ${nounOf(kind)} ${name}`);
  }
  for (const id of listDir(path.join(getRoot(), 'runs'))) if (RUN_RE.test(id)) look(runRel(id), 'a round');
  return out;
}
