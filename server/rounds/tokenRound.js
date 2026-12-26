import fs from 'node:fs';
import path from 'node:path';
import * as S from '../store.js';
import { atomically } from '../history/history.js';
import { applyTokensPatch, boardSection, designBriefSection, productSection } from './context.js';
import { cleanPick } from './knobCarry.js';
import { refuseDismissed } from './dropped.js';
import { cleanPlan } from './roundPlan.js';
import { tokenRoundLabel } from '../history/labels.js';
import { ALIAS, loopFrom, loopText } from '../checks/tokenCheck.js';
import { specimenContrast } from '../checks/tokenContrast.js';
import { ROLES } from '../tokenRoles.js';

const SHOWCASE_LINE = /^(?:[-*]\s+)?(component|scene|page|shell|app shell)\s+([A-Z][A-Za-z0-9]*)\s+([\w-]+)\s*(?::\s*(.*))?$/i;
const KIND_WORDS = { component: 'component', scene: 'page', page: 'page', shell: 'shell', 'app shell': 'shell' };
const MIN_SHOWCASE = 2;
const MAX_SHOWCASE = 8;
const MAX_FINDINGS = 200;

const bad = (message) => new S.HttpError(400, message);
const keyOf = (kind, name) => `${kind}/${name}`;
const isObject = (x) => Boolean(x) && typeof x === 'object' && !Array.isArray(x);
const noun = (kind) => (kind === 'page' ? 'scene' : kind === 'shell' ? 'app shell' : 'component');

function approvedItems() {
  return S.listArtifacts().filter((a) => a.hasCode);
}

function codeOf(items) {
  return Object.fromEntries(items.map((a) => [keyOf(a.kind, a.name), S.readCode(S.artifactDir(a.kind, a.name))]));
}

export function tokenReach(flat, codeByItem) {
  const byPath = new Map(flat.map((t) => [t.path, t]));
  const out = Object.fromEntries(flat.map((t) => [t.path, []]));
  for (const [key, files] of Object.entries(codeByItem || {})) {
    const slash = key.indexOf('/');
    const kind = key.slice(0, slash);
    const name = key.slice(slash + 1);
    const used = new Set(S.usedTokenNames(files || {}));
    const direct = flat.filter((t) => used.has(t.name));
    const reached = new Map(direct.map((t) => [t.path, true]));
    const queue = [...direct];
    while (queue.length) {
      const t = queue.pop();
      for (const value of [t.value, t.dark || '']) {
        for (const m of value.matchAll(ALIAS)) {
          const target = byPath.get(m[1].trim());
          if (target && !reached.has(target.path)) {
            reached.set(target.path, false);
            queue.push(target);
          }
        }
      }
    }
    for (const [p, isDirect] of reached) out[p].push({ kind, name, direct: isDirect });
  }
  return out;
}

const viewsOf = (spec) => {
  const seen = new Map();
  for (const list of [spec?.examples, spec?.states]) {
    for (const x of Array.isArray(list) ? list : []) {
      if (x && typeof x.id === 'string' && x.id && !seen.has(x.id)) seen.set(x.id, String(x.label || x.id).replace(/\s+/g, ' ').trim());
    }
  }
  return seen;
};

function reachText(list) {
  const name = (r) => (r.kind === 'component' ? r.name : `${noun(r.kind)} ${r.name}`);
  const direct = list.filter((r) => r.direct).map(name);
  const via = list.filter((r) => !r.direct).map(name);
  const parts = [];
  if (direct.length) parts.push(`used by ${direct.join(', ')}`);
  if (via.length) parts.push(`through aliases ${via.join(', ')}`);
  return parts.length ? parts.join('; ') : 'used by nothing approved';
}

const BUILDING_BRIEF = `The workspace has no tokens yet, so this round builds the whole set, and approving a variant replaces tokens.json with it. Each variant is a complete system. Read flipbook_guide topic "roles" first: it lists the ${ROLES.length} standard roles with their exact names, types and jobs, and every variant defines all of them. "set" gives each token its value, and the color and shadow roles their dark value too, as ["light", "dark"]; a role's type is known, and any other token needs one, as { "$value": "...", "$type": "color" } (or dimension, fontFamily, fontWeight, number, duration, cubicBezier, shadow). A role holds a raw value, or an alias such as "{color.blue.600}" to a palette step or a spacing scale the variant also defines, when several roles should move together. Variants differ in character: palette, type, density, motion. Write each tokens.json yourself, with no script to build or check it: flipbook_write_variant names any role left out, flipbook_checks gives the text contrast Flipbook measured in light and dark, and a fix is an edit. A typeface the person's computer lacks draws only once flipbook_set_tokens lists it in "fonts" (topic "formats", ids ["tokens.json"]); that list stays when a variant is approved.`;

export function tokenBrief() {
  return `${tokenBriefParts().map((p) => p.text).join('\n')}`.trim() + '\n';
}

const viewsLine = (a) => {
  const views = [...viewsOf(a.spec)].map(([id, label]) => (label && label !== id ? `${id} "${label}"` : id));
  return `- ${noun(a.kind)} ${a.name}: ${views.length ? views.join(', ') : 'no examples or states'}`;
};

export function tokenBriefParts() {
  const { flat } = S.getTokens();
  const items = approvedItems();
  const reach = tokenReach(flat, codeOf(items));
  const light = S.resolveTokens(flat, 'light');
  const dark = S.resolveTokens(flat, 'dark');
  const groups = new Map();
  for (const t of flat) {
    const group = t.path.split('.')[0];
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push(t);
  }
  const product = productSection(undefined, { tokens: true });
  const memo = designBriefSection(undefined, { tokens: true });
  const board = boardSection({ tokens: true });
  const head = [...(memo ? [memo, ''] : []), ...(board ? [board, ''] : []), '# The tokens today', ''];
  const full = ['Each line: path = value (resolved), then the dark value when it differs, then which approved designs it reaches.', ''];
  const short = ['Each line: path = value (resolved), then the dark value when it differs, then how many approved designs it reaches. Which ones are left out of this answer for room: a design\'s code is in its folder in the workspace (components/, pages/ or shells/), with the tokens it uses.', ''];
  for (const [group, list] of groups) {
    full.push(`## ${group}`);
    short.push(`## ${group}`);
    for (const t of list) {
      const resolved = light[t.name];
      let line = `- ${t.path} = ${t.value}${resolved !== t.value ? ` (${resolved})` : ''}`;
      if (t.dark !== undefined) line += `; dark ${t.dark}${dark[t.name] !== t.dark ? ` (${dark[t.name]})` : ''}`;
      else if (dark[t.name] !== resolved) line += `; dark (${dark[t.name]})`;
      const reached = reach[t.path] || [];
      full.push(`${line}; ${reachText(reached)}`);
      short.push(`${line}; ${reached.length ? `reaches ${reached.length}` : 'used by nothing approved'}`);
    }
    full.push('');
    short.push('');
  }
  const views = ['# Approved designs and their views', '', 'A showcase entry names one of these views by its id.', ''];
  if (!items.length) views.push(SPECIMEN_LINE);
  for (const a of items) views.push(viewsLine(a));
  const parts = [...(product ? [{ text: `${product}\n`, order: 3, label: 'the product description', short: '# The product description\nLeft out of this answer for room: read product.md in the workspace.\n' }] : []), { text: head.join('\n') }];
  if (flat.length) parts.push({ text: full.join('\n'), short: short.join('\n'), order: 2, label: 'which approved designs each token reaches' });
  else parts.push({ text: [...full, BUILDING_BRIEF, ''].join('\n') });
  parts.push({
    text: views.join('\n'),
    order: 1,
    label: 'the example and state ids of the approved designs',
    short: [...views.slice(0, 3), `The ${items.length} approved designs: ${items.map((a) => `${noun(a.kind)} ${a.name}`).join(', ')}.`, 'Their example and state ids are left out of this answer for room: flipbook_guide topic "approved" with ids (their names) gives them. Look up the ones you put on the showcase.'].join('\n'),
  });
  return parts;
}

export function startTokenRound({ brief, count, requestedAt, picks, instruction, parent } = {}) {
  S.assertTokensReadable();
  const n = Math.max(1, Math.min(4, Number(count) || 1));
  const id = `${new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)}-${Math.random().toString(36).slice(2, 6)}`;
  const run = {
    id,
    kind: 'tokens',
    name: 'Tokens',
    brief: typeof brief === 'string' ? brief : '',
    instruction: typeof instruction === 'string' ? instruction : '',
    engine: 'agent',
    picks: Array.isArray(picks) ? picks.map(cleanPick) : [],
    count: n,
    planned: n,
    parent: typeof parent === 'string' && parent ? parent : undefined,
    createdAt: new Date().toISOString(),
    requestedAt: Number(requestedAt) > 0 ? Number(requestedAt) : Date.now(),
    variants: Array.from({ length: n }, (_, i) => ({ id: S.VARIANT_LETTERS[i], status: 'generating', startedAt: Date.now() })),
  };
  if (S.hasNoTokens()) run.building = true;
  S.saveRun(run);
  for (const v of run.variants) fs.mkdirSync(S.variantDir(run.id, v.id), { recursive: true });
  S.logDecision({ action: 'tokens-round-started', run: id, brief: run.brief, ...(run.picks.length ? { picks: run.picks, instruction: run.instruction } : {}) });
  return run;
}

const BUILD_KEYS = ['$value', '$type', '$description'];

const isValue = (x) => typeof x === 'string' || typeof x === 'number';

const PAIRED = new Set(['color', 'shadow']);

export function spelledOut(patch, flat) {
  if (!isObject(patch.set)) return patch;
  const set = {};
  const dark = {};
  for (const [p, token] of Object.entries(patch.set)) {
    if (Array.isArray(token)) {
      if (token.length !== 2 || !token.every(isValue)) throw bad(`"set" gives ${p} a list that is not ["light value", "dark value"].`);
      const type = ROLES.find((r) => r.path === p)?.type || flat.find((t) => t.path === p)?.type;
      if (type && !PAIRED.has(type)) throw bad(`"set" gives ${p} a list, but only a color or a shadow takes ["light", "dark"]. Write its value as one text${type === 'fontFamily' ? ', such as "Inter Variable, sans-serif"' : ''}.`);
      if (token.some((v) => !String(v).trim())) throw bad(`"set" gives ${p} an empty value. Give both, or the light value alone to leave the dark one as it is.`);
      if (isObject(patch.dark) && p in patch.dark) throw bad(`${p} has two dark values: one in "set" and one in "dark". Keep one.`);
      set[p] = { $value: token[0] };
      dark[p] = String(token[1]);
    } else set[p] = isValue(token) ? { $value: token } : token;
  }
  const none = patch.dark === undefined || patch.dark === null;
  if (Object.keys(dark).length && !none && !isObject(patch.dark)) throw bad('"dark" in tokens.json must be an object of token paths.');
  const both = Object.keys(dark).length ? { ...dark, ...patch.dark } : patch.dark;
  return { ...patch, set, ...(both === undefined ? {} : { dark: both }) };
}

function parsePatch(input, building = false) {
  let patch;
  if (isObject(input)) patch = input;
  else {
    try {
      patch = JSON.parse(String(input || ''));
    } catch (e) {
      throw bad(`tokens.json is not valid JSON: ${e.message}`);
    }
  }
  if (!isObject(patch)) throw bad('tokens.json must be one JSON object with "set" and "dark".');
  for (const key of Object.keys(patch)) {
    if (key === 'remove') throw bad('A tokens round cannot remove tokens. Leave out "remove" and only change values in "set" and "dark".');
    if (key !== 'set' && key !== 'dark') throw bad(`tokens.json has "${key}", but only "set" and "dark" are allowed.`);
  }
  patch = spelledOut(patch, building ? [] : S.getTokens().flat);
  const out = {};
  if (patch.set !== undefined) {
    if (!isObject(patch.set)) throw bad('"set" in tokens.json must be an object of token paths.');
    out.set = {};
    for (const [p, token] of Object.entries(patch.set)) {
      if (!isObject(token)) throw bad(`"set" gives ${p} something that is not a value, ["light", "dark"] or { "$value": "..." }.`);
      const extra = Object.keys(token).filter((k) => !(building ? BUILD_KEYS : ['$value']).includes(k));
      if (extra.length) throw bad(building ? `"set" gives ${p} ${extra.map((k) => `"${k}"`).join(', ')}, but a token here takes only "$value", "$type" and "$description"; dark values go in "dark".` : `"set" gives ${p} ${extra.map((k) => `"${k}"`).join(', ')}, but a tokens round may only change "$value".`);
      if (typeof token.$value !== 'string' && typeof token.$value !== 'number') throw bad(`"set" gives ${p} no "$value", or one that is not text.`);
      const value = String(token.$value).trim();
      if (!value) throw bad(`"set" gives ${p} an empty "$value".`);
      out.set[p] = { $value: value };
      if (building) {
        for (const k of ['$type', '$description']) {
          if (token[k] === undefined) continue;
          if (typeof token[k] !== 'string' || !token[k].trim()) throw bad(`"set" gives ${p} a "${k}" that is not text.`);
          out.set[p][k] = token[k].trim();
        }
      }
    }
  }
  const untyped = building ? Object.keys(out.set || {}).filter((p) => !out.set[p].$type && !ROLES.some((r) => r.path === p)) : [];
  if (untyped.length) throw bad(`"set" gives ${untyped.slice(0, 12).join(', ')}${untyped.length > 12 ? ` and ${untyped.length - 12} more` : ''} no type. A token that is not a standard role is written { "$value": "...", "$type": "color" } (or dimension, fontFamily, fontWeight, number, duration, cubicBezier, shadow), with a dark value in "dark".`);
  if (patch.dark !== undefined) {
    if (!isObject(patch.dark)) throw bad('"dark" in tokens.json must be an object of token paths.');
    out.dark = {};
    for (const [p, value] of Object.entries(patch.dark)) {
      if (value !== null && typeof value !== 'string') throw bad(`"dark" gives ${p} a value that is not text or null.`);
      out.dark[p] = value === null || !value.trim() ? null : value.trim();
    }
  }
  if (!Object.keys(out.set || {}).length && !Object.keys(out.dark || {}).length) throw bad('tokens.json changes no token. Put at least one token in "set" or "dark".');
  return out;
}

function parseShowcase(text) {
  const entries = [];
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  lines.forEach((line, i) => {
    const m = SHOWCASE_LINE.exec(line);
    if (!m) throw bad(`Showcase line ${i + 1} ("${line.slice(0, 80)}") is not in the form "<kind> <Name> <view>: <why>", for example "component Toast success: the success tone on its surface".`);
    entries.push({ kind: KIND_WORDS[m[1].toLowerCase()], name: m[2], view: m[3], why: (m[4] || '').trim().slice(0, 200) });
  });
  return entries.length ? entries : null;
}

function patchProblem(patch, flat, building = false) {
  const paths = new Set(flat.map((t) => t.path));
  if (building) {
    for (const p of Object.keys(patch?.set || {})) paths.add(p);
    for (const p of Object.keys(patch?.dark || {})) if (!paths.has(p)) return `${p} has a dark value but no "$value". Put it in "set" too.`;
  }
  for (const p of [...Object.keys(patch?.set || {}), ...Object.keys(patch?.dark || {})]) {
    if (paths.has(p)) continue;
    const inside = [...paths].filter((x) => x.startsWith(`${p}.`));
    if (inside.length) return `${p} is a group today, not a token: it holds ${inside.slice(0, 8).join(', ')}${inside.length > 8 ? ` and ${inside.length - 8} more` : ''}. Change one of those instead.`;
    return `${p} is not a token today. A tokens round only changes tokens that exist.`;
  }
  const values = [...Object.entries(patch?.set || {}).map(([p, t]) => [p, t.$value]), ...Object.entries(patch?.dark || {}).map(([p, v]) => [p, v || ''])];
  for (const [p, value] of values) {
    for (const m of String(value).matchAll(ALIAS)) {
      if (!paths.has(m[1].trim())) return `${p} points to {${m[1].trim()}}, which is not a token.`;
      if (m[1].trim() === p) return `${p} points to itself.`;
    }
  }
  return null;
}

const ONE_ALIAS = /^\{([^}]+)\}$/;
const known = (type) => Boolean(type) && type !== 'other';

function aliasProblem(patch, flat) {
  const byPath = new Map(flat.map((t) => [t.path, t]));
  const values = [...Object.entries(patch?.set || {}).map(([p, t]) => [p, t.$value]), ...Object.entries(patch?.dark || {}).map(([p, v]) => [p, v || ''])];
  for (const [p, value] of values) {
    const m = ONE_ALIAS.exec(String(value).trim());
    const token = byPath.get(p);
    const target = m ? byPath.get(m[1].trim()) : null;
    if (token && target && known(token.type) && known(target.type) && token.type !== target.type) {
      return `${p} is a ${token.type} token, but it points to {${target.path}}, which is a ${target.type} token. Point it to a ${token.type} token or give it a ${token.type} value.`;
    }
  }
  const starts = [...new Set(values.map(([p]) => p))];
  for (const mode of ['light', 'dark']) {
    const own = (t) => (mode === 'dark' && t.dark !== undefined ? t.dark : t.value);
    for (const p of starts) {
      const loop = loopFrom(p, byPath, own);
      if (loop) return loopText(loop, mode);
    }
  }
  return null;
}

const onlyFonts = (raw) => {
  const fonts = raw?.$extensions?.fonts;
  return { raw: fonts ? { $extensions: { fonts } } : {}, flat: [] };
};

function patched(patch, base = S.getTokens(), building = false) {
  const from = building ? onlyFonts(base.raw) : base;
  const problem = patchProblem(patch, from.flat, building);
  if (problem) throw bad(problem);
  let raw;
  try {
    raw = applyTokensPatch(from.raw, patch);
  } catch (e) {
    throw bad(String(e.message || e));
  }
  const flat = S.flattenTokens(raw);
  const loop = aliasProblem(patch, flat);
  if (loop) throw bad(loop);
  return { today: base, raw, flat };
}

function varsFor(before, after) {
  const out = {};
  for (const mode of ['light', 'dark']) {
    const was = S.resolveTokens(before, mode);
    const now = S.resolveTokens(after, mode);
    const vars = {};
    for (const t of after) {
      if (was[t.name] === now[t.name]) continue;
      const own = mode === 'dark' && t.dark !== undefined ? t.dark : t.value;
      vars[`--${t.name}`] = S.cssValue(own);
    }
    out[mode] = vars;
  }
  return out;
}

function fullVars(flat) {
  const out = {};
  for (const mode of ['light', 'dark']) out[mode] = Object.fromEntries(flat.map((t) => [`--${t.name}`, S.cssValue(mode === 'dark' && t.dark !== undefined ? t.dark : t.value)]));
  return out;
}

function derive(patch, run) {
  const { today, flat } = patched(patch, undefined, run.building);
  return { changes: S.tokenChangeLines(today.flat, flat), vars: varsFor(today.flat, flat), ...(run.specimen ? { fullVars: fullVars(flat), specimenContrast: specimenContrast(today.flat, flat) } : {}) };
}

function decided(run) {
  const { tokensBefore, ...rest } = run;
  if (!isObject(tokensBefore)) return rest;
  const today = S.getTokens().flat;
  const base = { raw: tokensBefore, flat: S.flattenTokens(tokensBefore) };
  return {
    ...rest,
    beforeVars: varsFor(today, base.flat),
    ...(run.specimen ? { beforeFull: fullVars(base.flat) } : {}),
    variants: run.variants.map((v) => {
      if (!v || !isObject(v.tokens)) return v;
      try {
        const { flat } = patched(v.tokens, base, run.building);
        return { ...v, changes: S.tokenChangeLines(base.flat, flat), vars: varsFor(today, flat), ...(run.specimen ? { fullVars: fullVars(flat), specimenContrast: specimenContrast(base.flat, flat) } : {}) };
      } catch {
        return v;
      }
    }),
  };
}

export function withDerived(run) {
  if (!run || run.kind !== 'tokens' || !Array.isArray(run.variants)) return run;
  if (run.approved) return decided(run);
  return {
    ...run,
    variants: run.variants.map((v) => {
      if (!v || !isObject(v.tokens)) return v;
      try {
        const { tokenChecks, ...own } = v;
        const fresh = tokenChecks && checksStillApply(tokenChecks, run, v);
        return { ...own, ...(fresh ? { tokenChecks } : {}), ...derive(v.tokens, run) };
      } catch (e) {
        const { changes: _c, vars: _v, ...rest } = v;
        return { ...rest, status: 'error', error: `This variant no longer applies to today's tokens: ${e.message}` };
      }
    }),
  };
}

S.setRunView(withDerived);

const SPECIMEN_LINE = 'No design is approved yet, so Flipbook draws its own specimen sheet with every variant instead of a showcase: lines of text from page title to caption, a card with a field and two buttons, and labels for danger, success, warning and info where they have colors, all drawn from the role tokens, and measures the contrast of its text from the token values. Write no showcase.txt.';

function showcaseProblem(entries) {
  if (!approvedItems().length) return SPECIMEN_LINE;
  if (entries.length < MIN_SHOWCASE || entries.length > MAX_SHOWCASE) return `The showcase has ${entries.length} ${entries.length === 1 ? 'entry' : 'entries'}. It needs ${MIN_SHOWCASE} to ${MAX_SHOWCASE}.`;
  const items = new Map(approvedItems().map((a) => [keyOf(a.kind, a.name), a]));
  for (const e of entries) {
    const item = items.get(keyOf(e.kind, e.name));
    if (!item) return `The showcase names ${noun(e.kind)} ${e.name}, which is not an approved design.`;
    const views = viewsOf(item.spec);
    if (!views.has(e.view)) {
      const ids = [...views.keys()];
      return `${e.name} has no example or state "${e.view}". ${ids.length ? `It has ${ids.slice(0, 12).join(', ')}.` : 'It has none.'}`;
    }
  }
  return null;
}

function tokensRun(runId) {
  const run = S.getRun(S.checkRunId(String(runId || '')));
  if (run.kind !== 'tokens') throw bad('That round is not a tokens round.');
  return run;
}

function variantOf(run, variantId) {
  const v = run.variants.find((x) => x.id === variantId);
  if (!v) throw bad(`The round has no variant ${String(variantId).toUpperCase()}. It has ${run.variants.map((x) => x.id.toUpperCase()).join(', ') || 'none'}.`);
  return v;
}

function sameTokens(file, tokens, building) {
  try {
    return JSON.stringify(parsePatch(fs.readFileSync(file, 'utf8'), building)) === JSON.stringify(tokens);
  } catch {
    return false;
  }
}

export function writeTokenVariant(runId, variantId, { tokens, showcase = null, notes = '' } = {}, plan) {
  refuseDismissed(runId, variantId);
  const run = tokensRun(runId);
  if (run.approved) throw bad('That round is decided: a variant of it was approved. Start a new round.');
  const v = variantOf(run, variantId);
  if (!['generating', 'ready', 'error', 'stopped'].includes(v.status)) throw bad(`Variant ${v.id.toUpperCase()} is ${v.status} and cannot be written.`);
  const parsed = {
    tokens: parsePatch(tokens, run.building),
    showcase: Array.isArray(showcase) ? (showcase.length ? showcase : null) : typeof showcase === 'string' && showcase.trim() ? parseShowcase(showcase) : null,
    notes: typeof notes === 'string' ? notes.trim() : '',
  };
  if (parsed.showcase && JSON.stringify(parsed.showcase) === JSON.stringify(run.showcase)) parsed.showcase = null;
  const { today, flat } = patched(parsed.tokens, undefined, run.building);
  if (!S.tokenChangeLines(today.flat, flat).length) throw bad('tokens.json leaves every token as it is today. Change at least one value.');
  if (parsed.showcase) {
    const problem = showcaseProblem(parsed.showcase);
    if (problem) throw bad(problem);
  } else if ((!Array.isArray(run.showcase) || !run.showcase.length) && !run.specimen && approvedItems().length) {
    throw bad('This round has no showcase yet, so this variant needs showcase.txt in its folder, with 2 to 8 lines.');
  }
  const dir = S.variantDir(run.id, v.id);
  fs.mkdirSync(dir, { recursive: true });
  if (!sameTokens(path.join(dir, 'tokens.json'), parsed.tokens, run.building)) S.writeJson(path.join(dir, 'tokens.json'), parsed.tokens);
  const now = S.getRun(run.id);
  const target = now.variants.find((x) => x.id === v.id);
  if (!target) throw bad(`Variant ${v.id.toUpperCase()} was dismissed while it was being written.`);
  const steps = cleanPlan(plan, now.variants.length);
  if (steps.length) now.plan = steps;
  if (parsed.showcase) delete now.specimen;
  else if (!now.showcase?.length) now.specimen = true;
  if (parsed.showcase) {
    now.showcase = parsed.showcase;
    for (const x of now.variants) delete x.tokenChecks;
  }
  const again = target.status === 'ready';
  const finishing = target.status === 'generating' || !target.finishedAt;
  for (const key of ['error', 'tokenChecks', 'checked', 'changes', 'vars']) delete target[key];
  Object.assign(target, {
    status: 'ready',
    tokens: parsed.tokens,
    notes: parsed.notes,
    writtenAt: Date.now(),
    ...(finishing ? { finishedAt: Date.now() } : {}),
    ...(again ? { agentWrites: (target.agentWrites || 0) + 1 } : {}),
  });
  S.saveRun(now);
  return withDerived(S.getRun(run.id)).variants.find((x) => x.id === v.id);
}

export async function approveTokenVariant(runId, variantId, { track = (label, action, runIds) => atomically(action, { runIds }) } = {}) {
  S.assertTokensReadable();
  const run = tokensRun(runId);
  if (run.approved) throw bad('That round is decided: a variant of it was approved already.');
  const v = variantOf(run, String(variantId || ''));
  if (v.status !== 'ready' || !isObject(v.tokens)) throw bad(`Variant ${v.id.toUpperCase()} has no finished tokens to approve.`);
  const label = tokenRoundLabel(run.plan?.find((p) => p.id === v.id)?.name, v.id);
  let changes = [];
  const stopped = [];
  await track(
    label,
    () => {
      const { today, raw, flat } = patched(v.tokens, undefined, run.building);
      changes = S.tokenChangeLines(today.flat, flat);
      if (!changes.length) throw bad('That variant changes nothing in today\'s tokens.');
      S.saveTokens(raw);
      S.logDecision({ action: 'tokens-round-approved', run: run.id, variant: v.id, label, changes });
      const now = S.getRun(run.id);
      now.approved = v.id;
      now.approvedAt = Date.now();
      now.tokensBefore = today.raw;
      const target = now.variants.find((x) => x.id === v.id);
      if (target) target.changes = changes;
      for (const x of now.variants) {
        if (x.status !== 'generating') continue;
        x.status = 'stopped';
        x.finishedAt = Date.now();
        stopped.push(x.id);
      }
      S.saveRun(now);
    },
    [run.id],
  );
  return { ok: true, label, changes, stopped };
}

export function showcaseMark(showcase) {
  const text = JSON.stringify((showcase || []).map((e) => [e.kind, e.name, e.view]));
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}

function writtenOf(v) {
  return v.writtenAt || v.finishedAt || 0;
}

function checksStillApply(c, run, v) {
  if (c.tokens && c.tokens !== S.getTokens().hash) return false;
  if (c.showcase && c.showcase !== showcaseMark(run.showcase)) return false;
  return c.writtenAt === undefined || c.writtenAt === writtenOf(v);
}

const index = (x, size) => Number.isInteger(x) && x >= 0 && x < size;
const conflict = (message) => new S.HttpError(409, message);

export function recordTokenChecks(runId, variantId, { unchanged, findings, writtenAt, tokens, showcase, drawn } = {}) {
  const run = tokensRun(runId);
  const v = variantOf(run, String(variantId || ''));
  const size = Array.isArray(run.showcase) ? run.showcase.length : 0;
  if (!size) throw bad('That round has no showcase to check.');
  const today = S.getTokens().hash;
  if (typeof showcase !== 'string' || typeof tokens !== 'string' || typeof writtenAt !== 'number') throw bad('A check result needs "showcase", "tokens" and "writtenAt": the showcase, tokens and write it was drawn with.');
  if (showcase !== showcaseMark(run.showcase)) throw conflict('The showcase changed after this check was drawn, so its result is out of date. The app draws the new showcase.');
  if (writtenAt !== writtenOf(v)) throw conflict(`Variant ${v.id.toUpperCase()} was written again after this check was drawn, so its result is out of date. The app draws the new write.`);
  if (tokens !== today) throw conflict('The tokens changed after this check was drawn, so its result is out of date. The app draws it again with today\'s tokens.');
  if (drawn !== undefined && typeof drawn !== 'string') throw bad('"drawn" must be text.');
  if (!Array.isArray(unchanged) || !unchanged.every((x) => index(x, size))) throw bad(`"unchanged" must be a list of showcase entry numbers from 0 to ${size - 1}.`);
  if (!Array.isArray(findings)) throw bad('"findings" must be a list.');
  const clean = findings.slice(0, MAX_FINDINGS).map((f, i) => {
    if (!isObject(f) || !index(f.entry, size)) throw bad(`Finding ${i + 1} needs "entry", a showcase entry number from 0 to ${size - 1}.`);
    if (f.theme !== 'light' && f.theme !== 'dark') throw bad(`Finding ${i + 1} needs "theme", light or dark.`);
    if (typeof f.rule !== 'string' || !f.rule.trim()) throw bad(`Finding ${i + 1} needs "rule", the id of the check.`);
    if (typeof f.text !== 'string' || !f.text.trim()) throw bad(`Finding ${i + 1} needs "text", what was found.`);
    return { entry: f.entry, theme: f.theme, rule: f.rule.trim().slice(0, 80), text: f.text.trim().slice(0, 500) };
  });
  const now = S.getRun(run.id);
  const target = now.variants.find((x) => x.id === v.id);
  if (!target) throw bad(`Variant ${v.id.toUpperCase()} was dismissed.`);
  target.tokenChecks = { at: Date.now(), tokens, showcase: showcaseMark(now.showcase), writtenAt: writtenOf(target), ...(drawn ? { drawn: drawn.slice(0, 200) } : {}), unchanged: [...new Set(unchanged)].sort((a, b) => a - b), findings: clean };
  S.saveRun(now);
  return { ok: true, tokenChecks: target.tokenChecks };
}

export function finishTokenVariant(runId, variantId, { notes, plan } = {}) {
  refuseDismissed(runId, variantId);
  const run = tokensRun(runId);
  const v = variantOf(run, variantId);
  const dir = S.variantDir(run.id, v.id);
  const folder = dir.split(path.sep).join('/');
  S.forgetTree(dir);
  const read = (file) => {
    try {
      return fs.readFileSync(path.join(dir, file), 'utf8');
    } catch {
      return null;
    }
  };
  const tokens = read('tokens.json');
  if (tokens === null || !tokens.trim()) throw bad(`The folder ${folder} has no tokens.json. Nothing was saved: write the variant's patch there, then call flipbook_write_variant again.`);
  const showcase = read('showcase.txt');
  const words = typeof notes === 'string' && notes.trim() ? notes.trim() : v.status === 'ready' ? v.notes || '' : '';
  return writeTokenVariant(run.id, v.id, { tokens: tokens.trim(), showcase: showcase !== null && showcase.trim() ? showcase.trim() : null, notes: words }, plan);
}
