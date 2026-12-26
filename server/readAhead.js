import path from 'node:path';
import * as S from './store.js';
import { ITEM_KINDS, dirOf } from './kinds.js';
import { indexFile } from './versions/files.js';
import { TEXT } from './history/history.js';

const SLICE_MS = 8;
const AT_ONCE = 3;
const pause = () => new Promise((done) => setImmediate(done));

function itemFolders(root) {
  return ITEM_KINDS.flatMap((kind) => S.listDir(path.join(root, dirOf(kind))).filter((name) => S.NAME_RE.test(name)).map((name) => ({ kind, name, dir: path.join(root, dirOf(kind), name) })));
}

export function readFirst() {
  const root = S.getRoot();
  const files = itemFolders(root).flatMap(({ name, dir }) => [path.join(dir, 'spec.json'), path.join(dir, `${name}.tsx`)]);
  return S.readTogether(files, { stopped: () => S.getRoot() !== root });
}

export async function readAhead(stopped = () => false, sliceMs = SLICE_MS) {
  const root = S.getRoot();
  const over = () => stopped() || S.getRoot() !== root;
  const files = [];
  let since = performance.now();
  for (const { kind, name, dir } of itemFolders(root)) {
    if (performance.now() - since > sliceMs) {
      await pause();
      if (over()) return false;
      since = performance.now();
    }
    for (const f of S.listDir(dir)) if (TEXT.test(f)) files.push(path.join(dir, f));
    files.push(indexFile(kind, name));
  }
  return S.readTogether(files, { atOnce: AT_ONCE, stopped: over });
}

export function readingSoon({ read = readAhead, waitMs = 1000, byMs = 15_000 } = {}) {
  let round = 0;
  let timer = null;
  let settle = () => {};
  let last = Promise.resolve();
  return {
    again() {
      const mine = ++round;
      const before = settle;
      clearTimeout(timer);
      last = new Promise((done) => {
        settle = done;
        timer = setTimeout(() => void read(() => mine !== round).catch(() => {}).finally(done), waitMs);
        timer.unref();
        setTimeout(done, byMs).unref();
      });
      before();
    },
    async done() {
      for (let seen = null; seen !== last; ) await (seen = last);
    },
    close() {
      clearTimeout(timer);
      round += 1;
    },
  };
}
