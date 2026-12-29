import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import * as S from './store.js';
import * as B from './history/blobs.js';
import * as H from './history/history.js';
import * as V from './versions.js';
import { ITEM_KINDS, dirOf } from './kinds.js';
import { removeInside, staysIn } from './paths.js';
import { clearParts } from './writeWhole.js';
import { cleanable, removeRound, removeVariants } from './rounds/dropped.js';
import { unusedImages } from './board.js';

const list = (dir) => {
  try {
    return fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
};
const statSize = (file) => {
  try {
    return fs.statSync(file).size;
  } catch {
    return 0;
  }
};
const runsDir = () => path.join(S.getRoot(), 'runs');
const runIds = () =>
  list(runsDir())
    .filter((e) => e.isDirectory() && !e.name.startsWith('.') && /^[a-z0-9-]+$/.test(e.name))
    .map((e) => e.name);
const variantDirs = (id) =>
  list(path.join(runsDir(), id))
    .filter((e) => e.isDirectory() && /^[1-6]?[a-z]$/.test(e.name))
    .map((e) => path.join(runsDir(), id, e.name));
const LEFTOVER_FILES = ['context.json', 'context.md', 'repair.md', 'reply.txt.gz', 'reply.txt'];
const LEFTOVER_DIRS = ['images'];

function bytesUnder(sizes) {
  const out = new Map();
  for (const [p, { bytes }] of sizes) for (let dir = path.dirname(p), below = p; dir !== below; below = dir, dir = path.dirname(dir)) out.set(dir, (out.get(dir) ?? 0) + bytes);
  return out;
}

function folderSize(dir, folders) {
  if (folders) return folders.get(dir) ?? 0;
  let n = 0;
  for (const e of list(dir)) n += e.isDirectory() ? folderSize(path.join(dir, e.name)) : statSize(path.join(dir, e.name));
  return n;
}

function leftovers(sizes, folders, skip, skipRounds) {
  const files = [];
  let bytes = 0;
  const roundsWith = sizes && new Set([...sizes.keys()].filter((p) => LEFTOVER_FILES.includes(path.basename(p))).map((p) => path.basename(path.dirname(path.dirname(p)))));
  for (const id of runIds()) {
    if (skipRounds.has(id)) continue;
    for (const name of LEFTOVER_DIRS) {
      const dir = path.join(runsDir(), id, name);
      if (!fs.existsSync(dir) || !staysIn(S.getRoot(), path.dirname(dir))) continue;
      files.push(dir);
      bytes += folderSize(dir, folders);
    }
    for (const dir of roundsWith && !roundsWith.has(id) ? [] : variantDirs(id)) {
      if (skip.has(dir)) continue;
      for (const f of LEFTOVER_FILES) {
        const file = path.join(dir, f);
        if (!(sizes ? sizes.has(file) : fs.existsSync(file))) continue;
        files.push(file);
        bytes += sizes ? sizes.get(file).bytes : statSize(file);
      }
    }
  }
  return { files, bytes };
}

const openRound = (id) => S.listAllRuns().some((r) => r.id === id && !r.approved && !r.dismissed);

function staleViews() {
  const base = path.join(S.getRoot(), 'versions', '.view');
  const out = [];
  const folderBytes = (dir) => {
    let n = 0;
    for (const e of list(dir)) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) n += folderBytes(p);
      else {
        try {
          const st = fs.statSync(p);
          if (st.nlink < 2) n += st.size;
        } catch {
        }
      }
    }
    return n;
  };
  const check = (dir, indexFile) => {
    if (!staysIn(S.getRoot(), dir)) return;
    const index = S.readJsonShared(indexFile, null);
    if (index ? !S.isVersions(index) : fs.existsSync(indexFile)) return;
    for (const e of list(dir)) {
      if (!e.isDirectory()) continue;
      const version = index?.versions?.find((v) => v.id === e.name);
      const stamp = S.readText(path.join(dir, e.name, '.manifest'));
      if (version && stamp === JSON.stringify(version.files || {})) continue;
      out.push({ dir: path.join(dir, e.name), bytes: folderBytes(path.join(dir, e.name)) });
    }
  };
  const vbase = path.join(S.getRoot(), 'versions');
  for (const kind of ITEM_KINDS.map(dirOf)) {
    if (!staysIn(S.getRoot(), path.join(base, kind))) continue;
    for (const e of list(path.join(base, kind))) {
      if (!e.isDirectory()) continue;
      const indexFile = path.join(vbase, kind, e.name, 'index.json');
      if (!fs.existsSync(indexFile)) out.push({ dir: path.join(base, kind, e.name), bytes: folderBytes(path.join(base, kind, e.name)) });
      else check(path.join(base, kind, e.name), indexFile);
    }
  }
  const tried = path.join(base, 'tried');
  if (staysIn(S.getRoot(), tried)) for (const e of list(tried)) if (e.isDirectory() && !openRound(e.name)) out.push({ dir: path.join(tried, e.name), bytes: folderBytes(path.join(tried, e.name)) });
  for (const kind of V.FOUNDATIONS) check(path.join(base, kind), path.join(vbase, kind, 'index.json'));
  return out;
}

async function scan(root) {
  const out = new Map();
  const walk = async (dir) => {
    let entries;
    try {
      entries = await fsp.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    await Promise.all(
      entries.map(async (e) => {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) return dir === root && e.name === 'node_modules' ? undefined : walk(p);
        try {
          const st = await fsp.stat(p, { bigint: true });
          out.set(p, { bytes: Number(st.size), key: st.ino === 0n ? p : `${st.dev}:${st.ino}`, nlink: Number(st.nlink) });
        } catch {
        }
      }),
    );
  };
  await walk(root);
  return out;
}

export async function usage() {
  const root = S.getRoot();
  const sizes = await scan(root);
  const historyBlobs = H.historyRefs();
  const cats = { system: 0, versions: 0, rounds: 0, history: 0, scratch: 0 };
  const files = { system: 0, versions: 0, rounds: 0, history: 0, scratch: 0 };
  const inodes = new Set();
  const add = (cat, bytes) => {
    cats[cat] += bytes;
    files[cat] += 1;
  };
  const rels = [...sizes].map(([p, st]) => ({ r: path.relative(root, p).split(path.sep).join('/'), name: path.basename(p), st }));
  rels.sort((a, b) => Number(a.r.startsWith('versions/.view/')) - Number(b.r.startsWith('versions/.view/')));
  for (const { r, name, st } of rels) {
    if (inodes.has(st.key)) continue;
    inodes.add(st.key);
    const bytes = st.bytes;
    if (r.startsWith('versions/.view/')) add('scratch', bytes);
    else if (r.startsWith('versions/')) add('versions', bytes);
    else if (r.startsWith('runs/.history/')) add('history', bytes);
    else if (r.startsWith('runs/.blobs/')) {
      const hash = /^([0-9a-f]{64})\.gz$/.exec(name)?.[1];
      add(hash && historyBlobs.has(hash) ? 'history' : 'scratch', bytes);
    } else if (r.startsWith('runs/.writing/')) add('scratch', bytes);
    else if (r.startsWith('runs/')) add(LEFTOVER_FILES.includes(name) || r.split('/')[2] === 'images' ? 'scratch' : 'rounds', bytes);
    else add('system', bytes);
  }
  const plan = cleanupPlan(sizes);
  const total = Object.values(cats).reduce((a, b) => a + b, 0);
  return {
    total,
    categories: [
      { id: 'system', label: 'Design system', detail: 'Tokens, rules, components, scenes, the mood board and the activity log', bytes: cats.system, files: files.system },
      { id: 'versions', label: 'Versions', detail: 'Every earlier look, each file kept once', bytes: cats.versions, files: files.versions },
      { id: 'rounds', label: 'Rounds', detail: 'The variants your agent wrote, with the ones you did not pick or dismissed', bytes: cats.rounds, files: files.rounds },
      { id: 'history', label: 'Undo history', detail: 'The last 40 changes you made in Flipbook', bytes: cats.history, files: files.history },
      { id: 'scratch', label: 'Scratch', detail: 'Version previews and options laid out in your scenes, rebuilt when needed, and files older versions of Flipbook left behind', bytes: cats.scratch, files: files.scratch },
    ],
    cleanup: { bytes: plan.bytes, items: plan.items.filter((i) => i.bytes > 0 || i.count > 0) },
  };
}

export function cleanupPlan(sizes = null) {
  const sizeOf = (file) => (sizes ? (sizes.get(file)?.bytes ?? 0) : statSize(file));
  const folders = sizes && bytesUnder(sizes);
  const { rounds, variants } = cleanable({ variants: H.recordedVariants(), runs: H.recordedRuns() });
  const folderOf = (d) => S.variantDir(d.runId, d.variant);
  const roundDir = (id) => path.join(runsDir(), id);
  const optionBytes = (list) => list.reduce((n, d) => n + folderSize(folderOf(d), folders), 0);
  const unpicked = variants.filter((d) => d.left === 'unpicked');
  const dismissed = variants.filter((d) => d.left === 'dismissed');
  const old = leftovers(sizes, folders, new Set(variants.map(folderOf)), new Set(rounds));
  const used = H.historyRefs();
  const blobDir = B.blobDir();
  const onDisk = sizes ? [...sizes].filter(([p]) => path.dirname(p) === blobDir).map(([p, st]) => ({ name: path.basename(p), hash: /^([0-9a-f]{64})\.[a-z]+$/.exec(path.basename(p))?.[1] || null, bytes: st.bytes })) : B.listBlobs();
  const blobs = onDisk.filter((b) => !b.hash || !used.has(b.hash));
  const versionBlobs = V.sweep({ dryRun: true });
  const needed = H.recordedItems();
  const deleted = V.deletedLists().filter(({ items }) => !items.some((item) => needed.has(item))).map(({ dir }) => dir);
  const deletedBytes = deleted.length ? V.sweep({ dryRun: true, without: deleted }).bytes - versionBlobs.bytes : 0;
  const views = staleViews();
  const stray = H.strayHistoryFiles();
  const boardImages = unusedImages();
  const items = [
    { id: 'leftovers', label: 'Files older versions of Flipbook kept with rounds', count: old.files.length, bytes: old.bytes },
    { id: 'unpicked', label: `${unpicked.length} ${unpicked.length === 1 ? 'option' : 'options'} you did not pick`, count: unpicked.length, bytes: optionBytes(unpicked) },
    { id: 'dismissed', label: `${dismissed.length} dismissed ${dismissed.length === 1 ? 'option' : 'options'}`, count: dismissed.length, bytes: optionBytes(dismissed) },
    { id: 'dismissedRounds', label: `${rounds.length} dismissed ${rounds.length === 1 ? 'round' : 'rounds'}`, count: rounds.length, bytes: rounds.reduce((n, id) => n + folderSize(roundDir(id), folders), 0) },
    { id: 'blobs', label: 'Stored pieces nothing uses any more', count: blobs.length, bytes: blobs.reduce((n, b) => n + b.bytes, 0) },
    { id: 'versionBlobs', label: 'Version files no version uses', count: versionBlobs.removed, bytes: versionBlobs.bytes },
    { id: 'deletedVersions', label: `Versions of ${deleted.length} ${deleted.length === 1 ? 'design' : 'designs'} you deleted`, count: deleted.length, bytes: deleted.reduce((n, dir) => n + folderSize(dir, folders), deletedBytes) },
    { id: 'views', label: 'Outdated previews of versions and of options in scenes', count: views.length, bytes: views.reduce((n, v) => n + v.bytes, 0) },
    { id: 'history', label: 'Leftover undo steps', count: stray.length, bytes: stray.reduce((n, f) => n + sizeOf(f), 0) },
    { id: 'boardImages', label: 'Mood board images no pin uses', count: boardImages.length, bytes: boardImages.reduce((n, f) => n + sizeOf(f), 0) },
  ];
  return {
    bytes: items.reduce((n, i) => n + i.bytes, 0),
    items,
    act: { leftovers: old.files, rounds, variants, blobs: blobs.map((b) => b.name), views: views.map((v) => v.dir), deleted, stray, boardImages },
  };
}

export async function cleanup() {
  if (S.isGenerating()) throw new S.HttpError(409, 'A round is being written. Clean up when it is done.');
  const before = await scan(S.getRoot());
  if (S.isGenerating()) throw new S.HttpError(409, 'A round is being written. Clean up when it is done.');
  H.refuseHeldHistory();
  const plan = cleanupPlan(before);
  for (const file of plan.act.leftovers) {
    removeInside(S.getRoot(), file);
    S.forgetTree(file);
  }
  let roundsRemoved = 0;
  for (const id of plan.act.rounds) {
    try {
      removeRound(id);
      roundsRemoved += 1;
    } catch {
    }
  }
  const removed = new Map();
  for (const { runId, variant } of plan.act.variants) removed.set(runId, [...(removed.get(runId) || []), variant]);
  let variantsRemoved = 0;
  for (const [runId, ids] of removed) {
    try {
      variantsRemoved += removeVariants(runId, ids).length;
    } catch {
    }
  }
  for (const name of plan.act.blobs) B.removeBlob(name);
  for (const dir of plan.act.deleted) {
    removeInside(S.getRoot(), dir);
    S.forgetTree(dir);
  }
  V.sweep();
  clearParts(S.getRoot());
  for (const dir of plan.act.views) {
    removeInside(S.getRoot(), dir);
    S.forget();
  }
  for (const file of [...plan.act.stray, ...plan.act.boardImages]) {
    removeInside(S.getRoot(), file);
    S.forget(file);
  }
  const total = (sizes) => {
    const seen = new Set();
    let n = 0;
    for (const st of sizes.values()) if (!seen.has(st.key)) seen.add(st.key), (n += st.bytes);
    return n;
  };
  const after = await scan(S.getRoot());
  const freed = Math.max(0, total(before) - total(after));
  S.logDecision({ action: 'cleaned-up', freed, ...(variantsRemoved ? { variants: variantsRemoved } : {}), ...(roundsRemoved ? { rounds: roundsRemoved } : {}) });
  return { freed, items: plan.items, total: total(after) };
}
