import path from 'node:path';
import * as S from './store.js';
import { tokenReach } from './rounds/tokenRound.js';
import { ruleEffects } from './checks/ruleEffect.js';
import * as V from './versions.js';
import { SAMPLE_NAME } from './workspace.js';
import { importedRawLeft } from './checks/lint.js';
import { nounOf } from './kinds.js';
import { sharingLookups } from './compile/packages.js';
import { MAX_PROBLEMS } from './checks/tokenCheck.js';
import { contrastRatio, parseColor } from './checks/tokenContrast.js';
import { NEED, failingPairs, measuredPairs, unreadPairs, worstOf } from './contrastPairs.js';
import { rolesIn } from './tokenRoles.js';

const keyOf = (a) => `${a.kind}/${a.name}`;

export function unusedTokens(flat, codeByItem) {
  if (!Object.keys(codeByItem).length) return [];
  const reach = tokenReach(flat, codeByItem);
  return flat.filter((t) => !reach[t.path].length).map((t) => t.path);
}

export const ruleStatus = (checks) => (!checks.length ? 'guidance' : checks.some((c) => c.partly) ? 'partly' : 'checked');

let memo = null;

const checkStates = (artifacts) => sharingLookups(() => {
  const shells = S.shellIndex();
  return new Map(artifacts.filter((a) => a.hasCode).map((a) => [keyOf(a), S.checksState(a.kind, a.name, shells)]));
});

function system(artifacts, states = checkStates(artifacts)) {
  const tokens = S.getTokens();
  const standards = S.getStandards();
  const built = artifacts.filter((a) => a.hasCode);
  const code = Object.fromEntries(built.map((a) => [keyOf(a), S.readCodeShared(S.artifactDir(a.kind, a.name))]));
  const checks = Object.fromEntries(built.map((a) => {
    const state = states.get(keyOf(a));
    return [keyOf(a), state?.current ? state.findings : null];
  }));
  const sig = JSON.stringify([
    S.getRoot(),
    tokens.hash,
    standards.map((s) => [s.id, s.scope, S.standardHash(s), S.ruleLevel(s), S.ruleItems(s), s.check?.pattern || '', s.check?.message || '']),
    built.map((a) => [keyOf(a), S.codeHash(code[keyOf(a)]), Boolean(a.spec.link), a.spec.status, a.spec.builtAgainst?.at || '', a.stale.length, a.spec.states?.length || 0, checks[keyOf(a)]]),
  ]);
  if (memo?.sig === sig) return memo.value;
  let effects = {};
  try {
    effects = ruleEffects();
  } catch {
  }
  const rules = standards.map((s) => {
    const e = effects[s.id] || { checks: [], results: [], inScope: 0 };
    const failing = new Map();
    let unknown = 0;
    for (const r of e.results) {
      for (const f of r.failing) failing.set(keyOf(f), { kind: f.kind, name: f.name, text: f.texts?.[0] || '' });
      unknown = Math.max(unknown, r.unknown.length);
    }
    return { id: s.id, title: s.title, scope: s.scope || 'all', level: S.ruleLevel(s), ...(S.ruleItems(s).length ? { items: S.ruleItems(s) } : {}), status: ruleStatus(e.checks), inScope: e.inScope, failing: [...failing.values()], unknown };
  });
  const findings = built
    .map((a) => ({ kind: a.kind, name: a.name, texts: (checks[keyOf(a)] || []).map((f) => f.text) }))
    .filter((f) => f.texts.length)
    .map((f) => ({ ...f, count: f.texts.length, texts: f.texts.slice(0, 3) }));
  const value = { rules, findings, unusedTokens: built.some((a) => a.spec.link) ? [] : unusedTokens(tokens.flat, code) };
  memo = { sig, value };
  return value;
}

function versionHeads(artifacts) {
  const out = {};
  const mark = V.logMark();
  for (const a of artifacts) {
    if (!a.hasCode) continue;
    try {
      const head = V.headOf(a.kind, a.name, mark);
      if (head) out[keyOf(a)] = { id: head.id, n: head.n, at: head.at, source: head.source?.type || 'seed', ...(head.title ? { title: head.title } : {}) };
    } catch {
    }
  }
  return out;
}

export async function overview(q = {}) {
  const artifacts = S.listArtifacts();
  const repo = S.repoRoot();
  return {
    recent: S.recentDecisions(q.limit),
    workspace: { name: repo ? path.basename(repo) : SAMPLE_NAME, folder: repo || S.getRoot(), connected: Boolean(repo) },
    versions: versionHeads(artifacts),
    ...system(artifacts),
  };
}

export const HEALTH_TOP = 3;

const clip = (text, max) => String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const itemWord = (a) => `${nounOf(a.kind)} ${a.name}`;
const OPEN_STATES = new Set(['ready', 'generating', 'error']);

const rawMemo = new Map();

export function liveRawLeft(art) {
  if (!art?.spec?.imported) return 0;
  const code = S.readCodeShared(S.artifactDir(art.kind, art.name));
  if (!Object.keys(code).length) return 0;
  const key = `${S.codeHash(code)}:${S.getTokens().hash}`;
  const hit = rawMemo.get(keyOf(art));
  if (hit?.key === key) return hit.count;
  const count = importedRawLeft(code);
  rawMemo.set(keyOf(art), { key, count });
  return count;
}

function openRoundItems() {
  const out = new Set();
  for (const r of S.listAllRuns()) {
    if (r.kind === 'tokens' || r.approved) continue;
    if ((r.variants || []).some((v) => OPEN_STATES.has(v.status) && !S.isDropped(v))) out.add(`${r.kind}/${r.name}`);
  }
  return out;
}

function tokensHealth(t) {
  if (t.broken) return { broken: t.error || 'tokens.json does not parse' };
  if (!t.problems?.length) return null;
  const capped = t.problems.length >= MAX_PROBLEMS;
  return { problems: t.problems.slice(0, 5).map((p) => p.text), ...(t.problems.length > 5 ? { more: capped ? `${t.problems.length - 5} or more` : t.problems.length - 5 } : {}) };
}

const HARD_TOP = 4;

export function hardToRead({ flat, broken } = S.getTokens()) {
  if (broken) return null;
  const roles = rolesIn(flat);
  const modes = flat.some((t) => t.dark !== undefined) ? ['light', 'dark'] : ['light'];
  const at = (mode) => (modes.length > 1 ? ` in ${mode}` : '');
  const unread = new Set();
  const found = modes.flatMap((mode) => {
    const values = S.resolveTokens(flat, mode);
    const colorOf = (p) => (roles.has(p) ? parseColor(values[roles.get(p).name]) : undefined);
    for (const p of unreadPairs(colorOf)) unread.add(`${roles.get(p.fg).path} on ${roles.get(p.bg).path}${at(mode)}`);
    return worstOf(failingPairs(measuredPairs(colorOf, mode === 'dark'), contrastRatio)).map((p) => `${roles.get(p.fg).path} on ${roles.get(p.bg).path} is ${p.ratio} to 1${at(mode)}`);
  });
  if (!found.length && !unread.size) return null;
  const few = (list) => `${list.slice(0, HARD_TOP).join('; ')}${list.length > HARD_TOP ? `; and ${list.length - HARD_TOP} more` : ''}`;
  const lines = [found.length && `${few(found)}. Text needs ${NEED} to 1.`, unread.size && `Not measured, because Flipbook cannot read a color here: ${few([...unread])}.`];
  return { count: found.length, line: lines.filter(Boolean).join(' ') };
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

export function health(artifacts = S.listArtifacts(), { top = HEALTH_TOP } = {}) {
  const states = checkStates(artifacts);
  const sys = system(artifacts, states);
  const out = {};
  const unread = S.unreadableFiles().filter((f) => f.file !== 'tokens.json');
  if (unread.length) out.unreadable = { files: unread.slice(0, 5).map((f) => `${f.file}: ${f.error}`), ...(unread.length > 5 ? { more: unread.length - 5 } : {}), next: 'Flipbook leaves these out until they can be read. Tell the person, and fix only the mistake in each file.' };
  const tokens = tokensHealth(S.getTokens());
  if (tokens) out.tokens = tokens;
  const hard = hardToRead();
  if (hard) out.hardToRead = hard.line;
  const failing = sys.rules
    .filter((r) => r.failing.length)
    .sort((a, b) => (a.level === 'must' ? 0 : 1) - (b.level === 'must' ? 0 : 1) || b.failing.length - a.failing.length);
  if (failing.length) {
    out.failingRules = failing.slice(0, top).map((r) => ({
      id: r.id,
      title: r.title,
      level: r.level,
      items: r.failing.slice(0, 3).map(itemWord),
      ...(r.failing.length > 3 ? { more: r.failing.length - 3 } : {}),
      first: clip(r.failing[0].text, 120),
    }));
    if (failing.length > top) out.moreFailingRules = failing.length - top;
  }
  const rendered = [...sys.findings].sort((a, b) => b.count - a.count);
  if (rendered.length) {
    out.rendered = rendered.slice(0, top).map((f) => ({ item: itemWord(f), count: f.count, first: clip(f.texts[0], 120) }));
    if (rendered.length > top) out.moreRendered = rendered.length - top;
  }
  const review = artifacts.filter((a) => a.stale.length);
  if (review.length) {
    out.needsReview = review.slice(0, top).map((a) => ({ item: itemWord(a), why: clip(a.stale[0].text, 120), ...(a.stale.length > 1 ? { reasons: a.stale.length } : {}) }));
    if (review.length > top) out.moreNeedsReview = review.length - top;
  }
  const staleChecks = artifacts.filter((a) => a.hasCode && a.spec.status === 'approved' && !states.get(keyOf(a))?.current).length;
  if (staleChecks) out.staleChecks = staleChecks;
  if (sys.unusedTokens.length) out.unusedTokens = { count: sys.unusedTokens.length, some: sys.unusedTokens.slice(0, 8) };
  const open = openRoundItems();
  const bare = artifacts.filter((a) => !a.hasCode && !open.has(keyOf(a)));
  if (bare.length) out.noDesignYet = { count: bare.length, some: bare.slice(0, 5).map(itemWord) };
  const parts = [
    unread.length ? `${plural(unread.length, 'file', 'files')} cannot be read` : '',
    tokens?.broken ? 'tokens.json does not parse' : tokens ? (typeof tokens.more === 'string' ? `${MAX_PROBLEMS} or more token problems` : plural(tokens.problems.length + (tokens.more || 0), 'token problem', 'token problems')) : '',
    hard?.count ? `${plural(hard.count, 'color pair is', 'color pairs are')} hard to read` : '',
    failing.length ? `${plural(failing.length, 'rule fails', 'rules fail')}` : '',
    rendered.length ? `${plural(rendered.length, 'design has', 'designs have')} rendered findings` : '',
    review.length ? `${plural(review.length, 'design needs', 'designs need')} review` : '',
    staleChecks ? `${plural(staleChecks, 'approved design has', 'approved designs have')} no current checks` : '',
    sys.unusedTokens.length ? `${plural(sys.unusedTokens.length, 'token is', 'tokens are')} unused` : '',
    bare.length ? `${plural(bare.length, 'item has', 'items have')} no design yet` : '',
  ].filter(Boolean);
  if (!parts.length) return 'Everything is in order: the tokens read, no rule fails, nothing rendered wrong and nothing needs review.';
  return { summary: `${parts.join('; ')}.`.replace(/^./, (c) => c.toUpperCase()), ...out, next: 'flipbook_read kind,name for an item\'s checks; flipbook_mark_reviewed only after you looked at one\'s render, or when the person asks. items marks every item that needs review.' };
}
