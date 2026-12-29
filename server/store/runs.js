import path from 'node:path';
import { isCurrentFinding, currentFindings } from '../checks/findings.js';
import { approveRefusal, choiceProblem, cleanChosen, withChoice } from '../rounds/decisions.js';
import { getRoot, repoRoot, prepareRoot, HttpError } from './root.js';
import { getTokens, compileTokens } from './tokens.js';
import { RUN_RE, checkRunId } from './names.js';
import { isObject, isRound, refuseUnreadable, runRel } from './unreadable.js';
import { hash, jsonEntry, readJsonShared, readJson, readText, writeJson, listDir } from './files.js';

export function chooseOption(runId, decision, variant) {
  if (!RUN_RE.test(String(runId || ''))) throw new HttpError(400, 'Bad run id.');
  let run;
  try {
    run = getRun(runId);
  } catch (e) {
    if (e.status === 409) throw e;
    throw new HttpError(400, `There is no round ${runId}.`);
  }
  const problem = choiceProblem(run, decision, variant);
  if (problem) throw new HttpError(problem.status, problem.error);
  if (run.combine?.state === 'working') throw new HttpError(409, 'Your picks are being combined. Stop that first to pick something else.');
  const chosen = withChoice(run, decision, variant);
  if (Object.keys(chosen).length) run.chosen = chosen;
  else delete run.chosen;
  delete run.combine;
  saveRun(run);
  return { ok: true, chosen };
}

const NOTE_MOST = 2000;

export function noteOption(runId, variant, note) {
  const run = getRun(checkRunId(runId));
  if (run.approved) throw new HttpError(409, `Round ${run.id} is decided: a variant of it was approved.`);
  const id = String(variant || '').toLowerCase();
  if (!run.variants.some((v) => v.id === id && v.status === 'ready')) throw new HttpError(409, `${id.toUpperCase() || 'That'} is not ready for a note yet.`);
  const said = String(note ?? '').replace(/\r\n?/g, '\n').trim();
  if (said.length > NOTE_MOST) throw new HttpError(400, `A note is at most ${NOTE_MOST} characters; this has ${said.length}.`);
  const { [id]: _was, ...rest } = run.yourNotes ?? {};
  const yourNotes = said ? { ...rest, [id]: said } : rest;
  if (Object.keys(yourNotes).length) run.yourNotes = yourNotes;
  else delete run.yourNotes;
  saveRun(run);
  return { ok: true, yourNotes };
}

export function noteOn(run, variant) {
  const id = String(variant || '').toLowerCase();
  const note = run?.yourNotes?.[id];
  if (typeof note !== 'string') return '';
  if (approveRefusal(run, id) && !Object.values(cleanChosen(run)).includes(id)) return '';
  return note;
}

const runFile = (id) => path.join(getRoot(), 'runs', checkRunId(id), 'run.json');

export const isDropped = (v) => v?.dropped === true;
export const isDismissed = (x) => Number(x?.dismissed) > 0;

const currentWarnings = (v) => (Array.isArray(v?.warnings) && !v.warnings.every(isCurrentFinding) ? { ...v, warnings: currentFindings(v.warnings) } : v);

const withCurrentWarnings = (stored) => (stored?.kind !== 'tokens' && Array.isArray(stored?.variants) && stored.variants.some((v) => v !== currentWarnings(v)) ? { ...stored, variants: stored.variants.map(currentWarnings) } : stored);

function shownDecisions(decisions, variants) {
  const offered = new Set(variants.filter((v) => !isDismissed(v)).map((v) => v.id));
  const optionsOf = (d) => (Array.isArray(d?.options) ? d.options : []);
  if (decisions.every((d) => optionsOf(d).every((o) => offered.has(o)))) return decisions;
  return decisions.map((d) => ({ ...d, options: optionsOf(d).filter((o) => offered.has(o)) })).filter((d) => d.options.length);
}

function withoutLostTwin(v, shown) {
  if (!v?.alike || shown.has(v.alike.like)) return v;
  const { alike: _lost, ...rest } = v;
  return rest;
}

function liveRun(stored) {
  const run = withCurrentWarnings(stored);
  if (!run || !Array.isArray(run.variants)) return run;
  const out = Array.isArray(run.decisions) ? { ...run, decisions: shownDecisions(run.decisions, run.variants) } : { ...run };
  const shown = run.variants.filter((v) => !isDropped(v));
  if (run.approved && run.kind !== 'tokens' && run.planned) out.planned = shown.length;
  if (shown.length === run.variants.length) return out;
  const ids = new Set(shown.map((v) => v.id));
  out.variants = shown.map((v) => withoutLostTwin(v, ids));
  if (!run.approved || run.kind === 'tokens') out.planned = Math.max(run.planned || 0, run.variants.length);
  if (Array.isArray(run.plan)) out.plan = run.plan.filter((p) => ids.has(p?.id));
  if (run.recommend && !ids.has(run.recommend.variant)) delete out.recommend;
  if (run.chosen) {
    out.chosen = Object.fromEntries(Object.entries(run.chosen).filter(([, id]) => ids.has(id)));
    if (!Object.keys(out.chosen).length) delete out.chosen;
  }
  if (run.recommends) {
    out.recommends = Object.fromEntries(Object.entries(run.recommends).filter(([, r]) => ids.has(r?.variant)));
    if (!Object.keys(out.recommends).length) delete out.recommends;
  }
  return out;
}

export function getStoredRun(id) {
  const run = readJson(runFile(id), null);
  if (!isRound(run)) {
    refuseUnreadable(runRel(id), isRound);
    throw new HttpError(404, 'Run not found.');
  }
  return { ...run, id };
}

export function getRun(id) {
  const run = getStoredRun(id);
  if (isDismissed(run)) throw new HttpError(404, 'Run not found.');
  return liveRun(run);
}

export function saveStoredRun(run) {
  if (readText(runFile(run.id))?.trim() !== '') refuseUnreadable(runRel(run.id), isRound);
  writeJson(runFile(run.id), run, { compact: true });
}

function keptPlan(stored, run, gone) {
  const hidden = stored.plan.filter((p) => gone.has(p?.id));
  const mine = (Array.isArray(run.plan) ? run.plan : []).filter((p) => !gone.has(p?.id));
  return hidden.length || Array.isArray(run.plan) ? [...mine, ...hidden].sort((x, y) => String(x.id).localeCompare(String(y.id))) : undefined;
}

export function saveRun(run) {
  const stored = readJsonShared(runFile(run.id), null);
  if (!Array.isArray(stored?.variants) || !Array.isArray(run.variants)) return saveStoredRun(run);
  const next = { ...run };
  if (isDismissed(stored)) next.dismissed = stored.dismissed;
  if (stored.decisions) next.decisions = stored.decisions;
  if (stored.planned) next.planned = Math.max(Number(run.planned) || 0, stored.planned);
  const dropped = stored.variants.filter(isDropped);
  if (!dropped.length) return saveStoredRun(next);
  if (!stored.planned) delete next.planned;
  const gone = new Set(dropped.map((v) => v.id));
  const before = new Map(stored.variants.map((v, i) => [v.id, { v, i }]));
  const twin = (v) => {
    const was = before.get(v.id)?.v.alike;
    return !v.alike && was && gone.has(was.like) ? { ...v, alike: was } : v;
  };
  next.variants = [...run.variants.filter((v) => !gone.has(v.id)).map(twin), ...structuredClone(dropped)]
    .map((v, i) => ({ v, r: before.get(v.id)?.i ?? stored.variants.length + i }))
    .sort((a, b) => a.r - b.r)
    .map((x) => x.v);
  if (Array.isArray(stored.plan)) {
    const plan = keptPlan(stored, run, gone);
    if (plan) next.plan = plan;
  }
  if (!('recommend' in run) && stored.recommend && gone.has(stored.recommend.variant)) next.recommend = stored.recommend;
  const hidden = Object.entries(stored.recommends || {}).filter(([, r]) => gone.has(r?.variant));
  if (hidden.length) next.recommends = { ...Object.fromEntries(hidden), ...(run.recommends || {}) };
  const hiddenPicks = Object.entries(stored.chosen || {}).filter(([, id]) => gone.has(id));
  if (hiddenPicks.length) next.chosen = { ...Object.fromEntries(hiddenPicks), ...(run.chosen || {}) };
  return saveStoredRun(next);
}

function scanRuns() {
  const base = path.join(getRoot(), 'runs');
  const out = [];
  for (const id of listDir(base)) {
    if (!RUN_RE.test(id)) continue;
    const entry = jsonEntry(path.join(base, id, 'run.json'));
    const run = entry?.ok ? entry.value : null;
    if (run?.kind !== 'system' && isRound(run)) out.push({ id, stamp: entry.load, run: run.id === id ? run : { ...run, id } });
  }
  return out.sort((a, b) => (a.run.createdAt < b.run.createdAt ? 1 : -1));
}

const shownRuns = () => scanRuns().filter((e) => !isDismissed(e.run));

export function listRuns(kind, name) {
  return listAllRuns().filter((r) => r.kind === kind && r.name === name);
}

export function listAllRuns() {
  return shownRuns().map((e) => liveRun(e.run));
}

const BEGUN = new Set(['ready', 'generating', 'error']);
const begun = (run) => run.variants.some((v) => BEGUN.has(v.status));
const askedAt = (run) => run.requestedAt ?? (Date.parse(run.createdAt) || 0);
const cutShort = (run) => !run.approved && !run.dismissed && run.variants.length > 0 && run.variants.every((v) => v.status === 'stopped');

export function openRounds(runs = listAllRuns()) {
  const usedLater = new Set(runs.flatMap((r) => (r.kind === 'tokens' ? (r.picks || []).filter((p) => p.runId !== r.id).map((p) => p.runId) : [])));
  const open = new Set();
  for (const list of Map.groupBy(runs, (r) => `${r.kind}/${r.name}`).values()) {
    const newest = list[0].kind === 'tokens' ? null : list.find(begun);
    if (newest && !newest.approved) open.add(newest);
    else if (cutShort(list[0]) && !list.some((r) => r.approved && (r.approvedAt ?? askedAt(r)) > askedAt(list[0]))) open.add(list[0]);
  }
  return runs.filter((r) => !r.dismissed && (open.has(r) || (r.kind === 'tokens' && begun(r) && !r.approved && !usedLater.has(r.id))));
}

export function listStoredRuns() {
  return scanRuns().map((e) => e.run);
}

const runVersions = new Map();
const MAX_VERSIONS = 64;
let runsBody = null;
let runView = null;

export function setRunView(view) {
  runView = typeof view === 'function' ? view : null;
  runsBody = null;
}

export const UNSENT_VARIANT_FIELDS = ['thinking', 'shotsSent', 'preamble', 'repair', 'repairUsage', 'looked', 'drawnWith', 'shape'];

function slimVariant(v) {
  if (!v || typeof v !== 'object' || !UNSENT_VARIANT_FIELDS.some((k) => k in v)) return v;
  const out = { ...v };
  for (const k of UNSENT_VARIANT_FIELDS) delete out[k];
  return out;
}

function slimRun(run) {
  if (!Array.isArray(run?.variants)) return run;
  const variants = run.variants.map(slimVariant);
  return variants.every((v, i) => v === run.variants[i]) ? run : { ...run, variants };
}

const asideIn = (run) => (run?.approved && Array.isArray(run.variants) ? run.variants.filter(isDropped).length : 0);

function viewRun(run) {
  const shown = slimRun(runView && run?.kind === 'tokens' ? runView(liveRun(run)) : liveRun(run));
  const aside = asideIn(run);
  return aside ? { ...shown, aside } : shown;
}

const leftOf = (run, v) => (isDropped(v) && !isDismissed(v) ? 'unpicked' : isDismissed(v) || isDismissed(run) ? 'dismissed' : null);

function pastRun(stored) {
  const { draft: _draft, ...run } = slimRun(runView && stored.kind === 'tokens' ? runView(stored) : withCurrentWarnings(stored));
  const variants = run.variants.map((v) => ({ v, left: leftOf(stored, v) })).filter((x) => x.left).map(({ v, left }) => ({ ...v, left }));
  const ids = new Set(variants.map((v) => v.id));
  return { ...run, variants, ...(Array.isArray(run.plan) ? { plan: run.plan.filter((p) => ids.has(p?.id)) } : {}) };
}

export function pastOptions({ kind, name } = {}) {
  return { rounds: listStoredRuns().filter((run) => (!kind || (run.kind === kind && run.name === name)) && (isDismissed(run) || run.variants.some(isDropped))).map(pastRun) };
}

export function runsSince(since) {
  const tokens = getTokens().hash;
  const entries = shownRuns().map((e) => (e.run?.kind === 'tokens' ? { ...e, stamp: `${e.stamp}:${tokens}` } : e));
  const stamps = new Map(entries.map((e) => [e.id, e.stamp]));
  const version = hash(`${getRoot()}\n${entries.map((e) => `${e.id}=${e.stamp}`).join('\n')}`);
  if (!runVersions.has(version)) {
    if (runVersions.size >= MAX_VERSIONS) runVersions.delete(runVersions.keys().next().value);
    runVersions.set(version, stamps);
  }
  if (since && since === version) return { version, unchanged: true };
  const before = since ? runVersions.get(since) : null;
  if (before) {
    return { version, ids: entries.map((e) => e.id), changed: entries.filter((e) => before.get(e.id) !== e.stamp).map((e) => viewRun(e.run)) };
  }
  return { version, runs: entries.map((e) => viewRun(e.run)) };
}

export function runsSinceText(since) {
  const out = runsSince(since);
  if (!out.runs) return JSON.stringify(out);
  if (runsBody?.version !== out.version) runsBody = { version: out.version, text: JSON.stringify(out) };
  return runsBody.text;
}

export const isGenerating = () => listAllRuns().some((r) => (r.variants || []).some((v) => v.status === 'generating'));

export function init() {
  prepareRoot(getRoot(), { connected: Boolean(repoRoot()) });
  compileTokens();
  recoverRuns();
}

export function recoverRuns() {
  const base = path.join(getRoot(), 'runs');
  for (const id of listDir(base)) {
    if (!RUN_RE.test(id)) continue;
    const run = readJsonShared(path.join(base, id, 'run.json'), null);
    if (!isRound(run) || !Array.isArray(run.variants) || !run.variants.some((v) => v?.status === 'generating')) continue;
    const variants = run.variants.map((v) => (v?.status === 'generating' ? { ...v, status: 'stopped', finishedAt: Date.now() } : v));
    saveStoredRun({ ...run, variants, id });
  }
}
