import path from 'node:path';
import * as S from '../store.js';
import { withDerived } from '../rounds/tokenRound.js';
import { canDraw, hungDesigns } from './agentState.js';
import { isItemKind, isWide } from '../kinds.js';
import { drawnWidth } from '../screens.js';
import { currentFindings } from '../checks/lint.js';
import { crampedOnPhone } from '../checks/phoneRoom.js';
import { appReady } from '../app/guide.js';
import { recommendAsk, recommendSaid, wantsRecommend } from '../rounds/recommend.js';
import { SPECIMEN_NOTE, changesWords, tokenCheckWords, open } from './rounds.js';
import { entryLine } from './guide.js';
import { notDrawing, viewUrl, ok, fail, wait } from './kit.js';
import { canShoot } from '../host.js';

async function tokenChecks(runId, only, limit) {
  const started = Date.now();
  const specimen = (run) => Boolean(run.specimen);
  const pending = (run) => (specimen(run) ? [] : withDerived(run).variants.filter((v) => (!only || v.id === only) && v.status === 'ready' && (!v.tokenChecks || (v.writtenAt && v.tokenChecks.at < v.writtenAt))));
  let run = S.getRun(runId);
  while (canDraw() && pending(run).length && Date.now() - started < limit) {
    await wait(500);
    run = S.getRun(runId);
  }
  const derived = withDerived(run);
  const out = derived.variants
    .filter((v) => !only || v.id === only)
    .map((v) => ({
      variant: v.id,
      status: v.status,
      checked: Boolean(v.tokenChecks || v.specimenContrast),
      ...(run.plan?.find((p) => p.id === v.id)?.name ? { name: run.plan.find((p) => p.id === v.id).name } : {}),
      ...changesWords(v.changes),
      found: tokenCheckWords(derived, v),
      ...(v.error ? { error: v.error } : {}),
    }));
  const unchecked = pending(run).map((v) => v.id);
  return ok({
    runId,
    showcase: (derived.showcase || []).map(entryLine),
    variants: out,
    ...(specimen(run) ? { note: SPECIMEN_NOTE } : {}),
    ...(unchecked.length ? { note: `Not drawn yet: ${unchecked.join(', ')}. ${canDraw() ? 'Call again in a moment.' : notDrawing()}` } : {}),
  });
}

export const CHECK_WAIT_DEFAULT = 30;
export const CHECK_WAIT_MAX = 50;

const flat = (text, max = 300) => String(text).replace(/\s+/g, ' ').trim().slice(0, max);
const shownIn = (run, id) => {
  const spec = S.readJson(path.join(S.variantDir(run.id, id), 'spec.json'), null) ?? {};
  const named = (list) => (Array.isArray(list) ? list : []).filter((e) => e && typeof e.id === 'string').map((e) => flat(String(e.label || e.id), 60));
  return [...new Set([...named(spec.examples), ...named(spec.states)])].slice(0, 20);
};

function lookAt(run, variants) {
  const drawn = run.import || !isItemKind(run.kind) ? [] : variants.filter((v) => v.checked && v.current && !v.rendered.some((f) => f.rule === 'render-error'));
  if (!drawn.length) return {};
  const pageOf = (v) => viewUrl({ kind: run.kind, name: run.name, runId: run.id, variant: v.variant, width: drawnWidth(isWide(run.kind), run.variants.find((x) => x.id === v.variant)?.size), live: false });
  const how = canShoot() ? 'call flipbook_screenshot for each (pages has the arguments)' : 'take a screenshot of its page, tall enough for everything it shows,';
  const where = canShoot() ? '' : ' (flipbook_guide topic "screenshots" has a command that needs only a shell)';
  return {
    look: {
      pages: Object.fromEntries(drawn.map((v) => [v.variant, pageOf(v)])),
      shows: Object.fromEntries(drawn.map((v) => [v.variant, shownIn(run, v.variant)])),
      next: `These checks do not say that it looks right. Before you show it to the person or approve it, ${how} and look at each example and state (shows), not only the first${where}. Compare it with the request${appReady() ? ' and with what the app\'s own code draws: its frame, cards, buttons and font' : ''}, and fix what is off. If you cannot take one, tell the person that nobody has looked at it yet. When you show it, name the examples and states each variant has, empty and first-use ones included, and any it lacks: they sit further down the page and are easy to miss.`,
    },
  };
}

export async function checks(args) {
  if (!args.runId) {
    const open = S.openRounds();
    if (open.length === 1) return checks({ ...args, runId: open[0].id });
    const some = open.slice(0, 5).map((r) => `${r.id} (${r.kind === 'tokens' ? 'a tokens round' : `${r.kind} ${r.name}`})`).join(', ');
    return fail(`Say which round with runId, as flipbook_start_round or flipbook_overview gives it. ${open.length ? `${open.length} rounds are open${open.length > 5 ? `, the newest ${some}` : `: ${some}`}.` : 'No round is open.'}`);
  }
  const runId = S.checkRunId(String(args.runId || ''));
  const only = args.variant ? String(args.variant).toLowerCase() : null;
  const limit = Math.max(5, Math.min(CHECK_WAIT_MAX, Number(args.waitSeconds) || CHECK_WAIT_DEFAULT)) * 1000;
  if (S.getRun(runId).kind === 'tokens') return tokenChecks(runId, only, limit);
  const started = Date.now();
  const due = (run) => {
    const hash = S.checkBasis();
    const window = S.checkWindow(S.listAllRuns(), hash);
    const wanted = run.variants.filter((v) => (!only || v.id === only) && S.variantWantsCheck(run, v, hash));
    const stopped = hungDesigns();
    const hung = (v) => stopped.includes(`${run.id}/${v.id}`);
    const soon = (v) => Boolean(run.import) || window.has(`${run.id}/${v.id}`);
    return { hung: wanted.filter(hung), soon: wanted.filter((v) => !hung(v) && soon(v)), later: wanted.filter((v) => !hung(v) && !soon(v)) };
  };
  let run = S.getRun(runId);
  while (canDraw() && due(run).soon.length && Date.now() - started < limit) {
    await wait(500);
    run = S.getRun(runId);
  }
  const hash = S.checkBasis();
  const out = run.variants
    .filter((v) => !only || v.id === only)
    .map((v) => {
      const warnings = currentFindings(v.warnings);
      return {
        variant: v.id,
        status: v.status,
        checked: Boolean(v.checked),
        ...(v.checked ? { current: v.checkedTokens === hash } : {}),
        lint: warnings.filter((w) => w.file !== S.RENDERED).map((w) => ({ file: w.file, rule: w.rule, text: w.text })),
        rendered: warnings.filter((w) => w.file === S.RENDERED).map((w) => ({ rule: w.rule, text: w.text, ...(w.cells ? { cells: w.cells } : {}) })),
        ...(v.alike ? { alike: v.alike } : {}),
        ...(v.error ? { error: v.error } : {}),
      };
    });
  const { hung, soon, later } = due(run);
  const ids = (list) => list.map((v) => v.id).join(', ');
  const older = out.filter((v) => v.checked && !v.current).map((v) => v.variant);
  const notes = [];
  if (hung.length) notes.push(`Not checked: the page that draws the designs stopped answering or closed while it drew ${ids(hung)}. Look in the code of ${hung.length > 1 ? 'these, starting with the one you changed last,' : ids(hung)} for a loop that never ends or a render that sets state every time, fix that, and write it again with flipbook_write_variant. In a browser such a design holds up every other preview too.`);
  if (older.length) notes.push(`What rendering found in ${older.join(', ')} predates the last change to the tokens or to the workspace's app folder.${canDraw() ? ' Call again in a moment.' : ''}`);
  if (!canDraw() && (soon.length || later.length)) notes.push(`Not rendered yet: ${ids([...soon, ...later])}. ${notDrawing()}`);
  else {
    if (soon.length) notes.push(`Not rendered yet: ${ids(soon)}. Call again in a moment.`);
    if (later.length) notes.push(`Not rendered yet, and not next: ${ids(later)}. Flipbook renders the ${S.CHECK_BACKLOG} newest variants that need it across all undecided rounds, newest first, and these wait until the newer ones are done.`);
  }
  const phone = crampedOnPhone(run, run.variants.filter((v) => (!only || v.id === only) && v.status === 'ready'));
  const said = { ...recommendSaid(run), ...(wantsRecommend(run) ? { recommendNext: recommendAsk(run) } : {}) };
  return ok({
    runId,
    variants: out,
    ...(phone ? { phone } : {}),
    ...lookAt(run, out),
    ...said,
    ...(notes.length ? { note: notes.join(' ') } : {}),
  });
}
