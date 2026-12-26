import path from 'node:path';
import { configDir } from '../brand.js';
import { getRoot } from './root.js';
import { hash, readJsonShared, writeJson } from './files.js';

const KEPT_LOOKS = 8;

const fileOf = (name) => path.join(configDir(), 'cache', 'looks', hash(getRoot().toLowerCase()), `${name}.json`);
const stored = (name) => readJsonShared(fileOf(name), null);
const around = (against) => hash(JSON.stringify(Object.entries(against).sort(([a], [b]) => (a < b ? -1 : 1))));

export const lookOf = (name, id) => stored(name)?.looks?.[id];

export function saveLook(name, id, look, against) {
  const { [id]: _was, ...others } = stored(name)?.looks ?? {};
  const looks = Object.fromEntries([...Object.entries(others).slice(1 - KEPT_LOOKS), [id, look]]);
  writeJson(fileOf(name), { looks, seen: { id, around: around(against) } }, { compact: true });
}

export function sawIt(name, id, against, { anyInputs = false } = {}) {
  const seen = stored(name)?.seen;
  return Boolean(seen) && seen.id === id && (anyInputs || seen.around === around(against));
}
