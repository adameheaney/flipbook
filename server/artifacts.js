import fs from 'node:fs';
import path from 'node:path';
import * as S from './store.js';
import { TEXT } from './history/history.js';
import * as V from './versions.js';
import { leaveOutOfLibrary, linkCodeFor } from './app/library.js';
import { besideAppImports } from './appImports.js';
import { ITEM_KINDS, nounOf } from './kinds.js';
import { escapeRe, kebab } from './text.js';
import { renameInFlows } from './flows.js';
import { acceptedKnob, knobWords, setKnob } from './rounds/knobs.js';

export function saveKnobs(kind, name, values) {
  const art = S.getArtifact(kind, name);
  if (!art.hasCode) throw new S.HttpError(400, `${name} has no approved code to tune.`);
  if (!values || typeof values !== 'object') throw new S.HttpError(400, 'No knob values were sent.');
  const dir = S.artifactDir(kind, name);
  const files = S.readCode(dir);
  const knobs = Array.isArray(art.spec.knobs) ? art.spec.knobs.map((k) => ({ ...k })) : [];
  const changed = new Set();
  const tuned = [];
  for (const knob of knobs) {
    if (!knob || typeof knob.id !== 'string' || !/^[\w-]+$/.test(knob.id) || !(knob.id in values)) continue;
    const value = acceptedKnob(knob, values[knob.id]);
    if (value === undefined || value === knob.default) continue;
    const file = setKnob(files, knob, value);
    if (!file) continue;
    changed.add(file);
    tuned.push(`${knob.label || knob.id}: ${knobWords(knob, value)}`);
  }
  if (!tuned.length) return { tuned };
  for (const f of changed) S.writeText(path.join(dir, f), files[f]);
  S.saveSpec(kind, name, { ...art.spec, knobs });
  S.logDecision({ action: 'tuned', kind, name, tuned });
  return { tuned };
}

const NOUN = Object.fromEntries(ITEM_KINDS.map((k) => [k, nounOf(k)]));

function ownFolder(kind, name) {
  const dir = S.artifactDir(S.checkKind(kind), S.checkName(name));
  let stat;
  try {
    stat = fs.lstatSync(dir);
  } catch {
    throw new S.HttpError(404, `${name} not found.`);
  }
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw new S.HttpError(400, `${name} is not a folder Flipbook can change.`);
  if (path.dirname(dir) !== path.join(S.getRoot(), S.KIND_DIR[kind])) throw new S.HttpError(400, 'Bad component path.');
  S.getArtifact(kind, name);
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const odd = entries.filter((e) => !e.isFile() || !TEXT.test(e.name)).map((e) => e.name);
  if (odd.length) throw new S.HttpError(409, `${name} has files Undo could not bring back (${odd.slice(0, 3).join(', ')}). Move them out of ${S.KIND_DIR[kind]}/${name} first.`);
  return { dir, files: entries.map((e) => e.name) };
}

function removeFolder(dir) {
  fs.rmSync(dir, { recursive: true });
  S.forgetTree(dir);
}

function notGenerating(kind, name, rounds) {
  if (S.listRuns(kind, name).some((r) => (r.variants || []).some((v) => v.status === 'generating'))) throw new S.HttpError(409, `${name} is being written by your agent. Wait for it to finish, or stop it.`);
  if (renameRunIds(kind, name, rounds).some((id) => S.isChanging(id))) throw new S.HttpError(409, `A design with ${name} in it is being changed by an agent Flipbook started. Wait until that is done, or stop it there.`);
}

function usersOf(kind, name) {
  if (kind === 'shell') {
    const index = S.shellIndex();
    const drawn = Boolean(index.byName.get(name)?.hasCode);
    return S.listArtifacts()
      .filter((a) => a.kind === 'page')
      .filter((a) => {
        const sh = S.shellFor(a.spec, index);
        return sh?.name === name && (sh.chosen || drawn);
      });
  }
  if (kind !== 'component') return [];
  return S.listArtifacts()
    .filter((a) => !(a.kind === kind && a.name === name))
    .filter((a) => (a.spec.uses?.components || []).includes(name) || Object.values(S.readCode(S.artifactDir(a.kind, a.name))).some((text) => text.includes(`@ds/${name}/`)));
}

function readsAll(kind, name, doing) {
  V.refuseDamaged(kind, name);
  if (doing === 'rename') V.refuseHeld(kind, name);
  const [shut] = S.unreadableFiles().filter(({ file }) => (kind !== 'page' && file.endsWith('/spec.json')) || (doing === 'rename' && file.endsWith('/run.json')));
  if (shut) throw new S.HttpError(409, `${shut.file} cannot be read, so Flipbook cannot tell whether it uses ${name}. Fix that file by hand first, then ${doing} ${name}. What is wrong with it: ${shut.error}.`);
}

function notUsed(kind, name, doing) {
  const users = usersOf(kind, name).map((a) => a.name);
  if (kind === 'shell') {
    if (users.length && doing === 'delete') throw new S.HttpError(409, `${users.join(', ')} ${users.length === 1 ? 'is' : 'are'} drawn in ${name}. Choose another app shell, or None, for ${users.length === 1 ? 'it' : 'them'} before you delete ${name}.`);
    return;
  }
  if (users.length) throw new S.HttpError(409, `${users.join(', ')} ${users.length === 1 ? 'is' : 'are'} built from ${name}. Change ${users.length === 1 ? 'it' : 'them'} before you ${doing} ${name}.`);
}

export function deleteArtifact(kind, name) {
  const { dir } = ownFolder(kind, name);
  notGenerating(kind, name);
  readsAll(kind, name, 'delete');
  notUsed(kind, name, 'delete');
  const { link } = S.getArtifact(kind, name).spec;
  if (link && kind !== 'page') leaveOutOfLibrary(link);
  removeFolder(dir);
  V.removeItem(kind, name);
  S.logDecision({ action: 'deleted', kind, name });
  return { ok: true };
}

export const renameInCode = (text, from, to, others = []) => besideAppImports(text, from, to, (code, imported) => renamed(code, from, to, [...others, ...imported]));

function renamed(text, from, to, others) {
  const theirs = others.filter((n) => n !== from && n.startsWith(from));
  const next = text.replace(new RegExp(`\\b${from}(?=[A-Z0-9_]|\\b)`, 'g'), (match, offset, all) => (theirs.some((n) => all.startsWith(n, offset)) ? match : to));
  return renameClassesIn(next, from, to, others);
}


export function renameImportsIn(text, from, to) {
  const owned = new RegExp(`^${escapeRe(from)}(?=[A-Z0-9_]|$)`);
  const named = new RegExp(`import\\s+(type\\s+)?\\{([^}]*)\\}\\s*from\\s*(['"])@ds/${escapeRe(from)}/${escapeRe(from)}\\3`, 'g');
  return text
    .replace(named, (_, type, names, q) => {
      const list = names
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((spec) => {
          const m = /^(type\s+)?([A-Za-z_$][\w$]*)(?:\s+as\s+([A-Za-z_$][\w$]*))?$/.exec(spec);
          if (!m || !owned.test(m[2])) return spec;
          const local = m[3] || m[2];
          const renamed = to + m[2].slice(from.length);
          return `${m[1] || ''}${renamed === local ? renamed : `${renamed} as ${local}`}`;
        });
      return `import ${type || ''}{ ${list.join(', ')} } from ${q}@ds/${to}/${to}${q}`;
    })
    .replace(new RegExp(`(['"])@ds/${escapeRe(from)}/${escapeRe(from)}\\1`, 'g'), `$1@ds/${to}/${to}$1`);
}

export function renameClassesIn(text, from, to, others = []) {
  const kf = kebab(from);
  const theirs = others.filter((n) => n !== from && kebab(n).startsWith(`${kf}-`)).map((n) => `ds-${kebab(n)}`);
  return text.replace(new RegExp(`ds-${escapeRe(kf)}(?![a-z0-9])`, 'g'), (match, offset, all) => (theirs.some((t) => all.startsWith(t, offset) && !/[a-z0-9]/.test(all[offset + t.length] || '')) ? match : `ds-${kebab(to)}`));
}

const usesRenamed = (spec, name, to) => (Array.isArray(spec.uses?.components) ? { ...spec, uses: { ...spec.uses, components: spec.uses.components.map((c) => (c === name ? to : c)) } } : spec);

function renameUses(kind, name, to, users, wasHashes = [], stamped = []) {
  const nowHash = kind === 'shell' ? S.shellIndex().hashOf(to) : null;
  const others = S.listArtifacts().map((a) => a.name);
  for (const user of users) {
    const dir = S.artifactDir(user.kind, user.name);
    for (const file of fs.readdirSync(dir)) {
      const full = path.join(dir, file);
      const text = fs.readFileSync(full, 'utf8');
      let next = text;
      if (kind === 'shell') {
        const spec = file === 'spec.json' ? JSON.parse(text) : null;
        if (!spec) continue;
        const next = { ...spec };
        if (spec.shell && typeof spec.shell === 'object' && spec.shell.name === name) next.shell = { ...spec.shell, name: to };
        const stamp = spec.builtAgainst?.shell;
        if (stamp?.name === name && wasHashes.includes(stamp.hash)) next.builtAgainst = { ...spec.builtAgainst, shell: { name: to, hash: nowHash } };
        const was = next.builtAgainst?.before?.shell;
        if (was?.name === name) next.builtAgainst = { ...next.builtAgainst, before: { ...next.builtAgainst.before, shell: { name: to, hash: wasHashes.includes(was.hash) ? nowHash : was.hash } } };
        if (JSON.stringify(next) !== JSON.stringify(spec)) S.saveSpec(user.kind, user.name, next);
        continue;
      }
      if (file === 'spec.json') {
        if (user.kind === 'page' && stamped.some((s) => s.name === user.name)) continue;
        const spec = JSON.parse(text);
        const next = usesRenamed(spec, name, to);
        if (next !== spec) S.saveSpec(user.kind, user.name, next);
        continue;
      }
      if (/\.(tsx?|jsx?)$/.test(file)) next = renameClassesIn(renameImportsIn(text, name, to), name, to, others);
      else if (file.endsWith('.css')) next = renameClassesIn(text, name, to, others);
      if (next !== text) S.writeText(full, next);
    }
  }
}

function stampsInStep(artifacts, name) {
  const hashOf = S.componentHashes();
  return artifacts
    .filter((a) => a.kind === 'page' && a.spec.builtAgainst)
    .map((a) => ({ name: a.name, ...S.approvedWith(a.spec.builtAgainst.components, S.drawnRecord(a.name)), before: a.spec.builtAgainst.before?.components, code: S.drawnCodeHash(S.readCode(S.artifactDir('page', a.name))) }))
    .filter((s) => s.base?.[name] || s.before?.[name])
    .map((s) => ({ ...s, hashes: Object.fromEntries(Object.keys(s.base || {}).concat(Object.keys(s.before || {})).map((n) => [n, hashOf(n)])) }));
}

function keepStampsInStep(scenes, name, to) {
  const hashOf = S.componentHashes();
  for (const scene of scenes) {
    const spec = S.readJson(path.join(S.artifactDir('page', scene.name), 'spec.json'), null);
    if (!spec?.builtAgainst) continue;
    const move = (components) => Object.fromEntries(Object.entries(components).map(([n, was]) => {
      const now = n === name ? to : n;
      return [now, scene.hashes[n] === was ? hashOf(now) : was];
    }));
    const { before } = spec.builtAgainst;
    const base = scene.base ? { components: move(scene.base) } : {};
    S.saveSpec('page', scene.name, { ...usesRenamed(spec, name, to), builtAgainst: { ...spec.builtAgainst, ...base, ...(before && scene.before ? { before: { ...before, components: move(scene.before) } } : {}) } });
    if (scene.base) S.renameDrawn(scene.name, move, base.components, scene);
  }
}

function renameInRules(name, to) {
  const rules = S.getStandards();
  if (!Array.isArray(rules)) return;
  let touched = false;
  const next = rules.map((r) => {
    if (!Array.isArray(r?.items) || !r.items.includes(name)) return r;
    touched = true;
    return { ...r, items: [...new Set(r.items.map((n) => (n === name ? to : n)))] };
  });
  if (touched) S.writeStandardsAsIs(next);
}

const isRoundOf = (run, kind, name) => run?.kind === kind && run.name === name && !run.draft;

function renameVariants(run, name, to, others) {
  for (const v of run.variants) {
    let dir;
    try {
      dir = S.variantDir(run.id, v?.id);
    } catch {
      continue;
    }
    if (!fs.existsSync(dir) || S.linkOutside(dir)) continue;
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!e.isFile()) continue;
      const full = path.join(dir, e.name);
      const target = path.join(dir, e.name.startsWith(`${name}.`) ? `${to}${e.name.slice(name.length)}` : e.name);
      if (/\.(tsx?|jsx?|css)$/.test(e.name)) {
        const text = fs.readFileSync(full, 'utf8');
        const next = renameInCode(text, name, to, others);
        if (target === full && next === text) continue;
        S.writeText(target, next);
        if (target !== full) {
          fs.rmSync(full);
          S.forget(full);
        }
      } else if (target !== full) {
        fs.renameSync(full, target);
        S.forget(full);
        S.forget(target);
      }
    }
  }
}

function renameRounds(kind, name, to, others) {
  const moved = [];
  for (const { id } of S.listStoredRuns().filter((r) => isRoundOf(r, kind, name))) {
    const run = S.getStoredRun(id);
    withFreshHashes(run, () => {
      renameVariants(run, name, to, others);
      run.name = to;
    });
    moved.push(id);
  }
  return moved;
}

function variantDirsOf(run) {
  const out = [];
  for (const v of run.variants || []) {
    if (!v) continue;
    try {
      const dir = S.variantDir(run.id, v.id);
      if (fs.existsSync(dir) && !S.linkOutside(dir)) out.push(dir);
    } catch {
    }
  }
  return out;
}

function withFreshHashes(run, change) {
  const asWritten = run.variants.filter((v) => v?.codeHash && S.VARIANT_ID_RE.test(v.id) && S.isCodeOf(S.variantDir(run.id, v.id), v.codeHash));
  change();
  for (const v of asWritten) v.codeHash = S.codeHash(S.readCode(S.variantDir(run.id, v.id)));
  S.saveStoredRun(run);
}

const codeFile = (dir, file) => /\.(tsx?|jsx?|css)$/.test(file) && fs.statSync(path.join(dir, file)).isFile();

const DS_IMPORTS = /@ds\/(?=([A-Za-z0-9]+)\/)/g;

function importsOfRounds() {
  return S.listStoredRuns()
    .filter((run) => run && run.kind !== 'tokens')
    .map((run) => {
      const names = new Set();
      for (const dir of variantDirsOf(run)) {
        for (const f of fs.readdirSync(dir)) {
          if (!codeFile(dir, f)) continue;
          for (const [, name] of fs.readFileSync(path.join(dir, f), 'utf8').matchAll(DS_IMPORTS)) names.add(name);
        }
      }
      return { run, names };
    });
}

function roundsUsing(kind, name, rounds) {
  if (kind !== 'component') return [];
  return (rounds ?? importsOfRounds()).filter(({ run, names }) => names.has(name) && !(run.kind === kind && run.name === name)).map(({ run }) => run);
}

export function renameRunIds(kind, name, rounds) {
  return [...S.listStoredRuns().filter((r) => isRoundOf(r, kind, name)), ...roundsUsing(kind, name, rounds)].map((r) => r.id);
}

function renameInRounds(kind, name, to, others, rounds) {
  const touched = [];
  for (const { id } of roundsUsing(kind, name, rounds)) {
    const run = S.getStoredRun(id);
    withFreshHashes(run, () => {
      for (const dir of variantDirsOf(run)) {
        for (const file of fs.readdirSync(dir)) {
          if (!codeFile(dir, file)) continue;
          const full = path.join(dir, file);
          const text = fs.readFileSync(full, 'utf8');
          const next = file.endsWith('.css') ? renameClassesIn(text, name, to, others) : renameClassesIn(renameImportsIn(text, name, to), name, to, others);
          if (next !== text) S.writeText(full, next);
        }
      }
    });
    if (!run.approved && !S.isDismissed(run)) touched.push(id);
  }
  return touched;
}

export function renameArtifact(kind, name, to) {
  const { dir, files } = ownFolder(kind, name);
  S.checkNewName(to);
  if (to === name) throw new S.HttpError(400, `It is already called ${name}.`);
  if (to.toLowerCase() === name.toLowerCase()) throw new S.HttpError(400, 'A new name has to differ in more than capital letters.');
  if (S.listArtifacts().some((a) => a.name.toLowerCase() === to.toLowerCase()) || fs.existsSync(S.artifactDir(kind, to))) throw new S.HttpError(409, `Something named ${to} already exists.`);
  const rounds = kind === 'component' ? importsOfRounds() : [];
  notGenerating(kind, name, rounds);
  readsAll(kind, name, 'rename');
  const users = usersOf(kind, name);
  for (const u of users) {
    ownFolder(u.kind, u.name);
    notGenerating(u.kind, u.name, rounds);
  }
  const artifacts = S.listArtifacts();
  const others = artifacts.map((a) => a.name);
  const { link } = S.getArtifact(kind, name).spec;
  const wasHashes = kind === 'shell' ? S.shellIndex().hashesOf(name) : [];
  const inStep = kind === 'component' ? stampsInStep(artifacts, name) : [];
  const dest = S.artifactDir(kind, to);
  fs.mkdirSync(dest);
  for (const file of files) {
    const text = fs.readFileSync(path.join(dir, file), 'utf8');
    const next = file.startsWith(`${name}.`) ? `${to}${file.slice(name.length)}` : file;
    S.writeText(path.join(dest, next), /\.(tsx?|jsx?|css)$/.test(file) ? renameInCode(text, name, to, others) : text);
  }
  const spec = S.readJson(path.join(dest, 'spec.json'), {});
  if (Array.isArray(spec.parts)) spec.parts = spec.parts.map((p) => (typeof p?.name === 'string' ? { ...p, name: renameInCode(p.name, name, to, others) } : p));
  if (link) S.writeText(path.join(dest, `${to}.tsx`), linkCodeFor(link, to));
  S.saveSpec(kind, to, spec);
  removeFolder(dir);
  renameUses(kind, name, to, users, wasHashes, inStep);
  keepStampsInStep(inStep, name, to);
  renameInRules(name, to);
  if (kind === 'page') renameInFlows(name, to);
  const usingRounds = renameInRounds(kind, name, to, others, rounds);
  renameRounds(kind, name, to, others);
  V.renameItem(kind, name, to, (text, a, b) => renameInCode(text, a, b, others));
  S.logDecision({ action: 'renamed', kind, name, to, ...(users.length ? { updated: users.map((u) => u.name) } : {}) });
  return { ok: true, name: to, noun: NOUN[kind], updated: users.map((u) => u.name), roundsUsing: usingRounds };
}
