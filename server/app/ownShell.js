import fs from 'node:fs';
import path from 'node:path';
import * as S from '../store.js';
import { BREAKS, lintFiles, listApproved } from '../checks/lint.js';
import { usedComponents } from '../checks/uses.js';
import { activeCompiler } from '../compile/compiler.js';
import { readFolder } from '../rounds/context.js';
import { compileFinding } from '../rounds/generate.js';

const refuse = (text) => {
  throw new S.HttpError(400, text);
};

export const writtenShell = (name) => S.NAME_RE.test(name) && fs.existsSync(path.join(S.artifactDir('shell', name), `${name}.tsx`)) && !S.readJson(path.join(S.artifactDir('shell', name), 'spec.json'), null)?.link;

async function brokenIn(dir, name, files) {
  const lint = lintFiles(files, { kind: 'shell', name, steered: true });
  const [compiled] = (await activeCompiler()?.compileNow([path.join(dir, `${name}.demo.tsx`)])) ?? [];
  const problems = (compiled?.problems ?? []).filter((p) => !p.missing?.length).map((p) => compileFinding(p, `shells/${name}`));
  return { broken: [...lint.filter((w) => BREAKS.has(w.rule)), ...problems], lint: lint.filter((w) => !BREAKS.has(w.rule)) };
}

export async function acceptShell(name) {
  const root = S.getRoot();
  const dir = S.artifactDir('shell', name);
  S.refuseOutside(dir);
  const folder = `shells/${name}`;
  S.forgetTree(dir);
  const had = S.readJson(path.join(dir, 'spec.json'), {});
  if (had.approvedFrom) refuse(`${name} was approved from a round, so it changes only with another round.`);
  const other = S.itemHomes(name).find((h) => h.kind !== 'shell');
  if (other) refuse(`${other.name} is already the name of another design (${S.KIND_DIR[other.kind]}/${other.name}). Give the app shell its own name, in its folder, files and export.`);
  const written = Object.fromEntries(fs.readdirSync(dir, { withFileTypes: true }).filter((e) => !['spec.json', 'checks.json'].includes(e.name) && !/^(?:\.|thumbs\.db$|desktop\.ini$)/i.test(e.name)).map((e) => [e.name, e.isFile() ? fs.readFileSync(path.join(dir, e.name), 'utf8') : '']));
  const { files, spec } = readFolder(written, S.readText(path.join(dir, 'spec.json')), name, { folder, finish: 'flipbook_library', what: 'an app shell' });
  if (!String(spec.description ?? '').trim()) refuse(`Write a description in ${folder}/spec.json: one sentence on what the frame holds.`);
  if (![`${name}.tsx`, `${name}.demo.tsx`].every((f) => /\bchildren\b/.test(files[f]))) refuse(`${name}.tsx takes the scene as children and draws it in its page region, and ${name}.demo.tsx passes children on. One of them does not.`);
  if (!Object.entries(files).some(([f, text]) => f.endsWith('.tsx') && /["']@app\//.test(text))) refuse(`${name} imports nothing from "@app/...". Only a shell built from the app's real parts is accepted without a round. Start a round for a new one.`);
  const { broken, lint } = await brokenIn(dir, name, files);
  if (broken.length) refuse(`${name} cannot be drawn yet: ${broken.slice(0, 6).map((w) => `${w.file ? `${w.file}: ` : ''}${w.text}`).join('. ')}. Fix it in ${folder} and call flipbook_library again.`);
  if (S.getRoot() !== root) throw new S.HttpError(409, 'Another workspace was opened while this ran, so nothing was written. Call it again.');
  const others = S.listArtifacts().filter((a) => a.kind === 'shell' && a.name !== name);
  const uses = usedComponents(files, name, listApproved(), spec.uses?.components);
  const { replaces: _replaces, ...design } = spec;
  const next = { ...design, slots: Array.isArray(spec.slots) ? spec.slots : [], uses: { ...spec.uses, components: uses }, status: 'approved', default: !others.length || (had.default === true && !others.some((a) => a.spec.default)) };
  S.saveSpec('shell', name, { ...next, builtAgainst: S.stampFor('shell', files, next, name) });
  S.logDecision({ action: 'shell-linked', kind: 'shell', name });
  return { name, isDefault: next.default, lint: lint.map((w) => `${w.file ? `${w.file}: ` : ''}${w.text}`) };
}
