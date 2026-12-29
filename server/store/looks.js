import path from 'node:path';
import { configDir } from '../brand.js';
import { getRoot } from './root.js';
import { hash, readJsonShared, writeJson } from './files.js';

const KEPT_LOOKS = 8;
const DRAWN = 'at rest';

const fileOf = (name) => path.join(configDir(), 'cache', 'looks', hash(getRoot().toLowerCase()), `${name}.json`);
const stored = (name) => {
  const kept = readJsonShared(fileOf(name), null);
  return kept?.drawn === DRAWN ? kept : null;
};
const around = (against) => hash(JSON.stringify(Object.entries(against).sort(([a], [b]) => (a < b ? -1 : 1))));

export const lookOf = (name, id) => stored(name)?.looks?.[id];

export function saveLook(name, id, look, against, fine) {
  const { [id]: was, ...others } = stored(name)?.looks ?? {};
  const older = Object.entries(others);
  const looks = Object.fromEntries([...older.filter(([k], i) => k === fine || i > older.length - KEPT_LOOKS), [id, look || was || '']]);
  writeJson(fileOf(name), { drawn: DRAWN, looks, seen: { id, around: around(against) } }, { compact: true });
}

export function sawIt(name, id, against, { anyInputs = false } = {}) {
  const seen = stored(name)?.seen;
  return Boolean(seen) && seen.id === id && (anyInputs || seen.around === around(against));
}
