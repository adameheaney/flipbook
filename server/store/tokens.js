import path from 'node:path';
import { fontsCss, fontsOf } from '../fonts.js';
import { checkTokens, newProblems } from '../checks/tokenCheck.js';
import { ROLE_GROUPS, roleOf, rolesIn } from '../tokenRoles.js';
import { getRoot, HttpError } from './root.js';
import { hash, readText, writeText, writeJson, writeIfChanged } from './files.js';

export const hasNoTokens = () => {
  const t = getTokens();
  return !t.broken && t.flat.length === 0;
};

const tokensFile = () => path.join(getRoot(), 'tokens.json');

export const darkOf = (node) => {
  const v = node?.$extensions?.mode?.dark;
  return typeof v === 'string' && v.trim() ? v : undefined;
};

export function withDark(node, dark) {
  const { $extensions, ...rest } = node;
  const { mode, ...others } = $extensions && typeof $extensions === 'object' ? $extensions : {};
  const { dark: _was, ...modes } = mode && typeof mode === 'object' ? mode : {};
  const value = typeof dark === 'string' ? dark.trim() : '';
  const nextMode = value ? { ...modes, dark: value } : modes;
  const next = Object.keys(nextMode).length ? { ...others, mode: nextMode } : others;
  return Object.keys(next).length ? { ...rest, $extensions: next } : rest;
}

const OLD_NAME = /^--[\w-]+$/;
const LEGACY_FROM = /\bFrom [^\n]*?\.\w+ [^\n]*?(--[\w-]+)/;

export const fromOf = (node) => {
  const list = node?.$extensions?.from;
  if (Array.isArray(list)) return list.filter((n) => typeof n === 'string' && OLD_NAME.test(n));
  const noted = LEGACY_FROM.exec(typeof node?.$description === 'string' ? node.$description : '');
  return noted ? [noted[1]] : [];
};

export function withFrom(node, names) {
  const { $extensions, ...rest } = node;
  const { from: _was, ...others } = $extensions && typeof $extensions === 'object' ? $extensions : {};
  const next = names?.length ? { ...others, from: names } : fromOf(rest).length ? { ...others, from: [] } : others;
  return Object.keys(next).length ? { ...rest, $extensions: next } : rest;
}

export function flattenTokens(raw) {
  const out = [];
  const walk = (node, trail) => {
    if (!node || typeof node !== 'object') return;
    if ('$value' in node) {
      out.push({
        path: trail.join('.'),
        name: trail.join('-'),
        value: String(node.$value),
        type: node.$type || 'other',
        description: node.$description || '',
        ...(darkOf(node) !== undefined ? { dark: darkOf(node) } : {}),
        ...(fromOf(node).length ? { from: fromOf(node) } : {}),
      });
      return;
    }
    for (const key of Object.keys(node)) {
      if (key.startsWith('$')) continue;
      walk(node[key], [...trail, key]);
    }
  };
  walk(raw, []);
  return out;
}

const ALIAS_RE = /\{([^}]+)\}/g;
export const cssValue = (value) => value.replace(ALIAS_RE, (_, p) => `var(--${p.trim().replace(/\./g, '-')})`);

export function resolveTokens(flat, mode = 'light') {
  const own = (t) => (mode === 'dark' && t.dark !== undefined ? t.dark : t.value);
  const byPath = Object.fromEntries(flat.map((t) => [t.path, own(t)]));
  const resolve = (value, depth = 0) =>
    depth > 10 ? value : value.replace(ALIAS_RE, (m, p) => (p.trim() in byPath ? resolve(byPath[p.trim()], depth + 1) : m));
  return Object.fromEntries(flat.map((t) => [t.name, resolve(own(t))]));
}

export function tokenChangeLines(before, after) {
  const a = new Map(before.map((t) => [t.name, t]));
  const b = new Map(after.map((t) => [t.name, t]));
  const out = [];
  for (const [name, t] of b) {
    if (!a.has(name)) out.push(`Adds token ${name}: ${t.value}`);
    else if (String(a.get(name).value) !== String(t.value)) out.push(`Changes token ${name}: ${a.get(name).value} to ${t.value}`);
  }
  for (const name of a.keys()) if (!b.has(name)) out.push(`Removes token ${name}`);
  for (const [name, t] of b) {
    const was = a.get(name)?.dark;
    if (t.dark !== undefined && was === undefined) out.push(`Adds dark value of token ${name}: ${t.dark}`);
    else if (t.dark !== undefined && was !== t.dark) out.push(`Changes dark value of token ${name}: ${was} to ${t.dark}`);
    else if (t.dark === undefined && was !== undefined) out.push(`Removes dark value of token ${name}`);
  }
  return out;
}

let tokensMemo = null;

export function getTokens() {
  const file = tokensFile();
  const text = readText(file) ?? '{}';
  if (tokensMemo?.file === file && tokensMemo.text === text) return tokensMemo.value;
  let raw = {};
  let error = '';
  try {
    raw = JSON.parse(text);
  } catch (e) {
    if (text.trim()) error = String(e?.message || e);
  }
  const broken = Boolean(error);
  const value = { raw, flat: flattenTokens(raw), fonts: fontsOf(raw), hash: hash(text), ...(broken ? { broken, error } : {}), problems: broken ? [] : checkTokens(raw) };
  tokensMemo = { file, text, value, resolved: null, resolvedDark: null, motion: null };
  return value;
}

export function resolvedTokens(mode = 'light') {
  const { flat } = getTokens();
  if (mode === 'dark') {
    if (!tokensMemo.resolvedDark) tokensMemo.resolvedDark = resolveTokens(flat, 'dark');
    return tokensMemo.resolvedDark;
  }
  if (!tokensMemo.resolved) tokensMemo.resolved = resolveTokens(flat);
  return tokensMemo.resolved;
}

export const tokensBrokenText = (t = getTokens()) =>
  `tokens.json does not parse (${t.error || 'not valid JSON'}). Flipbook shows no tokens and changes nothing in it until it parses. Fix it by hand, or send the whole file with flipbook_set_tokens tokens.`;

export function assertTokensReadable() {
  const t = getTokens();
  if (t.broken) throw new HttpError(409, tokensBrokenText(t));
}

export function saveTokens(raw, { replaceBroken = false } = {}) {
  const now = getTokens();
  if (now.broken && !replaceBroken) throw new HttpError(409, tokensBrokenText(now));
  const next = checkTokens(raw, { limit: Infinity });
  const added = now.broken ? next : newProblems(checkTokens(now.raw, { limit: Infinity }), next);
  const wrong = added.find((p) => p.severity === 'error');
  if (wrong) throw new HttpError(400, `Flipbook did not save the tokens: ${wrong.text}`);
  const dangling = now.broken ? [] : added.filter((p) => p.code === 'alias-missing');
  if (dangling.length) throw new HttpError(400, `Flipbook did not save the tokens: ${dangling.slice(0, 3).map((p) => p.text).join(' ')}${dangling.length > 3 ? ` And ${dangling.length - 3} more.` : ''} Set the tokens they point to, or point them at tokens that exist.`);
  if (now.broken) writeText(brokenTokensFile(), readText(tokensFile()) ?? '');
  writeJson(tokensFile(), raw);
  compileTokens();
}

export const BROKEN_TOKENS = 'tokens.json.broken';
export const brokenTokensFile = () => path.join(getRoot(), BROKEN_TOKENS);

const camel = (s) => s.replace(/-([a-z0-9])/g, (_, c) => c.toUpperCase());
const lastKey = (t) => camel(t.path.split('.').pop());

export function motionTokenMap() {
  const { flat } = getTokens();
  if (tokensMemo.motion) return tokensMemo.motion;
  const resolved = resolvedTokens();
  const duration = {};
  const easing = {};
  const names = {};
  for (const t of flat) {
    const v = resolved[t.name];
    if (t.type === 'duration') {
      const m = /^([\d.]+)(ms|s)$/.exec(v.trim());
      if (!m) continue;
      duration[lastKey(t)] = Number((m[2] === 'ms' ? Number(m[1]) / 1000 : Number(m[1])).toFixed(4));
      names[`duration.${lastKey(t)}`] = t.name;
    } else if (t.type === 'cubicBezier') {
      const nums = (v.match(/-?[\d.]+/g) || []).map(Number);
      if (nums.length !== 4) continue;
      easing[lastKey(t)] = nums;
      names[`easing.${lastKey(t)}`] = t.name;
    }
  }
  tokensMemo.motion = { duration, easing, names };
  return tokensMemo.motion;
}

export function compileTokens() {
  const { flat, fonts, broken } = getTokens();
  if (broken) return;
  const { duration, easing } = motionTokenMap();
  writeIfChanged(
    path.join(getRoot(), 'tokens.ts'),
    `/* Generated from tokens.json. Do not edit by hand. Durations are in seconds, for Motion. */\nexport const motionTokens = ${JSON.stringify({ duration, easing }, null, 2)} as const;\n`,
  );
  writeIfChanged(path.join(getRoot(), 'tokens.css'), tokensCss(flat, fonts));
}

const IMPORT_PROVENANCE = /\s*\bFrom \S+\.(?:css|pcss|scss|sass|less|styl|js|jsx|cjs|mjs|ts|tsx|cts|mts|json|jsonc|vue|svelte|astro|html|mdx)(?:[ \t]+[^\s.]*(?:\.[^\s.]+)*)*\.?\s*$/;
export const designNote = (description) => String(description || '').replace(IMPORT_PROVENANCE, '').trim();

const cssNote = (t) => (designNote(t.description) || roleOf(t.path)?.use || '').replace(/\s+/g, ' ').replace(/\*\//g, '* /');

function rootLines(flat) {
  const roles = rolesIn(flat);
  const taken = new Set(roles.values());
  const line = (t) => {
    const note = cssNote(t);
    return `  --${t.name}: ${cssValue(t.value)};${note ? ` /* ${note} */` : ''}`;
  };
  const out = [];
  for (const g of ROLE_GROUPS) {
    const own = g.roles.map((r) => roles.get(r.path)).filter(Boolean);
    if (own.length) out.push(`  /* ${g.title}: ${g.about} */`, ...own.map(line));
  }
  const rest = flat.filter((t) => !taken.has(t));
  if (rest.length) out.push(...(out.length ? ['  /* Other tokens: only when no role above fits. */'] : []), ...rest.map(line));
  return out;
}

export function tokensCss(flat, fonts = [], fontBase = '/api/fonts') {
  const lines = rootLines(flat);
  const dark = flat.filter((t) => t.dark !== undefined).map((t) => `  --${t.name}: ${cssValue(t.dark)};`);
  const darkBlock = dark.length ? `[data-theme="dark"] {\n  color-scheme: dark;\n${dark.join('\n')}\n}\n` : '';
  return `/* Generated from tokens.json. Do not edit by hand. */\n${fontsCss(fonts, fontBase)}:root {\n${lines.join('\n')}\n}\n${darkBlock}`;
}

const OVER_APP = { ':root {': ':root:root {', '[data-theme="dark"] {': '[data-theme="dark"], :root[data-theme="dark"] {' };
export const tokensOverApp = (css) => css.replace(/^(?::root|\[data-theme="dark"\]) \{$/gm, (line) => OVER_APP[line]);

export function usedTokenNames(files) {
  const names = new Set();
  const motionNames = motionTokenMap().names;
  for (const [file, text] of Object.entries(files)) {
    if (file.endsWith('.tsx')) {
      for (const m of text.matchAll(/motionTokens\.(duration|easing)\.(\w+)/g)) {
        const name = motionNames[`${m[1]}.${m[2]}`];
        if (name) names.add(name);
      }
    }
    if (!file.endsWith('.css')) continue;
    for (const m of text.matchAll(/var\(\s*--([\w-]+)/g)) if (!m[1].startsWith('_')) names.add(m[1]);
  }
  return [...names].sort();
}
