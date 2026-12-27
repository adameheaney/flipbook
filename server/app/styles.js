import fs from 'node:fs';
import path from 'node:path';
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseSync } from 'oxc-parser';
import { onceEach, readStamped, stampOf, stampRead, underFolder } from '../fileStamp.js';
import { scanForImports } from '../scan/scan.js';
import { same, APP_ENV, appSetup } from './files.js';
import { checkOwnSheet } from './ownFiles.js';
import { jsonIn, realPath, slash, within } from '../paths.js';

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

const isOwn = (file, root) => Boolean(root) && (within(root, file) || within(realPath(root) ?? root, realPath(file) ?? file));
export const packageRoot = (file, app, root) => {
  if (isOwn(file, root) && !within(app, root)) return app;
  for (let dir = path.dirname(isOwn(file, root) ? root : file); ; dir = path.dirname(dir)) {
    if (fs.existsSync(path.join(dir, 'package.json'))) return dir;
    if (same(dir, app) || path.dirname(dir) === dir) return app;
  }
};

const hasTailwindVite = (dir) => {
  const { dependencies, devDependencies } = jsonIn(path.join(dir, 'package.json'));
  return '@tailwindcss/vite' in { ...dependencies, ...devDependencies };
};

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
  child.on('exit', () => {
    if (helpers.get(cwd) === made) helpers.delete(cwd);
    for (const w of waiting.values()) w.reject(new Error(heard.split('\n').find((l) => /Error/.test(l)) || 'the style helper stopped'));
    waiting.clear();
  });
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

export function warmStyles(cwd) {
  if (readsStyles(cwd)) helper(cwd).ask('warm', { app: cwd }).catch(() => {});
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
function bundlerSass(file, app, root) {
  const dir = packageRoot(file, app, root);
  const config = BUNDLER.map((n) => path.join(dir, n)).find((f) => fs.existsSync(f));
  const text = config ? fs.readFileSync(config, 'utf8') : '';
  const given = text.includes('additionalData') ? sassPrefix(config, text) : null;
  const rel = slash(path.relative(app, file));
  const aliases = {};
  const own = fs.existsSync(file) ? readStamped(file).value : '';
  const loads = LOADS_SASS.test(`${given ?? ''}\n${own}`);
  for (const s of (loads && scanForImports(app).shortcuts) || []) if (!s.scope || rel.startsWith(`${s.scope}/`)) aliases[s.find] = path.join(app, s.to);
  return { ...(given ? { sassBefore: given } : {}), sassAliases: aliases };
}

function sassSetup(file, app, root) {
  if (!/\.s[ac]ss$/i.test(file)) return {};
  const rel = slash(path.relative(app, file));
  const at = Object.entries(appSetup(root).sass ?? {}).find(([dir]) => rel.startsWith(dir))?.[1];
  return at ? { sassBefore: at.before, sassAliases: Object.fromEntries(Object.entries(at.aliases ?? {}).map(([k, v]) => [k, path.join(app, v)])) } : bundlerSass(file, app, root);
}

const SETTINGS = /(?:config|preset|plugin|theme)[\w.-]*\.[cm]?[jt]s$/i;
const made = new Map();
const MOST_MADE = 600;
export function compiled(job, file, { app, root, limit, once = onceEach() }) {
  if (isOwn(file, root)) {
    if (job !== 'styles') throw new Error(`${slash(path.relative(root, file))} is styles written as code, which only the app's own files can be.`);
    checkOwnSheet(file, { app, root });
  }
  const dirAt = (dir) => once(`dir ${dir}`, () => dirStamp(dir));
  const extra = job === 'styles' ? sassSetup(file, app, root) : {};
  const key = JSON.stringify([job, file, root, extra]);
  const had = made.get(key);
  if (had && [...had.stamps].every(([f, at]) => stampOf(f) === at) && [...had.dirs].every(([d, at]) => dirAt(d) === at)) return had.job;
  const began = Date.now();
  const cwd = packageRoot(file, app, root);
  if (had && [...had.stamps].some(([f, at]) => f !== file && SETTINGS.test(path.basename(f)) && stampOf(f) !== at)) retire(cwd);
  const entry = { stamps: new Map([[file, stampOf(file)]]), dirs: new Map() };
  const before = new Map(job === 'styles' && readsStyles(cwd) ? [...new Set([app, cwd, root])].map((d) => [d, dirAt(d)]) : []);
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

const readsStyles = (dir) => POSTCSS.some((n) => fs.existsSync(path.join(dir, n))) || hasTailwindVite(dir);
const needsHelper = (file, app, root, once) => {
  if (/\.s[ac]ss$/i.test(file)) return true;
  const cwd = once(`root ${path.dirname(file)}`, () => packageRoot(file, app, root));
  return once(`styles ${cwd}`, () => readsStyles(cwd));
};

export const isAppStyle = (file) => STYLE.test(file) && !MODULE_STYLE.test(file);

export async function appStyleText(file, { app, root, limit, once = onceEach() }) {
  if (needsHelper(file, app, root, once)) return compiled('styles', file, { app, root, limit, once });
  const { value, stamp } = readStamped(file);
  return { css: value, stamps: new Map([[file, stamp]]) };
}
