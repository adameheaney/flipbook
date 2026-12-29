import fs from 'node:fs';
import path from 'node:path';
import * as S from '../store.js';
import { getFlow } from '../flows.js';
import { atomically } from '../history/history.js';
import { handOver } from '../app/guide.js';
import { appStart, startRun, startTokens, finishAgentVariant, compileWritten, agentBase, setRecommend } from '../rounds/generate.js';
import { refuseDismissed } from '../rounds/dropped.js';
import { recommendAsk, wantsRecommend } from '../rounds/recommend.js';
import { promptParts, tokenRequestText } from '../rounds/context.js';
import { tokenBriefParts, finishTokenVariant, withDerived, approveTokenVariant } from '../rounds/tokenRound.js';
import { specimenContrastWords } from '../checks/tokenContrast.js';
import { missingRoles } from '../tokenRoles.js';
import { cleanPlan } from '../rounds/roundPlan.js';
import { announceInApp, canDraw, checkerReady, checkSoon, getSelection, openInAppConfirmed } from './agentState.js';
import { isItemKind, isWide, nounOf } from '../kinds.js';
import { currentFindings } from '../checks/lint.js';
import { rulesToAnswer } from '../checks/ruleEffect.js';
import { reviewAnswer } from './housekeeping.js';
import { cleanFlavors, findDirection, variantCount, allDirections, MAX_FLAVORS } from '../directions/flavors.js';
import { cleanDecisions, decisionsSummary, isDecisionRound, approveRefusal } from '../rounds/decisions.js';
import { ANSWER_LIMIT, sizeOf, fitParts, joinParts } from './answerSize.js';
import { entryLine, tokenManual, manual } from './guide.js';
import { canShoot, inApp } from '../host.js';
import { scenesWith } from '../versions/tried.js';
import { notDrawing, notOpen, openFlipbook, reloadIt, viewUrl, kindOf, ok, fail, folderWord } from './kit.js';
import { tunedFor, withNote, withTuning } from './selection.js';

const DEFAULT_NEW_VARIANTS = 2;

function missingWords(run, v) {
  if (!run.building || !v?.tokens?.set) return [];
  const missing = missingRoles(Object.keys(v.tokens.set)).flatMap((g) => g.paths);
  return missing.length ? [`Standard roles this variant does not define: ${missing.join(', ')}.`] : [];
}

function hiddenPick(p) {
  const what = `Variant ${p.variant.toUpperCase()} of round ${p.runId}`;
  const instead = 'so it cannot be refined. Pick from the approved design (fromCurrent) or another round.';
  try {
    const run = S.getStoredRun(S.checkRunId(p.runId));
    const v = run.variants.find((x) => x.id === p.variant);
    if (S.isDismissed(run) || S.isDismissed(v)) return `${what} was dismissed, ${instead}`;
    return S.isDropped(v) ? `${what} was not picked when that round was decided, ${instead}` : '';
  } catch {
    return '';
  }
}

function selectedPicksFor(kind, name) {
  return getSelection().picks.filter((p) => {
    if (p.runId === 'version') return getSelection().open?.kind === kind && getSelection().open?.name === name;
    try {
      const r = S.getRun(p.runId);
      return r.kind === kind && r.name === name;
    } catch {
      return false;
    }
  });
}

function tokenPicksOf(args) {
  if (Array.isArray(args.picks)) return args.picks.map((p) => ({ runId: String(p?.runId || ''), variant: String(p?.variant || '').toLowerCase(), note: String(p?.note || '') })).filter((p) => p.runId && p.variant).map(withNote);
  if (!args.usePicks) return [];
  return getSelection().picks.filter((p) => {
    try {
      return p.runId !== 'version' && S.getRun(p.runId).kind === 'tokens';
    } catch {
      return false;
    }
  });
}

function startTokensRound(args) {
  const brief = String(args.brief || '').trim();
  if (!brief) return fail('Give a brief: what the person asked for, in their words where you can.');
  const picks = tokenPicksOf(args);
  for (const p of picks) {
    const from = S.getRun(S.checkRunId(p.runId));
    if (from.kind !== 'tokens') return fail(`Round ${p.runId} is not a tokens round, so its variants cannot be refined as tokens.`);
    if (!from.variants.some((v) => v.id === p.variant)) return fail(`Round ${p.runId} has no variant ${p.variant.toUpperCase()}.`);
  }
  if (args.usePicks && !picks.length) return fail('Nothing from a tokens round is picked. Start the round without usePicks, or ask the person to pick the variants to refine in the tokens round.');
  const instruction = String(args.instruction || '');
  const count = Math.max(1, Math.min(4, Number(args.count) || 3));
  const run = startTokens({ brief, count, picks, instruction });
  const ids = run.variants.map((v) => v.id);
  const tabs = announceInApp({ screen: 'tokens', round: run.id });
  const request = tokenRequestText({ brief, instruction, picks });
  const fixed = sizeOf(request) + sizeOf(tokenManual());
  const fitted = fitParts(tokenBriefParts(), (texts) => sizeOf(texts) + fixed, ANSWER_LIMIT - LEAD_ROOM);
  return ok({
    runId: run.id,
    kind: 'tokens',
    variants: ids,
    ...(picks.length ? { refines: picks.map((p) => `variant ${p.variant.toUpperCase()} of ${p.runId}`) } : {}),
    app: tabs ? STARTED_NOTE : checkerReady() ? `${notOpen()}: it checks the round in the background; ask the person to ${openFlipbook()} to see it` : `${notOpen()}: ask the person to ${openFlipbook()} to see the round. ${notDrawing()}`,
    next: `Choose the tokens the request means and, unless the brief says Flipbook draws its specimen sheet, a showcase, then write tokens.json (and showcase.txt) in ${ids.length === 1 ? 'the variant\'s folder' : `each of the ${ids.length} variants' folders`} (folders) and call flipbook_write_variant (runId ${run.id}, variant ${ids.join(', ')})${ids.length > 1 ? ', with the plan on the first' : ''}. Then flipbook_checks, and look at each one in light and dark (view, in its answer) before you show the person.`,
    folders: Object.fromEntries(ids.map((id) => [id, folderWord(S.variantDir(run.id, id))])),
    brief: 'The next text is the brief: the product description and design brief when written, every token with its values and what it reaches, the approved items with their examples and states, and the request. How a tokens round works follows it.',
    ...(fitted.cut.length ? { leftOut: `${LEFT_OUT} ${fitted.cut.join('; ')}. Each place in the brief says how to read it.` } : {}),
  }, [{ type: 'text', text: `${fitted.parts.join('\n').trim()}\n\n\n${request}` }, { type: 'text', text: tokenManual() }]);
}

const LEFT_OUT = `To keep this answer under ${ANSWER_LIMIT.toLocaleString('en-US')} characters, the brief leaves out`;
export const LEAD_ROOM = 2500;

function fitBrief(parts, beside) {
  return fitParts(parts, (texts) => sizeOf(texts), ANSWER_LIMIT - LEAD_ROOM - sizeOf(beside));
}

const STARTED_NOTE = 'Flipbook shows the person a notice that the round started, with an Open button; it does not leave the page they are on. Open it for them with flipbook_open only when they ask.';

export async function startRound(args) {
  const asking = args.decisions !== undefined && args.decisions !== null;
  if (String(args.kind || '').trim().toLowerCase() === 'tokens') return asking ? fail('A tokens round asks no decisions. Leave decisions out, or start a round of a component, scene or app shell.') : startTokensRound(args);
  const asked = asking ? cleanDecisions(args.decisions) : null;
  if (asked?.error) return fail(asked.error);
  const kind = kindOf(args.kind);
  const name = S.checkName(String(args.name || ''));
  const listOf = (key) => (Array.isArray(args[key]) ? args[key] : typeof args[key] === 'string' ? args[key].split(',') : []).map((x) => String(x).trim()).filter(Boolean);
  const given = { flavors: listOf('flavors'), libraries: listOf('libraries'), references: listOf('references'), patterns: listOf('patterns') };
  const find = (key, x) => findDirection(x, undefined, key === 'patterns' ? 'pattern' : 'flavor');
  const unknown = Object.entries(given).map(([key, list]) => [key, list.filter((x) => !find(key, x))]).filter(([, list]) => list.length);
  if (listOf('requirements').length) return fail('A round takes no requirements now: they are rules. flipbook_guide topic "rules" lists the rules Flipbook recommends; when the person wants one kept, add it with flipbook_rules, and every round then carries it.');
  if (unknown.length) return fail(`Unknown ${unknown.map(([key, list]) => `${key}: ${list.join(', ')}`).join('; ')}. flipbook_overview lists the ids.`);
  const chosen = [...new Set(Object.entries(given).flatMap(([key, list]) => list.map((x) => find(key, x).id)))];
  if (chosen.length > MAX_FLAVORS) {
    return fail(`A round takes at most ${MAX_FLAVORS} directions, flavors, libraries, references and patterns together; this asked for ${chosen.length}: ${chosen.join(', ')}. Choose ${MAX_FLAVORS}, or start another round for the rest.`);
  }
  const flavors = cleanFlavors(chosen);
  const brief = String(args.brief || '').trim();
  if (!brief) return fail('Give a brief: what the person asked for, in their words where you can.');
  let picks = [];
  if (Array.isArray(args.picks)) picks = args.picks.map((p) => withNote(withTuning({ runId: String(p?.runId || ''), variant: String(p?.variant || '').toLowerCase(), note: String(p?.note || ''), ...(p?.knobs ? { knobs: p.knobs } : {}) })));
  else if (args.usePicks) picks = selectedPicksFor(kind, name).map(withTuning);
  if (args.usePicks && !Array.isArray(args.picks) && !picks.length) return fail(`Nothing of ${name} is picked in Flipbook. Name the variants to refine in picks (runId and variant), use fromCurrent to revise the approved design, or start the round without usePicks.`);
  const hidden = picks.map((p) => (p.runId === 'version' ? '' : hiddenPick(p))).find(Boolean);
  if (hidden) return fail(hidden);
  const refining = picks.length > 0 || Boolean(args.fromCurrent);
  const count = asked ? asked.decisions.reduce((n, d) => n + d.options.length, 0) : Math.max(1, Math.min(4, Number(args.count) || Math.max(variantCount(flavors, allDirections()), refining || isWide(kind) ? 1 : DEFAULT_NEW_VARIANTS)));
  const { replaces, fromCurrent, error } = appStart(kind, name, args);
  if (error) return fail(error);
  let created = false;
  if (!fs.existsSync(path.join(S.artifactDir(kind, name), 'spec.json'))) {
    await atomically(() => S.createArtifact(kind, name, String(args.description || '').slice(0, 400)));
    created = true;
  }
  const run = startRun({
    ...(replaces ? { replaces } : {}),
    kind,
    name,
    brief,
    count,
    picks,
    instruction: String(args.instruction || ''),
    fromCurrent,
    flavors,
    created,
    ...(asked ? { decisions: args.decisions } : {}),
  });
  const now = S.getRun(run.id);
  const base = agentBase(now);
  const manualText = manual();
  const MANUAL = Symbol('manual');
  const parts = promptParts({ ...now, count });
  const at = parts.findIndex((p) => p.order === 4);
  if (manualText) parts.splice(at < 0 ? parts.length : at, 0, { text: manualText, short: '', order: 3.5, label: MANUAL });
  const shownIn = kind === 'component' ? inScenes(name) : {};
  const fitted = fitBrief(parts, shownIn);
  const sendManual = Boolean(manualText) && !fitted.cut.includes(MANUAL);
  const prompt = joinParts(fitted.kept.filter((p) => p.label !== MANUAL));
  const leftOut = fitted.cut.filter((c) => c !== MANUAL);
  const tabs = announceInApp({ kind, name, round: run.id });
  return ok({
    runId: run.id,
    kind,
    name,
    created,
    variants: now.variants.map((v) => v.id),
    folders: Object.fromEntries(now.variants.map((v) => [v.id, folderWord(S.variantDir(run.id, v.id))])),
    ...(replaces ? { replaces: `${replaces.file}, export ${replaces.export}. Once approved, ${kind === 'page' ? 'the scene shows it in place of the app\'s own' : 'it takes that component\'s place everywhere in Flipbook'}; the app is not changed` } : {}),
    revises: base ? 'a design: each folder starts with its files, so edit only what the request changes' : null,
    ...(base && revisedView(now) ? { revisesView: revisedView(now) } : {}),
    ...shownIn,
    app: tabs ? STARTED_NOTE : checkerReady() ? `${notOpen()}: it checks the round in the background; ask the person to ${openFlipbook()} to see it` : `${notOpen()}: ask the person to ${openFlipbook()} to see the round. ${notDrawing()}`,
    ...(isDecisionRound(now) ? { decisions: decisionsSummary(now).decisions } : {}),
    next: isDecisionRound(now)
      ? `Write each option's files in its folder (folders), then call flipbook_write_variant (runId ${run.id}) for it: ${now.variants.map((v) => v.id).join(', ')}, with the plan on the first (one line per option, such as "1A: Name: idea.") and recommend on the last (a list of { variant, why }, the option you would pick in each decision). Write and finish ${now.variants[0].id.toUpperCase()} first: Flipbook then copies its files into the other options' empty folders, where each option changes only its own part. Then flipbook_checks. The person chooses one option per decision; once they have, combine the chosen options in a new round with picks.`
      : `Write ${count === 1 ? 'the variant\'s files in its folder' : `each of the ${count} variants' files in its folder`} (folders), then call flipbook_write_variant (runId ${run.id}, variant ${now.variants.map((v) => v.id).join(', ')})${count > 1 ? ', with the plan on the first and recommend (the variant you would pick and why) on the last' : ''}. Then flipbook_checks.`,
    ...(now.flavors?.length ? { directions: now.flavors.map((f) => `${f.name} (${f.type || 'flavor'})`) } : {}),
    brief: 'The next text is the brief' + (sendManual ? ', then how to write a variant.' : '. Call flipbook_guide for how to write a variant before you write.'),
    ...(leftOut.length ? { leftOut: `${LEFT_OUT} ${leftOut.join('; ')}. Each place in the brief says how to read it.` } : {}),
  }, [{ type: 'text', text: prompt }, ...(sendManual ? [{ type: 'text', text: manualText }] : [])]);
}

function inScenes(name) {
  const scenes = scenesWith(name);
  if (!scenes.length) return {};
  const said = scenes.length > 6 ? `${scenes.slice(0, 6).join(', ')} and ${scenes.length - 6} more` : scenes.join(', ');
  return { inScenes: `This round's page shows the person each ready option inside these approved scenes that use ${name}, next to how they look now, and changes nothing: ${said}. Start no scene round just to preview it there.${canShoot() ? ` To see one yourself, give flipbook_screenshot in: "${scenes[0]}".` : ''}` };
}

const roundViews = (run) => run.variants.filter((v) => v.status === 'ready').map((v) => viewUrl({ kind: run.kind, name: run.name, runId: run.id, variant: v.id }));

const itemViews = ({ kind, name }) => (fs.existsSync(path.join(S.artifactDir(kind, name), `${name}.tsx`)) ? [viewUrl({ kind, name })] : []);

function revisedView(run) {
  if (!isItemKind(run.kind)) return null;
  const pick = run.picks?.length === 1 ? run.picks[0] : null;
  if (pick && pick.runId !== 'version') return viewUrl({ kind: run.kind, name: run.name, runId: pick.runId, variant: pick.variant });
  if (pick) return null;
  return itemViews(run)[0] || null;
}

export async function writeVariant(args) {
  const runId = S.checkRunId(String(args.runId || ''));
  const variant = String(args.variant || '').toLowerCase();
  refuseDismissed(runId, variant);
  const target = S.getRun(runId);
  if (isDecisionRound(target) ? !target.variants.some((v) => v.id === variant) : !S.VARIANT_LETTERS.includes(variant) || variant.length !== 1) {
    return fail(isDecisionRound(target) ? `variant is one of the round's options: ${target.variants.map((v) => v.id).join(', ')}.` : 'variant is a letter: a, b, c or d.');
  }
  if (target.kind === 'tokens') return writeTokensVariant(runId, variant, args);
  if (target.approved) return fail(DECIDED);
  S.refuseWhileChanging(runId, variant, ' Your files in that folder may be put back when it ends, so read them again before you write.');
  if (args.plan) {
    const run = S.getRun(runId);
    const plan = cleanPlan(args.plan, isDecisionRound(run) ? run.variants.map((v) => v.id) : run.variants.length);
    if (plan.length) {
      run.plan = plan;
      S.saveRun(run);
    }
  }
  if (args.reply !== undefined) return fail(`flipbook_write_variant takes no reply: write the variant's files in its folder, ${folderWord(S.variantDir(runId, variant))}, then call it with runId and variant.`);
  const recommendOf = () => {
    try {
      return setRecommend(runId, args.recommend);
    } catch (e) {
      return { recommendError: e.message };
    }
  };
  finishAgentVariant(runId, variant, { notes: args.notes });
  const revised = agentBase(S.getRun(runId));
  const unchanged = Boolean(revised) && S.codeHash(S.readCode(S.variantDir(runId, variant))) === S.codeHash(revised.files);
  const { found: broken, elsewhere } = await compileWritten(runId, variant).catch(() => ({ found: [], elsewhere: [] }));
  checkSoon();
  const said = args.recommend && S.getRun(runId).variants.length > 1 ? recommendOf() : {};
  const run = S.getRun(runId);
  const v = run.variants.find((x) => x.id === variant);
  const lint = currentFindings(v.warnings).map((w) => ({ file: w.file, rule: w.rule, text: w.text }));
  const unsaid = rulesToAnswer(run.kind, run.name, S.readJson(path.join(S.variantDir(runId, variant), 'spec.json'), {}));
  return ok({
    runId,
    variant,
    status: v.status,
    lint,
    ...(unsaid.length ? { rulesNotSaid: { ids: unsaid, what: 'Flipbook cannot fully check these rules, and spec.json says nothing about them, or only what it said before the rule changed. Say in one new line each, in "rules" in spec.json, how this design follows them, then call this again.' } } : {}),
    view: viewUrl({ kind: run.kind, name: run.name, runId, variant }),
    ...(unchanged ? { unchanged: 'Its code is the same as the design this round revises: if you meant to change it, check that your edits were saved in its folder.' } : {}),
    ...said,
    ...(wantsRecommend(run) ? { recommendNext: recommendAsk(run) } : {}),
    next: broken.length ? `It does not compile, so it cannot be drawn: fix the does-not-compile ${broken.length === 1 ? 'finding' : 'findings'} above in its folder and call flipbook_write_variant again.` : elsewhere.length ? brokenElsewhere(elsewhere) : canDraw() ? 'The app renders and checks it now. Call flipbook_checks for what rendering found.' : `Only the lint above is known. ${notDrawing()}`,
  });
}

const DECIDED = 'That round is decided: a variant of it was approved. To change the design, start a new round with flipbook_start_round and fromCurrent: true.';

const brokenElsewhere = (files) => {
  const names = [...new Set(files.map((f) => f.match(/^(?:components|pages|shells)\/([^/]+)\//)?.[1] || f))];
  return `It cannot be drawn yet: ${names.join(', ')} ${names.length === 1 ? 'does' : 'do'} not compile (${files.join(', ')}). That is outside this variant, so writing it again does not fix it; the design draws once ${names.length === 1 ? 'that compiles' : 'those compile'}.`;
};

const MOST_CHANGES = 12;
const removals = (changes) => {
  const gone = changes.filter((c) => /^Removes token /.test(c)).length;
  return gone ? `, ${gone} of them ${gone === 1 ? 'a removal' : 'removals'}` : '';
};
export const changesWords = (changes = []) => (changes.length > MOST_CHANGES ? { changes: `${changes.length} token changes${removals(changes)}. flipbook_read with runId and variant lists each.` } : { changes });

function writeTokensVariant(runId, variant, args) {
  if (args.reply !== undefined) return fail(`flipbook_write_variant takes no reply: write tokens.json (and showcase.txt) in the variant's folder, ${folderWord(S.variantDir(runId, variant))}, then call it with runId and variant.`);
  finishTokenVariant(runId, variant, { notes: args.notes, plan: args.plan });
  checkSoon();
  const derived = withDerived(S.getRun(runId));
  const v = derived.variants.find((x) => x.id === variant);
  return ok({
    runId,
    variant,
    status: v?.status,
    ...changesWords(v?.changes),
    showcase: (derived.showcase || []).map(entryLine),
    ...(v?.error ? { error: v.error } : {}),
    ...(v?.status === 'ready' ? { view: viewUrl({ kind: 'tokens', runId, variant }) } : {}),
    ...(S.getRun(runId).specimen ? { found: [...specimenContrastWords(v?.specimenContrast), ...missingWords(S.getRun(runId), v)] } : missingWords(S.getRun(runId), v).length ? { found: missingWords(S.getRun(runId), v) } : {}),
    next: S.getRun(runId).specimen ? SPECIMEN_NEXT : canDraw() ? 'The app draws the showcase with it and checks it now. Call flipbook_checks for what it found.' : notDrawing(),
  });
}

export const SPECIMEN_NOTE = 'This round has no showcase: Flipbook draws its specimen sheet and measures the contrast of its text from the token values, in light, and in dark when a token has a dark value, without waiting for a browser.';
const SPECIMEN_NEXT = 'Flipbook draws it on the specimen sheet and measured its text contrast from the token values (found). Fix a failing pair by writing the variant again; flipbook_checks gives the same for every variant.';

export function tokenCheckWords(run, v) {
  const entries = run.showcase || [];
  const label = (i) => (entries[i] ? `${i + 1} (${entries[i].kind === 'page' ? 'scene' : entries[i].kind} ${entries[i].name} ${entries[i].view})` : String(i + 1));
  const c = v.tokenChecks;
  if (v.status !== 'ready') return v.error ? [`Not checked: ${v.error}`] : [`Not checked: the variant is ${v.status}.`];
  if (!c) return run.specimen ? [...specimenContrastWords(v.specimenContrast), ...missingWords(run, v)] : ['Not checked yet.', ...missingWords(run, v)];
  const out = missingWords(run, v);
  if (c.unchanged?.length) out.push(`It does not visibly change showcase ${c.unchanged.length === 1 ? 'entry' : 'entries'} ${c.unchanged.map(label).join(', ')}: replace ${c.unchanged.length === 1 ? 'it' : 'them'} with entries where the change shows, or leave ${c.unchanged.length === 1 ? 'it' : 'them'} if that is the point.`);
  for (const f of c.findings || []) out.push(`Entry ${label(f.entry)}, ${f.theme}: ${f.text}${f.rule ? ` (${f.rule})` : ''}`);
  if (!out.length) out.push('Every showcase entry changes and nothing failed, in light and dark.');
  return out;
}

export async function approve(args) {
  const runId = S.checkRunId(String(args.runId || ''));
  const variant = String(args.variant || '').toLowerCase();
  const run = S.getRun(runId);
  const v = run.variants.find((x) => x.id === variant);
  const refused = approveRefusal(run, variant);
  if (refused) return fail(refused);
  if (!v || v.status !== 'ready') return fail(`Variant ${variant.toUpperCase()} is not ready to approve.`);
  if (run.kind === 'tokens') {
    const before = S.getTokens().flat;
    const { stopped } = await approveTokenVariant(runId, variant);
    const letters = stopped.map((id) => id.toUpperCase()).join(', ');
    return ok({ approved: `variant ${variant.toUpperCase()} of the tokens round ${runId}`, changed: S.tokenChangeLines(before, S.getTokens().flat), ...reviewAnswer('token'), kept: TOKENS_KEPT, ...(stopped.length ? { stopped: `Variant${stopped.length === 1 ? '' : 's'} ${letters} ${stopped.length === 1 ? 'was' : 'were'} still being written and ${stopped.length === 1 ? 'is' : 'are'} stopped: the round is decided.` } : {}) });
  }
  const fromCanvas = args.knobs === undefined ? tunedFor(runId, variant) : null;
  const knobs = args.knobs !== undefined ? args.knobs || {} : fromCanvas?.knobs || {};
  const { removed, tuned, carried = [] } = await atomically(() => S.approveVariant(runId, variant, knobs), { runIds: [runId] });
  const letters = removed.map((id) => id.toUpperCase()).join(', ');
  return ok({ approved: `${run.kind} ${run.name}, variant ${variant.toUpperCase()}`, kept: designKept(run), ...learnedFrom(run), ...(tuned.length ? { tuned: `Baked in${fromCanvas ? ' the values the person tuned on the canvas' : ''}: ${tuned.join(', ')}.` } : {}), ...(carried.length ? { examples: `Flipbook kept the person's own examples, which this variant did not have as they are now: ${carried.join(', ')}. See that the design draws them.` } : {}), ...(removed.length ? { removed: `The round's other ${removed.length === 1 ? 'variant' : 'variants'} (${letters}) ${removed.length === 1 ? 'is' : 'are'} not picked, so ${removed.length === 1 ? 'it leaves' : 'they leave'} the round: it is decided. ${removed.length === 1 ? 'Its' : 'Their'} files stay until the person deletes them or runs Clean up.` } : {}) });
}

const roundsOf = (run) => S.listAllRuns().filter((r) => r.kind === run.kind && r.name === run.name).length;
const learnedFrom = (run) => (roundsOf(run) > 1 ? { rules: 'The person corrected this design on the way. When a correction holds for other designs too (how controls line up, how much text, what may be loud), suggest it as a rule in a line, in their words, and add it with flipbook_rules only when they say yes. Leave out what fits this design alone, and what a rule already says.' } : {});

const TOKENS_KEPT = 'The tokens are now the workspace\'s tokens, in Flipbook. Changing the product\'s own code to use them is a separate request the person makes.';
const designKept = (run) => `The design now lives in Flipbook as the workspace's ${nounOf(run.kind)} ${run.name}: that is what an approval makes. Building it into the product's own code is a separate request the person makes.${S.repoRoot() ? ` When they do: ${handOver(run.kind)}` : ''}`;

export const SCREENS = ['home', 'tokens', 'rules'];

export async function open(args) {
  let target;
  if (args.screen && !SCREENS.includes(String(args.screen))) return fail('screen is one of home, tokens or rules.');
  const run = args.runId ? S.getRun(S.checkRunId(String(args.runId))) : null;
  if (run) target = run.kind === 'tokens' ? { screen: 'tokens', round: run.id } : { kind: run.kind, name: run.name, round: run.id };
  else if (args.flow) target = { flow: getFlow(String(args.flow)).id };
  else if (args.screen) target = { screen: String(args.screen) };
  else if (args.kind && args.name) target = { kind: kindOf(args.kind), name: S.checkName(String(args.name)) };
  else return fail('Say what to open: kind and name for an item, runId for a round, flow for a flow, or screen ("home", "tokens", "rules").');
  const there = (now) => Boolean(now) && (target.flow ? now.flow === target.flow : target.screen ? now.screen === target.screen && (!target.round || now.round === target.round) : now.kind === target.kind && now.name === target.name);
  const { tabs, shown } = await openInAppConfirmed(target, there);
  const views = run?.kind === 'tokens' ? roundViews(run) : target.screen || target.flow ? [] : target.round ? roundViews(S.getRun(target.round)) : itemViews(target);
  const view = views.length ? `\nIts own page${views.length > 1 ? 's' : ''}, to see it yourself: ${views.join(' ')}` : '';
  if (!tabs) return ok(`${notOpen()}. Ask the person to ${openFlipbook()}.${view}`);
  return ok(`${shown ? 'It is showing in Flipbook.' : `Asked ${inApp() ? 'Flipbook to show it, but it did not report' : `${tabs} Flipbook tab(s) to show it, but none reported`} getting there within a few seconds. The person may need to ${reloadIt()}.`}${view}`);
}
