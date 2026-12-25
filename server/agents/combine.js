import path from 'node:path';
import * as S from '../store.js';
import { isItemKind, nounOf } from '../kinds.js';
import { onWorkspaceChange } from '../workspace.js';
import { cleanChosen, codeOf } from '../rounds/decisions.js';
import { tunedKnobs } from '../rounds/knobCarry.js';
import { knobWords } from '../rounds/knobs.js';
import { dismissRun, dropCopy, startCombined } from '../rounds/generate.js';
import { agentEvents } from '../mcp/agentState.js';
import { withTuning } from '../mcp/selection.js';
import { breaksOf, broken, editOnce, isAlive, slashed } from './edit.js';
import { oneLine } from './headless.js';
import { commentable } from './index.js';
import { agentFor, modelFor } from './models.js';

export const COMBINE_LIMIT_MS = 20 * 60 * 1000;
const LOST_MS = 3 * COMBINE_LIMIT_MS;
const NO_AGENT = 'No connected agent can combine your picks. Connect Claude Code or Codex in Settings.';
const CANNOT = /^\W*CANNOT\b\W*/;

const working = new Map();

const tell = () => agentEvents()?.broadcast({ topics: ['runs'] });
const isWorking = (run) => run?.combine?.state === 'working';
const isElsewhere = ({ pid, at }) => pid !== process.pid && isAlive(pid) && Date.now() - at < LOST_MS;

export function refuseWhileCombining(runId) {
  if ([...working.values()].some((job) => job.from === runId || job.runId === runId)) throw new S.HttpError(409, 'Your picks are being combined. Wait until that is done, or stop it.');
}

function note(runId, combine, into = '') {
  let run;
  try {
    run = S.getStoredRun(runId);
  } catch {
    return;
  }
  if (into && run.combine?.into !== into) return;
  if (combine) run.combine = combine;
  else delete run.combine;
  S.saveStoredRun(run);
  tell();
}

function drop(runId) {
  dropCopy(runId);
  try {
    dismissRun(runId);
  } catch {
  }
}

function picksToCombine(runId) {
  const run = S.getRun(S.checkRunId(String(runId || '')));
  if (!isItemKind(run.kind) || !run.decisions?.length) throw new S.HttpError(400, 'That round asks no questions, so it has no picks to combine.');
  if (run.approved) throw new S.HttpError(409, 'That round is decided: a variant of it was approved.');
  if (working.has(run.id) || (isWorking(run) && isElsewhere(run.combine))) throw new S.HttpError(409, 'Your picks are being combined already.');
  const chosen = cleanChosen(run);
  const picks = run.decisions.map((d) => ({ decision: d, variant: chosen[String(d.n)] }));
  if (picks.some((p) => !p.variant)) throw new S.HttpError(409, 'Pick an option for every question first.');
  if (picks.length < 2) throw new S.HttpError(400, 'One pick has nothing to be combined with.');
  if (picks.some((p) => p.decision.fidelity === 'layout')) throw new S.HttpError(400, 'A layout is designed in full in your agent’s own chat. Copy the request into it instead.');
  if (picks.some((p) => run.variants.find((v) => v.id === p.variant)?.status !== 'ready')) throw new S.HttpError(409, 'One of your picks is not ready.');
  S.refuseWhileChanging(run.id);
  if (isWorking(run)) drop(run.combine.into);
  return { run, picks: picks.map((p) => withKnobs(run, p)) };
}

function withKnobs(run, pick) {
  const { knobs } = withTuning({ runId: run.id, variant: pick.variant });
  const tuned = knobs ? tunedKnobs({ knobs }, S.readJson(path.join(S.variantDir(run.id, pick.variant), 'spec.json'), {})) : [];
  return { ...pick, tuned: tuned.map((k) => `${k.label} (--knob-${k.id}) to ${knobWords(k.knob, k.to)}`) };
}

const saidOf = (run, variant) => S.noteOn(run, variant).trim();

export function combineRequest(run, picks, { dir, root }) {
  const [first, ...others] = picks;
  const about = ({ decision, variant }) => `${codeOf(variant)}, for ${JSON.stringify(decision.name)}${decision.question ? ` (${decision.question})` : ''}${decision.part ? `, the part marked data-part="${decision.part}"` : ''}`;
  const noted = ({ variant, tuned = [] }) => `${saidOf(run, variant) ? `\n  The person's note on it: ${JSON.stringify(saidOf(run, variant))}` : ''}${tuned.length ? `\n  The person tuned it, so make these the defaults of its knobs, in the CSS and in spec.json: ${tuned.join('; ')}.` : ''}`;
  return `Combine what a person picked in Flipbook into one design. They answered ${picks.length} questions about the ${nounOf(run.kind)} ${run.name}. Each answer is a whole design, and it differs from the others in the part its question is about.

Your files are in ${slashed(dir)}: ${run.name}.tsx, ${run.name}.demo.tsx, ${run.name}.css, spec.json and what they need. They start as a copy of the first pick, so its part is there already:
- ${about(first)}.${noted(first)}

Bring in the part of each other pick, and only that part. Read these files and leave them as they are:
${others.map((p) => `- ${about(p)}. Its files are in ${slashed(S.variantDir(run.id, p.variant))}.${noted(p)}`).join('\n')}

The tokens are in ${slashed(root)}/tokens.css.

${RULES}`;
}

const RULES = `The result reads as one design, not pieces side by side: where two picks touch, make spacing, wording and behavior agree. Follow the person's notes. Where a part brings examples, states, props or knobs, bring them into spec.json and the demo file too, and keep the ones already there. Remove code nothing uses anymore. Add nothing nobody picked. Edit files in your folder only. Colors, type, spacing and motion come from the tokens: use var() with a name from tokens.css, never a raw value. Keep it working in light and dark. What is imported from "@ds/..." or "@app/..." is shared with other designs, so never change it. Nobody can answer a question.
End with one or two plain sentences, under 40 words, for a person who does not read code: what the design now has from each pick. No file names, no code, no em dashes. If your files already have every part, say that. If you cannot combine them, change nothing, start with the word CANNOT and say why in the same way.`;

const fixRequest = (problem) => `The combined design cannot be drawn:
${problem}

Fix that and keep every pick's part. ${RULES}`;

const alike = (run, picks) => new Set(picks.map((p) => S.printOf(S.readFolderWhole(S.variantDir(run.id, p.variant))))).size === 1 && !picks.some((p) => p.tuned.length || saidOf(run, p.variant));

export function combinePicks({ runId }, given = {}) {
  const { run, picks } = picksToCombine(runId);
  const same = alike(run, picks);
  const agent = same ? null : agentFor('comments', given);
  if (!same && !agent) throw new S.HttpError(409, NO_AGENT);
  if (agent) commentable(agent.id, given);
  const list = picks.map(({ decision, variant }) => withTuning({ runId: run.id, variant, note: [`Take its ${decision.name}.`, saidOf(run, variant)].filter(Boolean).join(' ') }));
  const made = startCombined(run, list, `Combine the picks: ${picks.map((p) => `${codeOf(p.variant)} (${p.decision.name})`).join(', ')}.`);
  const variant = made.variants[0].id;
  const job = { from: run.id, runId: made.id, variant, root: S.getRoot(), dir: S.variantDir(made.id, variant), given, agent, stop: () => {}, free: S.markChanging(made.id, variant) };
  working.set(run.id, job);
  note(run.id, { state: 'working', into: made.id, agent: agent?.name ?? 'Flipbook', pid: process.pid, at: Date.now() });
  job.over = work(job, run, picks).finally(() => {
    job.free();
    if (working.get(run.id) === job) working.delete(run.id);
    tell();
  });
  return { ok: true, into: made.id };
}

async function work(job, run, picks) {
  const here = () => job.root === S.getRoot();
  const fail = (said) => {
    if (!here()) return;
    if (!job.keep) drop(job.runId);
    note(job.from, said ? { state: 'failed', said: oneLine(said) } : null, job.runId);
  };
  const isThere = () => {
    try {
      return Boolean(S.getRun(job.runId));
    } catch {
      return false;
    }
  };
  let drawn = false;
  try {
    const had = picks.flatMap((p) => breaksOf(run.id, p.variant));
    const id = job.agent?.id;
    const ask = id && { id, model: modelFor('comments', id), limit: COMBINE_LIMIT_MS };
    const answer = !ask ? { said: 'They were one design already, so nothing had to change.' } : await editOnce(job, { ...ask, session: '', input: combineRequest(run, picks, job) });
    if (!here()) return;
    if (job.stopped) return fail('');
    if (answer.failed) return fail(answer.failed);
    if (CANNOT.test(answer.said)) return fail(answer.said.replace(CANNOT, '') || 'Your agent could not combine these picks.');
    const notes = { notes: `Your picks together: ${oneLine(answer.said) || 'The parts you picked, in one design.'}` };
    let problem = await broken(job, had, notes);
    if (problem && answer.session && here() && isThere() && !job.stopped) {
      const fixed = await editOnce(job, { ...ask, session: answer.session, input: fixRequest(problem) });
      if (here() && !job.stopped && !fixed.failed) problem = await broken(job, had, notes);
    }
    if (!here()) return;
    if (job.stopped) return fail('');
    if (problem) return fail('The combined design could not be drawn, so it was not kept.');
    drawn = true;
    note(job.from, null, job.runId);
  } catch (e) {
    try {
      if (drawn) note(job.from, null, job.runId);
      else fail(job.stopped ? '' : e.message);
    } catch {
    }
  }
}

function halt(job, keep = false) {
  if (job.stopped) return;
  Object.assign(job, { stopped: true, keep });
  job.stop();
}

function settle(run) {
  drop(run.combine.into);
  note(run.id, { state: 'failed', said: 'It was cut off before your agent was done.' });
}

export async function stopCombine({ runId }) {
  const run = S.getRun(S.checkRunId(String(runId || '')));
  const job = working.get(run.id);
  if (job) {
    halt(job);
    await job.over;
  } else if (isWorking(run)) {
    drop(run.combine.into);
    note(run.id, null);
  }
  return { ok: true };
}

export async function stopCombineInto(runId) {
  const job = [...working.values()].find((j) => j.runId === runId);
  if (!job) return;
  halt(job, true);
  await job.over;
}

export function stopAllCombines() {
  for (const job of working.values()) halt(job);
}

export function settleLostCombines() {
  for (const run of S.listStoredRuns()) {
    if (!isWorking(run) || working.has(run.id)) continue;
    if (!isElsewhere(run.combine)) settle(run);
  }
}

onWorkspaceChange(() => {
  stopAllCombines();
  working.clear();
  settleLostCombines();
});
