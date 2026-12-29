import * as S from '../store.js';
import { fontsNotFound } from '../fonts.js';
import { atomically } from '../history/history.js';
import { saidOf } from '../diskErrors.js';
import { WHY_LIMIT } from '../rounds/recommend.js';
import { applyTokensPatch } from '../rounds/context.js';
import { spelledOut } from '../rounds/tokenRound.js';
import { ROLES } from '../tokenRoles.js';
import { HOUSEKEEPING_TOOLS, reviewAnswer } from './housekeeping.js';
import { mergeTokens, noteDiffers, noteWrote } from '../app/merge.js';
import { openFor } from './agentWorkspace.js';
import { findComponent, libraryTool } from './library.js';
import { startRound, writeVariant, approve, SCREENS, open } from './rounds.js';
import { guide } from './guide.js';
import { str, KIND, ROUND_KIND, NAME, RUN, VARIANT, ok, fail } from './kit.js';
import { overview } from './overview.js';
import { libraryReady } from '../app/library.js';
import { read } from './read.js';
import { CHECK_WAIT_DEFAULT, CHECK_WAIT_MAX, checks } from './checks.js';
import { leftOut, notNamed, onPurpose, some } from './leaveOut.js';
import { manageRules } from './rules.js';
import { SCREENSHOT_TOOL } from './screenshot.js';
import { canShoot } from '../host.js';
import * as V from '../versions.js';
import { fontsOf } from '../fonts.js';

export const instructions = () => `Flipbook is the person's design tool. Their design system (tokens, rules, components, scenes, app shells) is plain files it renders live. You are the designer: Flipbook checks, keeps every version and runs no model.

Start with flipbook_overview. If its workspace is another app's, open yours (flipbook_open_workspace). Read its files; write a variant's files in the folder flipbook_start_round gives, then call flipbook_write_variant. Edit product.md and design-brief.md only from the person's words. Use tokens if any, and approved components unless asked to experiment. Offer options, say which you would pick, approve only when asked. Approved is the deliverable; build it in the app only when asked, then flipbook_library (built). Undo is the person's: take back your change with the reverse change. Clear Needs review only after you saw the render, never in bulk. Dismiss rounds you abandon; deleting an item is the person's. flipbook_guide has the formats, and sites for effects and art.`;

const DECISIONS = {
  type: 'array',
  minItems: 1,
  maxItems: 6,
  description: 'Ask 1 to 6 numbered decisions at once instead of plain variants. Each is about one part of the design or the whole design, and offers 2 to 4 lettered options. Every option is a whole design you write in full with flipbook_write_variant, as variant 1a, 1b, 2a...: change only that decision\'s part and keep the rest the same across its options. count is ignored. The person chooses one option per decision; then combine the choices in a new round with picks.',
  items: {
    type: 'object',
    required: ['name'],
    properties: {
      name: str('What it decides, at most 40 characters, such as "Header".'),
      part: str('The data-part value of the part it changes, kebab-case, such as "header". Left out: the whole design.'),
      question: str('The question for the person, at most 200 characters.'),
      fidelity: str('"design" (default): each option fully designed. "layout": a gray wireframe of the arrangement only; it cannot be approved.', { enum: ['design', 'layout'] }),
      options: { type: 'integer', minimum: 2, maximum: 4, description: 'How many options. Default 2.' },
    },
  },
};

const theirsStay = (differs) => (differs.length ? { keptTheirs: `${differs.length} differ from the app and kept the person's value: ${differs.slice(0, 40).map((d) => `${d.name}${d.mode === 'dark' ? ' (dark)' : ''}`).join(', ')}. Flipbook asks the person about them, so leave them.` } : {});

const underPath = (name, given) => name === given || name === `${given} (dark)` || name === `${given} (from)` || name.startsWith(`${given}.`);

const blankValue = (v) => v === null || v === undefined || (typeof v === 'string' && !v.trim());

const tokenParts = (flat, only) =>
  flat.filter((t) => !only || only.has(t.path)).flatMap((t) => [...(only ? [] : [t.path]), ...(t.dark !== undefined ? [`${t.path} (dark)`] : []), ...(t.from?.length ? [`${t.path} (from)`] : [])]);

function lostTokens(before, raw, args, whole) {
  const now = S.flattenTokens(raw);
  const stay = new Set(now.map((t) => t.path));
  const gone = whole ? [...before.flat.map((t) => t.path).filter((p) => !stay.has(p)), ...leftOut(tokenParts(before.flat, stay), tokenParts(now))] : [];
  const had = new Set(before.flat.filter((t) => !blankValue(t.value)).map((t) => t.path));
  if (whole) gone.push(...now.filter((t) => had.has(t.path) && blankValue(t.value)).map((t) => t.path));
  return [...notNamed(gone, args, underPath), ...notNamed(leftOut(before.fonts.map((f) => f.family), fontsOf(raw).map((f) => f.family)), args)];
}

function plainForms(patch, flat) {
  const short = (token) => Array.isArray(token) || typeof token === 'string' || typeof token === 'number';
  const typeOf = (p) => flat.find((t) => t.path === p)?.type ?? ROLES.find((r) => r.path === p)?.type;
  const alone = Object.entries(patch.set && typeof patch.set === 'object' ? patch.set : {}).filter(([, token]) => short(token)).map(([p]) => p);
  const untyped = alone.filter((p) => !typeOf(p));
  if (untyped.length) throw new Error(`The tokens.json patch adds ${untyped.slice(0, 12).join(', ')}${untyped.length > 12 ? ` and ${untyped.length - 12} more` : ''} as a value alone, and Flipbook does not know the type of a new token that is not a standard role. Give it as { "$value": "...", "$type": "color" }, with its dark value in "dark".`);
  const out = spelledOut(patch, flat);
  for (const p of alone) {
    if (!String(out.set[p].$value).trim()) throw new Error(`The tokens.json patch gives ${p} an empty value.`);
    if (typeOf(p) !== 'other') out.set[p] = { ...out.set[p], $type: typeOf(p) };
  }
  return out;
}

async function setTokens(args, { job } = {}) {
  const before = S.getTokens();
  let raw;
  const whole = Boolean(args.tokens && typeof args.tokens === 'object');
  let merged = null;
  if (whole && job?.tokens) return fail('This is a sync, so the tokens that are here stay. Send a patch, not the whole file.');
  if (whole) raw = args.tokens;
  else if (args.patch && typeof args.patch === 'object') {
    S.assertTokensReadable();
    const patch = plainForms(args.patch, before.flat);
    if (job?.tokens) merged = mergeTokens(job, before.raw, patch);
    raw = applyTokensPatch(before.raw, merged?.patch ?? patch);
  } else return fail('Give a patch ({ set, remove, dark, from, fonts }) or the whole tokens file as tokens.');
  if (before.broken && !S.flattenTokens(raw).length) return fail('Nothing was changed. This file has no tokens. tokens.json does not parse, so read its text, and send the whole file with what it holds.');
  const wiped = before.broken || merged ? [] : lostTokens(before, raw, args, whole);
  if (wiped.length) return fail(`Nothing was changed. This leaves out what the workspace has: ${some(wiped)}. ${whole ? 'To change some tokens, send a patch, which keeps the rest. ' : 'fonts is the whole list, so send the ones that are there too, or leave fonts out. '}${onPurpose}`);
  await atomically(() => {
    S.saveTokens(raw, { replaceBroken: whole });
    S.logDecision({ action: 'tokens-changed', note: String(args.note || '').slice(0, 300) });
  });
  if (merged) {
    noteDiffers(job, merged);
    noteWrote(job, merged.patch);
  }
  const now = S.getTokens().flat;
  const lines = S.tokenChangeLines(before.flat, now);
  const oldNames = new Map(before.flat.map((t) => [t.path, (t.from || []).join(', ')]));
  for (const t of now) if ((t.from || []).join(', ') !== (oldNames.get(t.path) || '')) lines.push(t.from ? `Token ${t.name} stands for ${t.from.join(', ')}` : `Token ${t.name} no longer stands for a repository name`);
  const fonts = S.getTokens().fonts;
  if (JSON.stringify(fonts) !== JSON.stringify(before.fonts)) lines.push(`Fonts the preview loads: ${fonts.map((f) => f.family).join(', ') || 'none'}`);
  const repo = S.repoRoot();
  const lost = 'fonts' in (args.patch ?? {}) || whole ? fontsNotFound(fonts, repo) : [];
  const fontsMissing = lost.length ? `${lost.join('; ')}. Until that is fixed, designs draw in the next typeface of the stack.${repo && fontsNotFound(fonts.filter((f) => f.package), repo).length ? ` A package belongs in the app's own node_modules (install it in ${repo}, not in ${S.DS_DIR}).` : ''}` : '';
  return ok({ changed: lines, ...(fontsMissing ? { fontsMissing } : {}), ...theirsStay(merged?.differs ?? []), ...reviewAnswer('token'), ...(before.broken ? { kept: `tokens.json did not parse, so its text was copied to ${S.BROKEN_TOKENS} in the workspace folder before it was replaced. Tell the person, in case they want something from it.` } : {}) });
}

const RECOMMEND = { type: 'object', required: ['variant', 'why'], properties: { variant: VARIANT, why: { type: 'string' } } };

export const TOOLS = [
  {
    name: 'flipbook_find_component',
    title: 'Find a component of the app',
    description: 'The connected app\'s own components. Without a query: all of them by folder, with what each is for; read it once. With a query (a name, or what it is for or shows): the best matches with their import line, props and where they are used. Look here before you draw a part yourself.',
    inputSchema: { type: 'object', properties: { query: str('What it is for, in several words and synonyms: "confirm delete dialog, are you sure, warning". Leave it out for the list of all.'), limit: { type: 'integer', minimum: 1, maximum: 20, description: 'How many matches. Default 6.' } } },
    annotations: { readOnlyHint: true },
    run: findComponent,
  },
  {
    name: 'flipbook_library',
    title: "The app's components in Flipbook",
    description: "Links the connected app's building blocks and app shell. add without ids lists what to pick from and updates changed links; with ids or shell it links those. status: what is shown, new, changed, gone, does not draw or needs real words. built: you built an approved design into the app, so show the app's code.",
    inputSchema: { type: 'object', properties: { action: str('"status" (default), "add" or "built"', { enum: ['status', 'add', 'built'] }), ids: { type: 'array', items: { type: 'string' }, description: 'With add: the ones to link, by name or file. With status: hear only about these, by name in Flipbook, without waiting for the rest. With built: what you built, by its name in Flipbook ("scene Orders" when a component has that name too).' }, builtAt: { type: 'object', additionalProperties: { type: 'string' }, description: 'With built, for a scene, and when the app has it under another name or several share the name: where each is, such as { "PlanCard": "src/billing/PricingCard.tsx#PricingCard" }.' }, keepDesign: str('With built, for a page that cannot be split into a view and a wrapper: why. The scene then stays as it was designed, marked as built.'), exclude: { type: 'array', items: { type: 'string' }, description: 'With add: new ones to leave out, by name or file. The ones you do not pick are left out by themselves.' }, shell: str('With add: the app shell to link. The app\'s frame when it takes its screen as children, or the name of the shell you wrote in shells/<Name>/ from the app\'s real parts.'), from: { type: 'integer', minimum: 0, description: 'With add and no ids: where to go on in a long list.' }, waitSeconds: { type: 'integer', minimum: 0, maximum: 50, description: 'How long status waits for Flipbook to draw them. Default 40.' } } },
    run: libraryTool,
  },
  {
    name: 'flipbook_overview',
    title: 'Flipbook overview',
    description: "What the design system holds, its health (what fails or needs review), the recent rounds and the ids of older undecided ones, the directions a round can take, what the person has open and picked, and the knobs they tuned on a round's variant or an earlier version (not on the current design). Call it first.",
    inputSchema: { type: 'object', properties: {} },
    annotations: { readOnlyHint: true },
    run: () => libraryReady().then(() => ok(JSON.stringify(overview()))),
  },
  {
    name: 'flipbook_open_workspace',
    title: "Open your app's workspace",
    description: "Open the app you work in, when flipbook_overview shows another app's workspace. The person's Flipbook switches with it. Only your own app's folder, or one the person names. Flipbook keeps its files in .flipbook there and makes that folder when it is missing.",
    inputSchema: { type: 'object', required: ['folder'], properties: { folder: str("The app's folder, as a full path: the one that holds its package.json, or the repository's."), evenIfInUse: { type: 'boolean', description: 'Switch although another agent works in the open workspace. Only when the person agrees.' } } },
    annotations: { destructiveHint: false, idempotentHint: true },
    run: (args, { session }) => ok({ ...openFor(session, args), next: 'Call flipbook_overview: what you know of the workspace open before does not hold here.' }),
  },
  {
    name: 'flipbook_guide',
    title: 'Flipbook reference',
    description: 'A design round\'s brief brings "designer" (default: writing a variant) and "guide" (design guide, if on). Others: "app": its components; "tokens"; "flavors", "libraries", "references", "patterns": directions; "sites": art; "rules"; "roles": token names; "approved": designs (ids); "screenshots"; "formats": files (ids).',
    inputSchema: { type: 'object', properties: { topic: str('"designer" (default), "app", "tokens", "flavors", "libraries", "references", "patterns", "sites", "rules", "roles", "approved", "screenshots", "guide" or "formats"', { enum: ['designer', 'app', 'tokens', 'flavors', 'libraries', 'references', 'patterns', 'sites', 'rules', 'roles', 'approved', 'screenshots', 'guide', 'formats'] }), ids: { type: 'array', items: { type: 'string' }, description: 'With topic "flavors", "libraries", "references", "patterns" or "sites": only these. With "approved": the names of the designs. With "formats", which is long in full: the files or parts, such as "tokens.json", "standards.json", "board.json", "spec.json" or "Packages".' } } },
    annotations: { readOnlyHint: true },
    run: guide,
  },
  {
    name: 'flipbook_read',
    title: 'Read from Flipbook',
    description: "The state of an item (kind, name: status, needs review, checks) or a round and its variants (runId, variant: status, notes, findings), with each one's folder in the workspace. Read the code, tokens.css, standards.json, product.md and design-brief.md as files.",
    inputSchema: { type: 'object', properties: { kind: KIND, name: NAME, runId: RUN, variant: VARIANT } },
    annotations: { readOnlyHint: true },
    run: read,
  },
  {
    name: 'flipbook_start_round',
    title: 'Start a design round',
    description: "Start a round of 1 to 4 variants of one component, scene or app shell, creating it when new. With decisions, it asks 1 to 6 numbered decisions of 2 to 4 options each instead, written as variants 1a, 1b, 2a... kind \"tokens\" starts a round of token changes instead. Returns the brief and how to write a variant.",
    inputSchema: {
      type: 'object',
      required: ['kind', 'brief'],
      properties: {
        kind: ROUND_KIND,
        name: str('The item name, PascalCase, as Flipbook shows it (Button, CheckoutPage). Not for a tokens round. A round is one item: a change across several pages or the app\'s frame takes a round on each page\'s own scene and one on the app shell, never a new scene that draws them all.'),
        brief: str('What is asked for, in the person\'s words where you can.'),
        count: { type: 'integer', minimum: 1, maximum: 4, description: 'How many variants. Default 2 for a component, 1 for a scene, a shell or a refinement, 3 for tokens. Ignored with decisions.' },
        decisions: DECISIONS,
        description: str('For a new item: its purpose in a sentence.'),
        usePicks: { type: 'boolean', description: 'Refine what the person picked in Flipbook: an earlier version, the options of a round of questions, or the variants they left a note on.' },
        picks: { type: 'array', description: 'Variants or versions to refine, such as ones the person names in your conversation.', items: { type: 'object', properties: { runId: RUN, variant: VARIANT, note: str('What to keep or change. Left out: the note the person left on that variant in Flipbook.'), knobs: { type: 'object', description: 'Tuned knob values by id. Left out: the values the person tuned on the canvas.' } } } },
        instruction: str('With picks: what to do with them.'),
        fromCurrent: { type: 'boolean', description: 'Revise the approved design.' },
        replaces: str('For a component the connected app already has: its file from the app\'s folder, such as "src/ui/Button.tsx" ("#Name" for another export). Each folder starts with its code, and the approved variant takes its place in Flipbook.'),
        flavors: { type: 'array', items: { type: 'string' }, description: 'Flavor ids. Flavors, libraries, references and patterns are at most 3 together.' },
        libraries: { type: 'array', items: { type: 'string' }, description: 'Library ids: UI libraries rebuilt in the workspace\'s tokens.' },
        references: { type: 'array', items: { type: 'string' }, description: 'Reference ids: design systems and apps whose patterns to borrow.' },
        patterns: { type: 'array', items: { type: 'string' }, description: 'Motion pattern ids.' },
      },
    },
    run: startRound,
  },
  {
    name: 'flipbook_write_variant',
    title: 'Finish a variant',
    description: "Call after writing a variant's files in its folder (flipbook_start_round gives the folders): Flipbook checks the folder, lints, compiles and marks it ready. Call again after each change. Pass plan with the first variant and, in a round of two or more, recommend with the last.",
    inputSchema: {
      type: 'object',
      required: ['runId', 'variant'],
      properties: {
        runId: RUN,
        variant: VARIANT,
        notes: str('One line for the variant\'s card: "<Title>: what it is and when to pick it." Left out on a later call, the notes stay.'),
        recommend: { description: `The variant you would pick and why, in one short sentence of at most ${WHY_LIMIT} characters: a longer one is cut. In a decision round, a list of them, at most one per decision; a later list changes only the decisions it names.`, anyOf: [RECOMMEND, { type: 'array', items: RECOMMEND }] },
        plan: { description: 'One line per variant, "A: Name: idea.", shown on the canvas. In a decision round, one per option: "1A: Name: idea.".', anyOf: [{ type: 'string' }, { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, idea: { type: 'string' }, axes: { type: 'array', items: { type: 'string' } } } } }] },
      },
    },
    run: writeVariant,
  },
  {
    name: 'flipbook_checks',
    title: 'Checks of a round',
    description: "What the linter and the rendered checks found in a round's variants. Waits for Flipbook to render them, where the person has it open or, when that is not in view, in the background, and says so when neither can.",
    inputSchema: { type: 'object', properties: { runId: str('A round id, as flipbook_start_round or flipbook_overview gives it. Left out, the only open round; when several are open the answer lists them.'), variant: VARIANT, waitSeconds: { type: 'integer', minimum: 5, maximum: CHECK_WAIT_MAX, description: `How long to wait for the rendering, in seconds. Default ${CHECK_WAIT_DEFAULT}.` } } },
    annotations: { readOnlyHint: true },
    run: checks,
  },
  {
    name: 'flipbook_set_tokens',
    title: 'Change the tokens',
    description: `Change tokens.json with a patch { set, remove, dark, from, fonts } or the whole file. Standard names: flipbook_guide topic "roles". from records the repository's names a token stands for. While tokens.json does not parse only the whole file is taken, and the text it replaces is copied to ${S.BROKEN_TOKENS} first.`,
    inputSchema: { type: 'object', properties: { patch: { type: 'object', description: 'In set, a token is { "$value", "$type" }. One that exists or is a standard role can be its value alone, and a color or shadow ["light", "dark"].' }, tokens: { type: 'object' }, leaveOut: { type: 'array', items: { type: 'string' }, description: 'A whole file, or fonts, that leaves out what is there is refused unless this names it: token paths, "color.bg (dark)" or "color.bg (from)", groups ("color") or font families that are meant to go.' }, note: str('Why, in a sentence.') } },
    run: setTokens,
  },
  {
    name: 'flipbook_rules',
    title: 'Manage design rules',
    description: "List, add, change, remove or replace rules in standards.json. list only reads. For add, quote the person's words in said; only for something checkable they want kept (taste goes in the design brief). flipbook_guide topic \"rules\" lists rules Flipbook recommends, to suggest from.",
    inputSchema: {
      type: 'object',
      required: ['action'],
      properties: {
        action: str('list, add, change, remove or replace.', { enum: ['list', 'add', 'change', 'remove', 'replace'] }),
        id: str('With change or remove: the rule id from standards.json.'),
        title: str('With add or change: a short name for the rule.'),
        rule: str('With add or change: one or two plain sentences that can be checked.'),
        said: str("With add (required) or change: the person's own words that asked for it, quoted (up to 300 characters)."),
        scope: str('With add or change: all, component or page. Default all.', { enum: ['all', 'component', 'page'] }),
        level: str('With add or change: prefer (default) or must.', { enum: ['prefer', 'must'] }),
        items: { type: ['array', 'null'], items: { type: 'string' }, description: 'With add or change: PascalCase names it applies to; [] or null for every item in scope.' },
        check: { type: ['object', 'null'], properties: { pattern: { type: 'string' }, message: { type: 'string' } }, description: 'With add or change: a JavaScript regular expression the linter flags in CSS or TSX; null removes it.' },
        rules: { type: 'array', items: { type: 'object' }, description: 'With replace: the whole list of rules. Refused when it leaves out a rule that leaveOut does not name. A scope, level, items or check left out of a rule that is there stays as it is; null removes check or items.' },
        leaveOut: { type: 'array', items: { type: 'string' }, description: 'With replace: the ids of the rules that are meant to go.' },
      },
    },
    run: manageRules,
  },


  {
    name: 'flipbook_approve',
    title: 'Approve a variant',
    description: "Approve a variant: it becomes the item's design in Flipbook, or its token changes are written to the workspace's tokens. Only when the person asks. Of a decision round, only an option of its one decision at design fidelity. Changing the product's own code to match is a separate request the person makes.",
    inputSchema: { type: 'object', required: ['runId', 'variant'], properties: { runId: RUN, variant: VARIANT, knobs: { type: 'object', description: 'Tuned knob values to bake in, by knob id. Left out: the values the person tuned on the canvas for this variant. {} approves it untuned.' } } },
    annotations: { destructiveHint: false },
    run: approve,
  },
  {
    name: 'flipbook_open',
    title: 'Open in Flipbook',
    description: "Show an item (kind and name), a round (runId) or a screen in the person's Flipbook.",
    inputSchema: { type: 'object', properties: { kind: KIND, name: NAME, runId: RUN, screen: str('home, tokens or rules', { enum: SCREENS }) } },
    run: open,
  },
  ...HOUSEKEEPING_TOOLS,
];

export const toolsNow = () => (canShoot() ? [...TOOLS, SCREENSHOT_TOOL] : TOOLS);

const KEEPS_VERSIONS = new Set(['flipbook_open', 'flipbook_open_workspace', 'flipbook_write_variant']);

const quietly = (sync) => {
  try {
    sync();
  } catch {
  }
};

const readsOnly = (tool, args) => tool.annotations?.readOnlyHint || KEEPS_VERSIONS.has(tool.name) || (tool.name === 'flipbook_library' && !['add', 'built'].includes(args.action)) || (tool.name === 'flipbook_rules' && args.action === 'list');

let last = Promise.resolve();
const inTurn = (action) => {
  const turn = last.then(action);
  last = turn.catch(() => {});
  return turn;
};

async function keepingVersions(action) {
  const root = S.getRoot();
  quietly(V.syncAll);
  try {
    return await action();
  } finally {
    if (S.getRoot() === root) quietly(V.syncAgent);
  }
}

export async function callTool(name, given, { session = null, job = null } = {}) {
  const tool = toolsNow().find((t) => t.name === name);
  const args = given && typeof given === 'object' ? given : {};
  const run = () => tool.run(args, { session, job });
  try {
    if (!tool || readsOnly(tool, args)) return await run();
    if (name === 'flipbook_library') return await keepingVersions(run);
    return await inTurn(() => keepingVersions(run));
  } catch (e) {
    return fail(saidOf(e));
  }
}
