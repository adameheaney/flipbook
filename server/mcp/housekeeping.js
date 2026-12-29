import * as S from '../store.js';
import * as V from '../versions.js';
import { atomically } from '../history/history.js';
import { saidOf } from '../diskErrors.js';
import { dismissRun, dismissVariant, optionRunIds } from '../rounds/generate.js';
import { renameArtifact, renameRunIds } from '../artifacts.js';
import { nounOf } from '../kinds.js';
import { ANSWER_LIMIT, READ_LIMIT, fitFiles, fitList, lineRange, readOn } from './answerSize.js';
import { KIND, NAME, fail, json, kindOf, ok, str, viewUrl } from './kit.js';

const guarded = (fn) => async (args) => {
  try {
    return await fn(args && typeof args === 'object' ? args : {});
  } catch (e) {
    return fail(saidOf(e));
  }
};

const FOUNDATIONS = V.FOUNDATIONS;
const VERSION_KIND = str('component, scene (stored as "page"), shell, tokens, rules, product or design-brief', { enum: ['component', 'scene', 'page', 'shell', ...FOUNDATIONS] });
const VERSION_ID = str('A version id such as v3, from flipbook_versions action "list".');
const MAX_REVIEW = 20;
const REVIEW_LISTED = 60;

export const REVIEW_NOTE = 'Needs review is for the person: Flipbook marks a design when something it is built on changed, so that they look at it on its page in Flipbook and mark it reviewed there (Activity lists them). Leave the marks to them. Clear one with flipbook_mark_reviewed only after you looked at that design\'s render (flipbook_guide topic "screenshots"), or when the person asks you to, and never in bulk from reading records.';

export function reviewAnswer(...types) {
  const all = S.listArtifacts().filter((a) => a.stale.some((r) => types.includes(r.type))).map((a) => `${a.kind} ${a.name}`);
  return { needsReview: all.slice(0, REVIEW_LISTED), ...(all.length > REVIEW_LISTED ? { moreNeedsReview: all.length - REVIEW_LISTED } : {}), ...(all.length ? { review: REVIEW_NOTE } : {}) };
}
const LISTED_VERSIONS = 20;

function versionTarget(args) {
  const word = String(args.kind || '').trim().toLowerCase();
  if (FOUNDATIONS.includes(word)) return { kind: word, name: word, item: false, what: word === 'product' ? 'the product description' : `the ${word.replace('-', ' ')}` };
  if (!word) throw new S.HttpError(400, 'Give kind: component, scene, shell, tokens, rules, product or design-brief.');
  const kind = kindOf(word);
  const name = S.checkName(String(args.name || ''));
  S.getArtifact(kind, name);
  return { kind, name, item: true, what: name };
}


const DECIDED_ROUND = 'That round is decided: a variant of it was approved, and the versions of the item refer to it. It stays as history.';

async function dismiss(args) {
  const runId = S.checkRunId(String(args.runId || ''));
  const run = S.getRun(runId);
  if (run.approved) return fail(DECIDED_ROUND);
  const variant = args.variant === undefined || args.variant === null || args.variant === '' ? '' : String(args.variant).toLowerCase();
  const target = variant ? run.variants.filter((v) => v.id === variant) : run.variants;
  if (variant && !target.length) return fail(`The round has no variant ${variant.toUpperCase()}. It has ${run.variants.map((v) => v.id.toUpperCase()).join(', ') || 'none'}.`);
  const ready = target.some((v) => v.status === 'ready');
  const said = String(args.said || '').trim().slice(0, 300);
  if (ready && !said) return fail(`${variant ? `Variant ${variant.toUpperCase()} is` : 'The round has a variant that is'} ready for the person to look at, so dismissing it is their decision. Give said: their own words that asked for it, quoted.`);
  const out = await atomically(() => {
    S.refuseWhileChanging(runId, variant);
    const result = variant ? dismissVariant(runId, variant) : dismissRun(runId);
    S.logDecision({ action: 'agent-dismissed', kind: run.kind, name: run.name, run: runId, ...(variant ? { variant } : {}), ...(said ? { said } : {}) });
    return result;
  }, { runIds: optionRunIds(runId) });
  const whole = !variant || out.round;
  const what = whole ? `the round ${runId} of ${run.kind === 'tokens' ? 'the tokens' : run.name}` : `variant ${variant.toUpperCase()} of the round ${runId}`;
  return ok({
    dismissed: what,
    ...(variant && out.round ? { round: `It was the last variant left, so the whole round is dismissed.` } : {}),
    ...(out.removed ? { removed: `${out.removed} was an empty draft made for this round, so it is removed too.` } : {}),
    note: 'It is put aside, not deleted: its files stay until the person deletes them or runs Clean up, and only the person can bring it back. Do not write in its folders.',
  });
}

function reviewItem(it, reopen = false) {
  const kind = kindOf(it?.kind);
  const name = S.checkName(String(it?.name || ''));
  const art = S.getArtifact(kind, name);
  if (!art.hasCode) return { kind, name, refused: `${name} has no code yet, so there is nothing to review.` };
  if (reopen) {
    if (art.stale.length) return { kind, name, refused: `${name} is marked Needs review already.` };
    if (!art.spec.builtAgainst?.before) return { kind, name, refused: `${name} has no mark to put back: it was not marked reviewed since it was last approved.` };
    return { kind, name, art };
  }
  if (!art.stale.length) return { kind, name, refused: `${name} is not marked for review: nothing changed under it.` };
  return { kind, name, art };
}

const LISTED_FINDINGS = 5;

function shortChecks(state) {
  const findings = state.findings.slice(0, LISTED_FINDINGS);
  return { ...state, findings, ...(state.findings.length > findings.length ? { moreFindings: `${state.findings.length - findings.length} more: flipbook_read kind, name gives them all.` } : {}) };
}

async function reopenReviews(list, why) {
  const reopened = [];
  await atomically(() => {
    for (const r of list) reopened.push({ kind: r.kind, name: r.name, needsReview: S.reopenReview(r.kind, r.name, { by: 'agent', ...(why ? { said: why } : {}) }).map((x) => x.text) });
  });
  return ok({ reopened, next: 'These show Needs review again, for the person to look at. Tell them which ones and why.' });
}

async function markReviewed(args) {
  const items = Array.isArray(args.items) ? args.items : [];
  const reopen = args.reopen === true;
  if (!items.length) return fail(`Give items: the designs you ${reopen ? 'want marked Needs review again' : 'reviewed'}, each { kind, name }.`);
  if (items.length > MAX_REVIEW) return fail(`${reopen ? 'Reopen' : 'Review'} at most ${MAX_REVIEW} items at a time.`);
  const checked = String(args.checked || '').replace(/\s+/g, ' ').trim().slice(0, 300);
  if (!checked && !reopen) return fail('Give checked: one line on what you looked at on each design\'s render and found.');
  const seen = new Set();
  const list = items.map((it) => reviewItem(it, reopen)).filter((r) => !seen.has(`${r.kind}/${r.name}`) && seen.add(`${r.kind}/${r.name}`));
  const refused = list.filter((r) => r.refused);
  if (refused.length) return fail(`Nothing was ${reopen ? 'reopened' : 'marked reviewed'}. ${refused.map((r) => r.refused).join(' ')}`);
  if (reopen) return reopenReviews(list, checked);
  await atomically(() => {
    for (const r of list) S.markReviewed(r.kind, r.name, { by: 'agent' });
    S.logDecision({ action: 'agent-reviewed', items: list.map((r) => ({ kind: r.kind, name: r.name })), checked });
  });
  return ok({
    reviewed: list.map((r) => {
      const state = S.checksState(r.kind, r.name);
      const fails = [...new Set(state.findings.map((f) => f?.rule).filter(Boolean))];
      return {
        kind: r.kind,
        name: r.name,
        cleared: r.art.stale.map((s) => s.text),
        checks: shortChecks(state),
        fails,
        ...(r.art.spec.specDirty ? { specDirty: `Its spec changed after the code was written, and reviewing does not clear that. A round (flipbook_start_round fromCurrent) brings the code in line.` } : {}),
      };
    }),
    next: 'Tell the person what you checked and that these are marked reviewed. If one was cleared too soon, flipbook_mark_reviewed with reopen: true puts its mark back.',
  });
}

const slim = (v) => ({ id: v.id, n: v.n, at: v.at, label: v.label, source: v.source, ...(v.title ? { title: v.title } : {}), ...(v.star ? { star: true } : {}), current: Boolean(v.live) });

function versions(args) {
  const action = String(args.action || 'list');
  const t = versionTarget(args);
  if (action === 'list') {
    const { versions: all } = V.list(t.kind, t.name);
    return ok({
      kind: t.kind,
      ...(t.item ? { name: t.name } : {}),
      versions: all.slice(0, LISTED_VERSIONS).map(slim),
      ...(all.length > LISTED_VERSIONS ? { older: all.length - LISTED_VERSIONS } : {}),
      ...(t.item ? { refine: `To refine a version, start a round with picks: [{ runId: "${V.VERSION_PICK}", variant: "<version id>" }].` } : {}),
    });
  }
  if (action === 'read') {
    const id = String(args.id || '');
    if (!id) return fail('Give id: the version to read, from action "list".');
    const files = V.versionFiles(t.kind, t.name, id);
    const where = { kind: t.kind, ...(t.item ? { name: t.name } : {}), id };
    const how = `action "read", kind "${t.kind === 'page' ? 'scene' : t.kind}"${t.item ? `, name "${t.name}"` : ''}, id "${id}"`;
    if (args.file) {
      const file = Object.keys(files).find((f) => f.toLowerCase() === String(args.file).toLowerCase());
      if (!file) return fail(`Version ${id} has no file ${args.file}. It has ${Object.keys(files).join(', ') || 'no files'}.`);
      const part = lineRange(files[file], args);
      if (part.error) return fail(`${file}: ${part.error}`);
      return ok({ ...where, file, ...part, ...(part.next ? { more: readOn(part, `flipbook_versions ${how}, file "${file}", `) } : {}) });
    }
    return ok(fitFiles({ ...where, files }, how, { tool: 'flipbook_versions' }));
  }
  if (action === 'diff') {
    const from = String(args.from || '');
    if (!from) return fail('Give from: a version id; to defaults to "current".');
    const to = String(args.to || 'current');
    const out = { kind: t.kind, ...(t.item ? { name: t.name } : {}), from, to, ...V.diff(t.kind, t.name, from, to) };
    if (json(out).length <= ANSWER_LIMIT || !Array.isArray(out.changes)) return ok(out);
    const kept = fitList(out.changes.map((c) => json(c)), { limit: ANSWER_LIMIT - 1000, rest: (left) => `${left.length} more changes are left out for room: compare their files with action "read".` });
    return ok({ ...out, changes: kept.slice(0, -1).map((c) => JSON.parse(c)), more: kept[kept.length - 1] });
  }
  return fail('action is "list", "read" or "diff".');
}

async function restoreVersion(args) {
  const t = versionTarget(args);
  const id = String(args.id || '');
  if (!id) return fail('Give id: the version to restore, from flipbook_versions action "list".');
  const part = args.part === 'look' ? 'look' : 'all';
  if (t.kind === 'tokens' && S.getTokens().broken) return fail(`${S.tokensBrokenText()} A version is not restored until then, since no version keeps the text it would replace; flipbook_set_tokens copies that text to ${S.BROKEN_TOKENS} before replacing it.`);
  const before = V.list(t.kind, t.name).versions.find((v) => v.live);
  const out = await atomically(() => V.restore(t.kind, t.name, id, { part }));
  const review = t.kind === 'tokens' ? reviewAnswer('token') : null;
  return ok({
    restored: `${part === 'look' ? 'The look of version' : 'Version'} ${out.from} of ${t.what}, now version ${out.n} (${out.id})`,
    ...(before ? { takeBack: `To take it back, restore version ${before.n} (${before.id}).` } : {}),
    ...(review || {}),
    ...(t.item ? { view: viewUrl({ kind: t.kind, name: t.name }) } : {}),
  });
}

async function rename(args) {
  const kind = kindOf(args.kind);
  const name = S.checkName(String(args.name || ''));
  const to = S.checkName(String(args.to || ''));
  const rounds = S.listRuns(kind, name).map((r) => r.id);
  const out = await atomically(() => renameArtifact(kind, name, to), { runDirs: renameRunIds(kind, name) });
  return ok({
    renamed: `The ${nounOf(kind)} ${name} is now ${to}`,
    ...(out.updated?.length ? { updated: `Changed to use the new name: ${out.updated.join(', ')}.` } : {}),
    ...(rounds.length ? { rounds: `${rounds.length} round${rounds.length === 1 ? '' : 's'} of it now belong to ${to}.` } : {}),
    ...(out.roundsUsing?.length ? { roundsUsing: `Undecided rounds of other designs that import it now import ${to}: ${out.roundsUsing.join(', ')}.` } : {}),
    view: viewUrl({ kind, name: to }),
  });
}

export const dismissTool = guarded(dismiss);
export const markReviewedTool = guarded(markReviewed);
export const versionsTool = guarded(versions);
export const restoreVersionTool = guarded(restoreVersion);
export const renameTool = guarded(rename);

export const HOUSEKEEPING_TOOLS = [
  {
    name: 'flipbook_dismiss',
    title: 'Dismiss a round or a variant',
    description: "Put aside an undecided round, or one variant of it. Its files stay until the person deletes them or runs Clean up, and only they can bring it back. When a variant is ready to look at, dismissing is the person's call: give said, their words. A round never written needs none. Not for approved rounds.",
    inputSchema: {
      type: 'object',
      required: ['runId'],
      properties: {
        runId: str('A round id, as flipbook_start_round or flipbook_overview gives it.'),
        variant: str('A variant (a, b, c or d, or a decision option such as 1b) to dismiss only that variant; leave it out to dismiss the whole round.'),
        said: str("The person's own words that asked for it, quoted. Needed when a variant being dismissed is ready."),
      },
    },
    annotations: { destructiveHint: false },
    run: dismissTool,
  },
  {
    name: 'flipbook_mark_reviewed',
    title: 'Mark designs as reviewed',
    description: 'Clear "Needs review" on designs, or put it back with reopen: true. The mark asks the person to look at each design in Flipbook. Clear one only after you saw its render (flipbook_guide "screenshots") or when the person asks, never in bulk from records. A spec changed after its code needs a round instead.',
    inputSchema: {
      type: 'object',
      required: ['items'],
      properties: {
        items: { type: 'array', maxItems: MAX_REVIEW, items: { type: 'object', required: ['kind', 'name'], properties: { kind: KIND, name: NAME } }, description: `The designs, at most ${MAX_REVIEW}.` },
        checked: str('One line on what you saw on each render and found. Needed to clear a mark; with reopen, why it goes back.'),
        reopen: { type: 'boolean', description: 'true puts the Needs review mark back on designs whose mark was cleared since they were last approved.' },
      },
    },
    run: markReviewedTool,
  },
  {
    name: 'flipbook_versions',
    title: 'Versions of an item or a foundation',
    description: `List, read or compare the versions Flipbook keeps of a design, the tokens, the rules, the product description or the design brief. list gives the ${LISTED_VERSIONS} newest. A read past ${READ_LIMIT.toLocaleString('en-US')} characters lists its largest files under notShown: file reads one, offset and limit read it in parts (lines).`,
    inputSchema: {
      type: 'object',
      required: ['action', 'kind'],
      properties: {
        action: str('list, read (one version\'s files) or diff (what changed between two)', { enum: ['list', 'read', 'diff'] }),
        kind: VERSION_KIND,
        name: str('The item name, for a component, scene or shell.'),
        id: str('For read: a version id such as v3.'),
        file: str('For read: only this file of the version, such as Button.tsx or tokens.json.'),
        offset: { type: 'integer', minimum: 1, description: 'With file: the first line to read, from 1.' },
        limit: { type: 'integer', minimum: 1, description: 'With file: how many lines to read at most.' },
        column: { type: 'integer', minimum: 1, description: 'With file and offset: the character of that line to start at, for a line longer than one answer.' },
        from: str('For diff: a version id.'),
        to: str('For diff: a version id, or "current" (the default).'),
      },
    },
    annotations: { readOnlyHint: true },
    run: versionsTool,
  },
  {
    name: 'flipbook_restore_version',
    title: 'Restore an earlier version',
    description: 'Make an earlier version the current one. Only when the person asks. Restoring adds a new version, so restoring the version that was current takes it back. Restoring the tokens can mark designs for review: the reply lists them. The tokens are not restored while tokens.json does not parse.',
    inputSchema: {
      type: 'object',
      required: ['kind', 'id'],
      properties: {
        kind: VERSION_KIND,
        name: str('The item name, for a component, scene or shell.'),
        id: VERSION_ID,
        part: str('all (default) or look: only the code and knobs of a design, keeping its current examples and states.', { enum: ['all', 'look'] }),
      },
    },
    annotations: { destructiveHint: false },
    run: restoreVersionTool,
  },
  {
    name: 'flipbook_rename',
    title: 'Rename an item',
    description: 'Rename a component, scene or app shell, with its versions, its rounds and the designs and rules that name it. Only when the person asks; renaming it back undoes it.',
    inputSchema: { type: 'object', required: ['kind', 'name', 'to'], properties: { kind: KIND, name: NAME, to: str('The new name, PascalCase.') } },
    annotations: { destructiveHint: false },
    run: renameTool,
  },
];
