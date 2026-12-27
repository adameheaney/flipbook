import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ResolverFactory } from 'rolldown/experimental';
import { parseSync } from 'oxc-parser';
import { realPath, slash, within } from '../paths.js';
import { APP_PREFIX, isSecret } from './files.js';
import { readSheet } from './readSheet.js';

const WEB = /^https?:\/\//;
const SCHEME = /^[a-z][\w+.-]*:/i;
const DRIVE = /^[a-z]:\//i;
const GLOB = /[*?{[]/;
const HIDDEN = /(?:^|[{,([!])\./;
const MOST_PATTERNS = 200;
const PAGE_KINDS = /^[^{}]*\.(?:[cm]?[jt]s|[jt]sx|html?|vue|svelte|astro|mdx?|php|twig|liquid|erb|haml|slim|pug|hbs|njk|ejs|heex|cshtml|razor|rb|py|rs|go)$/i;
const PACKAGES = ['node_modules', 'web_modules'];
const MOST_SHEETS = 200;

const real = (file) => realPath(file) ?? file;
const holds = (folder, file) => within(real(folder), real(file));
function realPlace(file) {
  for (let at = file; ; at = path.dirname(at)) {
    const found = realPath(at);
    if (found) return path.join(found, path.relative(at, file));
    if (path.dirname(at) === at) return file;
  }
}

function packageFolderBelow(root, file) {
  for (let dir = path.dirname(file); within(root, dir) && path.relative(root, dir) !== ''; dir = path.dirname(dir)) {
    const found = ['package.json', ...PACKAGES].find((n) => fs.existsSync(path.join(dir, n)));
    if (found) return `${slash(path.relative(root, dir))}/${found}`;
  }
  return null;
}

const decoded = (text) => {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
};

const isBareName = (name) => !/^\.{0,2}\//.test(name) && !/^\.{1,2}$/.test(name) && !DRIVE.test(name);
const climbsOut = (name) => isBareName(name) && [name, decoded(name)].some((n) => slash(n).split('/').includes('..'));
const oddly = (name) => !name || name !== name.trim() || /[\\\x00-\x1f]/.test(name) || name.startsWith('//') || (name.replace(DRIVE, '').includes(':') && !WEB.test(name)) || climbsOut(name);

const spellings = (name) => {
  const out = new Set();
  for (const n of [name, decoded(name)]) for (const cut of [/$^/, /\?.*$/, /#.*$/, /[?#].*$/]) out.add(n.replace(cut, ''));
  out.delete('');
  return [...out];
};

const asPath = (name) => {
  try {
    return /^file:/i.test(name) ? fileURLToPath(name) : name;
  } catch {
    return name;
  }
};

function* foldersUp(dir) {
  for (let at = dir; ; at = path.dirname(at)) {
    yield at;
    if (path.dirname(at) === at) return;
  }
}

function sheetsNamed(name, dir, { app, root, resolver }) {
  const beside = new Set();
  const packed = new Set();
  const add = (to, at) => {
    for (const file of [at, `${at}.css`, path.join(at, 'index.css')]) if (isFile(file)) to.add(real(file));
  };
  for (const spec of spellings(name)) {
    if (WEB.test(spec) || /[\r\n\0]/.test(spec)) continue;
    add(beside, path.resolve(dir, asPath(spec)));
    const bare = isBareName(spec) && !SCHEME.test(spec);
    try {
      const found = resolver.sync(dir, spec).path?.replace(/[?#].*$/, '');
      if (found) add(bare ? packed : beside, found);
    } catch {
    }
    if (!bare) continue;
    for (const at of foldersUp(dir)) for (const n of PACKAGES) add(packed, path.join(at, n, spec));
    const parts = slash(spec).split('/');
    for (let i = 1; i < parts.length; i += 1) for (const at of [app, root]) add(packed, path.join(at, ...parts.slice(i)));
  }
  return { beside, packed };
}

const NEEDS_TAILWIND = new Set(['apply', 'tailwind', 'theme', 'utility', 'variant', 'custom-variant']);
export function tailwindRuleIn(text) {
  try {
    const name = readSheet(text).rules.find((rule) => NEEDS_TAILWIND.has(rule.name))?.name;
    return name ? `@${name}` : null;
  } catch {
    return null;
  }
}

const isFile = (at) => {
  try {
    return fs.statSync(at).isFile();
  } catch {
    return false;
  }
};

const RUNS_CODE = new Set(['plugin', 'config']);
const LOADS = new Set(['import', 'reference']);
const CONDITIONS = new Set(['layer', 'supports', 'source', 'theme', 'prefix', 'selector', 'not', 'and', 'or', 'only']);
const KNOWN = new Set(['charset', 'namespace', 'media', 'supports', 'layer', 'container', 'keyframes', 'font-face', 'font-feature-values', 'font-palette-values', 'page', 'property', 'counter-style', 'scope', 'starting-style', 'view-transition', 'position-try', 'custom-media', 'custom-selector', 'function', 'document', 'nest', 'theme', 'utility', 'variant', 'variants', 'custom-variant', 'responsive', 'screen', 'apply', 'tailwind', 'slot']);
const isSign = (token, value) => token?.type === 'sign' && token.value === value;

function callsIn(tokens, name) {
  const out = [];
  tokens.forEach((t, i) => {
    if (t.type !== 'word' || t.value.toLowerCase() !== name || !isSign(tokens[i + 1], '(')) return;
    let depth = 0;
    const inner = [];
    for (const next of tokens.slice(i + 1)) {
      if (isSign(next, '(')) depth += 1;
      else if (isSign(next, ')') && !--depth) break;
      inner.push(next);
    }
    out.push(inner.slice(1).filter((x) => x.type !== 'space'));
  });
  return out;
}

const formOf = (rule) => `Write @${rule.name} "a path"${rule.name === 'import' ? ', or url() with nothing else in it, and after it only layer, supports, source, theme, prefix or a media query' : ''}`;

function loadedBy(rule) {
  const tokens = rule.tokens.filter((t) => t.type !== 'space');
  const [first, ...rest] = tokens;
  const odd = `has an @${rule.name} in a form Flipbook does not know. ${formOf(rule)}.`;
  if (rule.block || !(first?.type === 'string' || (first?.type === 'url' && first.clean)) || (rule.name === 'reference' && rest.length)) throw new Error(odd);
  let depth = 0;
  const calls = [];
  rest.forEach((t, i) => {
    if (isSign(t, '(')) {
      const before = rule.tokens[rule.tokens.indexOf(t) - 1];
      const call = before?.type === 'word' ? before.value.toLowerCase() : '';
      if (call && !CONDITIONS.has(call) && !calls.includes('supports')) throw new Error(odd);
      calls.push(call);
      depth += 1;
    } else if (isSign(t, ')')) {
      calls.pop();
      depth -= 1;
    } else if (t.type === 'url' || t.type === 'at' || (t.type === 'word' && t.value.includes('\\')) || (t.type === 'string' && !(depth && ['source', 'supports'].includes(calls[0])))) throw new Error(odd);
  });
  return first.value;
}

function sourcesOf(rule) {
  const out = [];
  const odd = () => new Error(`has a source in a form Flipbook does not know. Write @source "a path", or source("a path") after an @import.`);
  if (rule.name === 'source') {
    const tokens = rule.tokens.filter((t) => t.type !== 'space');
    if (tokens[0]?.type === 'word' && tokens[0].value.toLowerCase() === 'not') tokens.shift();
    if (tokens[0]?.type === 'string' && tokens.length === 1 && !rule.block) return [tokens[0].value];
    if (tokens[0]?.type === 'word' && tokens[0].value === 'inline' && isSign(tokens[1], '(') && isSign(tokens.at(-1), ')') && !rule.block) return [];
    throw odd();
  }
  if (rule.name === 'apply') return [];
  for (const inner of callsIn(rule.tokens, 'source')) {
    if (inner.length === 1 && inner[0].type === 'string') out.push(inner[0].value);
    else if (!(inner.length === 1 && inner[0].type === 'word' && inner[0].value === 'none')) throw odd();
  }
  return out;
}

function askedBy(text) {
  const { rules, urls, composes, importsByName } = readSheet(text);
  if (/sourceMappingURL(?!=data:)/.test(text.replace(/sourceMappingURL/gi, 'sourceMappingURL'))) throw new Error('names a source map (sourceMappingURL), which the style tools would read. Remove that comment.');
  if (importsByName) throw new Error('uses :import(), which brings in a file. Use @import or composes.');
  const names = [];
  const sources = [];
  for (const rule of rules) {
    if (RUNS_CODE.has(rule.name)) throw new Error('uses @plugin or @config, which load code. Only the app\'s own stylesheets can: use @reference with one of them.');
    if (rule.name === 'use' || rule.name === 'forward') throw new Error(`uses @${rule.name}, which is Sass. Write plain CSS.`);
    if (LOADS.has(rule.name)) names.push(loadedBy(rule));
    sources.push(...sourcesOf(rule));
    const strings = rule.tokens.filter((t) => t.type === 'string' || t.type === 'url');
    if (rule.name === 'value') {
      const from = rule.tokens.findLastIndex((t) => t.type === 'word' && t.value.toLowerCase() === 'from');
      if (from >= 0) composes.push(...rule.tokens.slice(from).filter((t) => t.type === 'string' || t.type === 'url').map((t) => t.value));
    } else if (rule.first && strings.length && !LOADS.has(rule.name) && rule.name !== 'source' && !KNOWN.has(rule.name.replace(/^-\w+-/, ''))) throw new Error(`uses @${rule.name} with an address or text in quotes, which Flipbook does not know, so it could bring in a file.`);
  }
  return { names: [...new Set(names)], composes: [...new Set(composes)], sources: new Set(sources), urls: new Set(urls) };
}

function patternsIn(name) {
  const done = [];
  const left = [name];
  while (left.length) {
    const next = left.pop();
    const found = /\{([^{}]*)\}|\[([a-z0-9]+)\]/i.exec(next);
    if (!found) done.push(next);
    else if (found[1] !== undefined && !found[1].includes(',')) return null;
    else left.push(...(found[1]?.split(',') ?? [...found[2]]).map((one) => next.slice(0, found.index) + one + next.slice(found.index + found[0].length)));
    if (done.length + left.length > MOST_PATTERNS) return null;
  }
  return done.some((one) => /[{}]/.test(one)) ? null : done;
}

const sourceRefused = (name, dir, home) => patternsIn(name)?.some((one) => sourceOutside(one, dir, home)) ?? true;

function secretOnTheWay(file, app) {
  for (let at = file; at !== path.dirname(at) && at !== app; at = path.dirname(at)) {
    if (isSecret(at, app) || isSecret(realPlace(at), app)) return true;
  }
  return false;
}

function sourceOutside(name, dir, { app, root }) {
  if (name.includes('\\') || name.replace(DRIVE, '').includes(':')) return true;
  const parts = name.split('/');
  const star = parts.findIndex((p) => GLOB.test(p));
  const rest = star < 0 ? [] : parts.slice(star);
  if (rest.some((p) => p.includes('..') || HIDDEN.test(p))) return true;
  if (star >= 0 && !PAGE_KINDS.test(parts.at(-1))) return true;
  const start = path.resolve(dir, (star < 0 ? parts : parts.slice(0, star)).join('/') || (star === 0 ? '.' : '/'));
  const at = realPlace(start);
  if (secretOnTheWay(start, app) || secretOnTheWay(at, app)) return true;
  const fromPackage = within(app, start) && path.relative(app, start).split(path.sep)[0] === 'node_modules';
  return !fromPackage && !within(real(app), at) && !within(real(root), at);
}

export function checkOwnSheet(sheet, { app, root }) {
  if (/\.s[ac]ss$/i.test(sheet)) throw new Error(`${slash(path.relative(root, sheet))} is Sass, which only the app's own files can be. Write plain CSS.`);
  const [home, own] = [real(app), real(root)];
  const resolver = new ResolverFactory({ extensions: ['.css'], mainFields: ['style'], conditionNames: ['style'] });
  const left = [real(sheet)];
  const seen = new Set();
  const refuse = (file, why) => {
    throw new Error(`${slash(path.relative(own, file))} ${why}`);
  };
  while (left.length) {
    const file = left.shift();
    if (seen.has(file)) continue;
    seen.add(file);
    if (seen.size > MOST_SHEETS) refuse(sheet, `brings in more than ${MOST_SHEETS} stylesheets.`);
    if (!within(own, file)) refuse(file, 'leads outside the workspace.');
    const packed = packageFolderBelow(own, file);
    if (packed) refuse(file, `cannot use the app's style tools next to ${packed}. Remove it from the design's folder.`);
    const text = fs.readFileSync(file, 'utf8');
    let asks;
    try {
      asks = askedBy(text);
    } catch (e) {
      refuse(file, e.message);
    }
    const { names, composes, sources, urls } = asks;
    const dirs = [...new Set([path.dirname(file), ...(file === real(sheet) ? [path.dirname(sheet)] : [])])];
    for (const name of sources) if (dirs.some((dir) => sourceRefused(name, dir, { app, root }))) refuse(file, `reads with source "${name}", which is outside the app or usually holds secrets, or could match a file that does. Name a folder, or end the pattern with the kind of file, such as "src/**/*.tsx".`);
    for (const name of urls) for (const dir of dirs) {
      if (!name || WEB.test(name) || /^(?:data:|#|\/)/i.test(name)) continue;
      const at = spellings(name).map((spec) => path.resolve(dir, asPath(spec))).filter(isFile).map(real).find((f) => isSecret(f, app) || !(within(own, f) || within(home, f) || slash(f).includes('/node_modules/')));
      if (at) refuse(file, `asks for "${name}", which is outside the app or usually holds secrets.`);
    }
    for (const name of [...names, ...composes]) {
      if (name.startsWith('#')) refuse(file, `brings in "${name}", which names no file. Give its path.`);
      if (WEB.test(name)) continue;
      if (oddly(name)) refuse(file, `names a file in a way Flipbook does not follow: "${name}". Write a plain path, or an installed package by its name.`);
      const ofApp = name.startsWith(APP_PREFIX) ? path.join(app, name.slice(APP_PREFIX.length)) : null;
      for (const dir of dirs) {
        const near = ofApp ?? path.resolve(dir, name.replace(/[?#].*$/, ''));
        if (holds(own, near) && fs.existsSync(path.join(near, 'package.json'))) refuse(file, `brings in the folder "${name}". Name the stylesheet in it.`);
        const found = sheetsNamed(name, dir, { app, root, resolver });
        if (ofApp && isFile(ofApp)) found.beside.add(real(ofApp));
        for (const at of [...found.beside, ...found.packed]) {
          if (within(own, at)) {
            if (path.relative(own, at).split(path.sep)[0] !== 'node_modules') left.push(at);
          } else if (isSecret(at, app)) refuse(file, `brings in "${name}", which usually holds secrets.`);
          else if (found.beside.has(at) && !within(home, at)) refuse(file, `brings in "${name}", which is outside the app. Use @reference with one of the app's own stylesheets, or bring in an installed package by its name.`);
        }
      }
    }
  }
}

const PLAIN = new Set(['Literal', 'TemplateElement']);

function globCalls(node, out = []) {
  if (!node || typeof node !== 'object') return out;
  if (Array.isArray(node)) {
    for (const n of node) globCalls(n, out);
    return out;
  }
  if (node.type === 'CallExpression' && holdsGlob(node.callee)) out.push(node);
  for (const [key, value] of Object.entries(node)) if (key !== 'type' && value && typeof value === 'object') globCalls(value, out);
  return out;
}

const bare = (node) => (node?.expression ? bare(node.expression) : node);

function holdsGlob(callee) {
  const node = bare(callee);
  const name = node?.property?.name ?? node?.property?.value;
  return node?.type === 'MemberExpression' && bare(node.object)?.type === 'MetaProperty' && /^glob/.test(String(name ?? 'glob'));
}

function textsIn(node, out = []) {
  if (!node || typeof node !== 'object') return out;
  if (PLAIN.has(node.type)) {
    const value = node.type === 'Literal' ? node.value : node.value?.cooked;
    if (typeof value === 'string') out.push(value);
    return out;
  }
  for (const value of Array.isArray(node) ? node : Object.values(node)) textsIn(value, out);
  return out;
}

const basesIn = (call) => call.arguments.slice(1).flatMap((o) => (bare(o)?.properties ?? []).filter((p) => [p.key?.name, p.key?.value, ...textsIn(p.key)].includes('base')).flatMap((p) => textsIn(p.value)));
const DOTS_IN_BRACKETS = /^[.{},[\]!]*\.[.{},[\]!]*\.[.{},[\]!]*$/;

export function checkOwnGlobs(code, file, root) {
  if (!/glob|\\u/.test(code) || !/\bimport\b/.test(code) || !code.includes('meta')) return;
  for (const call of globCalls(parseSync(file, code).program)) {
    const folders = [path.dirname(file), ...basesIn(call).map((base) => path.resolve(path.dirname(file), base))];
    for (const text of textsIn(call.arguments)) {
      const parts = slash(text.replace(/^!/, '')).split('/');
      const up = parts.findIndex((p) => p !== '..' && p !== '.');
      const later = parts.slice(up < 0 ? parts.length : up);
      const climbsLater = later.some((p) => p.includes('..') || DOTS_IN_BRACKETS.test(p));
      const leaves = folders.some((from) => !within(root, path.resolve(from, ...parts.slice(0, up < 0 ? parts.length : up))));
      if (climbsLater || path.isAbsolute(text) || /^!?(?:\/|[a-z]:)/i.test(text) || leaves) throw new Error(`import.meta.glob in ${slash(path.relative(root, file))} asks for "${text}". A design can list only files of the workspace: import the app's files by name, from @app/.`);
    }
  }
}
