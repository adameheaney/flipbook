import * as S from '../store.js';
import * as V from '../versions.js';
import { atomically } from '../history/history.js';
import { saidOf } from '../diskErrors.js';
import { addSystem, systemPlan } from '../systems/add.js';
import { isOpen, isSaved, itemKey, listSystems, systemRoot } from '../systems/folder.js';
import { saveSystem } from '../systems/save.js';
import { ANSWER_LIMIT, fitList } from './answerSize.js';
import { reviewAnswer } from './housekeeping.js';
import { fail, json, ok, str } from './kit.js';

const LEVELS = [Infinity, 200, 60, 20, 8];
const CLIPPED_VALUE = 120;
const LIST_LIMIT = ANSWER_LIMIT - 6000;
const SHORTENED = 'Some lists or values are cut for room.';

function fitted(build) {
  let out;
  for (const most of LEVELS) {
    out = { ...build(most), ...(most === Infinity ? {} : { shortened: SHORTENED }) };
    if (json(out).length <= ANSWER_LIMIT) break;
  }
  return ok(out);
}

const upTo = (list, most) => (list.length > most ? [...list.slice(0, most), `and ${list.length - most} more`] : list);
const words = (list, most) => upTo(list, most).join(', ');
const filled = (groups) => Object.fromEntries(Object.entries(groups).filter(([, list]) => list.length));

function byState(list, most, show = (x) => x.key) {
  const groups = {};
  for (const x of list) (groups[x.state] ??= []).push(x);
  return Object.fromEntries(Object.entries(groups).map(([state, of]) => [state, upTo(of, most).map((x) => (typeof x === 'string' ? x : show(x)))]));
}

const clip = (text, most) => (most !== Infinity && text.length > CLIPPED_VALUE ? `${text.slice(0, CLIPPED_VALUE - 3)}...` : text);
const valueOf = ({ value, dark }, most) => clip(`${value}${dark === undefined ? '' : ` (dark: ${dark})`}`, most);

const STATES = {
  new: 'not here yet: add brings it',
  same: 'the same in both',
  update: 'as it was added here, and the saved system has changed since: add updates it',
  clash: 'here, but different: add keeps the one here unless take names it',
  edited: 'changed here since it was added, and not in the saved system: add keeps the one here unless take names it',
  removed: 'added here before and gone since. add leaves out a design unless items names it, or a design that items names or add writes uses it; a token unless take names it or a design that add writes uses it; a rule unless take names it',
  blocked: 'its name is taken here, by another design or by a token or group of tokens: add leaves it out. A design that uses one of those is left out too',
};

const WHY_KEPT = {
  clash: 'the one here is different',
  edited: 'it was changed here since it was added',
  removed: 'it was added here before and is gone since',
  blocked: 'its name is taken here, or it uses a design whose name is',
};

const isMissing = ({ state }) => state === 'new' || state === 'removed';

const partsOf = ({ items, tokens, rules }) => [...items, ...tokens, ...rules];

function refusal(id) {
  if (!isSaved(id)) return 'There is no saved design system with that id. Action "list" gives the ids.';
  if (isOpen(id)) return 'That design system is the workspace open now. Open the app to use it in first (flipbook_open_workspace).';
  return '';
}

function shownSystem(s, most) {
  const items = {};
  for (const i of s.items) (items[i.kind] ??= []).push(i.name);
  return {
    id: s.id,
    name: s.name,
    ...(s.from?.name ? { from: s.from.name } : {}),
    ...(s.savedAt ? { savedAt: s.savedAt } : {}),
    ...(s.broken ? { broken: s.broken } : { designs: s.items.length, tokens: s.tokens, rules: s.rules }),
    ...(s.items.length ? { items: Object.fromEntries(Object.entries(items).map(([kind, names]) => [kind, upTo(names, most)])) } : {}),
    ...(s.fonts.length ? { fonts: upTo(s.fonts, most) } : {}),
    ...(s.usedHere ? { usedHere: s.usedHere } : {}),
    ...(s.open ? { open: 'This is the workspace open now.' } : {}),
  };
}

function list() {
  const all = listSystems();
  if (!all.length) return ok({ systems: [], note: 'No design system is saved yet. When the person asks, action "save" saves the open workspace as one.' });
  const linesAt = (most) => all.map((s) => json(shownSystem(s, most)));
  const sizeOf = (lines) => lines.reduce((sum, line) => sum + json(line).length + 2, 0);
  const most = LEVELS.find((n) => sizeOf(linesAt(n)) <= LIST_LIMIT) ?? LEVELS.at(-1);
  let left = 0;
  const lines = fitList(linesAt(most), {
    limit: LIST_LIMIT,
    rest: (rest) => {
      left = rest.length;
      return '';
    },
  }).filter(Boolean);
  return ok({
    systems: lines.map((line) => JSON.parse(line)),
    ...(left ? { more: `${left} more are left out for room: ${words(all.slice(-left).map((s) => s.id), 60)}. Action "plan" with an id shows what one holds.` } : {}),
    ...(most === Infinity ? {} : { shortened: SHORTENED }),
  });
}

function plan(id) {
  S.assertTokensReadable();
  S.assertStandardsReadable();
  const here = systemPlan(id);
  const present = new Set(partsOf(here).map((x) => x.state));
  const asks = present.has('clash') || present.has('edited');
  return fitted((most) => ({
    id,
    name: here.name,
    files: systemRoot(id),
    states: Object.fromEntries(Object.entries(STATES).filter(([state]) => present.has(state))),
    items: byState(here.items, most),
    tokens: byState(here.tokens, most, (t) => (['clash', 'edited'].includes(t.state) ? { token: t.key, here: valueOf(t.mine, most), saved: valueOf(t.theirs, most) } : t.key)),
    rules: byState(here.rules, most),
    next: `Nothing is added yet.${asks ? ' Ask the person which one to have for what is in clash or edited.' : ''}`,
  }));
}

const keysOf = (value) => value.map((k) => String(k).trim().replace(/^scene\//, 'page/'));

function listProblem(args, names) {
  const bad = names.find((n) => args[n] !== undefined && !Array.isArray(args[n]));
  return bad ? `Nothing was changed. Give ${bad} as a list, such as ["component/Button"].` : '';
}

function liveVersion(kind, name) {
  try {
    return V.list(kind, name).versions.find((v) => v.live)?.id ?? null;
  } catch {
    return null;
  }
}

const tokenMarks = () => new Map(S.getTokens().flat.map((t) => [t.path, json([t.value, t.dark ?? null, t.type])]));

function takeBackOf({ changed, versions, newDesigns }) {
  if (!changed.length && !newDesigns) return () => ({});
  const restore = changed.filter((c) => versions.get(c.key)).map(({ kind, name, key }) => ({ kind, ...(name ? { name } : {}), id: versions.get(key) }));
  const none = changed.filter((c) => !versions.get(c.key)).map((c) => c.key);
  const wholeFile = restore.some((r) => !r.name);
  return (most) => ({
    takeBack: {
      note: 'This is not a step on the person\'s Undo.',
      ...(restore.length ? { restore: upTo(restore, most), how: `flipbook_restore_version with each of these puts back what was here before.${wholeFile ? ' For tokens and rules that is the whole file, so later changes to it go too.' : ''}` } : {}),
      ...(none.length ? { noVersion: `Flipbook has no earlier version of ${words(none, most)}.` } : {}),
      ...(newDesigns ? { newDesigns: 'Deleting a design that was added is the person\'s, in Flipbook.' } : {}),
    },
  });
}

async function add(args) {
  const { id } = args;
  const problem = listProblem(args, ['items', 'take']);
  if (problem) return fail(problem);
  S.assertTokensReadable();
  S.assertStandardsReadable();
  const take = keysOf(args.take ?? []);
  const before = systemPlan(id);
  const was = new Map(partsOf(before).map((x) => [x.key, x]));
  const unknown = take.filter((k) => !was.has(k));
  if (unknown.length) return fail(`Nothing was changed. ${before.name} has no ${words(unknown, 20)}. take holds keys as action "plan" gives them, such as "component/Button" or "token/color.accent".`);
  const versions = new Map(['tokens', 'rules'].map((kind) => [kind, liveVersion(kind, kind)]));
  for (const { key, kind, name, state } of before.items) if (state === 'update' || take.includes(key)) versions.set(key, liveVersion(kind, name));
  const hadTokens = tokenMarks();
  const tokens = args.tokens !== false;
  const rules = args.rules !== false;
  const out = await atomically(() => addSystem(id, { ...(args.items === undefined ? {} : { items: keysOf(args.items) }), tokens, rules, take }));

  const after = systemPlan(id);
  const now = new Map(partsOf(after).map((x) => [x.key, x.state]));
  const nowTokens = tokenMarks();
  const designs = [...out.added, ...out.updated].map((i) => ({ ...i, key: itemKey(i) }));
  const wroteTokens = before.tokens.filter((t) => hadTokens.get(t.path) !== nowTokens.get(t.path));
  const wroteRules = before.rules.filter((r) => r.state !== 'same' && now.get(r.key) === 'same');
  const wrote = [...designs, ...wroteTokens, ...wroteRules].map((x) => x.key);
  const wasMissing = (key) => isMissing(was.get(key));
  const added = wrote.filter(wasMissing);
  const updated = wrote.filter((key) => !wasMissing(key));
  const kept = [
    ...out.kept.map((i) => was.get(itemKey(i))),
    ...(tokens ? after.tokens : []),
    ...(rules ? after.rules : []),
  ].filter((x) => WHY_KEPT[x.state]);
  const notTaken = take.filter((k) => !['same', 'update'].includes(now.get(k)));
  const takeBack = takeBackOf({
    changed: [
      ...designs.filter((d) => !wasMissing(d.key)),
      ...(wroteTokens.length || out.fonts.length ? [{ kind: 'tokens', key: 'tokens' }] : []),
      ...(wroteRules.length ? [{ kind: 'rules', key: 'rules' }] : []),
    ],
    versions,
    newDesigns: designs.some((d) => wasMissing(d.key)),
  });
  const place = S.repoRoot() ? `the app (${S.repoRoot()})` : `the workspace folder (${S.getRoot()})`;
  const review = reviewAnswer('token', 'component', 'shell');

  return fitted((most) => ({
    system: out.name,
    ...(wrote.length || out.fonts.length ? {} : { note: 'Nothing was added or changed.' }),
    ...filled({ added: upTo(added, most), updated: upTo(updated, most), fonts: upTo(out.fonts, most) }),
    ...(kept.length ? { kept: Object.entries(byState(kept, most)).map(([state, keys]) => ({ why: WHY_KEPT[state], keys })) } : {}),
    ...(notTaken.length ? { notTaken: { why: 'take did nothing for these: they are not part of what you asked to add, their name is taken here, or they are designs deleted here, which items brings back.', keys: upTo(notTaken, most) } } : {}),
    ...(out.lostFonts?.length ? { lostFonts: `The files of these fonts could not be brought along: ${words(out.lostFonts, most)}.` } : {}),
    ...(out.packages.length ? { missingPackages: `Not installed: ${words(out.packages, most)}. A design that imports one does not draw, and a font from one does not load, until it is installed in ${place}.` } : {}),
    ...review,
    ...takeBack(most),
  }));
}

async function save(args) {
  const problem = listProblem(args, ['items']);
  if (problem) return fail(problem);
  const out = await saveSystem({
    name: args.name,
    ...(args.items === undefined ? {} : { items: keysOf(args.items) }),
    tokens: args.tokens !== false,
    rules: args.rules !== false,
    product: args.product === true,
    replace: args.replace === true,
  });
  return fitted((most) => ({
    saved: out.name,
    id: out.id,
    ...(out.replaced ? { replaced: 'It took the place of the one saved under that name.' } : {}),
    designs: upTo(out.saved.map(itemKey), most),
    ...(out.leftOut.length ? { leftOut: upTo(out.leftOut.map((l) => ({ design: itemKey(l), why: l.why })), most) } : {}),
    ...(out.lostFonts?.length ? { lostFonts: `The files of these fonts were not found, so the fonts are not in it: ${words(out.lostFonts, most)}.` } : {}),
    ...(out.unstyled.some((u) => u.byName) ? { stylesNotCopied: { why: 'The app styles the elements of these by name, not by class, and that was not copied.', designs: upTo(out.unstyled.filter((u) => u.byName).map((u) => u.name), most) } } : {}),
    ...(out.unstyled.some((u) => u.missing.length) ? { missingVariables: { why: 'The styles of these use CSS variables that Flipbook found no value for.', designs: upTo(out.unstyled.filter((u) => u.missing.length).map((u) => `${u.name}: ${words(u.missing, Math.min(most, 20))}`), most) } } : {}),
    next: `${out.leftOut.length ? 'Tell the person what was left out and why. ' : ''}With another app's workspace open, action "plan" with this id shows what adding it there would do. Deleting it is the person's, in Flipbook.`,
  }));
}

async function systems(args, { job } = {}) {
  if (job) return fail('This run links the app, so it cannot use saved design systems.');
  const action = String(args.action ?? '');
  try {
    if (action === 'list') return list();
    if (action === 'save') return await save(args);
    if (action === 'plan' || action === 'add') {
      const refused = refusal(args.id);
      if (refused) return fail(refused);
      return action === 'plan' ? plan(args.id) : await add(args);
    }
    if (action === 'delete') return fail('Nothing was changed. Deleting a saved design system is the person\'s, in Flipbook.');
    return fail('action is "list", "plan", "add" or "save".');
  } catch (e) {
    return fail(saidOf(e));
  }
}

export const systemsWrites = (args) => ['add', 'save'].includes(args.action);

export const SYSTEMS_TOOL = {
  name: 'flipbook_systems',
  title: 'Saved design systems',
  description: 'Design systems the person saved from their projects, to use in another. list shows them. plan says what adding one here would do: call it before add. add keeps what is here where the two differ, unless take names it. save saves the open workspace as one, only when the person asked. Deleting one is the person\'s.',
  inputSchema: {
    type: 'object',
    required: ['action'],
    properties: {
      action: str('list, plan, add or save', { enum: ['list', 'plan', 'add', 'save'] }),
      id: str('With plan or add: the id of the saved system, from list.'),
      name: str('With save: what the person calls it. A name already used is refused unless replace is true.'),
      items: { type: 'array', items: { type: 'string' }, description: 'With add or save: only these designs and the ones they use, such as ["component/Button", "page/Checkout", "shell/Main"]. [] is none. Left out: add takes all but those deleted here since they were added, and save takes all that are approved or linked.' },
      tokens: { type: 'boolean', description: 'With add or save: false leaves the tokens out, but add still brings missing ones that the designs it writes use, and save still saves them all when items has a design. Default true.' },
      rules: { type: 'boolean', description: 'With add or save: false leaves the rules out. Default true.' },
      take: { type: 'array', items: { type: 'string' }, description: 'With add: keys from plan, such as "component/Button" or "token/color.accent". For clash and edited, the saved one replaces the one here; a removed token or rule comes back. Only what the person chose.' },
      product: { type: 'boolean', description: 'With save: true also saves the product description. Default false.' },
      replace: { type: 'boolean', description: 'With save: true replaces the system already saved under that name. Only when the person said so.' },
    },
  },
  run: systems,
};
