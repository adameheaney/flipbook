import fs from 'node:fs';
import path from 'node:path';
import { parseSync } from 'oxc-parser';
import * as S from '../store.js';
import { cleanFlavors, recordFlavors, flavorsOfPicks, variantCount, allDirections } from '../directions/flavors.js';
import { readFolder } from './context.js';
import { drawnWith } from './drawnWith.js';
import { lintFiles, RENDER_RULES, BREAKS, exportsOf, listApproved } from '../checks/lint.js';
import { usedComponents } from '../checks/uses.js';
import { startTokenRound } from './tokenRound.js';
import { pickDir, sync, VERSION_PICK } from '../versions.js';
import { homeProblem, madeBefore, refuseDismissed, refusePicked, removeRound, removeVariants } from './dropped.js';
import { deleteArtifact } from '../artifacts.js';
import { shapeOf, nearDuplicates } from '../checks/variantShape.js';
import { cleanPick, tunedKnobs, carryKnobs, carryNote } from './knobCarry.js';
import { cleanCells } from '../useCases.js';
import { personExamples, withMarks } from './personExamples.js';
import { cleanRecommend, cleanRecommends, recommendSaid, recommendsOf } from './recommend.js';
import { activeCompiler } from '../compile/compiler.js';
import { onWorkspaceFile } from '../watch.js';
import { onWorkspaceChange } from '../workspace.js';
import { INSTALL_STAMPS } from '../compile/packages.js';
import { isWide } from '../kinds.js';
import { screenOf } from '../screens.js';
import { appHash } from '../app/files.js';
import { alreadyReplaced, appSeedFiles, replacedFrom } from '../app/redesigns.js';
import { cleanDecisions, optionIds, isDecisionRound } from './decisions.js';

function tunedFor(run) {
  const out = [];
  for (const p of run.picks || []) {
    if (!p?.knobs) continue;
    try {
      out.push(...tunedKnobs(p, S.readJson(path.join(pickDir(p, run.kind, run.name), 'spec.json'), {})));
    } catch {
    }
  }
  return out;
}

function withTunedKnobs(run, result) {
  const tuned = tunedFor(run);
  if (!tuned.length) return result;
  const carried = carryKnobs(result.files, result.spec, tuned);
  const line = carryNote(carried);
  return { ...result, files: carried.files, spec: carried.spec, notes: [result.notes || '', line].filter(Boolean).join('\n\n') };
}

const LETTERS = S.VARIANT_LETTERS;

const steered = (run) => (Array.isArray(run?.flavors) ? run.flavors : []).some((f) => f && f.type !== 'pattern');

function lintOptionsFor(run) {
  const kind = run?.kind;
  return kind ? { kind, name: run.name, ...(steered(run) ? { steered: true } : {}) } : undefined;
}

export function startRun({ kind, name, brief, count, picks, instruction, fromCurrent, requestedAt, flavors, created, decisions, replaces }) {
  S.assertTokensReadable();
  const asked = decisions === undefined || decisions === null ? null : cleanDecisions(decisions);
  if (asked?.error) throw new S.HttpError(400, asked.error);
  if (kind === 'tokens') {
    if (asked) throw new S.HttpError(400, 'A tokens round asks no decisions.');
    return startTokens({ brief, count, requestedAt, picks, instruction });
  }
  S.checkKind(kind);
  S.checkName(name);
  const item = S.getArtifact(kind, name);
  const ids = asked ? optionIds(asked.decisions) : null;
  if (ids) count = ids.length;
  let flavorIds = cleanFlavors(flavors);
  if (!flavorIds.length && Array.isArray(picks) && picks.length) flavorIds = flavorsOfPicks(picks, S.getStoredRun);
  if (!ids && !(Number(count) > 0) && variantCount(flavorIds, allDirections()) > 1 && !(Array.isArray(picks) && picks.length)) count = variantCount(flavorIds, allDirections());
  const auto = !(Number(count) > 0);
  const n = ids ? ids.length : auto ? 1 : Math.max(1, Math.min(4, Number(count)));
  const id = `${new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)}-${Math.random().toString(36).slice(2, 6)}`;
  const run = {
    id,
    kind,
    name,
    brief: brief || '',
    instruction: instruction || '',
    engine: 'agent',
    picks: Array.isArray(picks) ? picks.map(cleanPick) : [],
    count: ids ? n : Number(count) > 0 ? Math.max(1, Math.min(4, Number(count))) : 0,
    auto,
    ...(asked ? { decisions: asked.decisions } : {}),
    fromCurrent: Boolean(fromCurrent),
    ...(flavorIds.length ? { flavors: recordFlavors(flavorIds) } : {}),
    ...(created ? { created: true } : {}),
    ...(replaces ? { replaces: { ...replaces, hash: appHash(S.repoRoot(), replaces) } } : {}),
    createdAt: new Date().toISOString(),
    requestedAt: Number(requestedAt) > 0 ? Number(requestedAt) : Date.now(),
    personExamples: personExamples(item.spec),
    variants: (ids || LETTERS.slice(0, n).split('')).map((id) => ({ id, status: 'generating', startedAt: Date.now() })),
  };
  if (!run.auto) run.planned = n;
  S.saveRun(run);
  try {
    prepareFolders(run);
  } catch (e) {
    dropCopy(run.id);
    throw e;
  }
  S.logDecision({ action: picks?.length ? 'refined' : 'explored', kind, name, run: id, brief: run.brief, picks: run.picks, instruction: run.instruction });
  return run;
}

const TOKEN_VARIANTS = 3;

export function startTokens({ brief, count, requestedAt, picks, instruction }) {
  const list = (Array.isArray(picks) ? picks : []).map(cleanPick).filter((p) => p && typeof p.runId === 'string' && p.runId && p.runId !== VERSION_PICK);
  const n = Number(count) > 0 ? Math.max(1, Math.min(4, Number(count))) : 0;
  return startTokenRound({
    brief: String(brief || ''),
    count: n || TOKEN_VARIANTS,
    requestedAt,
    picks: list,
    instruction: String(instruction || ''),
    parent: list[0]?.runId || undefined,
  });
}

function update(runId, variantId, patch) {
  const run = S.getRun(runId);
  const v = run.variants.find((x) => x.id === variantId);
  if (!v) return;
  const finishing = typeof patch.status === 'string' && patch.status !== 'generating' && (v.status === 'generating' || !v.finishedAt);
  Object.assign(v, patch, finishing ? { finishedAt: Date.now() } : {});
  S.saveRun(run);
}

function cleanWidths(widths) {
  if (!widths || typeof widths !== 'object') return null;
  const out = {};
  for (const [vp, w] of Object.entries(widths)) if (/^\d{3,4}$/.test(vp) && Number.isFinite(w) && w > 0 && w <= Number(vp)) out[vp] = Math.round(w);
  return Object.keys(out).length ? out : null;
}

function checkedSpec({ runId, variant, kind, name }) {
  try {
    if (runId) return S.readJson(path.join(S.variantDir(runId, variant), 'spec.json'), {}) || {};
    return S.getArtifact(S.checkKind(kind), S.checkName(name)).spec || {};
  } catch {
    return {};
  }
}

const cleanLook = (look) => (typeof look === 'string' && /^[\w-]{1,64}$/.test(look) ? look : '');

export function recordChecks({ runId, variant, kind, name, findings, shape, contentWidths, writes, against, tokens, look }) {
  const widths = cleanWidths(contentWidths);
  const seen = new Set();
  const clean = [];
  const spec = checkedSpec({ runId, variant, kind, name });
  for (const f of Array.isArray(findings) ? findings : []) {
    if (!f || !RENDER_RULES.has(f.rule) || typeof f.text !== 'string' || !f.text.trim()) continue;
    const text = f.text.trim().slice(0, 300);
    if (seen.has(`${f.rule}\n${text}`)) continue;
    seen.add(`${f.rule}\n${text}`);
    const cells = cleanCells(f.cells, spec);
    clean.push({ rule: f.rule, text, ...(cells.length ? { cells } : {}) });
    if (clean.length >= 24) break;
  }
  if (!runId) {
    const marks = () => JSON.stringify(S.getArtifact(S.checkKind(kind), S.checkName(name)).stale);
    const before = marks();
    if (S.saveChecks(kind, name, clean, true, against, kind === 'page' ? cleanLook(look) : undefined).stale) return { ok: true, findings: 0, stale: true };
    if (kind === 'shell' && widths) {
      const art = S.getArtifact('shell', S.checkName(name));
      if (JSON.stringify(art.spec.contentWidths) !== JSON.stringify(widths)) S.saveSpec('shell', name, { ...art.spec, contentWidths: widths });
    }
    return { ok: true, findings: clean.length, ...(marks() === before ? {} : { marked: true }) };
  }
  const run = S.getRun(runId);
  if (run.kind === 'tokens') throw new S.HttpError(400, 'A tokens round records its checks under /api/token-rounds.');
  const v = run.variants.find((x) => x.id === variant);
  if (!v || v.status !== 'ready') throw new S.HttpError(400, 'That variant is not ready to be checked.');
  if (typeof writes === 'number' && writes !== (v.agentWrites || 0)) return { ok: true, findings: 0, stale: true };
  v.warnings = [...(v.warnings || []).filter((w) => w.file !== S.RENDERED), ...clean.map((f) => ({ file: S.RENDERED, ...f }))];
  v.checked = Date.now();
  if (typeof tokens === 'string') v.checkedTokens = tokens;
  if (Array.isArray(shape)) v.shape = shapeOf(shape) || undefined;
  if (run.kind === 'shell' && widths) v.contentWidths = widths;
  S.saveRun(run);
  if (run.import && run.approved === variant) {
    try {
      const from = S.getArtifact(run.kind, run.name).spec.approvedFrom;
      if (from?.run === run.id && from?.variant === variant) S.saveChecks(run.kind, run.name, clean, true);
    } catch {
    }
  }
  compareRound(runId);
  return { ok: true, findings: clean.length };
}

export function compareRound(runId) {
  let run;
  try {
    run = S.getRun(runId);
  } catch {
    return [];
  }
  if (run.kind === 'tokens' || run.approved || isDecisionRound(run) || run.picks?.length || baseFor(run)) return [];
  if (run.variants.some((v) => v.status === 'generating' || (v.status === 'ready' && !v.checked))) return [];
  const ready = run.variants.filter((v) => v.status === 'ready' && v.shape);
  if (ready.length < 2) return [];
  const moves = (id) => run.plan?.find((p) => p.id === id)?.axes?.[0] === 'motion';
  const found = nearDuplicates(ready.map((v) => ({ id: v.id, shape: v.shape }))).filter((d) => !moves(d.id) && !moves(d.like));
  let changed = false;
  for (const v of run.variants) {
    const d = found.find((x) => x.id === v.id);
    const next = d ? { like: d.like, same: d.same } : undefined;
    if (JSON.stringify(v.alike) === JSON.stringify(next)) continue;
    if (next) v.alike = next;
    else delete v.alike;
    changed = true;
  }
  if (changed) S.saveRun(run);
  return found;
}

const designSpec = ({ layout, builtAgainst, approvedFrom, status, specDirty, name, kind, link, builtInApp, contentWidths, ...spec }) => spec;

function filesOfLinked(run) {
  const { [`${run.name}.tsx`]: _shown, ...kept } = S.readCode(S.artifactDir(run.kind, run.name));
  return { ...kept, ...appSeedFiles(run.replaces, run.name, { app: S.repoRoot(), root: S.getRoot() }) };
}

export function appStart(kind, name, asked) {
  const linked = fs.existsSync(path.join(S.artifactDir(kind, name), 'spec.json')) ? S.getArtifact(kind, name).spec.link : null;
  const app = S.repoRoot();
  const wanted = linked && !linked.access ? asked.replaces || `${linked.file}#${linked.export}` : asked.replaces;
  const fromCurrent = linked && !linked.access ? false : Boolean(asked.fromCurrent);
  if (linked && app && !fs.existsSync(path.join(app, linked.file))) return { linked, error: `${name} shows the app's ${linked.file}, which the app no longer has. When it moved, flipbook_library with action "add" and no ids follows it. Otherwise put the last design back with flipbook_restore_version, then start this round again.` };
  if (!wanted) return { linked, replaces: null, fromCurrent };
  if (!app) return { linked, error: 'No app is connected, so there is no component to replace. Leave replaces out.' };
  if (kind !== 'component' && !linked) return { linked, error: 'replaces is for a component of the connected app. A scene draws the app\'s page by importing its parts from "@app/...".' };
  const replaces = replacedFrom(wanted, name, { app, root: S.getRoot() });
  if (replaces.error) return { linked, error: replaces.error };
  const taken = alreadyReplaced(replaces, name, S.getRoot());
  if (taken) return { linked, error: taken };
  const scene = kind !== 'page' && S.listArtifacts().find((a) => a.kind === 'page' && a.spec.link?.file === replaces.file && a.spec.link.export === replaces.export);
  if (scene) return { linked, error: `${replaces.file} (${replaces.export}) is what the scene ${scene.name} shows. To redesign it, start the round on that scene.` };
  return { linked, replaces, fromCurrent };
}

function lostParts(name, files, shown) {
  const linked = exportsOf(shown);
  const copied = exportsOf(files[`${name}.tsx`]);
  if (!linked || !copied) return false;
  const { module } = parseSync('Demo.tsx', files[`${name}.demo.tsx`] ?? '');
  const used = module.staticImports.filter((i) => i.moduleRequest.value === `./${name}`).flatMap((i) => i.entries).filter((e) => !e.isType).map((e) => e.importName.name);
  return used.some((part) => linked.values.has(part) && !copied.values.has(part));
}

function copyOf(kind, name) {
  const { linked, replaces, error } = appStart(kind, name, { fromCurrent: true });
  const refuse = (why) => {
    throw new S.HttpError(409, `${why} Ask your agent in its own chat to redesign ${name} instead.`);
  };
  if (linked && !S.repoRoot()) throw new S.HttpError(409, `${name} shows a file of your app, and no app is connected. Connect the app, then try again.`);
  if (linked && !fs.existsSync(path.join(S.repoRoot(), linked.file))) throw new S.HttpError(409, `${name} shows the app's ${linked.file}, which the app no longer has.`);
  if (error) refuse(`${name} shows the app's ${linked.file}, which Flipbook cannot copy.`);
  const run = { kind, name, fromCurrent: true, ...(replaces ? { replaces } : {}) };
  const base = baseFor(run);
  if (!base) refuse(`Flipbook could not copy the files of ${name}.`);
  if (replaces && lostParts(name, base.files, S.readCode(S.artifactDir(kind, name))[`${name}.tsx`])) refuse(`${name} is drawn from several parts of the app's ${linked.file}, which Flipbook cannot copy together.`);
  try {
    readFolder(base.files, JSON.stringify(base.spec), name);
  } catch {
    refuse(`The files of ${name} are not complete, so Flipbook cannot copy them.`);
  }
  return run;
}

export function startCopy({ kind, name, brief, notes }) {
  const run = startRun({ ...copyOf(kind, name), brief, count: 1 });
  try {
    finishAgentVariant(run.id, run.variants[0].id, { notes });
  } catch (e) {
    dropCopy(run.id);
    throw e;
  }
  return S.getRun(run.id);
}

export function startCombined(from, picks, instruction) {
  const { kind, name, brief, replaces: was } = from;
  const { replaces, error } = appStart(kind, name, was ? { replaces: `${was.file}#${was.export}` } : {});
  if (error) throw new S.HttpError(409, error);
  const base = baseFor({ kind, name, picks: picks.slice(0, 1) });
  if (!base) throw new S.HttpError(409, `The files of ${picks[0].variant.toUpperCase()} could not be read.`);
  const run = startRun({ kind, name, brief, count: 1, picks, instruction, ...(replaces ? { replaces } : {}) });
  try {
    seedFolder(S.variantDir(run.id, run.variants[0].id), run, base);
  } catch (e) {
    dropCopy(run.id);
    throw e;
  }
  return run;
}

export function dropCopy(runId) {
  try {
    removeRound(runId);
  } catch {
  }
}

function baseFor(run) {
  try {
    if (run.picks?.length === 1) {
      const from = pickDir(run.picks[0], run.kind, run.name);
      const spec = S.readJson(path.join(from, 'spec.json'), null);
      const code = S.readCode(from);
      if (spec && Object.keys(code).length) return { files: code, spec };
    }
    if (run.replaces && !run.picks?.length && !run.fromCurrent) {
      const where = { app: S.repoRoot(), root: S.getRoot() };
      const now = run.kind === 'page' ? S.getArtifact('page', run.name) : null;
      if (now?.spec.link) return { files: filesOfLinked(run), spec: designSpec(now.spec) };
      return { files: appSeedFiles(run.replaces, run.name, where), spec: { description: '', props: [], states: [{ id: 'default', label: 'Default', via: {} }], examples: [], transitions: [] } };
    }
    if (run.fromCurrent) {
      const art = S.getArtifact(run.kind, run.name);
      if (art.hasCode) {
        const showsApp = run.replaces && art.spec.link && !art.spec.link.access;
        return { files: showsApp ? filesOfLinked(run) : S.readCode(S.artifactDir(run.kind, run.name)), spec: designSpec(art.spec) };
      }
    }
  } catch {
  }
  return null;
}

function isEmptyDraft(kind, name) {
  try {
    const art = S.getArtifact(kind, name);
    const spec = art.spec || {};
    if (art.hasCode || spec.status !== 'draft' || Object.keys(S.readCode(S.artifactDir(kind, name))).length) return false;
    if ((spec.props || []).length || (spec.examples || []).length || (spec.states || []).length > 1 || (spec.transitions || []).length) return false;
    return !S.listRuns(kind, name).length;
  } catch {
    return false;
  }
}

export function optionRunIds(runId) {
  let run;
  try {
    run = S.getStoredRun(runId);
  } catch {
    return [];
  }
  return run.kind === 'tokens' ? [run.id] : S.listStoredRuns().filter((r) => r.kind === run.kind && r.name === run.name).map((r) => r.id);
}

function stopWriting(v) {
  if (v.status === 'generating') Object.assign(v, { status: 'stopped', finishedAt: Date.now() });
}

function removeEmptyDraft(run) {
  if (!run.created || run.kind === 'tokens' || !isEmptyDraft(run.kind, run.name)) return null;
  const { spec } = S.getArtifact(run.kind, run.name);
  deleteArtifact(run.kind, run.name);
  return spec;
}

export function dismissRun(runId) {
  S.getRun(runId);
  const run = S.getStoredRun(runId);
  refusePicked(runId, run.variants.map((v) => v.id));
  run.variants.forEach(stopWriting);
  run.dismissed = Date.now();
  S.saveStoredRun(run);
  S.logDecision({ action: 'dismissed', kind: run.kind, name: run.name, run: run.id, brief: run.brief });
  const draft = removeEmptyDraft(run);
  if (!draft) return { ok: true, removed: null };
  S.saveStoredRun({ ...run, draft });
  return { ok: true, removed: run.name };
}

const compareAgain = (run) => {
  if (run.kind === 'tokens') return;
  try {
    compareRound(run.id);
  } catch {
  }
};

export function dismissVariant(runId, variantId) {
  const run = S.getRun(runId);
  if (run.approved) throw new S.HttpError(400, 'Only a round still waiting for a decision can have variants dismissed.');
  const v = run.variants.find((x) => x.id === variantId);
  if (!v) throw new S.HttpError(404, 'That variant does not exist.');
  if (!['ready', 'error', 'generating', 'stopped'].includes(v.status)) throw new S.HttpError(400, `Variant ${variantId.toUpperCase()} is not finished yet.`);
  const builtOn = (r) => (r.picks || []).some((p) => p.runId === runId && p.variant === variantId);
  const pending = (r) => r.variants.some((x) => x.status === 'generating');
  const waiting = S.listAllRuns().find((r) => r.id !== runId && pending(r) && builtOn(r));
  if (waiting) throw new S.HttpError(409, `A refine built on variant ${variantId.toUpperCase()} is still to be written. Dismiss it once that finishes.`);
  refusePicked(runId, [variantId]);
  const rest = run.variants.filter((x) => x.id !== variantId && (v.status === 'stopped' || x.status !== 'stopped'));
  if (!rest.length) return { ...dismissRun(runId), round: true };
  const stored = S.getStoredRun(runId);
  const gone = stored.variants.find((x) => x.id === variantId);
  stopWriting(gone);
  Object.assign(gone, { dropped: true, dismissed: Date.now() });
  if (stored.chosen) {
    stored.chosen = Object.fromEntries(Object.entries(stored.chosen).filter(([, id]) => id !== variantId));
    if (!Object.keys(stored.chosen).length) delete stored.chosen;
  }
  S.saveStoredRun(stored);
  S.logDecision({ action: 'variant-dismissed', kind: run.kind, name: run.name, run: runId, variant: variantId, brief: run.brief });
  compareAgain(run);
  return { ok: true, round: false };
}

function restoreRound(run) {
  const same = S.listStoredRuns().filter((r) => r.kind === run.kind && r.name === run.name);
  const problem = homeProblem(run);
  const away = same.filter((r) => r.draft && madeBefore(run, r));
  const refuse = (why) => {
    throw new S.HttpError(409, `${why} The round was made for another ${run.name}, so it cannot be brought back.`);
  };
  if (problem?.taken) refuse(problem.text);
  if (!problem && away.length) refuse(`${run.name} was made again since.`);
  const draft = run.draft || away[0]?.draft;
  if (problem && !draft) throw new S.HttpError(409, `${problem.text} The round cannot be brought back without it.`);
  if (problem) {
    S.saveSpec(run.kind, run.name, { ...draft, ...(run.kind === 'shell' ? { default: Boolean(draft.default) && !S.shellIndex().defaultName } : {}) });
    for (const r of away) {
      const stored = S.getStoredRun(r.id);
      delete stored.draft;
      S.saveStoredRun(stored);
    }
  }
  const stored = S.getStoredRun(run.id);
  delete stored.dismissed;
  S.saveStoredRun(stored);
  S.logDecision({ action: 'round-brought-back', kind: run.kind, name: run.name, run: run.id, brief: run.brief });
  return { ok: true, round: true, created: problem ? run.name : null };
}

export function restoreDismissed(runId, variantId = '') {
  const run = S.getStoredRun(S.checkRunId(runId));
  if (!variantId) {
    if (!S.isDismissed(run)) throw new S.HttpError(409, 'That round is not dismissed.');
    return restoreRound(run);
  }
  const letter = String(variantId).toUpperCase();
  const v = run.variants.find((x) => x.id === variantId);
  if (!v) throw new S.HttpError(404, 'That variant does not exist.');
  if (S.isDismissed(run)) throw new S.HttpError(409, `The whole round is dismissed. Bring the round back first, then variant ${letter}.`);
  if (!S.isDismissed(v)) throw new S.HttpError(409, `Variant ${letter} is not dismissed.`);
  if (run.approved) throw new S.HttpError(409, `That round is decided, so variant ${letter} cannot go back to waiting for a decision. Use it instead, or delete it.`);
  delete v.dropped;
  delete v.dismissed;
  S.saveStoredRun(run);
  S.logDecision({ action: 'variant-brought-back', kind: run.kind, name: run.name, run: run.id, variant: variantId, brief: run.brief });
  compareAgain(run);
  return { ok: true, round: false };
}

function deleteRound(run) {
  refusePicked(run.id, run.variants.map((v) => v.id), { forGood: true });
  removeRound(run.id);
  const draft = S.isDismissed(run) ? null : removeEmptyDraft(run);
  return { ok: true, round: true, removed: draft ? run.name : null };
}

export function deleteForGood(runId, variantId = '') {
  const run = S.getStoredRun(S.checkRunId(runId));
  if (!variantId) return deleteRound(run);
  const letter = String(variantId).toUpperCase();
  const v = run.variants.find((x) => x.id === variantId);
  if (!v) throw new S.HttpError(404, 'That variant does not exist.');
  if (run.approved === variantId) throw new S.HttpError(409, `Variant ${letter} is the approved one, so it is not deleted alone. Delete the whole round, or approve another option first.`);
  if (!S.isDropped(v) && !S.isDismissed(run) && !run.approved) throw new S.HttpError(409, `Variant ${letter} is still in its round. Dismiss it first.`);
  if (run.variants.length === 1) return deleteRound(run);
  refusePicked(run.id, [variantId], { forGood: true });
  removeVariants(run.id, [variantId]);
  return { ok: true, round: false, removed: null };
}

export function useOption(runId, variantId, knobs = {}) {
  const run = S.getStoredRun(S.checkRunId(runId));
  if (S.isDismissed(run)) throw new S.HttpError(409, 'That round is dismissed. Bring it back first.');
  const home = homeProblem(run);
  if (home) throw new S.HttpError(409, `${home.text} The option cannot be used without it.`);
  return S.approveAgain(run.id, variantId, knobs);
}

function writableVariant(runId, variantId) {
  refuseDismissed(runId, variantId);
  const run = S.getRun(S.checkRunId(runId));
  if (run.kind === 'tokens') throw new S.HttpError(400, 'That is a tokens round: write its variants in the tokens format.');
  if (run.approved) throw new S.HttpError(400, 'That round is decided: a variant of it was approved. Start a new round.');
  const v = run.variants.find((x) => x.id === variantId);
  if (!v) throw new S.HttpError(400, `The round has no variant ${String(variantId).toUpperCase()}. It has ${run.variants.map((x) => x.id.toUpperCase()).join(', ') || 'none'}.`);
  if (!['generating', 'ready', 'error', 'stopped'].includes(v.status)) throw new S.HttpError(400, `Variant ${variantId.toUpperCase()} is ${v.status} and cannot be written.`);
  return { run, v };
}

const fileOrNull = (file) => {
  try {
    return S.readPlain(file);
  } catch {
    return null;
  }
};

function seedFolder(dir, run, base) {
  fs.mkdirSync(dir, { recursive: true });
  for (const [file, text] of Object.entries(base.files)) S.writeText(path.join(dir, file), text);
  S.writeJson(path.join(dir, 'spec.json'), { name: run.name, kind: run.kind, status: 'draft', ...base.spec });
}

function prepareFolders(run) {
  const base = baseFor(run);
  for (const v of run.variants) {
    const dir = S.variantDir(run.id, v.id);
    if (base) seedFolder(dir, run, base);
    else fs.mkdirSync(dir, { recursive: true });
  }
}

const IGNORED_ENTRY = /^(?:\..*|thumbs\.db|desktop\.ini)$/i;

const folderEmpty = (dir) => !fs.existsSync(dir) || !fs.readdirSync(dir).some((name) => !IGNORED_ENTRY.test(name));

export function finishAgentVariant(runId, variantId, { notes } = {}) {
  const { run, v } = writableVariant(runId, variantId);
  const dir = S.variantDir(run.id, v.id);
  S.refuseOutside(dir);
  const folder = dir.split(path.sep).join('/');
  if (folderEmpty(dir)) throw new S.HttpError(400, `The folder ${folder} is empty. Nothing was saved: write ${run.name}.tsx, ${run.name}.demo.tsx, ${run.name}.css and spec.json there, then call flipbook_write_variant again.`);
  const entries = fs.readdirSync(dir, { withFileTypes: true }).filter((e) => !IGNORED_ENTRY.test(e.name));
  const folders = entries.filter((e) => e.isDirectory()).map((e) => e.name);
  if (folders.length) throw new S.HttpError(400, `${folders.join(', ')} in ${folder} ${folders.length === 1 ? 'is a folder' : 'are folders'}: a variant's folder holds only its files. Nothing was saved: move ${folders.length === 1 ? 'it' : 'them'} out.`);
  const odd = entries.filter((e) => !e.isFile() && !e.isDirectory()).map((e) => e.name);
  if (odd.length) throw new S.HttpError(400, `${odd.join(', ')} in ${folder} ${odd.length === 1 ? 'is not a plain file' : 'are not plain files'} (a link, for example). Nothing was saved: put the file itself there.`);
  S.forgetTree(dir);
  const files = {};
  for (const e of entries) if (e.name !== 'spec.json') files[e.name] = S.readPlain(path.join(dir, e.name));
  let read;
  try {
    read = readFolder(files, fileOrNull(path.join(dir, 'spec.json')), run.name, { folder });
  } catch (e) {
    throw new S.HttpError(400, e.message);
  }
  const again = v.status === 'ready';
  const given = typeof notes === 'string' && notes.trim() ? notes.trim() : null;
  const written = storeVariant(run, v, withTunedKnobs(run, { ...read, notes: given || '' }), { again, keepWords: again && given === null });
  const base = isDecisionRound(run) ? run.variants[0] : null;
  if (base && base.id === v.id) {
    const from = ownWritten(dir);
    if (from) for (const other of run.variants.slice(1)) if (folderEmpty(S.variantDir(run.id, other.id))) seedFolder(S.variantDir(run.id, other.id), run, from);
  }
  return written;
}

function answered(run, v, lines) {
  if (!lines) return null;
  const from = baseFor(run)?.spec;
  const now = new Map(S.standardsFor(run.kind, run.name).map((s) => [s.id, S.standardHash(s)]));
  return Object.fromEntries(Object.entries(lines).map(([id, line]) => {
    const before = v.said?.[id]?.line === line ? v.said[id].for : from?.rules?.[id] === line ? (from.rulesFor?.[id] ?? '') : now.get(id) ?? '';
    return [id, { line, for: before }];
  }));
}

function storeVariant(run, v, result, { again, keepWords }) {
  result.spec = withMarks(result.spec, Object.keys(run.personExamples || {}));
  const dir = S.variantDir(run.id, v.id);
  const uses = result.spec.uses && typeof result.spec.uses === 'object' && !Array.isArray(result.spec.uses) ? result.spec.uses : {};
  result.spec.uses = { ...uses, components: usedComponents(result.files, run.name, listApproved(), uses.components) };
  const said = answered(run, v, result.spec.rules);
  if (said) result.spec.rulesFor = Object.fromEntries(Object.entries(said).map(([id, s]) => [id, s.for]));
  S.replaceCode(dir, result.files);
  S.writeJson(path.join(dir, 'spec.json'), { name: run.name, kind: run.kind, status: 'draft', ...result.spec });
  const warnings = [...(result.fixes || []), ...lintFiles(result.files, lintOptionsFor(run))];
  update(run.id, v.id, { codeHash: S.codeHash(result.files), status: 'ready', error: undefined, notes: keepWords ? v.notes || '' : result.notes || '', warnings, checked: undefined, shape: undefined, contentWidths: undefined, size: isWide(run.kind) ? screenOf(result.spec) : undefined, writtenAt: Date.now(), drawnWith: drawnWith(result.files, { ...result.spec, name: run.name, kind: run.kind }), ...(said ? { said } : { said: undefined }), ...(again ? { agentWrites: (v.agentWrites || 0) + 1 } : {}) });
  const written = S.getRun(run.id).variants.find((x) => x.id === v.id);
  return written;
}

const COMPILE_TEXT_MOST = 200;

export function compileFinding(problem, variantRel) {
  const own = `${variantRel}/`;
  const file = problem.file ? (problem.file.startsWith(own) ? problem.file.slice(own.length) : problem.file) : '';
  const line = String(problem.message || '').split('\n').map((l) => l.trim()).find((l) => l && !/^Transform failed with \d+ errors?:?$/i.test(l)) || 'the code could not be compiled';
  const text = `it does not compile: ${line.replace(/^\[[\w:-]+\]\s*/, '').slice(0, COMPILE_TEXT_MOST)}${problem.line ? ` (line ${problem.line})` : ''}`;
  return { file, rule: 'does-not-compile', text };
}

export async function compileWritten(runId, variantId) {
  const none = { found: [], elsewhere: [] };
  const compiler = activeCompiler();
  if (!compiler) return none;
  const run = S.getRun(runId);
  const v = run.variants.find((x) => x.id === variantId);
  if (!v || v.status !== 'ready') return none;
  const dir = S.variantDir(run.id, v.id);
  const entry = [`${run.name}.demo.tsx`, `${run.name}.tsx`].map((f) => path.join(dir, f)).find((f) => fs.existsSync(f));
  if (!entry) return none;
  const [compiled] = await compiler.compileNow([entry]);
  const variantRel = `runs/${run.id}/${v.id}`;
  const problems = (compiled?.problems || []).filter((p) => !p.missing?.length);
  const own = problems.filter((p) => !p.file || p.file.startsWith(`${variantRel}/`));
  const elsewhere = [...new Set(problems.filter((p) => !own.includes(p)).map((p) => p.file))].sort();
  if (!own.length) return { found: [], elsewhere };
  const now = S.getRun(run.id).variants.find((x) => x.id === v.id);
  if (!now || now.writtenAt !== v.writtenAt) return none;
  const had = now.warnings || [];
  const found = own.map((p) => compileFinding(p, variantRel)).filter((f, i, all) => all.findIndex((x) => x.file === f.file && x.text === f.text) === i);
  const fresh = found.filter((f) => !had.some((w) => w.rule === f.rule && w.file === f.file));
  if (fresh.length) update(run.id, v.id, { warnings: [...had, ...fresh] });
  return { found, elsewhere };
}

const PACKAGE_RULES = new Set(['missing-package', 'does-not-compile']);
const RECHECK_MS = 400;

export async function recheckPackageFindings() {
  for (const run of S.listAllRuns()) {
    if (run.kind === 'tokens' || run.approved) continue;
    for (const v of run.variants || []) {
      if (v.status !== 'ready' || !(v.warnings || []).some((w) => PACKAGE_RULES.has(w.rule))) continue;
      const before = S.getRun(run.id).variants.find((x) => x.id === v.id);
      if (!before) continue;
      const files = S.readCode(S.variantDir(run.id, v.id));
      const lint = lintFiles(files, lintOptionsFor(run)).filter((w) => BREAKS.has(w.rule));
      update(run.id, v.id, { warnings: [...(before.warnings || []).filter((w) => !BREAKS.has(w.rule)), ...lint] });
      await compileWritten(run.id, v.id).catch(() => null);
    }
  }
}

const MARKDOWN = { 'product.md': 'product-changed', 'design-brief.md': 'design-brief-changed', 'design-guide.md': 'design-guide-changed' };

const seedMarkdown = () => {
  for (const file of Object.keys(MARKDOWN)) S.noteMarkdown(path.join(S.getRoot(), file));
};
seedMarkdown();
onWorkspaceChange(seedMarkdown);

const VERSIONED = { 'product.md': 'product', 'design-brief.md': 'design-brief' };
const KEEP_MS = 500;
const keeping = new Map();

const keepVersion = (kind) => {
  try {
    sync(kind, kind);
  } catch {
  }
};

export function keepMarkdown() {
  for (const kind of Object.values(VERSIONED)) keepVersion(kind);
}
onWorkspaceChange(keepMarkdown);

function keepSoon(root, kind) {
  clearTimeout(keeping.get(kind));
  const timer = setTimeout(() => {
    keeping.delete(kind);
    if (root === S.getRoot()) keepVersion(kind);
  }, KEEP_MS);
  timer.unref();
  keeping.set(kind, timer);
}

onWorkspaceFile((root, rel) => {
  if (root !== S.getRoot()) return;
  const names = rel == null ? Object.keys(MARKDOWN) : [String(rel).replace(/\\/g, '/')];
  for (const name of names) {
    if (!MARKDOWN[name] || !S.markdownChanged(path.join(root, name))) continue;
    S.logDecision({ action: MARKDOWN[name], by: 'file' });
    if (VERSIONED[name]) keepSoon(root, VERSIONED[name]);
  }
});

let rechecking = null;
onWorkspaceFile((root, rel) => {
  if (rel == null || root !== S.getRoot()) return;
  const name = String(rel).replace(/\\/g, '/');
  if (!INSTALL_STAMPS.includes(name) && name !== 'node_modules') return;
  clearTimeout(rechecking);
  rechecking = setTimeout(() => {
    rechecking = null;
    recheckPackageFindings().catch(() => null);
  }, RECHECK_MS);
});

function ownWritten(dir) {
  const spec = S.readJson(path.join(dir, 'spec.json'), null);
  const files = fs.existsSync(dir) ? S.readCode(dir) : {};
  if (!spec || !Object.keys(files).length) return null;
  const { name, kind, status, ...design } = spec;
  return { files, spec: design };
}

export const agentBase = (run) => baseFor(run);

export function setRecommend(runId, input) {
  const run = S.getRun(S.checkRunId(runId));
  const { recommend, recommends, error } = isDecisionRound(run) ? cleanRecommends(run, input) : cleanRecommend(run, input);
  if (error) throw new S.HttpError(400, error);
  if (recommends) {
    run.recommends = { ...recommendsOf(run), ...recommends };
    delete run.recommend;
  } else run.recommend = recommend;
  S.saveRun(run);
  return recommendSaid(run);
}
