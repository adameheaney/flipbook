import fs from 'node:fs';
import path from 'node:path';
import * as S from '../store.js';
import { base, ignoreViews } from './files.js';

const TRIED = /^versions\/\.view\/tried\/([a-z0-9-]+)\/([a-z0-9]+)\/pages\/([A-Z][A-Za-z0-9]*)$/;
const CODE = /\.(tsx?|jsx?|css)$/;
const PART = /(["'])@ds\/(\w+)(?=\/)/g;

export const triedBase = () => path.join(base(), '.view', 'tried');

function read(dir) {
  const code = {};
  const others = [];
  let entries = [];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
  }
  for (const e of entries) {
    if (!e.isFile() || e.name === 'checks.json') continue;
    if (CODE.test(e.name)) code[e.name] = S.readText(path.join(dir, e.name)) ?? '';
    else others.push(e.name);
  }
  return { dir, code, others };
}

const codeOf = (dir) => Object.fromEntries(S.listDir(dir).filter((f) => CODE.test(f)).map((f) => [f, S.readText(path.join(dir, f)) ?? '']));

const partsIn = (code) => new Set(Object.values(code).flatMap((text) => [...text.matchAll(PART)].map((m) => m[2])));

function planFor(name) {
  const items = S.listArtifacts();
  const parts = new Map(items.filter((a) => a.kind === 'component').map((a) => [a.name, codeOf(S.artifactDir('component', a.name))]));
  const uses = new Map([...parts].map(([n, code]) => [n, partsIn(code)]));
  const swapped = new Set([name]);
  for (let grew = true; grew;) {
    grew = false;
    for (const [n, used] of uses) {
      if (swapped.has(n) || ![...used].some((u) => swapped.has(u))) continue;
      swapped.add(n);
      grew = true;
    }
  }
  const own = items.find((a) => a.kind === 'component' && a.name === name)?.spec ?? {};
  const fromApp = Boolean(own.replaces || own.link);
  const touchesApp = (code) => {
    const seen = new Set([name]);
    const walk = (files) => Object.values(files).some((text) => text.includes('@app/')) || [...partsIn(files)].some((n) => !seen.has(n) && seen.add(n) && parts.has(n) && walk(parts.get(n)));
    return walk(code);
  };
  const scenes = [];
  for (const a of items) {
    if (a.kind !== 'page' || !a.hasCode || a.spec?.status !== 'approved' || a.spec.link || a.spec.builtInApp) continue;
    const code = codeOf(S.artifactDir('page', a.name));
    if (![...partsIn(code)].some((n) => swapped.has(n))) continue;
    if (fromApp && touchesApp(code)) continue;
    scenes.push(a.name);
  }
  return { swapped, scenes };
}

export const scenesWith = (name) => planFor(name).scenes;

function ownPlace(dir) {
  const root = S.getRoot();
  let at = root;
  for (const part of path.relative(root, dir).split(path.sep)) {
    at = path.join(at, part);
    if (fs.lstatSync(at, { throwIfNoEntry: false })?.isSymbolicLink()) throw new S.HttpError(409, `${at} is a link, so nothing was laid out there. Remove the link and try again.`);
  }
}

function layOut(dir, from, swapped) {
  ownPlace(dir);
  const written = Object.entries(from.code).map(([f, text]) => [f, text.replace(PART, (all, quote, name) => (swapped.has(name) ? `${quote}../../components/${name}` : all))]);
  const stamp = S.hash(JSON.stringify([written, from.others.map((f) => {
    const { mtimeMs, size } = fs.statSync(path.join(from.dir, f));
    return [f, mtimeMs, size];
  })]));
  if (S.readText(path.join(dir, '.manifest')) === stamp) return stamp;
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  for (const f of from.others) {
    fs.copyFileSync(path.join(from.dir, f), path.join(dir, f));
    S.forget(path.join(dir, f));
  }
  for (const [f, text] of written) S.writeText(path.join(dir, f), text);
  S.writeText(path.join(dir, '.manifest'), stamp);
  return stamp;
}

function optionOf(runId, variant) {
  const run = S.getRun(S.checkRunId(runId));
  const v = run.variants.find((x) => x.id === variant);
  if (run.kind !== 'component' || !v) throw new S.HttpError(404, 'That is not an option of a component.');
  S.refuseOutside(S.variantDir(run.id, v.id));
  const option = v.status === 'ready' ? read(S.variantDir(run.id, v.id)) : { code: {} };
  return { run, option: option.code[`${run.name}.tsx`] ? option : null };
}

function lay(runId, variant, only) {
  const { run, option } = optionOf(runId, variant);
  if (!option) return [];
  const { swapped, scenes } = planFor(run.name);
  const wanted = scenes.filter((name) => !only || name === only);
  if (!wanted.length) return [];
  const root = path.join(triedBase(), run.id, variant);
  ownPlace(root);
  ignoreViews();
  const under = [...swapped].sort().map((n) => layOut(path.join(root, 'components', n), n === run.name ? option : read(S.artifactDir('component', n)), swapped));
  return wanted.map((name) => ({
    name,
    dir: `versions/.view/tried/${run.id}/${variant}/pages/${name}`,
    mark: S.hash([...under, layOut(path.join(root, 'pages', name), read(S.artifactDir('page', name)), swapped)].join()),
  }));
}

export const triedScenes = (runId, variant) => ({ scenes: lay(runId, variant) });

export const triedScene = (runId, variant, scene) => lay(runId, variant, scene)[0] ?? null;

export function triedFilesAt(dir) {
  const m = TRIED.exec(String(dir || ''));
  if (!m) return null;
  if (!lay(m[1], m[2], m[3]).length) throw new S.HttpError(404, 'That scene does not show this option.');
  const at = path.join(S.getRoot(), ...dir.split('/'));
  const spec = S.readJson(path.join(at, 'spec.json'), null);
  return { spec, files: S.readCode(at), shell: S.previewShell(spec) };
}
