import * as S from '../store.js';
import { boardSummary } from '../board.js';
import { ROLES, countMissing } from '../tokenRoles.js';
import { appTabs, checkerReady, getSelection } from './agentState.js';
import { KINDS, isItemKind, nounOf } from '../kinds.js';
import { health, liveRawLeft } from '../overview.js';
import { currentFindings } from '../checks/lint.js';
import { flavorCatalog } from '../directions/flavors.js';
import { RULE_CATALOG } from '../checks/ruleCatalog.js';
import { decisionsSummary } from '../rounds/decisions.js';
import { recommendSaid } from '../rounds/recommend.js';
import { designGuide } from '../rounds/designGuide.js';
import { appState } from '../app/guide.js';
import { libraryLine } from './library.js';
import { flowsSummary } from './flows.js';
import { flipbookOrigin, viewUrl } from './kit.js';
import { aboutSystem, savedIds } from '../systems/folder.js';
import { inApp } from '../host.js';
import { picksWithContext, withTuning, tunedWithContext } from './selection.js';

const VIEW_IN_APP = 'flipbook_screenshot shows you a design: kind and name for the approved one, with runId and variant for one of a round (kind tokens for a tokens round).';
const VIEW_ABOUT = 'Its own page: every example and state. Add theme=dark, width=<px>, state=<id> or shell=0; flipbook_guide topic "screenshots" says how.';

export function roundSummary(run) {
  return {
    id: run.id,
    kind: run.kind,
    name: run.name,
    brief: String(run.brief || '').slice(0, 100),
    createdAt: run.createdAt,
    ...(run.approved ? { approved: run.approved } : {}),
    ...(run.kind === 'tokens' ? { showcase: (run.showcase || []).length } : {}),
    ...decisionsSummary(run),
    ...recommendSaid(run),
    variants: (run.variants || []).map((v) => ({
      id: v.id,
      status: v.status,
      ...(S.noteOn(run, v.id) ? { personNote: S.noteOn(run, v.id) } : {}),
      ...(run.plan?.find((p) => p.id === v.id)?.name ? { plan: run.plan.find((p) => p.id === v.id).name } : {}),
      ...(currentFindings(v.warnings).length ? { warnings: currentFindings(v.warnings).length } : {}),
      ...(v.status === 'ready' ? { checked: Boolean(run.kind === 'tokens' ? v.tokenChecks : v.checked) } : {}),
      ...(!run.approved && v.status === 'ready' ? { view: viewUrl({ kind: run.kind, name: run.name, runId: run.id, variant: v.id }) } : {}),
    })),
  };
}

const ITEM_LINES = 40;

function itemLine(a) {
  const raw = a.spec.imported ? liveRawLeft(a) : 0;
  const status = `${a.spec.status || 'draft'}${a.stale.length ? ', needs review' : ''}${raw ? `, imported with ${raw} raw value${raw === 1 ? '' : 's'} that ${raw === 1 ? 'has' : 'have'} no token yet` : ''}`;
  const about = String(a.spec.description || '').replace(/\s+/g, ' ').trim().slice(0, 64);
  return `${a.name} (${status})${about ? `: ${about}` : ''}`;
}

function itemsSummary(artifacts) {
  const out = {};
  artifacts.slice(0, ITEM_LINES).forEach((a) => {
    const key = KINDS[a.kind].section;
    (out[key] ||= []).push(itemLine(a));
  });
  if (artifacts.length > ITEM_LINES) out.moreNames = artifacts.slice(ITEM_LINES).map((a) => `${a.name}${a.kind === 'component' && !a.stale.length ? '' : ` (${[a.kind === 'component' ? '' : nounOf(a.kind), a.stale.length ? 'needs review' : ''].filter(Boolean).join(', ')})`}`);
  return out;
}

function tokensSummary() {
  const tokens = S.getTokens();
  return {
    count: tokens.flat.length,
    dark: tokens.flat.some((t) => t.dark !== undefined),
    ...(tokens.broken ? { broken: tokens.error } : {}),
    ...(tokens.problems?.length ? { problems: tokens.problems.slice(0, 8).map((p) => p.text) } : {}),
    ...(!tokens.broken && tokens.flat.length ? rolesMissing(tokens.flat) : {}),
  };
}

function rolesMissing(flat) {
  const n = countMissing(flat.map((t) => t.path));
  return n ? { missingRoles: `${n} of ${ROLES.length}` } : {};
}

const RECENT_ROUNDS = 6;

const OLDER_OPEN_ROUNDS = 20;
const openRoundLine = (run) => `${run.id} ${nounOf(run.kind)} ${run.name} (${run.variants.filter((v) => v.status === 'ready').length} ready)`;

const roundLine = (run) => {
  const { id, kind, name, createdAt, ...rest } = roundSummary(run);
  return { id, item: kind === 'tokens' ? 'tokens' : `${nounOf(kind)} ${name}`, ...rest };
};

export function overview() {
  const sel = getSelection();
  const artifacts = S.listArtifacts();
  const all = S.listAllRuns().sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  const runs = all.slice(0, RECENT_ROUNDS);
  const recent = new Set(runs.map((r) => r.id));
  const undecided = S.openRounds(all);
  const laterOne = (r) => (r.kind === 'tokens' ? all.some((o) => o.kind === 'tokens' && o.id !== r.id && o.picks?.some((p) => p.runId === r.id)) : all.slice(0, all.indexOf(r)).some((o) => o.kind === r.kind && o.name === r.name));
  const replaced = (r) => !r.approved && !S.isDismissed(r) && !undecided.includes(r) && laterOne(r);
  const older = undecided.filter((r) => !recent.has(r.id));
  const openTokens = older.filter((r) => r.kind === 'tokens');
  const olderOpen = older.filter((r) => r.kind !== 'tokens' && r.variants.some((v) => v.status === 'ready'));
  const origin = flipbookOrigin();
  const none = inApp() ? 'no window open' : 'not open in a browser';
  const at = inApp() ? '' : ` (${origin})`;
  return {
    workspace: { root: S.getRoot(), ...(S.repoRoot() ? { repository: S.repoRoot() } : {}), ...(S.missingWorkspace() ? { missing: `${S.missingWorkspace()} was open before and is not there any more, so this is the sample workspace. Do not design here for that app: ask the person where it is now, or open its folder with flipbook_open_workspace.` } : {}) },
    app: `${appTabs() ? (inApp() ? 'open' : `open in ${appTabs()} tab(s)`) : `${none}: flipbook_open needs it open${at}`}${checkerReady() ? '' : '. Nothing draws designs now: see flipbook_checks'}`,
    selection: { open: sel.open, picks: picksWithContext(sel.picks.map(withTuning)), tuned: tunedWithContext(sel.tuned) },
    health: health(artifacts),
    views: inApp() ? { how: VIEW_IN_APP } : { item: `${origin}/view/<components|scenes|shells>/<Name>`, variant: `${origin}/view/<components|scenes|shells>/<Name>/round/<runId>/<variant>`, about: VIEW_ABOUT },
    items: itemsSummary(artifacts),
    ...flowsSummary(),
    tokens: tokensSummary(),
    rules: S.getStandards().map((r) => ({ id: r.id, title: r.title, ...(r.scope && r.scope !== 'all' ? { scope: r.scope } : {}), level: S.ruleLevel(r), ...(S.ruleItems(r).length ? { items: S.ruleItems(r) } : {}) })),
    product: productSummary(),
    designBrief: designBriefSummary(),
    designGuide: designGuideState(),
    moodBoard: moodBoardSummary(),
    ...appState(),
    ...libraryLine(),
    ...savedSystemsSummary(artifacts),
    ...foundationsSummary(),
    flavors: flavorSummary(),
    libraries: librarySummary(),
    references: referenceSummary(),
    patterns: patternSummary(),
    recommendedRules: { count: RULE_CATALOG.length, more: 'flipbook_guide topic "rules" lists recommended rules; one is in force only once it is in standards.json.' },
    recentRounds: runs.map((r) => ({ ...roundLine(r), ...(replaced(r) ? { replaced: true } : {}) })),
    ...(openTokens.length ? { openTokenRounds: openTokens.map(roundLine) } : {}),
    ...(olderOpen.length ? { olderOpenRounds: olderOpen.slice(0, OLDER_OPEN_ROUNDS).map(openRoundLine) } : {}),
    ...(olderOpen.length > OLDER_OPEN_ROUNDS ? { moreOlderOpenRounds: olderOpen.length - OLDER_OPEN_ROUNDS } : {}),
  };
}

const SAVED_LISTED = 12;

function savedSystemsSummary(artifacts) {
  if (artifacts.length || !S.hasNoTokens()) return {};
  const ids = savedIds();
  if (!ids.length) return {};
  return { savedSystems: { list: ids.slice(0, SAVED_LISTED).map((id) => ({ id, name: aboutSystem(id).name })), ...(ids.length > SAVED_LISTED ? { more: ids.length - SAVED_LISTED } : {}), next: 'This workspace is empty and the person has saved design systems. Before a tokens round, ask whether to start from one of these or make a new look. flipbook_systems plan shows what one would add, and add brings it.' } };
}

function flavorSummary() {
  const c = flavorCatalog();
  const groups = {};
  for (const f of c.flavors) (groups[f.group || 'Other'] ||= []).push(f.id);
  return {
    count: c.flavors.length + c.own.length,
    groups,
    ...(c.own.length ? { own: c.own.map((f) => ({ id: f.id, name: f.name, line: f.line })) } : {}),
    more: 'flipbook_guide topic "flavors" gives their lines and guidance; pass ids to flipbook_start_round as flavors.',
  };
}

const countBy = (list, keys, keyOf) => Object.fromEntries(keys.map((k) => [k, list.filter((e) => keyOf(e) === k).length]).filter(([, n]) => n));

function librarySummary() {
  const { kinds, list, own } = flavorCatalog().libraries;
  return {
    count: list.length,
    kinds: countBy(list, kinds.map((k) => k.id), (l) => l.kind),
    ...(own.length ? { own: own.map((l) => ({ id: l.id, name: l.name, line: l.line })) } : {}),
    more: 'flipbook_guide topic "libraries" lists them; flipbook_start_round takes ids or names as libraries.',
  };
}

function referenceSummary() {
  const { groups, list, own } = flavorCatalog().references;
  return {
    count: list.length,
    groups: countBy(list, groups, (r) => r.group),
    ...(own.length ? { own: own.map((r) => ({ id: r.id, name: r.name, line: r.line })) } : {}),
    more: 'flipbook_guide topic "references" lists them; flipbook_start_round takes ids or names as references.',
  };
}

function patternSummary() {
  const { uses, list, own } = flavorCatalog().patterns;
  return {
    count: list.length,
    uses: Object.fromEntries(uses.map((u) => [u, list.filter((e) => e.uses.includes(u)).length]).filter(([, n]) => n)),
    ...(own.length ? { own: own.map((e) => ({ id: e.id, name: e.name, line: e.line })) } : {}),
    more: 'flipbook_guide topic "patterns" lists them with uses and guidance; flipbook_start_round takes ids or names as patterns.',
  };
}

function foundationsSummary() {
  const tokens = S.getTokens();
  if (tokens.broken) return { foundations: { unset: ['tokens.json does not parse', ...(S.hasProductText() ? [] : ['the product description is not written'])], next: S.tokensBrokenText(tokens) } };
  const empty = S.hasNoTokens();
  const unset = [
    ...(S.hasProductText() ? [] : ['the product description is not written']),
    ...(empty ? ['the workspace has no tokens yet'] : []),
  ];
  if (!unset.length) return {};
  if (S.repoRoot() && empty) {
    return { foundations: { unset, next: `A repository is connected, so its tokens can come from there: read how it defines and uses its colors, type, spacing, shadows and motion, and map them onto Flipbook's standard roles with flipbook_set_tokens (flipbook_guide topic "roles" has the names and how to map a repository). That is not a step on the person's Undo: to take it back, restore the earlier tokens with flipbook_restore_version (kind "tokens") or set them again with flipbook_set_tokens. Write the app's setup too, when it is a React app, so designs can use its real components (flipbook_guide topic "app"). Say so to the person in a line, and write the product description from what they told you, asking about the rest. No round has to wait for this: with no tokens, designs use plain CSS values. Start a tokens round (flipbook_start_round kind "tokens") only when the person wants new tokens rather than the repository's.` } };
  }
  if (empty) {
    return { foundations: { unset, next: `No round has to wait for this: start what the person asked for. With no tokens, designs use plain CSS values.${S.hasProductText() ? '' : ' Write the product description from what they told you, asking about the rest.'} When they want one look shared by many designs, a tokens round (flipbook_start_round kind "tokens") builds the whole set: the standard roles (flipbook_guide topic "roles"), with dark values. Nothing in the tokens changes until they approve a variant.` } };
  }
  return { foundations: { unset, next: 'The product description is not written: ask the person in a line what the product is and who it is for, and write it in product.md. Content you make up before they answer is a placeholder: say so. Before a set of new items, also start a tokens round (flipbook_start_round kind "tokens") and write the design brief once the direction is clear' } };
}

function productSummary() {
  const text = S.getProduct().trim();
  return S.hasProductText(text) ? { written: true, words: text.split(/\s+/).length, file: 'product.md' } : { written: false, write: `product.md, from what the person said${text ? '; keep its first line, the name of the product' : ''}` };
}

function designGuideState() {
  const g = designGuide();
  return g.on ? g.source : 'off';
}

function moodBoardSummary() {
  const { pins, images, problems } = boardSummary();
  return {
    pins,
    ...(pins ? { read: `board.json${images ? ' and its images in board/' : ''}: what the person likes` } : {}),
    pin: 'If asked: flipbook_guide "formats", ids ["board.json"]',
    ...(problems.length ? { problems: problems.slice(0, 5), ...(problems.length > 5 ? { moreProblems: problems.length - 5 } : {}) } : {}),
  };
}

function designBriefSummary() {
  const text = S.getDesignBrief().trim();
  return S.hasProductText(text) ? { written: true, words: text.split(/\s+/).length, file: 'design-brief.md' } : { written: false, write: 'design-brief.md, from what the person said' };
}
