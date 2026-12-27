import fs from 'node:fs';
import path from 'node:path';
import { alreadyReplaced } from '../app/redesigns.js';
import { importedComponents, usedComponents } from '../checks/uses.js';
import { approveRefusal, isDecisionRound } from '../rounds/decisions.js';
import { getRoot, HttpError } from './root.js';
import { assertTokensReadable } from './tokens.js';
import { RENDERED, artifactDir, variantDir } from './names.js';
import { keptGroup, keptShell, stampFor, saveSpec } from './items.js';
import { refuseUnreadable, specRel } from './unreadable.js';
import { readJson, readCode, refuseOutside, replaceCode, isCodeOf } from './files.js';
import { checkInputs, saveChecks, checkBasis } from './checks.js';
import { isDismissed, isDropped, getStoredRun, getRun, saveStoredRun } from './runs.js';
import { logDecision } from './log.js';
import { refuseWhileChanging, saveComments } from './comments.js';
import { carryPersonExamples } from '../rounds/personExamples.js';
import { acceptedKnob, knobRefusal, knobWords, setKnob } from '../rounds/knobs.js';

export function approveVariant(runId, variant, knobs = {}) {
  assertTokensReadable();
  refuseWhileChanging(runId);
  const run = getRun(runId);
  if (run.kind === 'tokens') throw new HttpError(400, 'That is a tokens round. Approve it from the tokens round itself.');
  const refused = approveRefusal(run, variant);
  if (refused) throw new HttpError(409, refused);
  if (isDismissed(getStoredRun(runId).variants.find((v) => v.id === variant))) throw new HttpError(409, `Variant ${String(variant).toUpperCase()} was dismissed. Bring it back first.`);
  const approved = approveFrom(run, variant, knobs);
  saveComments(runId, []);
  return approved;
}

function askedWith(run, variant) {
  if (!isDecisionRound(run)) return run;
  const offered = new Set(run.variants.filter((v) => v.id === variant || !isDismissed(v)).map((v) => v.id));
  return { ...run, decisions: run.decisions.map((d) => ({ ...d, options: d.options.filter((o) => offered.has(o)) })).filter((d) => d.options.length) };
}

export function approveAgain(runId, variant, knobs = {}) {
  assertTokensReadable();
  const run = getStoredRun(runId);
  const letter = String(variant).toUpperCase();
  if (run.kind === 'tokens') throw new HttpError(400, 'An option of a decided tokens round cannot be used instead. Restore an earlier version of the tokens, or start a tokens round from that option.');
  if (!run.approved) throw new HttpError(409, 'That round is still waiting for a decision. Approve the variant there.');
  const v = run.variants.find((x) => x.id === variant);
  if (!v) throw new HttpError(404, 'That variant does not exist.');
  if (run.approved === variant) throw new HttpError(409, `Variant ${letter} is already the approved one.`);
  const refused = approveRefusal(askedWith(run, variant), variant);
  if (refused) throw new HttpError(409, refused);
  if (v.status !== 'ready') throw new HttpError(409, `Variant ${letter} was never finished, so it cannot be used.`);
  return approveFrom(run, variant, knobs, { again: true });
}

const asOutdated = (against) => Object.fromEntries(Object.entries(against).map(([key, value]) => [key, key === 'code' ? value : null]));

function approveFrom(run, variant, knobs, { again = false } = {}) {
  const runId = run.id;
  const taken = run.replaces ? alreadyReplaced(run.replaces, run.name, getRoot()) : null;
  if (taken) throw new HttpError(409, taken);
  const src = variantDir(runId, variant);
  refuseOutside(src);
  const files = readCode(src);
  if (!files[`${run.name}.tsx`]) throw new HttpError(400, 'That variant has no code to approve.');
  const finished = run.variants.find((x) => x.id === variant)?.codeHash;
  if (finished && !isCodeOf(src, finished, files)) throw new HttpError(409, `Variant ${String(variant).toUpperCase()} changed in its folder after Flipbook last checked it, so it is not approved. The agent finishes it with flipbook_write_variant first.`);
  refuseUnreadable(specRel(run.kind, run.name));
  const dest = artifactDir(run.kind, run.name);
  const generated = readJson(path.join(src, 'spec.json'), {});
  const tuned = [];
  for (const knob of Array.isArray(generated.knobs) ? generated.knobs : []) {
    if (!knob || typeof knob.id !== 'string' || !/^[\w-]+$/.test(knob.id) || !knobs || !(knob.id in Object(knobs))) continue;
    const refusal = knobRefusal(knob, knobs[knob.id]);
    if (refusal) throw new HttpError(400, `${refusal} Nothing was approved.`);
    const value = acceptedKnob(knob, knobs[knob.id]);
    if (value === undefined || value === knob.default) continue;
    if (setKnob(files, knob, value)) tuned.push(`${knob.label || knob.id}: ${knobWords(knob, value)}`);
  }
  replaceCode(dest, files);
  const previous = readJson(path.join(dest, 'spec.json'), {});
  const kept = {
    ...(run.kind === 'page' ? { shell: keptShell(previous.shell, generated.shell, !previous.status || previous.status === 'draft') } : {}),
    ...(run.kind === 'shell' ? { default: Boolean(previous.default), slots: Array.isArray(generated.slots) ? generated.slots : previous.slots || [] } : {}),
  };
  const measured = run.kind === 'shell' ? getStoredRun(runId).variants.find((v) => v.id === variant)?.contentWidths : null;
  if (measured) kept.contentWidths = measured;
  const { carried, examples } = carryPersonExamples(generated, previous, run.personExamples);
  const { group: _generatedGroup, link: _link, builtInApp: _built, ...design } = { ...generated, ...(examples ? { examples } : {}) };
  const replaces = run.replaces ?? previous.replaces ?? previous.link;
  const nextSpec = { ...design, ...kept, ...keptGroup(previous), ...(replaces ? { replaces: { file: replaces.file, export: replaces.export, ...(replaces.access ? { access: replaces.access } : {}) } } : {}) };
  const uses = generated.uses && typeof generated.uses === 'object' && !Array.isArray(generated.uses) ? generated.uses : {};
  const standing = importedComponents(files, run.name).filter((n) => fs.existsSync(path.join(artifactDir('component', n), `${n}.tsx`)));
  nextSpec.uses = { ...uses, components: usedComponents(files, run.name, standing, uses.components) };
  saveSpec(run.kind, run.name, {
    ...nextSpec,
    status: 'approved',
    specDirty: false,
    approvedFrom: { run: runId, variant },
    builtAgainst: { ...stampFor(run.kind, files, nextSpec, run.name), ...(run.replaces?.hash ? { app: run.replaces.hash } : {}) },
  });
  const picked = getStoredRun(runId).variants.find((v) => v.id === variant);
  const found = (picked?.warnings || []).filter((w) => w.file === RENDERED).map((w) => ({ rule: w.rule, text: w.text }));
  const against = again || carried.length ? asOutdated(checkInputs(run.kind, run.name)) : checkInputs(run.kind, run.name);
  if (picked?.checked && picked.checkedTokens !== checkBasis()) against.tokens = null;
  if (against.source) against.source = null;
  saveChecks(run.kind, run.name, tuned.length ? [] : found, !tuned.length && Boolean(picked?.checked), against);
  const removed = dropOthers(runId, variant);
  logDecision({ action: 'approved', kind: run.kind, name: run.name, run: runId, variant, brief: run.brief, ...(again ? { again } : {}), ...(tuned.length ? { tuned } : {}), ...(removed.length ? { removed } : {}) });
  return { removed, tuned, ...(carried.length ? { carried } : {}) };
}

function dropOthers(runId, variant) {
  const stored = getStoredRun(runId);
  const removed = [];
  for (const v of stored.variants) {
    if (v.id === variant) {
      delete v.dropped;
      delete v.dismissed;
    }
    if (v.id === variant || isDropped(v)) continue;
    if (v.status === 'generating') Object.assign(v, { status: 'stopped', finishedAt: Date.now() });
    v.dropped = true;
    removed.push(v.id);
  }
  stored.approved = variant;
  stored.approvedAt = Date.now();
  saveStoredRun(stored);
  return removed;
}
