import fs from 'node:fs';
import path from 'node:path';
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseSync } from 'oxc-parser';
import { inFolder, onceEach, readStamped, stampOf, stampRead, underFolder } from '../fileStamp.js';
import { scanForImports, scanReady } from '../scan/scan.js';
import { same, APP_ENV, appSetup } from './files.js';
import { checkOwnSheet, tailwindRuleIn } from './ownFiles.js';
import { frontendFolders, frontendHome, reactFolders } from '../compile/packages.js';
import { jsonIn, realPath as realPathOf, slash, within } from '../paths.js';

export const STYLE = /\.(?:css|s[ac]ss)$/i;
export const MODULE_STYLE = /\.module\.(?:css|s[ac]ss)$/i;

const POSTCSS = ['postcss.config.js', 'postcss.config.mjs', 'postcss.config.cjs'];
const BUNDLER = ['vite.config.ts', 'vite.config.js', 'vite.config.mjs', 'vite.config.mts', 'webpack.config.js', 'webpack.config.cjs', 'rsbuild.config.ts', 'rsbuild.config.js'];
const NEXT = ['next.config.ts', 'next.config.js', 'next.config.mjs', 'next.config.mts'];
const HELPER = fileURLToPath(new URL('./appStyles.mjs', import.meta.url));
const HELPER_IDLE_MS = 600000;
const HELPER_JOB_MS = 60000;

const SKIPPED = new Set(['node_modules', 'dist', 'build', 'versions', 'public']);
function dirStamp(dir) {
  let count = 0;
  let latest = 0;
  const walk = (at) => {
    let entries;
    try {
      entries = fs.readdirSync(at, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (e.isDirectory()) {
        if (!e.name.startsWith('.') && !SKIPPED.has(e.name)) walk(path.join(at, e.name));
      } else if (/\.(?:[cm]?[jt]sx?|html|mdx)$/i.test(e.name)) {
        count += 1;
        latest = Math.max(latest, fs.statSync(path.join(at, e.name), { throwIfNoEntry: false })?.mtimeMs ?? 0);
      }
    }
  };
  walk(dir);
  return `${count}:${latest}`;
}

let realsNow = null;
const realPath = (file) => {
  if (!realsNow) {
    realsNow = new Map();
    setImmediate(() => (realsNow = null));
  }
  if (!realsNow.has(file)) realsNow.set(file, realPathOf(file));
  return realsNow.get(file);
};
const isOwn = (file, root) => Boolean(root) && (within(root, file) || within(realPath(root) ?? root, realPath(file) ?? file));
function throughOwn(dir, app, root) {
  for (let at = dir; !same(at, app) && path.dirname(at) !== at; at = path.dirname(at)) if (isOwn(at, root)) return true;
  return false;
}
const realStyle = (file, app, root) => (root && !isOwn(file, root) && within(app, root) && throughOwn(path.dirname(file), app, root) ? (realPath(file) ?? file) : file);
export const packageRoot = (file, app, root, once = onceEach()) => {
  if (isOwn(file, root)) return within(app, root) ? once(`style folder ${app}`, () => styleFolder(app, root, once)) : app;
  for (let dir = path.dirname(realStyle(file, app, root)); ; dir = path.dirname(dir)) {
    if (fs.existsSync(path.join(dir, 'package.json'))) return dir;
    if (same(dir, app) || path.dirname(dir) === dir) return app;
  }
};

const hasTailwindVite = (dir) => {
  const { dependencies, devDependencies } = jsonIn(path.join(dir, 'package.json'));
  return '@tailwindcss/vite' in { ...dependencies, ...devDependencies };
};

const OTHER_POSTCSS = ['postcss.config.ts', 'postcss.config.mts', 'postcss.config.cts', 'postcss.config.json', ...['', '.json', '.yaml', '.yml', '.js', '.mjs', '.cjs', '.ts', '.mts', '.cts'].map((end) => `.postcssrc${end}`)];
const WORKSPACE_FILES = ['pnpm-workspace.yaml', 'lerna.json'];
const has = (dir, name) => fs.existsSync(path.join(dir, name));
const otherPostcss = (dir) => OTHER_POSTCSS.find((name) => has(dir, name)) ?? ('postcss' in jsonIn(path.join(dir, 'package.json')) ? 'postcss in package.json' : null);

function foldersUp(from) {
  const out = [from];
  for (let dir = from; path.dirname(dir) !== dir; ) out.push((dir = path.dirname(dir)));
  return out;
}

const VITE_CONFIGS = BUNDLER.filter((name) => name.startsWith('vite.'));
const keyOf = (p) => p.key?.name ?? p.key?.value;
function setsPostcss(file) {
  let program;
  try {
    program = parseSync(file, fs.readFileSync(file, 'utf8')).program;
  } catch {
    return false;
  }
  const named = new Map();
  const given = [];
  const walk = (node) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) return node.forEach(walk);
    if (node.type === 'VariableDeclarator' && node.id?.name) named.set(node.id.name, node.init);
    if (node.type === 'Property' && keyOf(node) === 'css') given.push(node.value);
    for (const [key, value] of Object.entries(node)) if (key !== 'type') walk(value);
  };
  walk(program.body);
  const plain = (node, left = 9) => {
    if (!node || !left) return null;
    if (node.type === 'Identifier') return plain(named.get(node.name), left - 1);
    return node.expression ? plain(node.expression, left - 1) : node;
  };
  const textOf = (node) => (node?.type === 'TemplateLiteral' && !node.expressions.length ? node.quasis[0].value.cooked : node?.value);
  const propsOf = (node, left = 9) => (left ? (plain(node)?.properties ?? []).flatMap((p) => (p.type === 'SpreadElement' ? propsOf(p.argument, left - 1) : [p])) : []);
  return given.some((css) => propsOf(css).some((p) => keyOf(p) === 'postcss' || (keyOf(p) === 'transformer' && textOf(plain(p.value)) === 'lightningcss')));
}
const keepsToItself = (dir) => {
  const { dependencies, devDependencies } = jsonIn(path.join(dir, 'package.json'));
  if ('react-scripts' in { ...dependencies, ...devDependencies }) return true;
  const config = VITE_CONFIGS.find((name) => has(dir, name));
  return Boolean(config) && readStamped(path.join(dir, config), (file) => (setsPostcss(file) ? 'yes' : 'no'), 'sets css.postcss').value === 'yes';
};

function searchedFolders(from, app, root) {
  if (keepsToItself(from)) return [from];
  const up = foldersUp(from);
  const { dependencies, devDependencies } = jsonIn(path.join(from, 'package.json'));
  const git = up.findIndex((dir) => has(dir, '.git'));
  const workspace = up.findIndex((dir) => WORKSPACE_FILES.some((name) => has(dir, name)) || Boolean(jsonIn(path.join(dir, 'package.json')).workspaces));
  const around = Math.max(0, git < 0 ? workspace : workspace < 0 ? 0 : Math.min(workspace, git));
  const top = 'vite' in { ...dependencies, ...devDependencies } ? around : Math.max(git < 0 ? around : git, up.findIndex((dir) => same(dir, app)));
  const own = up.findIndex((dir, i) => i > 0 && isOwn(dir, root));
  return up.slice(0, own < 0 ? top + 1 : Math.min(top + 1, own));
}

function postcssSearch(from, app, root) {
  const folders = searchedFolders(from, app, root);
  for (const dir of folders) {
    const name = POSTCSS.find((n) => has(dir, n));
    if (name) {
      const file = path.join(dir, name);
      const top = folders.at(-1);
      const safe = !isOwn(file, root) && (same(dir, app) || within(realPath(top) ?? top, realPath(file) ?? file));
      return { file: safe ? file : null };
    }
    const other = otherPostcss(dir);
    if (other) return { file: null, other };
  }
  return { file: null };
}
export const postcssFor = (from, app, root) => postcssSearch(from, app, root).file;

const readsStyles = (dir, app, root) => hasTailwindVite(dir) || postcssFor(dir, app, root) !== null;
const ownSettings = (dir) => POSTCSS.some((name) => has(dir, name)) || hasTailwindVite(dir);
const isFolder = (dir) => {
  try {
    return fs.statSync(dir).isDirectory();
  } catch {
    return false;
  }
};
const inFront = (dir, app, root) => isFolder(dir) && within(realPath(app) ?? app, realPath(dir) ?? dir) && !throughOwn(dir, app, root);
const homeOf = (root, once) => once(`frontend home ${root}`, () => frontendHome(root));
const reactOf = (root, once) => once(`react folders ${root}`, () => reactFolders(root, () => true));
function styleFolder(app, root, once = onceEach()) {
  const home = homeOf(root, once);
  if (home && inFront(home, app, root)) return readsStyles(home, app, root) ? home : app;
  if (ownSettings(app)) return app;
  return reactOf(root, once).find((dir) => ownSettings(dir) && inFront(dir, app, root)) ?? app;
}

const placesIn = (dir) => [...POSTCSS, ...OTHER_POSTCSS, ...VITE_CONFIGS, 'package.json', ...WORKSPACE_FILES].map((name) => path.join(dir, name));
export const styleSettings = (app, root, home) => [...new Set([...[app, ...frontendFolders(root), ...(home ? [home] : [])].flatMap(appSettings), ...searchedFolders(app, app, root).flatMap(placesIn)])];

function stampsAround(file, app, root, once) {
  const used = once(`root ${path.dirname(file)}`, () => packageRoot(file, app, root, once));
  const inside = isOwn(file, root) && within(app, root);
  return once(`style places ${used} ${inside}`, () => {
    const home = inside ? homeOf(root, once) : null;
    const dirs = [...searchedFolders(used, app, root), ...(inside ? [app] : []), ...(home ? searchedFolders(home, app, root) : [])];
    const others = inside && !home && !ownSettings(app) ? reactOf(root, once).flatMap((dir) => [inFolder(dir), path.join(dir, 'package.json')]) : [];
    return [...new Set([...[...new Set(dirs)].flatMap(placesIn), ...others])].map((at) => [at, stampOf(at)]);
  });
}

const helpers = new Map();
let asked = 0;
function retire(cwd) {
  const had = helpers.get(cwd);
  helpers.delete(cwd);
  had?.finish();
}

function helper(cwd) {
  const had = helpers.get(cwd);
  if (had) return had;
  const child = fork(HELPER, [], { cwd, stdio: ['ignore', 'ignore', 'pipe', 'ipc'], windowsHide: true, execArgv: [] });
  const waiting = new Map();
  let heard = '';
  const made = {
    ask(job, args, limit = HELPER_JOB_MS) {
      clearTimeout(made.idle);
      const id = ++asked;
      return new Promise((resolve, reject) => {
        const late = setTimeout(() => {
          if (!waiting.delete(id)) return;
          reject(new Error(`the app's own style tools did not answer within ${Math.round(limit / 1000)} seconds`));
          made.stop();
        }, limit);
        late.unref();
        const done = (settle) => (value) => {
          clearTimeout(late);
          settle(value);
        };
        waiting.set(id, { resolve: done(resolve), reject: done(reject) });
        child.ref();
        child.channel?.ref();
        child.send({ id, job, ...args });
      });
    },
    stop() {
      clearTimeout(made.idle);
      if (helpers.get(cwd) === made) helpers.delete(cwd);
      child.kill();
    },
    finish() {
      made.retired = true;
      if (!waiting.size) made.stop();
    },
  };
  const rest = () => {
    if (waiting.size) return;
    if (made.retired) return made.stop();
    child.unref();
    child.channel?.unref();
    child.stderr.unref?.();
    made.idle = setTimeout(made.stop, HELPER_IDLE_MS);
    made.idle.unref();
  };
  child.stderr.on('data', (d) => (heard = (heard + d).slice(-2000)));
  child.on('message', ({ id, value, error }) => {
    const w = waiting.get(id);
    waiting.delete(id);
    if (error) w?.reject(new Error(error));
    else w?.resolve(value);
    rest();
  });
  child.on('error', (err) => ended(err.message));
  child.on('exit', () => ended(heard.split('\n').find((l) => /Error/.test(l)) || 'the style helper stopped'));
  function ended(why) {
    clearTimeout(made.idle);
    if (helpers.get(cwd) === made) helpers.delete(cwd);
    for (const w of waiting.values()) w.reject(new Error(why));
    waiting.clear();
  }
  helpers.set(cwd, made);
  return made;
}

const CONFIGS = [...POSTCSS, 'tailwind.config.js', 'tailwind.config.cjs', 'tailwind.config.mjs', 'tailwind.config.ts', 'package.json', ...BUNDLER, ...NEXT, ...APP_ENV];
const withoutComments = (text) => text.replace(/"(?:[^"\\]|\\.)*"|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (m) => (m[0] === '"' ? m : ''));
export function appSettings(dir) {
  const out = new Set(CONFIGS.map((n) => path.join(dir, n)));
  const visit = (file) => {
    if (out.has(file) || out.size > 200) return;
    out.add(file);
    let text = '';
    try {
      text = withoutComments(fs.readFileSync(file, 'utf8'));
    } catch {
      return;
    }
    const named = [...text.matchAll(/"(?:extends|path)"\s*:\s*("[^"]*"|\[[^\]]*\])/g)].flatMap((m) => [...m[1].matchAll(/"([^"]*)"/g)].map((n) => n[1]));
    for (const n of named) {
      const at = n.startsWith('.') ? path.resolve(path.dirname(file), n) : path.join(dir, 'node_modules', n);
      for (const f of /\.json$/.test(at) ? [at] : [`${at}.json`, path.join(at, 'tsconfig.json')]) visit(f);
    }
  };
  for (const n of ['tsconfig.json', 'jsconfig.json']) visit(path.join(dir, n));
  return [...out];
}

export function warmStyles(app, root) {
  const cwd = styleFolder(app, root);
  if (readsStyles(cwd, app, root)) helper(cwd).ask('warm', { app: cwd }).catch(() => {});
}

const GLOB = /import\.meta\.glob\s*(?:<[^>]*>)?\(\s*(\[[^\]]*\]|['"`][^'"`]+['"`])/g;
export function globFolders(code, file, root) {
  if (!code.includes('import.meta.glob')) return [];
  const out = [];
  for (const m of code.matchAll(GLOB)) {
    for (const [, pattern] of m[1].matchAll(/['"`]([^'"`]+)['"`]/g)) {
      if (!/^[./]/.test(pattern)) continue;
      const fixed = pattern.split('/').slice(0, -1);
      const star = fixed.findIndex((p) => /[*?{[]/.test(p));
      const from = pattern.startsWith('/') ? root : path.dirname(file);
      out.push(underFolder(path.resolve(from, (star < 0 ? fixed : fixed.slice(0, star)).join('/').replace(/^\/+/, '') || '.')));
    }
  }
  return out;
}

export function stopHelpers() {
  for (const h of [...helpers.values()]) h.stop();
}

function sassPrefix(file, text) {
  let program;
  try {
    program = parseSync(file, text).program;
  } catch {
    return null;
  }
  const named = (p) => p.key?.name ?? p.key?.value;
  const plain = (v) => (v?.type === 'Literal' && typeof v.value === 'string' ? v.value : v?.type === 'TemplateLiteral' && !v.expressions.length ? v.quasis[0].value.cooked : null);
  let found = null;
  const walk = (node, inSass) => {
    if (found !== null || !node || typeof node !== 'object') return;
    if (Array.isArray(node)) return node.forEach((n) => walk(n, inSass));
    if (node.type === 'ObjectExpression') {
      const loads = node.properties.some((p) => named(p) === 'loader' && text.slice(p.value.start, p.value.end).includes('sass-loader'));
      for (const p of node.properties) {
        const name = named(p);
        if (inSass && name === 'additionalData') found ??= plain(p.value);
        else walk(p.value ?? p.argument, inSass || name === 'scss' || name === 'sass' || (loads && name === 'options'));
      }
      return;
    }
    for (const [key, value] of Object.entries(node)) if (key !== 'type') walk(value, inSass);
  };
  walk(program.body, false);
  return found;
}

export const bundlerConfigs = (dir) => [...BUNDLER, ...NEXT].map((n) => path.join(dir, n));

const LOADS_SASS = /@(?:use|import|forward)\b/;
function sassReads(file, app, root) {
  const dir = packageRoot(file, app, root);
  const config = BUNDLER.map((n) => path.join(dir, n)).find((f) => fs.existsSync(f));
  const text = config ? fs.readFileSync(config, 'utf8') : '';
  const given = text.includes('additionalData') ? sassPrefix(config, text) : null;
  const own = fs.existsSync(file) ? readStamped(file).value : '';
  return { given, loads: LOADS_SASS.test(`${given ?? ''}\n${own}`) };
}

function bundlerSass(file, app, root) {
  const { given, loads } = sassReads(file, app, root);
  const rel = slash(path.relative(app, file));
  const aliases = {};
  for (const s of (loads && scanForImports(app).shortcuts) || []) if (!s.scope || rel.startsWith(`${s.scope}/`)) aliases[s.find] = path.join(app, s.to);
  return { ...(given ? { sassBefore: given } : {}), sassAliases: aliases };
}

const sassGiven = (file, app, root) => Object.entries(appSetup(root).sass ?? {}).find(([dir]) => slash(path.relative(app, file)).startsWith(dir))?.[1];
const sassNeedsScan = (file, app, root) => /\.s[ac]ss$/i.test(file) && !sassGiven(file, app, root) && sassReads(file, app, root).loads;

function sassSetup(file, app, root) {
  if (!/\.s[ac]ss$/i.test(file)) return {};
  const at = sassGiven(file, app, root);
  return at ? { sassBefore: at.before, sassAliases: Object.fromEntries(Object.entries(at.aliases ?? {}).map(([k, v]) => [k, path.join(app, v)])) } : bundlerSass(file, app, root);
}

const SETTINGS = /(?:config|preset|plugin|theme)[\w.-]*\.[cm]?[jt]s$/i;
const made = new Map();
const MOST_MADE = 600;
export function compiled(job, named, { app, root, limit, once = onceEach() }) {
  const file = realStyle(named, app, root);
  if (isOwn(file, root)) {
    if (job !== 'styles') throw new Error(`${slash(path.relative(root, file))} is styles written as code, which only the app's own files can be.`);
    checkOwnSheet(file, { app, root });
  }
  const dirAt = (dir) => once(`dir ${dir}`, () => dirStamp(dir));
  const cwd = packageRoot(file, app, root, once);
  const extra = job === 'styles' ? { ...sassSetup(file, app, root), postcssAt: once(`postcss ${cwd}`, () => postcssFor(cwd, app, root)) } : {};
  const key = JSON.stringify([job, file, root, cwd, extra]);
  const had = made.get(key);
  if (had && [...had.stamps].every(([f, at]) => stampOf(f) === at) && [...had.dirs].every(([d, at]) => dirAt(d) === at)) return had.job;
  const began = Date.now();
  if (had && [...had.stamps].some(([f, at]) => f !== file && SETTINGS.test(path.basename(f)) && stampOf(f) !== at)) retire(cwd);
  const entry = { stamps: new Map([[file, stampOf(file)]]), dirs: new Map() };
  const before = new Map(job === 'styles' && readsStyles(cwd, app, root) ? [...new Set([app, cwd, root])].map((d) => [d, dirAt(d)]) : []);
  entry.job = helper(cwd)
    .ask(job, { file, app: cwd, flipbook: root, ...extra }, limit)
    .then(
      (got) => {
        for (const f of got.deps) entry.stamps.set(f, stampRead(f, began));
        for (const d of got.dirs) entry.dirs.set(d, before.get(d) ?? dirStamp(d));
        return { ...got, stamps: entry.stamps };
      },
      (err) => {
        made.delete(key);
        throw new Error(`The app's styles in ${slash(path.relative(app, file))} did not compile: ${String(err.message).split('\n')[0]}`);
      },
    );
  if (made.size >= MOST_MADE) made.delete(made.keys().next().value);
  made.set(key, entry);
  return entry.job;
}

const needsHelper = (file, app, root, once) => {
  if (/\.s[ac]ss$/i.test(file)) return true;
  const cwd = once(`root ${path.dirname(file)}`, () => packageRoot(file, app, root, once));
  return once(`styles ${cwd}`, () => readsStyles(cwd, app, root));
};

export const isAppStyle = (file) => STYLE.test(file) && !MODULE_STYLE.test(file);

export async function appStyleText(file, { app, root, limit, once = onceEach() }) {
  const around = stampsAround(file, app, root, once);
  if (needsHelper(file, app, root, once)) {
    const real = realStyle(file, app, root);
    if (sassNeedsScan(real, app, root)) await scanReady(app);
    const got = await compiled('styles', file, { app, root, limit, once });
    return { ...got, stamps: new Map([...around, ...got.stamps]) };
  }
  const { value, stamp } = readStamped(file);
  const rule = isOwn(file, root) ? tailwindRuleIn(value) : null;
  if (rule) {
    const home = within(app, root) ? homeOf(root, once) : null;
    const other = [...(home && inFront(home, app, root) ? [home] : []), packageRoot(file, app, root, once)].map((dir) => postcssSearch(dir, app, root).other).find(Boolean);
    const why = other ? `the app's PostCSS settings (${other}) are in a form Flipbook does not read` : "there is no @tailwindcss/vite, and no postcss.config.js, .mjs or .cjs where the app's build tool looks for one";
    throw new Error(`${slash(path.relative(root, file))} uses ${rule}, which the app's own Tailwind has to make, and Flipbook found no setup for it: ${why}. Write plain CSS. When the React app is in a folder inside this one, name that folder as "package" in the workspace's app/config.json.`);
  }
  return { css: value, stamps: new Map([...around, [file, stamp]]) };
}
