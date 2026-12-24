import path from 'node:path';
import * as S from './store.js';
import { ITEM_KINDS, dirOf } from './kinds.js';
import { indexFile } from './versions/files.js';
import { TEXT } from './history/history.js';

const SLICE_MS = 8;
const pause = () => new Promise((done) => setImmediate(done));

export async function readAhead(stopped = () => false, sliceMs = SLICE_MS) {
  const root = S.getRoot();
  let since = performance.now();
  for (const kind of ITEM_KINDS) {
    for (const name of S.listDir(path.join(root, dirOf(kind)))) {
      if (performance.now() - since > sliceMs) {
        await pause();
        if (stopped() || S.getRoot() !== root) return false;
        since = performance.now();
      }
      if (!S.NAME_RE.test(name)) continue;
      const dir = path.join(root, dirOf(kind), name);
      for (const f of S.listDir(dir)) {
        if (!TEXT.test(f)) continue;
        S.readText(path.join(dir, f));
        if (f.endsWith('.json')) S.readJsonShared(path.join(dir, f), null);
      }
      S.readJsonShared(indexFile(kind, name), null);
    }
  }
  return true;
}
