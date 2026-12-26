import fs from 'node:fs';
import path from 'node:path';
import * as S from '../store.js';
import { staysIn } from '../paths.js';
import { base, ignoreViews } from './files.js';

const TRIED = /^versions\/\.view\/tried\/([a-z0-9-]+)\/([a-z0-9]+)\/pages\/([A-Z][A-Za-z0-9]*)$/;

export const triedBase = () => path.join(base(), '.view', 'tried');

function optionOf(runId, variant) {
  const run = S.getRun(S.checkRunId(runId));
  const v = run.variants.find((x) => x.id === variant);
  if (run.kind !== 'component' || !v) throw new S.HttpError(404, 'That is not an option of a component.');
  return { run, files: v.status === 'ready' ? S.readCode(S.variantDir(run.id, v.id)) : {} };
}

const usesItself = (name, files) => S.importsOf(files).found.has(name) || S.importsOf(files).missing.includes(name);

export const scenesWith = (name) =>
  S.listArtifacts()
    .filter((a) => a.kind === 'page' && a.hasCode && a.spec?.status === 'approved' && usesItself(name, S.readCode(S.artifactDir('page', a.name))))
    .map((a) => a.name);

function layOut(dir, from, files, swapped, up) {
  const to = (text) => text.replace(/(["'])@ds\/(\w+)\//g, (all, quote, name) => (swapped.has(name) ? `${quote}${up}components/${name}/` : all));
  const written = Object.entries(files).map(([f, text]) => [f, /\.(tsx?|jsx?)$/.test(f) ? to(text) : text]);
  const others = fs.existsSync(from) ? fs.readdirSync(from, { withFileTypes: true }).filter((e) => e.isFile() && !(e.name in files) && e.name !== 'checks.json').map((e) => e.name) : [];
  const stamp = S.hash(JSON.stringify([written, others.map((f) => [f, fs.statSync(path.join(from, f)).mtimeMs])]));
  if (S.readText(path.join(dir, '.manifest')) === stamp) return stamp;
  if (!staysIn(S.getRoot(), dir)) throw new S.HttpError(409, `${dir} leads outside the workspace, so the scene was not laid out. Remove the link and try again.`);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  for (const f of others) fs.copyFileSync(path.join(from, f), path.join(dir, f));
  for (const [f, text] of written) S.writeText(path.join(dir, f), text);
  S.writeText(path.join(dir, '.manifest'), stamp);
  return stamp;
}

function lay(runId, variant, scene) {
  const { run, files } = optionOf(runId, variant);
  if (!files[`${run.name}.tsx`]) return null;
  const root = path.join(triedBase(), run.id, variant);
  const from = S.artifactDir('page', scene);
  const code = S.readCode(from);
  const between = [...S.importsOf(code).found].filter(([n, theirs]) => n !== run.name && usesItself(run.name, theirs));
  const swapped = new Set([run.name, ...between.map(([n]) => n)]);
  ignoreViews();
  const marks = [layOut(path.join(root, 'components', run.name), S.variantDir(run.id, variant), files, new Set([...swapped].filter((n) => n !== run.name)), '../../')];
  for (const [n, theirs] of between) marks.push(layOut(path.join(root, 'components', n), S.artifactDir('component', n), theirs, swapped, '../../'));
  const dir = path.join(root, 'pages', scene);
  marks.push(layOut(dir, from, code, swapped, '../../'));
  return { dir, mark: S.hash(marks.join()) };
}

export function triedScenes(runId, variant) {
  const { run, files } = optionOf(runId, variant);
  if (!files[`${run.name}.tsx`]) return { scenes: [] };
  return {
    scenes: scenesWith(run.name).map((name) => ({ name, dir: `versions/.view/tried/${run.id}/${variant}/pages/${name}`, mark: lay(run.id, variant, name).mark })),
  };
}

export function triedFilesAt(dir) {
  const m = TRIED.exec(String(dir || ''));
  if (!m) return null;
  const at = scenesWith(optionOf(m[1], m[2]).run.name).includes(m[3]) ? lay(m[1], m[2], m[3]) : null;
  if (!at) throw new S.HttpError(404, 'That scene does not use this component any more.');
  const spec = S.readJson(path.join(at.dir, 'spec.json'), null);
  return { spec, files: S.readCode(at.dir), shell: S.previewShell(spec) };
}
