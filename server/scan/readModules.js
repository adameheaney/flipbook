import path from 'node:path';
import { parseSync } from 'oxc-parser';
import { analyze } from './analyze.js';
import { MAX_PARSE_BYTES } from './resolve.js';
import { safeRead } from './safeRead.js';
import { learnShortcuts } from './shortcuts.js';
import { plainSource } from './source.js';
import { CODE_EXT, NOT_A_COMPONENT_FILE } from './walk.js';

const MAX_FILES = 4000;
const NEVER_LEARNED = /^(?:react(?:-dom)?|next|vue|svelte|preact)$/;

function copiedFolders(mods, texts) {
  if ([...mods.keys()].some((rel) => /import\.meta\.glob|require\.context/.test(texts.get(rel) ?? ''))) return new Map();
  const same = new Map();
  for (const rel of mods.keys()) {
    const key = `${path.posix.basename(rel)}\0${texts.get(rel)}`;
    same.set(key, [...(same.get(key) ?? []), rel]);
  }
  const pairs = new Map();
  for (const list of same.values()) if (list.length < 7) for (const a of list) for (const b of list) {
    if (a === b) continue;
    const x = a.split('/');
    const y = b.split('/');
    while (x.length && y.length && x.at(-1) === y.at(-1)) (x.pop(), y.pop());
    if (!x.length || !y.length) continue;
    const key = `${x.join('/')}\0${y.join('/')}`;
    pairs.set(key, (pairs.get(key) ?? 0) + 1);
  }
  const under = (dir) => [...mods.keys()].filter((rel) => rel.startsWith(`${dir}/`));
  const out = new Map();
  const order = (key) => key.split('\0')[0];
  for (const [key, count] of [...pairs].sort(([a], [b]) => order(b).length - order(a).length || order(b).localeCompare(order(a)))) {
    const [copy, from] = key.split('\0');
    if (count < 3 || `${copy}/`.startsWith(`${from}/`) || `${from}/`.startsWith(`${copy}/`) || out.has(from)) continue;
    const files = under(copy);
    if (files.length !== count) continue;
    const used = [...mods].some(([rel, mod]) => !rel.startsWith(`${copy}/`) && [...mod.resolved.values()].some((hit) => hit?.kind === 'file' && hit.file.startsWith(`${copy}/`)));
    if (!used) out.set(copy, files);
  }
  return out;
}

export function readModules({ root, tree, deps, nearestPkgDir, resolveImport, learn, skip, texts: kept }) {
  const deferredCode = new Set(tree.deferredCode);
  const mods = new Map();
  const queue = [...tree.code];
  const queued = new Set(queue);
  const reached = new Set();
  const styleFiles = new Set(tree.style);
  let truncated = tree.truncated;
  const enqueue = (rel) => {
    if (!queued.has(rel)) {
      queued.add(rel);
      queue.push(rel);
    }
  };
  const reachPackage = (rel) => {
    const dir = nearestPkgDir(rel) || rel.split('/').slice(0, 2).join('/');
    if (reached.has(dir)) return;
    reached.add(dir);
    for (const f of tree.deferredCode) if (f.startsWith(`${dir}/`)) enqueue(f);
    for (const f of tree.deferredStyle) if (f.startsWith(`${dir}/`)) styleFiles.add(f);
  };

  const texts = new Map();
  const reals = new Map();
  let parsedCount = 0;
  while (queue.length) {
    const rel = queue.shift();
    if (mods.has(rel)) continue;
    if (parsedCount >= MAX_FILES) {
      truncated = true;
      break;
    }
    const got = safeRead(root, rel, MAX_PARSE_BYTES, { reals, texts: kept });
    if (got.skipped) {
      skip(rel, got.skipped);
      continue;
    }
    const ext = path.extname(rel).slice(1);
    let { text: plain, via, maybe, renamed, parsed } = plainSource(rel, got.text);
    const options = /^[cm]?js$/.test(ext) ? { lang: 'jsx' } : undefined;
    let result;
    try {
      result = parsed ?? parseSync(rel, plain, options);
      if (plain !== got.text && result.errors.some((e) => e.severity === 'Error')) {
        [plain, via, maybe, renamed] = [got.text, new Map(), new Set(), false];
        result = parseSync(rel, plain, options);
      }
    } catch (err) {
      skip(rel, `could not be parsed: ${String(err && err.message).slice(0, 120)}`);
      continue;
    }
    const bad = result.errors.find((e) => e.severity === 'Error');
    if (bad) {
      skip(rel, `could not be parsed: ${String(bad.message).slice(0, 120)}`);
      continue;
    }
    parsedCount++;
    let mod;
    try {
      mod = analyze(rel, plain, result.program, result.module);
      mod.via = via;
      mod.plain = plain;
      mod.maybe = maybe;
      mod.renamed = renamed;
    } catch (err) {
      skip(rel, `could not be read: ${String(err && err.message).slice(0, 120)}`);
      continue;
    }
    mods.set(rel, mod);
    texts.set(rel, got.text);
    const specs = new Set([...mod.imports.map((i) => i.spec), ...mod.reexports.map((r) => r.spec)]);
    for (const spec of specs) {
      const r = resolveImport(rel, spec);
      mod.resolved.set(spec, r);
      if (!r || r.kind !== 'file') continue;
      const ext2 = path.extname(r.file).slice(1).toLowerCase();
      if (!CODE_EXT.has(ext2)) continue;
      if (deferredCode.has(r.file)) reachPackage(r.file);
      else if (!queued.has(r.file) && !NOT_A_COMPONENT_FILE.test(r.file)) enqueue(r.file);
    }
  }

  kept?.turn();

  const unresolved = [...mods].flatMap(([from, mod]) => [...mod.resolved].filter(([, r]) => !r || r.missing || r.kind === 'package').map(([spec]) => ({ from, spec })));
  const learned = learnShortcuts({ unresolved, files: tree.files, isPackage: (name) => deps.has(name) || NEVER_LEARNED.test(name), scopeOf: nearestPkgDir });
  for (const s of learned) learn(s);
  if (learned.length) for (const { from, spec } of unresolved) {
    const hit = resolveImport(from, spec);
    if (hit?.kind === 'file') mods.get(from).resolved.set(spec, hit);
  }

  for (const files of copiedFolders(mods, texts).values()) for (const rel of files) mods.delete(rel);
  return { mods, styleFiles, truncated, learned };
}
