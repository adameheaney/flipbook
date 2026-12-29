import fs from 'node:fs';
import path from 'node:path';
import * as S from '../store.js';
import { withDerived } from '../rounds/tokenRound.js';
import { ITEM_KINDS, nounOf } from '../kinds.js';
import { currentFindings } from '../checks/lint.js';
import { tokenCheckWords } from './rounds.js';
import { entryLine } from './guide.js';
import { kindOf, ok, fail, aNounOf, folderWord, fileList, kindWord } from './kit.js';
import { roundSummary } from './overview.js';
import { editDistance } from '../text.js';
import { handOver } from '../app/guide.js';
import { builtState } from '../app/builtState.js';

function namesIn(base) {
  try {
    return fs.readdirSync(base);
  } catch {
    return [];
  }
}

const isItem = (base, name) => S.NAME_RE.test(name) && fs.existsSync(path.join(base, name, 'spec.json'));

function itemNames(kind) {
  const base = path.join(S.getRoot(), S.KIND_DIR[kind]);
  return namesIn(base).filter((name) => isItem(base, name));
}

function itemMissing(kind, name) {
  const base = path.join(S.getRoot(), S.KIND_DIR[kind]);
  if (namesIn(base).includes(name) && isItem(base, name)) return '';
  const all = ITEM_KINDS.flatMap((k) => itemNames(k).map((n) => ({ kind: k, name: n })));
  const elsewhere = all.find((i) => i.name === name);
  if (elsewhere) return `${name} is not ${aNounOf(kind)}: it is ${aNounOf(elsewhere.kind)}. Read it with kind "${kindWord(elsewhere.kind)}".`;
  const lower = name.toLowerCase();
  const reach = name.length < 4 ? 0 : name.length < 7 ? 1 : 2;
  const close = all
    .map((i) => ({ ...i, d: i.name.toLowerCase() === lower ? 0 : editDistance(i.name.toLowerCase(), lower) }))
    .filter((i) => i.d <= reach)
    .sort((a, b) => a.d - b.d || (a.kind === kind ? 0 : 1) - (b.kind === kind ? 0 : 1))[0];
  if (close) return `${name} not found. If you meant the ${nounOf(close.kind)} ${close.name}, read it with kind "${kindWord(close.kind)}" and name "${close.name}"; a new item is made with flipbook_start_round.`;
  return `${name} not found: no component, scene or app shell has that name. flipbook_overview lists what the workspace has.`;
}

function inTheApp(art) {
  const state = builtState(art);
  const { file, export: name } = art.spec.link ?? {};
  if (state === 'live') return { inTheApp: `This is the app's own ${file} (${name}). Make small changes there.` };
  if (state === 'standIn') return { inTheApp: `Drawn from the stand-in for the app's ${file}. Make small changes in both.` };
  if (state === 'gone' && !file) return { inTheApp: `The app no longer has ${art.spec.builtInApp.file}, where this page was built. This is how it was designed. When it moved, call flipbook_library with action "built" again, with its new file in builtAt and keepDesign.` };
  if (state === 'gone') return { inTheApp: `The app no longer has ${file} (${name}). When it moved, flipbook_library with action "add" and no ids follows it.` };
  if (state === 'built') return { inTheApp: `The app has this page in ${art.spec.builtInApp.file}, which could not be linked (${art.spec.builtInApp.why}). This is how it was designed, not how it is now: for that, read the app's file, and make small changes there.` };
  return state === 'waiting' ? { inTheApp: `Not built yet. When the person asks for that: ${handOver(art.kind)}` } : {};
}

export function read(args) {
  if (args.what) return fail('Read the workspace files themselves: tokens.css (one token per line, roles first) or tokens.json, standards.json, product.md and design-brief.md, in ' + folderWord(S.getRoot()) + '.');
  if (args.runId) {
    const run = S.getRun(S.checkRunId(String(args.runId)));
    if (run.kind === 'tokens') return readTokenRound(run, args.variant);
    if (!args.variant) return ok({ round: roundSummary(run), brief: run.brief, picks: run.picks, plan: (run.plan || []).filter((p) => run.variants.some((v) => v.id === p.id)), folders: Object.fromEntries(run.variants.map((v) => [v.id, folderWord(S.variantDir(run.id, v.id))])) });
    const v = run.variants.find((x) => x.id === String(args.variant).toLowerCase());
    if (!v) return fail(`The round has no variant ${args.variant}.`);
    const dir = S.variantDir(run.id, v.id);
    S.refuseOutside(dir);
    return ok({ round: run.id, kind: run.kind, name: run.name, variant: v.id, status: v.status, notes: v.notes || '', warnings: currentFindings(v.warnings), checked: Boolean(v.checked), folder: folderWord(dir), files: fileList(dir) });
  }
  if (args.kind && args.name) {
    const kind = kindOf(args.kind);
    const name = S.checkName(String(args.name));
    const missing = itemMissing(kind, name);
    if (missing) return fail(missing);
    const art = S.getArtifact(kind, name);
    const dir = S.artifactDir(kind, art.name);
    return ok({ kind, name: art.name, status: art.spec.status || 'draft', needsReview: art.stale.map((r) => r.text), checks: S.checksState(kind, art.name), folder: folderWord(dir), files: fileList(dir), ...inTheApp(art) });
  }
  return fail('Say what to read: kind and name for an item, or runId (and variant) for a round. Read files in the workspace directly.');
}

function readTokenRound(run, variant) {
  const derived = withDerived(run);
  const showcase = (derived.showcase || []).map(entryLine);
  if (!variant) return ok({ round: roundSummary(run), brief: run.brief, picks: run.picks, plan: run.plan || [], showcase });
  const v = derived.variants.find((x) => x.id === String(variant).toLowerCase());
  if (!v) return fail(`The round has no variant ${variant}.`);
  const plan = run.plan?.find((p) => p.id === v.id);
  return ok({ round: run.id, kind: 'tokens', variant: v.id, status: v.status, ...(plan ? { name: plan.name, idea: plan.idea } : {}), tokens: v.tokens || null, changes: v.changes || [], notes: v.notes || '', showcase, checks: tokenCheckWords(derived, v), ...(v.error ? { error: v.error } : {}) });
}
