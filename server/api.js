import { appReady } from './app/guide.js';
import { builtState } from './app/builtState.js';
import { libraryNow, libraryReady, planLibrary, writeLibrary } from './app/library.js';
import { leftOutList } from './app/candidates.js';
import { stylesNotLoaded } from './app/globalStyles.js';
import { librarySummary } from './mcp/library.js';
import path from 'node:path';
import * as S from './store.js';
import * as W from './workspace.js';
import * as H from './history/history.js';
import { groupLabel, rulesLabel, specLabel, tokensLabel } from './history/labels.js';
import * as A from './artifacts.js';
import * as Flows from './flows.js';
import { saidOf } from './diskErrors.js';
import * as Store from './storage.js';
import { refuseCrossSite, refuseForeign } from './origin.js';
import { setViewOrigin } from './viewAddress.js';
import { runChecker, setChecksOn } from './checks/checker.js';
import * as T from './rounds/tokenRound.js';
import * as F from './directions/flavors.js';
import { about } from './about.js';
import * as Help from './helpApi.js';
import { repoOverview } from './scan/repoOverview.js';
import { overview, liveRawLeft } from './overview.js';
import { ruleEffects, rulesOn } from './checks/ruleEffect.js';
import { ruleCatalog } from './checks/ruleCatalog.js';
import { activityList, activityCall } from './mcp/agentLog.js';
import { recordChecks, dismissRun, dismissVariant, restoreDismissed, deleteForGood, useOption, optionRunIds, keepMarkdown } from './rounds/generate.js';
import { tokensSince } from './rounds/drawnWith.js';
import { designGuide, setDesignGuideOn, copyDesignGuideToWorkspace } from './rounds/designGuide.js';
import { createEvents, syncCompiledTokens } from './watch.js';
import { nounOf } from './kinds.js';
import { quietRounds } from './mcp/quiet.js';
import { agentEvents, getAgentStatus, heardChecker, noteChecked, setAgentEvents, setSelection } from './mcp/agentState.js';
import { readBody } from './http.js';
import { serveFont } from './fonts.js';
import { fontsAt } from './versions.js';
import * as Board from './board.js';
import { checkFolderApart } from './scan/checkFolderApart.js';
import { revealWorkspace } from './reveal.js';
import { connectAgent, disconnectAgent, listAgents } from './agents/index.js';
import { linkJob, linkedOver, startLink, stopLink } from './agents/link.js';
import { combinePicks, settleLostCombines, stopAllCombines, stopCombine, stopCombineInto } from './agents/combine.js';
import { addComment, listComments, putBack, replyTo, resolveComment, stopAllComments, stopComment, stopCommentsOn } from './agents/comment.js';
import { agentFor, agentJobs, chooseAgent } from './agents/models.js';
import { takeFromApp } from './app/merge.js';
import { shareDesigns } from './share/share.js';
import { sharePicture } from './share/picture.js';
import { addSystem, systemPlan } from './systems/add.js';
import { aboutSystem, checkSystem, deleteSystem, listSystems } from './systems/folder.js';
import { saveSystem, whatToSave } from './systems/save.js';

const safely = (fn, fallback) => {
  try {
    return fn();
  } catch {
    return fallback;
  }
};

const directionNoun = (type) => (['library', 'reference', 'pattern'].includes(type) ? type : 'flavor');

const pinWord = (b) => String(b.title || safely(() => Board.readBoard().pins.find((p) => p.id === b.id)?.title, '') || safely(() => F.allDirections().find((d) => d.id === b.pick)?.name, '') || b.pick || '').slice(0, 60);

const optionWords = (b) => `${b.variant ? `variant ${String(b.variant).toUpperCase()}` : 'a round'}${safely(() => ` of ${S.getStoredRun(b.runId).name}`, '')}`;

const HISTORY_LABELS = {
  'PUT /api/tokens': (b) => safely(() => tokensLabel(S.getTokens().flat, S.flattenTokens(b.raw)), 'Changed the tokens'),
  'PUT /api/standards': (b) => safely(() => rulesLabel(S.getStandards(), b.standards || []), 'Changed the rules'),
  'PUT /api/product': () => 'Changed the product description',
  'PUT /api/design-brief': () => 'Changed the design brief',
  'PUT /api/spec': (b) => safely(() => specLabel(b.name, S.getArtifact(b.kind, b.name).spec, b.spec || {}), `Changed ${b.name}`),
  'POST /api/group': (b) => groupLabel(b.name, b.group),
  'POST /api/artifact': (b) => `New ${nounOf(b.kind)} ${b.name}`,
  'POST /api/approve': (b) => `Approved variant ${String(b.variant || '').toUpperCase()}${safely(() => ` of ${S.getRun(b.runId).name}`, '')}`,
  'POST /api/flow/approve': (b) => `Approved ${Array.isArray(b.picks) && b.picks.length > 1 ? `${b.picks.length} pages` : '1 page'}${safely(() => ` of ${Flows.getFlow(b.id).name}`, '')}`,
  'POST /api/flow/delete': (b) => `Deleted the flow ${safely(() => Flows.getFlow(b.id).name, '')}`.trim(),
  'POST /api/review': (b) => `Reviewed ${b.name}`,
  'POST /api/knobs': (b) => `Saved the tuning of ${b.name}`,
  'POST /api/dismiss': (b) => `Dismissed ${optionWords(b)}`,
  'POST /api/dismiss/restore': (b) => `Brought back ${optionWords(b)}`,
  'POST /api/rounds/delete': (b) => `Deleted ${optionWords(b)}`,
  'POST /api/approve/again': (b) => `Used ${optionWords(b)} instead`,
  'POST /api/artifact/delete': (b) => `Deleted ${nounOf(b.kind)} ${b.name}`,
  'POST /api/artifact/rename': (b) => `Renamed ${b.name} to ${b.to}`,
  'POST /api/shell/default': (b) => `Made ${b.name} the default app shell`,
  'POST /api/review/all': (b) => `Reviewed ${Array.isArray(b.items) ? b.items.length : 0} designs`,
  'PUT /api/flavors': (b) => `${b.id ? 'Changed' : 'Added'} the ${directionNoun(b.type)} ${String(b.name || '').slice(0, 40)}`,
  'POST /api/flavors/remove': (b) => `Removed a ${directionNoun(b.type)} of your own (${String(b.id || '')})`,
  'PUT /api/board': (b) => (b.id ? `Changed the pin ${pinWord(b)}` : `Pinned ${pinWord(b)} to the mood board`),
  'POST /api/systems/add': (b) => `Added ${safely(() => aboutSystem(checkSystem(b.id)).name, 'a design system')}`,
  'POST /api/board/remove': (b) => `Removed a pin from the mood board (${String(b.id || '')})`,
};

function runDirsOf(route, body) {
  if (route === 'POST /api/rounds/delete') return [body.runId];
  if (route !== 'POST /api/artifact/rename') return [];
  return safely(() => A.renameRunIds(body.kind, body.name), []);
}

function runIdsOf(route, body) {
  if (route === 'POST /api/approve' || route === 'POST /api/approve/again') return [body.runId];
  if (route === 'POST /api/flow/approve') return (Array.isArray(body.picks) ? body.picks : []).map((p) => p?.runId);
  if (!['POST /api/dismiss', 'POST /api/dismiss/restore', 'POST /api/rounds/delete'].includes(route)) return [];
  return safely(() => optionRunIds(body.runId), []);
}

async function startProduct({ parent, name, about: words, system }) {
  const id = system ? checkSystem(String(system)) : null;
  const info = W.createWorkspace({ parent, name, about: words });
  if (!id) return info;
  try {
    return { ...info, system: await H.atomically(() => addSystem(id)) };
  } catch (e) {
    return { ...info, systemError: saidOf(e) };
  }
}

let lastShown = '';
const BY_ITSELF = /^POST \/api\/(?:agent\/checker|agent\/selection|checks|token-rounds\/[^/]+\/checks|load-problem|compiled|workspace\/check)$/;

const KEPT = {
  'PUT /api/product': { file: 'product.md', read: S.getProduct },
  'PUT /api/design-brief': { file: 'design-brief.md', read: S.getDesignBrief },
  'PUT /api/standards': { file: 'standards.json', read: S.getStandards },
};

function tracked(route, body, run, res) {
  if (route === 'PUT /api/tokens' && body.hash) S.forget(path.join(S.getRoot(), 'tokens.json'));
  if (route === 'PUT /api/spec' && Array.isArray(body.was)) {
    S.forget(path.join(S.artifactDir(body.kind, body.name), 'spec.json'));
    const now = S.getArtifact(body.kind, body.name).spec.examples ?? [];
    if (JSON.stringify(now) !== JSON.stringify(body.was)) throw new S.HttpError(409, 'The examples changed since you opened them, so nothing was saved.');
  }
  const kept = KEPT[route];
  if (kept && body.was !== undefined) {
    S.forget(path.join(S.getRoot(), kept.file));
    if (JSON.stringify(kept.read()) !== JSON.stringify(body.was)) throw new S.HttpError(409, `${kept.file} changed since you opened it, so nothing was saved.`);
  }
  const onStep = (id) => res.setHeader('X-Flipbook-Step', id);
  return H.track(HISTORY_LABELS[route](body), run, runIdsOf(route, body), { runDirs: runDirsOf(route, body), onStep });
}

class Json {
  constructor(text) {
    this.text = text;
  }
}

function tellMarks({ marked, ...answer }) {
  if (marked) agentEvents()?.broadcast({ topics: ['artifacts'] });
  return answer;
}

const LARGE = 50_000;
const MOST_TAGS = 4;
const tags = new Map();
function tagOf(url, text) {
  const had = tags.get(url);
  if (had?.text === text) return had.etag;
  const etag = `"${S.hash(text)}${text.length.toString(36)}"`;
  tags.delete(url);
  if (text.length < LARGE) return etag;
  if (tags.size >= MOST_TAGS) tags.delete(tags.keys().next().value);
  tags.set(url, { text, etag });
  return etag;
}
let dueKnown = null;
const anyDue = () => (dueKnown ??= S.checksDue().length > 0);
function send(res, status, data, req) {
  const text = data instanceof Json ? data.text : JSON.stringify(data);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  if (req?.method === 'GET' && status === 200) {
    const etag = tagOf(req.url, text);
    res.setHeader('ETag', etag);
    res.setHeader('Cache-Control', 'no-cache');
    if (req.headers['if-none-match'] === etag) {
      res.statusCode = 304;
      res.end();
      return;
    }
  }
  res.end(text);
}

function dirFromQuery(q) {
  const dir = q.runId ? S.variantDir(q.runId, q.variant) : S.artifactDir(q.kind, q.name);
  S.refuseOutside(dir);
  return dir;
}

const TOKEN_ROUND = /^POST \/api\/token-rounds\/([a-z0-9-]+)\/(approve|checks)$/;

async function tokenRoundRoute(id, action, body, onStep) {
  if (action === 'approve') return T.approveTokenVariant(id, String(body.variant || ''), { track: (label, act, runIds) => H.track(label, act, runIds, { onStep }) });
  if (typeof body.writtenAt !== 'number' || typeof body.tokens !== 'string' || typeof body.showcase !== 'string') throw new S.HttpError(400, 'A check result needs "writtenAt", "tokens" and "showcase": the write, tokens and showcase it was drawn with.');
  return T.recordTokenChecks(id, String(body.variant || ''), { unchanged: body.unchanged, findings: body.findings, writtenAt: body.writtenAt, tokens: body.tokens, showcase: body.showcase, drawn: body.drawn });
}

async function handle(route, q, body, { loadProblem, compiled, ahead, itemsRead, checker, onStep }) {
  const tokenRound = TOKEN_ROUND.exec(route);
  if (tokenRound) return tokenRoundRoute(tokenRound[1], tokenRound[2], body, onStep);
  switch (route) {
    case 'GET /api/project': {
      await itemsRead?.();
      const tokens = S.getTokens();
      const artifacts = S.listArtifacts().map((a) => {
        const inApp = builtState(a);
        return { ...a, ...(inApp ? { inApp } : {}), ...(a.imported ? { imported: { ...a.imported, rawLeft: liveRawLeft(a) } } : {}) };
      });
      return { tokens: { raw: tokens.raw, flat: tokens.flat, hash: tokens.hash, checkBasis: S.checkBasis(), ...(tokens.broken ? { broken: true, error: tokens.error } : {}), problems: tokens.problems || [] }, standards: S.getStandards(), product: S.getProduct(), designBrief: S.getDesignBrief(), artifacts, flows: Flows.listFlows(), approvedOnce: S.hasApproved() };
    }
    case 'PUT /api/tokens':
      if (body.hash && body.hash !== S.getTokens().hash) throw new S.HttpError(409, 'The tokens changed since you opened them, so nothing was saved.');
      S.saveTokens(body.raw);
      S.logDecision({ action: 'tokens-changed', note: body.note || '' });
      return { ok: true };
    case 'PUT /api/standards': {
      S.saveStandards(body.standards);
      S.logDecision({ action: 'standards-changed' });
      return { ok: true };
    }
    case 'PUT /api/product':
      if (typeof body.product !== 'string') throw new S.HttpError(400, 'Send the product description as text.');
      S.saveProduct(body.product);
      S.logDecision({ action: 'product-changed' });
      return { ok: true };
    case 'PUT /api/design-brief':
      if (typeof body.designBrief !== 'string') throw new S.HttpError(400, 'Send the design brief as text.');
      S.saveDesignBrief(body.designBrief);
      S.logDecision({ action: 'design-brief-changed' });
      return { ok: true };
    case 'GET /api/unreadable':
      return { files: S.unreadableFiles() };
    case 'GET /api/design-guide':
      return designGuide();
    case 'PUT /api/design-guide':
      if (typeof body.on !== 'boolean') throw new S.HttpError(400, 'Send "on" as true or false.');
      return setDesignGuideOn(body.on);
    case 'POST /api/design-guide/copy':
      return copyDesignGuideToWorkspace({ onStep });
    case 'GET /api/background-checks':
      return checker.status();
    case 'PUT /api/background-checks':
      if (typeof body.on !== 'boolean') throw new S.HttpError(400, 'Send "on" as true or false.');
      return setChecksOn(body.on, checker);
    case 'GET /api/standards/effect':
      return { rules: ruleEffects() };
    case 'GET /api/standards/on': {
      const kind = S.checkKind(q.kind);
      return { rules: rulesOn(kind, S.checkName(q.name), q.run ? S.checkRunId(q.run) : '') };
    }
    case 'GET /api/standards/catalog':
      return ruleCatalog();
    case 'POST /api/review/all': {
      const items = Array.isArray(body.items) ? body.items : [];
      for (const it of items) S.markReviewed(S.checkKind(it.kind), S.checkName(it.name));
      return { ok: true, count: items.length };
    }
    case 'POST /api/artifact':
      S.createArtifact(body.kind, body.name, body.description);
      return { ok: true };
    case 'PUT /api/spec':
      S.savePersonSpec(body.kind, body.name, body.spec);
      return { ok: true };
    case 'POST /api/group':
      return S.setGroup(body.kind, body.name, body.group);
    case 'POST /api/review':
      S.markReviewed(body.kind, body.name);
      return { ok: true };
    case 'POST /api/knobs':
      return A.saveKnobs(S.checkKind(body.kind), S.checkName(body.name), body.knobs);
    case 'POST /api/artifact/delete':
      return A.deleteArtifact(body.kind, body.name);
    case 'POST /api/artifact/rename':
      return A.renameArtifact(body.kind, body.name, body.to);
    case 'POST /api/shell/default':
      S.setDefaultShell(body.name);
      return { ok: true };
    case 'GET /api/load-problem':
      if (!loadProblem) throw new S.HttpError(503, 'The dev server is not ready.');
      return loadProblem(q.url);
    case 'GET /api/compiled': {
      if (!compiled) throw new S.HttpError(503, 'The dev server is not ready.');
      const { url, css, styles, problems, framed } = await compiled(q.entry);
      return { url, css, styles, problems, ...(framed ? { framed } : {}) };
    }
    case 'POST /api/share':
      return shareDesigns(body);
    case 'POST /api/share/picture':
      return sharePicture(body);
    case 'GET /api/files': {
      const dir = dirFromQuery(q);
      const spec = S.readJson(path.join(dir, 'spec.json'), null);
      return { spec, ...(q.only === 'spec' ? {} : { files: S.readCode(dir) }), shell: S.previewShell(spec) };
    }
    case 'GET /api/runs':
      return new Json(S.runsSinceText(q.since || ''));
    case 'POST /api/approve':
      S.approveVariant(body.runId, body.variant, body.knobs);
      return { ok: true };
    case 'POST /api/flow/approve':
      return Flows.approvePages(String(body.id || ''), body.picks);
    case 'POST /api/flow/delete':
      return Flows.deleteFlow(String(body.id || ''));
    case 'GET /api/runs/quiet':
      return { quiet: quietRounds(S.listAllRuns().filter((r) => !S.isChanging(r.id)), S.getRoot()) };
    case 'GET /api/runs/tokens-since':
      return { since: q.run ? tokensSince(S.getStoredRun(S.checkRunId(q.run))) : {} };
    case 'GET /api/runs/past':
      return S.pastOptions(q);
    case 'POST /api/approve/again':
      return useOption(body.runId, String(body.variant || ''), body.knobs);
    case 'POST /api/dismiss/restore':
      return restoreDismissed(body.runId, body.variant ? String(body.variant) : '');
    case 'POST /api/rounds/delete':
      await Promise.all([stopCommentsOn(body.runId, body.variant), stopCombineInto(body.runId)]);
      return deleteForGood(body.runId, body.variant ? String(body.variant) : '');
    case 'POST /api/round-choice':
      return S.chooseOption(body.runId, body.decision, body.variant == null ? '' : String(body.variant));
    case 'POST /api/round-note':
      return S.noteOption(body.runId, body.variant, body.note);
    case 'POST /api/combine':
      return combinePicks(body);
    case 'POST /api/combine/stop':
      return stopCombine(body);
    case 'GET /api/comments':
      return listComments(q.run);
    case 'POST /api/comments':
      return addComment(body);
    case 'POST /api/comments/reply':
      return replyTo(body);
    case 'POST /api/comments/stop':
      return stopComment(body);
    case 'POST /api/comments/back':
      return putBack(body);
    case 'POST /api/comments/resolve':
      return resolveComment(body);
    case 'POST /api/checks':
      noteChecked();
      dueKnown = null;
      return tellMarks(recordChecks(body));
    case 'GET /api/checks': {
      const kind = S.checkKind(q.kind);
      const name = S.checkName(q.name);
      return { ...S.checksState(kind, name), against: S.checkInputs(kind, name) };
    }
    case 'GET /api/checks/due': {
      const items = S.checksDue();
      if (items.some((i) => i.linked)) void ahead?.().catch(() => {});
      return { items };
    }
    case 'GET /api/history':
      return H.history();
    case 'POST /api/history/undo':
      return H.undo(body.step);
    case 'POST /api/history/redo':
      return H.redo();
    case 'POST /api/history/skip':
      return H.skip(body.way, body.step);
    case 'POST /api/dismiss':
      await Promise.all([stopCommentsOn(body.runId, body.variant), stopCombineInto(body.runId)]);
      return body.variant ? dismissVariant(body.runId, String(body.variant)) : dismissRun(body.runId);
    case 'GET /api/flavors':
      return F.flavorCatalog();
    case 'PUT /api/flavors':
      return { entry: F.saveOwn(body.type ? String(body.type) : 'flavor', body) };
    case 'POST /api/flavors/remove':
      return F.removeOwn(body.type ? String(body.type) : 'flavor', String(body.id || ''));
    case 'GET /api/board':
      return Board.readBoard();
    case 'PUT /api/board':
      return { pin: Board.savePin(body) };
    case 'POST /api/board/remove':
      return Board.removePin(String(body.id || ''));
    case 'GET /api/workspace':
      return { ...W.workspaceInfo(), newIn: W.defaultParent() };
    case 'GET /api/repo':
      return { overview: repoOverview(S.repoRoot()) };
    case 'GET /api/overview':
      return overview(q);
    case 'POST /api/workspace':
      return W.openWorkspace(body.path ?? null);
    case 'GET /api/library':
      await libraryReady();
      return { library: S.repoRoot() ? librarySummary() : null, ready: appReady(), leftOut: S.repoRoot() ? leftOutList(libraryNow()) : [] };
    case 'POST /api/library/add':
    case 'POST /api/library/update': {
      const id = String(body.id || '');
      const adds = route.endsWith('/add');
      if (adds && !id.includes('#')) throw new S.HttpError(400, 'Say which component to add.');
      if (!appReady()) throw new S.HttpError(400, 'Your agent has to set the app up for Flipbook first.');
      const plan = await planLibrary(adds ? { ids: [id] } : {});
      if (adds && !plan.added.length) throw new S.HttpError(409, plan.kept[0] ?? plan.needs[0]?.why ?? 'The app no longer has that component.');
      let step;
      await H.track(adds ? `Added ${plan.added[0]} from the app` : "Brought the app's components up to date", () => writeLibrary(plan), [], { onStep: (id) => (step = id) });
      const now = adds ? libraryNow() : null;
      const added = now?.scan.components.find((c) => c.id.toLowerCase() === id.toLowerCase());
      const unstyled = Boolean(added && stylesNotLoaded({ app: now.repo, root: S.getRoot(), scan: now.scan, component: added.file }).length);
      return { added: plan.added, updated: plan.updated.length, ...(unstyled ? { unstyled } : {}), ...(step ? { step } : {}) };
    }
    case 'GET /api/storage':
      return Store.usage();
    case 'POST /api/storage/cleanup':
      return Store.cleanup();
    case 'POST /api/workspace/create':
      return startProduct(body);
    case 'GET /api/systems':
      return { systems: listSystems() };
    case 'GET /api/systems/offer':
      return whatToSave();
    case 'GET /api/systems/plan':
      return systemPlan(String(q.id || ''));
    case 'POST /api/systems/save':
      return saveSystem({ name: body.name, items: body.items, tokens: body.tokens !== false, rules: body.rules !== false, product: body.product === true, replace: body.replace === true });
    case 'POST /api/systems/add':
      return addSystem(String(body.id || ''), { items: body.items, tokens: body.tokens !== false, rules: body.rules !== false, take: body.take });
    case 'POST /api/systems/delete':
      return deleteSystem(String(body.id || ''));
    case 'GET /api/workspace/check':
      return checkFolderApart(q.path || '');
    case 'POST /api/workspace/reveal':
      return revealWorkspace();
    case 'POST /api/workspace/forget':
      return W.forgetWorkspace(body.path);
    case 'GET /api/folders':
      return W.listFolders(q.path || '');
    case 'POST /api/agent/selection':
      if (JSON.stringify(body) !== lastShown) checker.used();
      lastShown = JSON.stringify(body);
      setSelection(body);
      return { ok: true };
    case 'POST /api/agent/checker':
      return { ...heardChecker(body), due: anyDue() };
    case 'GET /api/agent/status':
      return getAgentStatus();
    case 'GET /api/agents':
      return { ...listAgents(), link: linkJob(), syncWith: agentFor('sync')?.id };
    case 'GET /api/agents/jobs':
      return agentJobs();
    case 'PUT /api/agents/jobs':
      return chooseAgent(body);
    case 'POST /api/agents/connect':
      return { agent: await connectAgent(String(body.id || ''), undefined, { replace: body.replace === true }) };
    case 'POST /api/agents/link':
      return { link: startLink(String(body.id || '')) };
    case 'POST /api/agents/link/stop':
      return { link: stopLink() };
    case 'POST /api/agents/link/tokens': {
      const here = linkedOver();
      if (!here) throw new S.HttpError(409, 'That sync is over. Sync again to compare the tokens.');
      let step;
      const { raw, names } = takeFromApp(here, (Array.isArray(body.tokens) ? body.tokens : []).map(String));
      await H.track(names.length === 1 ? `Took ${names[0]} from the app` : `Took ${names.length} tokens from the app`, () => {
        S.saveTokens(raw);
        S.logDecision({ action: 'tokens-changed', note: 'Taken from the app after a sync' });
      }, [], { onStep: (id) => (step = id) });
      return { taken: names.length, ...(step ? { step } : {}) };
    }
    case 'POST /api/agents/disconnect':
      return { agent: await disconnectAgent(String(body.id || '')) };
    case 'GET /api/help/about':
      return about();
    case 'GET /api/help/agent':
      return Help.agentText();
    case 'GET /api/help/brief':
      return Help.briefPreview(q);
    case 'GET /api/help/activity':
      return activityList();
    case 'GET /api/help/call':
      return activityCall(q.id);
    default:
      throw new S.HttpError(404, 'Unknown API route.');
  }
}

export function viewOriginOf(a) {
  if (!a || typeof a !== 'object') return null;
  const v6 = a.family === 'IPv6' || a.family === 6;
  const host = v6 ? `[${a.address === '::' ? '::1' : a.address}]` : a.address === '0.0.0.0' ? '127.0.0.1' : a.address;
  return `http://${host}:${a.port}`;
}

const NOT_FROM_OTHER_SITES = ['/api/load-problem', '/api/compiled', '/api/workspace/check', '/api/folders'];

export function apiHandlers({ loadProblem, compiled, ahead, browser, itemsRead } = {}) {
  S.init();
  const stops = [];
  const checker = runChecker(browser);
  stops.push(() => checker.close());
  const events = createEvents({
    onChange: () => {
      dueKnown = null;
      checker.changed();
    },
  });
  stops.push(() => events.close());
  stops.push(() => stopLink());
  stops.push(() => stopAllComments());
  stops.push(() => stopAllCombines());
  settleLostCombines();
  keepMarkdown();
  setAgentEvents(events);
  return {
    events,
    async handle(req, res, next) {
      if (!req.url || !req.url.startsWith('/api/')) return next();
      if (refuseForeign(req, res)) return;
      if (NOT_FROM_OTHER_SITES.some((at) => req.url.startsWith(at)) && refuseCrossSite(req, res)) return;
      if (req.method === 'GET' && (req.url === '/api/events' || req.url.startsWith('/api/events?'))) return events.serve(req, res);
      if (req.method === 'GET' && req.url.startsWith('/api/fonts/')) return serveFont(req, res, { fonts: S.getTokens().fonts, repo: S.repoRoot(), fontsAt });
      if (req.method === 'GET' && req.url.startsWith('/api/board/image/')) return Board.serveImage(req, res);
      if (req.method === 'PUT' && req.url.startsWith('/api/board/image?')) {
        try {
          const name = new URL(req.url, 'http://localhost').searchParams.get('name') || '';
          return send(res, 200, Board.saveImage(name, await Board.readImageBody(req)));
        } catch (e) {
          return send(res, e.status || 500, { error: saidOf(e) });
        }
      }
      if (req.url.startsWith('/api/tokens.css')) {
        syncCompiledTokens();
        const css = S.readText(path.join(S.getRoot(), 'tokens.css')) ?? '';
        const v = new URL(req.url, 'http://localhost').searchParams.get('v') || '';
        const current = S.getTokens().hash;
        const etag = `"${S.hash(css)}"`;
        res.setHeader('Content-Type', 'text/css');
        res.setHeader('ETag', etag);
        res.setHeader('Cache-Control', v && v.split('-')[0] === current ? 'private, max-age=86400' : 'no-cache');
        if (req.headers['if-none-match'] === etag) {
          res.statusCode = 304;
          res.end();
          return;
        }
        res.end(css);
        return;
      }
      try {
        const url = new URL(req.url, 'http://localhost');
        if (req.method !== 'GET' && !BY_ITSELF.test(`${req.method} ${url.pathname}`)) checker.used();
        const body = req.method === 'GET' ? {} : await readBody(req);
        const route = `${req.method} ${url.pathname}`;
        const run = () => handle(route, Object.fromEntries(url.searchParams), body, { loadProblem, compiled, ahead, itemsRead, checker, onStep: (id) => res.setHeader('X-Flipbook-Step', id) });
        send(res, 200, HISTORY_LABELS[route] ? await tracked(route, body, run, res) : await run(), req);
      } catch (e) {
        send(res, e.status || 500, { error: saidOf(e), ...(e.skip ? { skip: e.skip } : {}) });
      }
    },
    listening(address, settled) {
      const origin = typeof address === 'string' ? address : viewOriginOf(address);
      if (origin) setViewOrigin(origin);
      checker.listen(origin, settled);
    },
    close() {
      for (const stop of stops.splice(0)) stop();
    },
  };
}
