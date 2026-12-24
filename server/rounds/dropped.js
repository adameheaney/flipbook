import fs from 'node:fs';
import path from 'node:path';
import * as S from '../store.js';
import { nounOf } from '../kinds.js';
import { removeInside, staysIn } from '../paths.js';

export function pickedVariants(runs = S.listStoredRuns()) {
  const out = new Map();
  for (const r of runs) {
    if (!r) continue;
    for (const p of Array.isArray(r.picks) ? r.picks : []) {
      const key = `${p?.runId}/${p?.variant}`;
      if (typeof p?.runId === 'string' && typeof p?.variant === 'string' && p.runId !== r.id && !out.has(key)) out.set(key, r);
    }
  }
  return out;
}

const variantsOf = (run) => (Array.isArray(run?.variants) ? run.variants : []);
const deletable = (run, v) => typeof v?.id === 'string' && S.VARIANT_ID_RE.test(v.id) && S.RUN_RE.test(String(run.id));

export function droppedVariants(recorded = new Set(), picked = pickedVariants(), runs = S.listStoredRuns()) {
  const out = [];
  for (const r of runs) {
    for (const v of variantsOf(r)) {
      const key = `${r.id}/${v.id}`;
      if (!S.isDropped(v) || v.id === r.approved || picked.has(key) || recorded.has(key) || recorded.has(`${r.id}/run.json`) || !deletable(r, v)) continue;
      out.push({ runId: r.id, variant: v.id, left: S.isDismissed(v) ? 'dismissed' : 'unpicked' });
    }
  }
  return out;
}

export function cleanable({ variants = new Set(), runs = new Set() } = {}) {
  const stored = S.listStoredRuns();
  let rounds = stored.filter((r) => S.isDismissed(r) && S.RUN_RE.test(String(r.id)) && !runs.has(r.id));
  let picked = new Map();
  for (let was = -1; was !== rounds.length; ) {
    was = rounds.length;
    const going = new Set(rounds.map((r) => r.id));
    picked = pickedVariants(stored.filter((r) => !going.has(r.id)));
    rounds = rounds.filter((r) => !variantsOf(r).some((v) => picked.has(`${r.id}/${v.id}`)));
  }
  return { rounds: rounds.map((r) => r.id), variants: droppedVariants(variants, picked, stored.filter((r) => !S.isDismissed(r))) };
}

function roundWords(run) {
  if (S.isDismissed(run)) return run.kind === 'tokens' ? 'A dismissed tokens round' : `A dismissed round of ${run.name}`;
  const runs = S.listRuns(run.kind, run.name);
  const at = runs.findIndex((r) => r.id === run.id);
  return at < 0 ? 'A later round' : `Round ${runs.length - at}`;
}

export function refusePicked(runId, ids, { forGood = false } = {}) {
  const picked = pickedVariants(forGood ? S.listStoredRuns() : S.listAllRuns());
  for (const id of ids) {
    const by = picked.get(`${runId}/${id}`);
    if (!by) continue;
    const round = roundWords(by);
    const which = /^Round /.test(round) ? round.toLowerCase() : 'that round';
    throw new S.HttpError(409, `${round} was made from variant ${id.toUpperCase()}. ${forGood ? 'Delete' : 'Dismiss'} ${which} first, or keep ${id.toUpperCase()}.`);
  }
}

export function refuseDismissed(runId, variantId) {
  let run;
  try {
    run = S.getStoredRun(S.checkRunId(String(runId || '')));
  } catch {
    return;
  }
  if (S.isDismissed(run)) throw new S.HttpError(409, 'That round was dismissed, so nothing was saved. Do not write it again unless the person brings it back or asks for a new round.');
  if (S.isDismissed(variantsOf(run).find((v) => v.id === variantId))) throw new S.HttpError(409, `Variant ${String(variantId).toUpperCase()} was dismissed, so nothing was saved. Do not write it again unless the person brings it back.`);
}

export const madeBefore = (run, other) => Date.parse(run.createdAt) <= Number(other.dismissed);

function refuseLinked(dir) {
  if (!staysIn(S.getRoot(), path.dirname(dir))) throw new S.HttpError(409, `${path.dirname(dir)} is a link to a folder outside the workspace, so nothing was deleted.`);
}

export function removeVariants(runId, ids) {
  const run = S.getStoredRun(runId);
  const gone = run.variants.filter((v) => ids.includes(v.id)).map((v) => v.id);
  const kept = run.variants.filter((v) => !gone.includes(v.id));
  if (!gone.length || !kept.length) return [];
  for (const id of gone) refuseLinked(S.variantDir(runId, id));
  run.planned = Math.max(run.planned || 0, run.variants.length);
  run.variants = kept;
  if (run.plan) run.plan = run.plan.filter((p) => !gone.includes(p.id));
  for (const x of run.variants) if (gone.includes(x.alike?.like)) delete x.alike;
  if (gone.includes(run.recommend?.variant)) delete run.recommend;
  for (const key of ['recommends', 'chosen']) {
    if (!run[key]) continue;
    run[key] = Object.fromEntries(Object.entries(run[key]).filter(([, x]) => !gone.includes(x?.variant ?? x)));
    if (!Object.keys(run[key]).length) delete run[key];
  }
  S.saveStoredRun(run);
  for (const id of gone) {
    removeInside(S.getRoot(), S.variantDir(runId, id));
    S.forgetTree(S.variantDir(runId, id));
  }
  S.logDecision({ action: 'variants-removed', kind: run.kind, name: run.name, run: runId, variants: gone });
  return gone;
}

function handOnDraft(run) {
  if (!run.draft) return;
  const next = S.listStoredRuns().find((r) => r.id !== run.id && r.kind === run.kind && r.name === run.name && S.isDismissed(r) && !r.draft && madeBefore(r, run));
  if (next) S.saveStoredRun({ ...S.getStoredRun(next.id), draft: run.draft });
}

export function removeRound(runId) {
  const run = S.getStoredRun(runId);
  const dir = path.join(S.getRoot(), 'runs', run.id);
  refuseLinked(dir);
  handOnDraft(run);
  removeInside(S.getRoot(), dir);
  S.forgetTree(dir);
  S.logDecision({ action: 'round-removed', kind: run.kind, name: run.name, run: run.id, brief: run.brief });
}

export function homeProblem(run) {
  if (run.kind === 'tokens') return null;
  const homes = S.itemHomes(run.name);
  const own = homes.find((h) => h.kind === run.kind && h.name === run.name);
  const other = homes.find((h) => h !== own);
  if (own) return null;
  return other ? { taken: true, text: `The name ${run.name} now belongs to the ${nounOf(other.kind)} ${other.name}.` } : { taken: false, text: `${run.name} is no longer in the workspace.` };
}
