import path from 'node:path';
import * as S from '../store.js';
import { isItemKind, nounOf } from '../kinds.js';
import { onWorkspaceChange } from '../workspace.js';
import { approveRefusal, cleanChosen, codeOf } from '../rounds/decisions.js';
import { tunedKnobs } from '../rounds/knobCarry.js';
import { knobWords } from '../rounds/knobs.js';
import { dismissRun, dropCopy, failVariant, startCombined } from '../rounds/generate.js';
import { removeVariants } from '../rounds/dropped.js';
import { agentEvents } from '../mcp/agentState.js';
import { withTuning } from '../mcp/selection.js';
import { breaksOf, broken, editOnce, isAlive, slashed } from './edit.js';
import { oneLine } from './headless.js';
import { commentable } from './index.js';
import { agentFor, modelFor } from './models.js';

export const COMBINE_LIMIT_MS = 20 * 60 * 1000;
const LOST_MS = 3 * COMBINE_LIMIT_MS;
const NO_AGENT = 'No connected agent can combine your picks. Connect Claude Code or Codex in Settings.';
const NONE_TO_ASK = 'No connected agent can draw this. Connect Claude Code or Codex in Settings.';
const ASK_MOST = 3;
const NAMED = /^[A-Z][\w -]{1,22}: \S/;
const CANNOT = /^\W*CANNOT\b\W*/;

const working = new Map();

const tell = () => agentEvents()?.broadcast({ topics: ['runs'] });
const isWorking = (run) => run?.combine?.state === 'working';
const isElsewhere = ({ pid, at }) => pid !== process.pid && isAlive(pid) && Date.now() - at < LOST_MS;

const BUSY = { combine: 'Your picks are being combined', ask: 'Your change is being drawn' };
const busyWith = (ask) => (ask ? BUSY.ask : BUSY.combine);

export function refuseWhileCombining(runId) {
  const job = [...working.values()].find((j) => j.from === runId || j.runId === runId);
  if (job) throw new S.HttpError(409, `${busyWith(job.ask)}. Wait until that is done, or stop it.`);
}

function refuseTwice(run) {
  if (working.has(run.id) || (isWorking(run) && isElsewhere(run.combine))) throw new S.HttpError(409, `${busyWith(run.combine?.ask)} already.`);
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
  refuseTwice(run);
  const chosen = cleanChosen(run);
  const picks = run.decisions.map((d) => ({ decision: d, variant: chosen[String(d.n)] }));
  if (picks.some((p) => !p.variant)) throw new S.HttpError(409, 'Pick an option for every question first.');
  if (picks.length < 2) throw new S.HttpError(400, 'One pick has nothing to be combined with.');
  if (picks.some((p) => p.decision.fidelity === 'layout')) throw new S.HttpError(400, 'A layout is designed in full in your agent’s own chat. Copy the request into it instead.');
  if (picks.some((p) => run.variants.find((v) => v.id === p.variant)?.status !== 'ready')) throw new S.HttpError(409, 'One of your picks is not ready.');
  S.refuseWhileChanging(run.id);
  if (isWorking(run)) settle(run);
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
  const together = (answer) => `Your picks together: ${answer || 'The parts you picked, in one design.'}`;
  return launch(run, made, { given, agent }, {
    had: picks.flatMap((p) => breaksOf(run.id, p.variant)),
    request: (job) => combineRequest(run, picks, job),
    fix: fixRequest,
    notes: together,
    cannot: 'Your agent could not combine these picks.',
    lost: 'The combined design could not be drawn, so it was not kept.',
  });
}

export function askRequest(run, pick, text, { dir, root, others = [], of = 1 }) {
  const about = (v) => `- ${codeOf(v.id)}${NAMED.test(v.notes ?? '') ? `, ${v.notes.split(':')[0]}` : ''}: ${slashed(S.variantDir(run.id, v.id))}`;
  const rest = run.variants.filter((v) => v.id !== pick.variant && v.status === 'ready');
  return `Draw the next version of a design from what a person asked for in Flipbook. The design is the ${nounOf(run.kind)} ${run.name}, option ${codeOf(pick.variant)}.

What they asked for:
${text}

Your files are in ${slashed(dir)}: ${run.name}.tsx, ${run.name}.demo.tsx, ${run.name}.css, spec.json and what they need. They start as a copy of option ${codeOf(pick.variant)}.
${pick.tuned.length ? `The person tuned it: ${pick.tuned.join('; ')}. Flipbook sets those values itself, so keep these knobs.\n` : ''}${rest.length ? `\nThe other options of the same round, to read when they mention one. Leave them as they are:\n${rest.map(about).join('\n')}\n` : ''}${of > 1 ? `\nThey want ${of} options to choose from, each answering what they asked in its own way. ${others.length ? `Already drawn, so read them and take a clearly different way: ${others.map(slashed).join(', ')}.` : 'This is the first: take the way you would recommend.'}\n` : ''}
What the round is about: ${JSON.stringify(String(run.brief || '').slice(0, BRIEF_MOST))}
Read ${slashed(root)}/tokens.css for the tokens, and product.md, design-brief.md and standards.json in ${slashed(root)} when they are there: what the product is, the direction, and the rules to follow.

${ASK_RULES}`;
}

const BRIEF_MOST = 4000;

const ASK_RULES = `Do what they asked, and keep what they did not mention. Edit files in your folder only. When the change touches examples, states, props or knobs, update spec.json and the demo file too. Remove code nothing uses anymore. Colors, type, spacing and motion come from the tokens: use var() with a name from tokens.css, never a raw value. Keep it working in light and dark. What is imported from "@ds/..." or "@app/..." is shared with other designs, so never change it. Nobody can answer a question.
End with a name of one to three plain words for this version, a colon, then one or two plain sentences, under 40 words, for a person who does not read code: what is different now. Such as "Calm header: The bar is gone, and the count of late orders sits beside the title." Say only what looks or works differently: nothing about files, specs, props, or what you did or did not check, since Flipbook checks it. No code, no em dashes. If you cannot do it or the request is not clear, change nothing, start with the word CANNOT and say why.`;

const fixAsked = (problem) => `Your design cannot be drawn:
${problem}

Fix that and keep the change. ${ASK_RULES}`;

export function askFor({ runId, variant, text, count }, given = {}) {
  const run = S.getRun(S.checkRunId(String(runId || '')));
  if (!isItemKind(run.kind)) throw new S.HttpError(400, 'Flipbook cannot ask for a change to tokens. Copy the request into your agent’s chat instead.');
  if (run.approved) throw new S.HttpError(409, 'That round is decided: a variant of it was approved.');
  refuseTwice(run);
  const id = String(variant || '').toLowerCase();
  if (run.variants.find((v) => v.id === id)?.status !== 'ready') throw new S.HttpError(409, `${codeOf(id) || 'That'} is not ready yet.`);
  if (approveRefusal(run, id)) throw new S.HttpError(400, 'That round asks questions. What you write goes along with your picks.');
  if (!String(text ?? '').trim()) throw new S.HttpError(400, 'Say what to change.');
  refuseWhileCombining(run.id);
  S.refuseWhileChanging(run.id);
  const agent = agentFor('comments', given);
  if (!agent) throw new S.HttpError(409, NONE_TO_ASK);
  commentable(agent.id, given);
  const many = Math.min(ASK_MOST, Math.max(1, Math.round(Number(count)) || 1));
  const asked = S.noteOption(run.id, id, text).yourNotes[id];
  if (isWorking(run)) settle(run);
  const from = S.getRun(run.id);
  const pick = withKnobs(from, { variant: id });
  const made = startCombined(from, [withTuning({ runId: run.id, variant: id, note: asked })], asked, many);
  return launch(from, made, { given, agent, ask: id }, {
    had: breaksOf(run.id, id),
    request: (job) => askRequest(from, pick, asked, { ...job, of: many }),
    fix: fixAsked,
    notes: (answer) => (NAMED.test(answer) ? answer : `What you asked: ${answer || asked}`),
    cannot: 'Your agent could not draw this.',
    lost: 'It could not be drawn, so it was not kept.',
    done: () => forgetAsk(run.id, id, asked),
  });
}

function forgetAsk(runId, variant, asked) {
  const run = S.getStoredRun(runId);
  if (run.approved || run.yourNotes?.[variant] !== asked) return;
  delete run.yourNotes[variant];
  if (!Object.keys(run.yourNotes).length) delete run.yourNotes;
  S.saveStoredRun(run);
}

function launch(run, made, { given, agent, ask }, how) {
  const all = made.variants.map((v) => v.id);
  const marks = [...all.map((v) => S.markChanging(made.id, v)), ...(ask ? [S.markChanging(run.id, ask)] : [])];
  const job = { from: run.id, runId: made.id, root: S.getRoot(), given, agent, how, all, drawn: [], tried: 0, stop: () => {}, ...(ask ? { ask } : {}) };
  working.set(run.id, job);
  note(run.id, state(job));
  job.over = work(job).finally(() => {
    for (const free of marks) free();
    if (working.get(run.id) === job) working.delete(run.id);
    tell();
  });
  return { ok: true, into: made.id };
}

const state = (job) => ({ state: 'working', into: job.runId, agent: job.agent?.name ?? 'Flipbook', pid: process.pid, at: Date.now(), ...(job.ask ? { ask: job.ask, done: [...job.drawn], tried: job.tried, of: job.all.length } : {}) });
const failure = (said, ask) => ({ state: 'failed', said: oneLine(said), ...(ask ? { ask } : {}) });

async function work(job) {
  const here = () => job.root === S.getRoot();
  let why = '';
  for (const variant of job.all) {
    if (job.stopped || !here()) break;
    Object.assign(job, { variant, dir: S.variantDir(job.runId, variant), others: job.drawn.map((v) => S.variantDir(job.runId, v)) });
    let wrong;
    try {
      wrong = await drawOne(job, here);
    } catch (e) {
      wrong = e.message;
    }
    if (job.stopped || !here()) break;
    job.tried += 1;
    if (wrong) {
      why ||= wrong;
      if (job.all.length > 1) quietly(() => failVariant(job.runId, variant, oneLine(wrong)));
    } else job.drawn.push(variant);
    if (job.ask) quietly(() => note(job.from, state(job), job.runId));
  }
  if (!here()) return;
  quietly(() => {
    if (!job.drawn.length) {
      if (!job.keep) drop(job.runId);
      return note(job.from, job.stopped ? null : failure(why, job.ask), job.runId);
    }
    if (job.stopped && !job.keep) keepOnly(job.runId, job.drawn);
    note(job.from, null, job.runId);
    job.how.done?.();
  });
}

function quietly(act) {
  try {
    act();
  } catch {
  }
}

const keepOnly = (runId, ids) => removeVariants(runId, S.getStoredRun(runId).variants.map((v) => v.id).filter((id) => !ids.includes(id)));

async function drawOne(job, here) {
  const { how } = job;
  const isThere = () => {
    try {
      return Boolean(S.getRun(job.runId));
    } catch {
      return false;
    }
  };
  const id = job.agent?.id;
  const ask = id && { id, model: modelFor('comments', id), limit: COMBINE_LIMIT_MS };
  const answer = !ask ? { said: 'They were one design already, so nothing had to change.' } : await editOnce(job, { ...ask, session: '', input: how.request(job) });
  if (!here() || job.stopped) return '';
  if (answer.failed) return answer.failed;
  if (CANNOT.test(answer.said)) return answer.said.replace(CANNOT, '') || how.cannot;
  const notes = { notes: how.notes(oneLine(answer.said)) };
  let problem = await broken(job, how.had, notes);
  if (problem && answer.session && here() && isThere() && !job.stopped) {
    const fixed = await editOnce(job, { ...ask, session: answer.session, input: how.fix(problem) });
    if (here() && !job.stopped && !fixed.failed) problem = await broken(job, how.had, notes);
  }
  return problem ? how.lost : '';
}

function halt(job, keep = false) {
  if (job.stopped) return;
  Object.assign(job, { stopped: true, keep });
  job.stop();
}

function settle(run) {
  if (clear(run.combine)) return note(run.id, null);
  note(run.id, failure('It was cut off before your agent was done.', run.combine.ask));
}

function clear({ into, done = [] }) {
  try {
    const ready = S.getStoredRun(into).variants.filter((v) => v.status === 'ready' && done.includes(v.id)).map((v) => v.id);
    if (ready.length) {
      keepOnly(into, ready);
      return true;
    }
  } catch {
  }
  drop(into);
  return false;
}

export async function stopCombine({ runId }) {
  const run = S.getRun(S.checkRunId(String(runId || '')));
  const job = working.get(run.id);
  if (job) {
    halt(job);
    await job.over;
  } else if (isWorking(run)) {
    clear(run.combine);
    note(run.id, null);
  }
  return { ok: true };
}

export async function stopCombineInto(runId, variant = '') {
  const job = [...working.values()].find((j) => j.runId === runId);
  if (!job) return;
  if (variant && job.all.length > 1) refuseWhileCombining(runId);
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
