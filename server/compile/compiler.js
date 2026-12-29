import fs from 'node:fs';
import path from 'node:path';
import { apart, assembled, inputsByModule, namedIn, noting, reachedFrom } from './buildTogether.js';
import { rolldown } from 'rolldown';
import { viteImportGlobPlugin } from 'rolldown/experimental';
import { CHANGED, NONE, inFolder, onceEach, readStamped, stampOf } from '../fileStamp.js';
import * as S from '../store.js';
import { moduleBase } from '../workspace.js';
import { resolveFile } from '../resolveFile.js';
import { ICON_PREFIX, lucideLoader, rewriteLucide } from './lucide.js';
import { clearScanCache, scanForImports, scanReady, scanRepo } from '../scan/scan.js';
import { resolverFor } from '../scan/resolve.js';
import { missingParts, problemOf as loadProblemOf } from './loadProblem.js';
import { onAppFiles, onWorkspaceFile } from '../watch.js';
import { PROJECT, nodeModulesDirs, packageNameOf, runtimePackages } from '../packagePaths.js';
import { INSTALL_STAMPS, FLIPBOOK_SHIPS, frontendFolders, frontendHome, installedPackage, isBare, isBuiltinName, linkedPackageRoot, packageNameOfSpec, packageRootOf, workspaceModuleDirs } from './packages.js';
import { APP_PREFIX, appDefine, appFile, appPreview, appSetup, appTarget, isSecret, standInEntries } from '../app/files.js';
import { appEntry, appId, appImporter, assetUrls, legacyReact, loadApp, serverActions, svgPart } from '../app/load.js';
import { svgIsComponent } from '../app/svg.js';
import { checkOwnGlobs } from '../app/ownFiles.js';
import { appStyleText, globFolders, isAppStyle, styleSettings, warmStyles, stopHelpers } from '../app/styles.js';
import { ORIGINAL, SHARED_WITH_REDESIGN, swapId, redesignOf, redesigns } from '../app/redesigns.js';
import { escapeRe } from '../text.js';
import { NEXT_ID, nextCode, nextPart, readyMade } from '../app/next.js';
import { dataUrlOf, ASSET, designCss, cssText } from './css.js';
import { forgetReals, key, inside, packageReals, realOf, realWith, within, hashOf, inPackage, readText } from './paths.js';
import { lru } from './lru.js';
import { namesImported, sccs } from './graph.js';
import { slash } from '../paths.js';

export const SHARED = ['react', 'react/jsx-runtime', 'react-dom', 'react-dom/client', 'motion/react', '@flipbook/lucide-core', '@flow'];
export const COMPILED_PREFIX = '/__c/';
const FLOW = '@flow';
const STYLE_UNIT_ID = 'flipbook-style:';
const OWN_ID = '\0flipbook-';
const ASSET_ID = '\0flipbook-asset:';
const MISSING_ID = 'flipbook-missing:';
const SHARED_ID = '\0flipbook-shared:';
const ABOVE = '@above/';
const MOST_BUILDS = 4;
const MOST_TOGETHER = 32;
const INSTALL_SETTLE_MS = 300;
const PAGE_LOCATION = 'flipbookPageLocation';
const MOVES_PAGE = new RegExp(`\\b${PAGE_LOCATION}\\s*=(?!=)`, 'g');
const PAGE_DEFINE = Object.fromEntries([
  ...['window', 'self', 'globalThis'].flatMap((w) => [[`${w}.location`, PAGE_LOCATION], ...['localStorage', 'sessionStorage'].map((n) => [`${w}.${n}`, n])]),
  ['document.location', PAGE_LOCATION],
  ...['innerWidth', 'innerHeight', 'outerWidth', 'outerHeight', 'devicePixelRatio', 'scrollX', 'scrollY', 'pageXOffset', 'pageYOffset'].map((n) => [n, `window.${n}`]),
]);
const OWN_QUERIES = new Set(['flipbook-answers', ORIGINAL, SHARED_WITH_REDESIGN]);
const REACT_PARTS = /^react(?:-dom)?\//;

const UNIT_ID = 'flipbook-unit:';
const UNIT_LITERAL = /(["'])flipbook-unit:([^"']+)\1/g;
const STYLE_LITERAL = /(["'])flipbook-style:([^"']+)\1/g;
const STYLE_IMPORT = /^[ \t]*import\s+["']flipbook-style:[^"']+["'];?\r?\n?/gm;

const STAND_IN_HELP = 'the agent can write a stand-in for it: flipbook_guide topic "app" says how.';
const CODE = /\.[cm]?[jt]sx?$/i;
const DATA = /\.(?:json|txt)$/;
const secretMessage = (rel) => `${rel} usually holds secrets, so a design cannot import it.`;
const isDemo = (file) => /\.demo\.[jt]sx$/i.test(file);
const MOST_UNITS = 1000;
const MOST_ENTRIES = 500;
const MOST_OUTPUTS = 3000;
const MOST_OUTPUT_BYTES = 64 * 1024 * 1024;
const MOST_UNIT_BYTES = 64 * 1024 * 1024;
const MOST_SHEETS = 300;
const MOST_SHEET_BYTES = 32 * 1024 * 1024;
const MOST_TIMES = 200;
const SETTLE_MS = 40;
const STAMPS_MS = 1_000;
const styleHashes = lru(MOST_SHEETS, (h) => h.size, MOST_SHEET_BYTES);
const styleUrl = (rel, text) => {
  const hash = styleHashes.get(text)?.hash ?? hashOf(text);
  if (!styleHashes.has(text)) styleHashes.set(text, { hash, size: text.length });
  return `${COMPILED_PREFIX}${hashOf(`${rel}\n${hash}`)}/${encodeURI(rel)}`;
};

const decoded = (text) => {
  try {
    return decodeURI(text);
  } catch {
    return null;
  }
};

const isRelative = (spec) => /^\.{1,2}\//.test(spec);

const lineColumn = (text, at) => {
  const before = text.slice(0, at);
  return { line: before.split('\n').length, column: at - before.lastIndexOf('\n') - 1 };
};
const importAt = (text, spec) => {
  for (const q of ['"', "'", '`']) {
    const at = text.indexOf(`${q}${spec}${q}`);
    if (at >= 0) return lineColumn(text, at);
  }
  return null;
};

let active = null;

export const activeCompiler = () => active;

export function setActiveCompiler(compiler) {
  active = compiler;
  return () => {
    if (active === compiler) active = null;
  };
}

export function entryPathOf(entry, { root, base, p = path }) {
  const raw = String(entry || '').replace(/[?#].*$/, '');
  const win = p === path.win32 || (p === path && process.platform === 'win32');
  const norm = (x) => {
    const r = p.resolve(x);
    return win ? r.replace(/\\/g, '/').toLowerCase() : r;
  };
  const under = (dir, f) => {
    const d = norm(dir);
    return norm(f).startsWith(d.endsWith('/') ? d : `${d}/`);
  };
  const join = (rel) => p.join(root, ...rel.split('/').filter(Boolean));
  let file = null;
  if (raw && p.isAbsolute(raw) && under(root, raw)) file = p.resolve(raw);
  else if (raw.startsWith('/')) {
    const clean = decoded(raw);
    const at = decoded(base);
    if (clean === null || at === null) throw new S.HttpError(400, 'Give the address of a design module.');
    if (clean.startsWith(`${at}/`)) file = join(clean.slice(at.length + 1));
  } else if (raw && p.isAbsolute(raw)) file = p.resolve(raw);
  else if (raw) file = join(raw);
  if (!file || !under(root, file)) throw new S.HttpError(400, 'Only modules in the workspace can be compiled.');
  return file;
}

function recentDemo(root) {
  const found = [];
  for (const kind of ['pages', 'components']) {
    let names = [];
    try {
      names = fs.readdirSync(path.join(root, kind));
    } catch {
      continue;
    }
    for (const name of names) {
      const file = path.join(root, kind, name, `${name}.demo.tsx`);
      const at = fs.statSync(file, { throwIfNoEntry: false })?.mtimeMs;
      if (at) found.push({ file, at, page: kind === 'pages' });
    }
  }
  return found.sort((a, b) => Number(b.page) - Number(a.page) || b.at - a.at)[0]?.file ?? null;
}

const linkedDue = () => S.checksDue().filter((d) => d.linked).map((d) => `${S.KIND_DIR[d.kind]}/${d.name}/${d.name}.demo.tsx`);

export function createCompiler({ root = () => S.getRoot(), projectRoot = PROJECT, app = () => S.repoRoot?.() ?? null, base, onInvalidate = () => {}, follow = false, cache = null, unitBytes = MOST_UNIT_BYTES } = {}) {
  const rootOf = typeof root === 'function' ? root : () => root;
  const appOf = typeof app === 'function' ? app : () => app;
  const inApp = (file) => {
    const dir = appOf();
    return Boolean(dir) && inside(dir, file) && !inside(rootOf(), file) && !inPackage(path.relative(dir, file));
  };
  const baseOf = () => (typeof base === 'function' ? base() : (base ?? moduleBase(rootOf())));
  const lucide = lucideLoader(projectRoot);
  const packages = nodeModulesDirs(projectRoot);
  let runtime = null;
  const flipbookPackages = () => (runtime ??= runtimePackages(projectRoot));
  const units = lru(MOST_UNITS, (u) => u.code.length, unitBytes);
  const made = lru(MOST_UNITS);
  const sheetTexts = lru(MOST_SHEETS, (text) => text.length, MOST_SHEET_BYTES);
  const keepUnit = (k, unit) => {
    for (const c of unit.css) {
      const had = sheetTexts.get(c.id);
      if (had === c.text) c.text = had;
      else sheetTexts.set(c.id, c.text);
    }
    units.set(k, unit);
    if (unit.framed) made.set(k, { inputs: unit.inputs, deps: unit.deps, swaps: unit.swaps });
  };
  const dropUnits = () => {
    for (const kept of [units, made, sheetTexts]) kept.clear();
  };
  const inflight = new Map();
  const outputs = lru(MOST_OUTPUTS, (o) => o.body.length, MOST_OUTPUT_BYTES);
  const entries = lru(MOST_ENTRIES);
  const times = [];
  const stats = { builds: 0, hits: 0, links: 0 };

  const relOf = (file) => slash(path.relative(rootOf(), file));
  const fileOf = (rel) => path.join(rootOf(), ...slash(String(rel)).split('/').filter(Boolean));
  const linkedRoots = new Set();
  const realDirs = new Map();
  const realDir = (dir) => {
    if (!realDirs.has(dir)) realDirs.set(dir, fs.existsSync(dir) ? realOf(dir) : null);
    return realDirs.get(dir);
  };
  const realWithin = (dir, file) => {
    if (inside(dir, file)) return within(dir, file);
    const real = realDir(dir);
    return real !== null && inside(real, realOf(file));
  };
  const verdicts = new Map();
  const allowed = (file) => {
    const at = (inPackage(file) && packageRootOf(file)) || file;
    if (at === file) return inApp(realOf(file)) || allowedNow(file);
    if (!verdicts.has(at)) verdicts.set(at, inApp(realOf(at)) || allowedNow(at));
    return verdicts.get(at);
  };
  const allowedNow = (file) => within(rootOf(), file) || workspaceModuleDirs(rootOf()).some((dir) => realWithin(dir, file)) || [...linkedRoots].some((dir) => realWithin(dir, file)) || (flipbookPackages().has(packageNameOf(realOf(file))) && packages.some((dir) => realWithin(dir, file)));
  const allowedInCss = (file) => allowed(file) && !(inApp(realOf(file)) && isSecret(realOf(file), appOf()));
  const spelled = (id) => {
    const at = id.startsWith(ASSET_ID) ? id.slice(ASSET_ID.length) : appImporter(id) ?? id;
    return [...new Set([at, at.replace(/\?.*$/, ''), at.replace(/[?#].*$/, '')])].filter((f) => path.isAbsolute(f));
  };
  const secretIn = (id, folders) => {
    for (const at of spelled(id)) {
      const real = realWith(at, folders) ?? at;
      const home = [appOf(), rootOf(), ...linkedRoots, packageRootOf(real)].find((dir) => dir && inside(realOf(dir), real));
      if (isSecret(real, home ? realOf(home) : path.dirname(real))) return slash(home ? path.relative(realOf(home), real) : path.basename(real));
    }
    return null;
  };
  const ownFile = (file) => inside(rootOf(), file) && !inPackage(path.relative(rootOf(), file));
  const sharedHere = (source, from) => SHARED.includes(source) && (source !== FLOW || !from || ownFile(from));
  const installPaths = () => INSTALL_STAMPS.map((rel) => path.join(rootOf(), ...rel.split('/')));
  const stampInstalls = (inputs, name) => {
    for (const f of installPaths()) inputs.set(f, stampOf(f));
    if (name) for (const dir of workspaceModuleDirs(rootOf())) {
      const f = path.join(dir, ...name.split('/'), 'package.json');
      inputs.set(f, stampOf(f));
    }
  };
  const stampWouldBe = (inputs, name) => {
    for (const dir of workspaceModuleDirs(rootOf())) {
      const f = path.join(dir, ...name.split('/'), 'package.json');
      if (!inputs.has(f)) inputs.set(f, stampOf(f));
    }
  };
  const linkedFrom = (importer, name) => {
    for (let dir = path.dirname(importer); ; ) {
      const at = path.join(dir, 'node_modules', ...name.split('/'));
      if (fs.existsSync(path.join(at, 'package.json'))) {
        const real = realOf(at);
        return key(real) !== key(path.resolve(at)) && !inPackage(real) ? real : null;
      }
      const up = path.dirname(dir);
      if (up === dir) return null;
      dir = up;
    }
  };
  const stampPackage = (inputs, file) => {
    const at = packageRootOf(file);
    if (at) {
      const f = path.join(at, 'package.json');
      if (!inputs.has(f)) inputs.set(f, stampOf(f));
    } else if ([...linkedRoots].some((dir) => realWithin(dir, file))) inputs.set(file, stampOf(file));
  };
  const refs = new Map();
  const styleRef = (target) => {
    if (inside(rootOf(), target)) return relOf(target);
    const parts = slash(path.resolve(target)).split('/');
    const at = parts.lastIndexOf('node_modules');
    const ref = ABOVE + hashOf(key(target)).slice(0, 8) + '/' + (at >= 0 ? parts.slice(at + 1) : parts.slice(-3)).join('/');
    refs.set(ref, target);
    return ref;
  };
  const refFile = (ref) => refs.get(ref) ?? fileOf(ref);
  let building = 0;
  let aheadBuilding = false;
  let asked = [];
  let aheadAsked = 0;
  const early = new Set();
  function build(file, ahead = false) {
    return new Promise((resolve, reject) => {
      asked.push({ file, ahead, resolve, reject });
      startBuilds();
    });
  }
  function startBuilds() {
    while (building < MOST_BUILDS) {
      const wanted = asked.filter((a) => !a.ahead);
      const from = wanted.length ? wanted : aheadBuilding ? [] : asked;
      if (!from.length) return;
      const shares = appOf() && appPreview(rootOf());
      const jobs = shares && isDemo(from[0].file) ? [...wanted, ...asked.filter((a) => a.ahead)].filter((a) => isDemo(a.file)).slice(0, MOST_TOGETHER) : [from[0]];
      asked = asked.filter((a) => !jobs.includes(a));
      const ahead = jobs[0].ahead;
      building += 1;
      aheadBuilding ||= ahead;
      void buildJobs(jobs).finally(() => {
        building -= 1;
        if (ahead) aheadBuilding = false;
        startBuilds();
      });
    }
  }
  async function buildJobs(jobs) {
    try {
      const units = await buildNow(jobs.map((j) => j.file));
      jobs.forEach((j, i) => j.resolve(units[i]));
    } catch (err) {
      if (jobs.length === 1) return jobs[0].reject(err);
      await Promise.all(apart(jobs, namedIn(err)).map(buildJobs));
    }
  }
  function hurry(file) {
    const job = asked.find((a) => a.ahead && a.file === file);
    if (!job) return;
    job.ahead = false;
    startBuilds();
  }
  const isUnitFile = (file) => inside(path.join(rootOf(), 'components'), file) || key(file) === key(path.join(rootOf(), 'tokens.ts'));

  const entryFile = (entry) => entryPathOf(entry, { root: rootOf(), base: baseOf() });

  function targetOf({ source, importer }) {
    if (source === '@tokens') return path.join(rootOf(), 'tokens.ts');
    if (source.startsWith('@ds/')) return path.join(rootOf(), 'components', ...source.slice(4).split('/').filter(Boolean));
    if (isRelative(source) && importer) return path.resolve(path.dirname(importer), source.replace(/[?#].*$/, ''));
    return null;
  }

  let swapsNow = '';
  const readSwaps = () => (swapsNow = appOf() ? redesigns(rootOf()).key : '');
  const stampsFor = (forget) => {
    let seen = null;
    const stamp = (file) => {
      if (!seen) {
        seen = new Map();
        forget(() => {
          seen = null;
        });
      }
      if (!seen.has(file)) seen.set(file, stampOf(file));
      return seen.get(file);
    };
    stamp.forget = () => {
      seen = null;
    };
    return stamp;
  };
  const stampNow = stampsFor(setImmediate);
  const stampSoon = follow ? stampsFor((clear) => setTimeout(clear, STAMPS_MS).unref()) : stampOf;
  const fresh = (unit, stampFor = stampNow) => Boolean(unit) && (unit.swaps ?? swapsNow) === swapsNow && [...unit.inputs].every(([file, at]) => stampFor(file) === at) && unit.deps.every((d) => stampFor(d) !== NONE);

  const sheets = lru(MOST_SHEETS, (sheet) => sheet.css.length, MOST_SHEET_BYTES);
  function inlined(file, text, inputs) {
    const k = `${baseOf()}\n${file}\n${text === null ? '' : hashOf(text)}`;
    let sheet = sheets.get(k);
    if (!sheet || ![...sheet.inputs].every(([f, at]) => stampOf(f) === at)) {
      const read = new Map();
      sheet = { css: cssText(designCss(file, { root: rootOf(), base: baseOf(), inputs: read, allow: allowedInCss, packages: workspaceModuleDirs(rootOf()), text })), inputs: read };
      sheets.set(k, sheet);
    }
    for (const [f, at] of sheet.inputs) inputs.set(f, at);
    return sheet.css;
  }

  async function buildNow(files) {
    const [root, dir] = [rootOf(), appOf()];
    const units = await buildEither(files);
    if (rootOf() !== root || appOf() !== dir) throw new Error('The open folder changed while this was being built.');
    return units;
  }

  async function buildEither(files) {
    try {
      return await buildWith(files, Boolean(appOf()));
    } catch (err) {
      if (files.length > 1 || !appOf() || !/TSCONFIG/i.test(`${err?.code} ${err?.message}`)) throw err;
      return buildWith(files, false);
    }
  }

  async function buildWith(files, tsconfig) {
    const [file] = files;
    const together = files.length > 1;
    const reals = new Map();
    const secrets = new Map();
    const folders = new Map();
    const secretAt = (id) => {
      if (!secrets.has(id)) secrets.set(id, secretIn(id, folders));
      return secrets.get(id);
    };
    const realAt = (f) => {
      if (!reals.has(f)) reals.set(f, realOf(f));
      return reals.get(f);
    };
    const started = performance.now();
    const noted = together ? inputsByModule() : null;
    const inputs = noted?.inputs ?? new Map();
    const during = noted?.during ?? ((_, fn) => fn());
    const deps = new Set();
    const unresolved = [];
    const lacks = (what) => unresolved.push({ ...what, ...(noted ? { module: noted.module() } : {}) });
    const styles = new Map();
    const appDir = appOf();
    const setup = appDir ? appSetup(rootOf()) : {};
    const home = appDir ? frontendHome(rootOf()) : null;
    const globRoot = appDir ? (frontendFolders(rootOf())[0] ?? appDir) : null;
    const wrapped = Boolean(appDir && appPreview(rootOf()));
    const changes = appDir ? redesigns(rootOf()) : { byFile: new Map(), key: '' };
    const standIns = appDir ? standInEntries(appDir, rootOf(), setup) : new Map();
    const standInRel = (at) => slash(path.relative(appDir, at)).toLowerCase();
    for (const [rel, { file: at, target }] of standIns) {
      inputs.set(target, stampOf(target));
      if (!at || !changes.byFile.has(rel)) continue;
      const twin = [...standIns].find(([other, s]) => other !== rel && s.file && key(s.file) === key(at));
      if (twin) throw new Error(`${rel} and ${twin[0]} share one stand-in, so a redesign of one would change both. Give each a stand-in file of its own.`);
      changes.byFile.set(standInRel(at), changes.byFile.get(rel));
    }
    if (appDir) for (const f of [appFile(rootOf(), 'config.json'), appFile(rootOf(), 'preview.tsx'), ...styleSettings(appDir, rootOf(), home)]) inputs.set(f, stampOf(f));
    const once = onceEach();
    if (appDir) once(`frontend home ${rootOf()}`, () => home);
    const inline = (file, text) => inlined(file, text, inputs);
    const addStyle = (file, text) => {
      const ref = styleRef(file);
      styles.set(ref, text);
      return STYLE_UNIT_ID + encodeURIComponent(ref);
    };
    const settleApp = async (asked, query, from) => {
      if (query === SHARED_WITH_REDESIGN) return swapId(asked);
      if (query === ORIGINAL) return asked;
      const standIn = standIns.get(standInRel(asked));
      if (standIn?.problem) {
        lacks({ source: `${APP_PREFIX}${slash(path.relative(appDir, asked))}`, importer: from, message: standIn.problem });
        return { id: MISSING_ID + asked, external: true };
      }
      const itself = Boolean(standIn && from && key(from) === key(standIn.file));
      const file = standIn && !itself ? standIn.file : asked;
      const swap = itself ? null : redesignOf(file, from, { app: appDir, root: rootOf(), changes });
      if (swap) return swap;
      if (query === 'url') return ASSET_ID + file;
      const special = appId(file, query ?? (from && inApp(from) && svgIsComponent(file, { app: appDir, home, inputs, once }) ? 'react' : query));
      if (special) return special;
      if (isAppStyle(file)) {
        const { css, stamps } = await appStyleText(file, { app: appDir, root: rootOf(), once });
        const text = inline(file, css);
        for (const [f, at] of stamps) inputs.set(f, at);
        return { id: addStyle(file, text), external: true, moduleSideEffects: true };
      }
      if (ASSET.test(file)) return ASSET_ID + file;
      if (!CODE.test(file) && !/\.json$/i.test(file)) throw new Error(`${slash(path.relative(appDir, file))} is not a React file, so a design cannot draw it, but ${STAND_IN_HELP}`);
      return file;
    };
    const styleUnit = (target) => {
      const ref = styleRef(target);
      const css = inlined(target, null, inputs);
      if (!styles.has(ref)) styles.set(ref, css);
      return { id: STYLE_UNIT_ID + encodeURIComponent(ref), external: true, moduleSideEffects: true };
    };
    const byShortcut = async (source, importer) => {
      if (!appDir || !importer || !inApp(importer) || source.startsWith('\0') || path.isAbsolute(source)) return null;
      const [spec, query] = source.split('?');
      const findIn = (scan) => {
        const hit = resolverFor(scan)(slash(path.relative(appDir, importer)), spec);
        return hit?.kind === 'file' ? path.join(appDir, hit.file) : null;
      };
      await scanReady(appDir);
      const kept = scanForImports(appDir);
      let file = findIn(kept);
      if (!file) {
        const now = scanRepo(appDir);
        if (now !== kept) file = findIn(now);
      }
      if (!file || !fs.existsSync(file)) {
        if (file) clearScanCache();
        file = file ? findIn(scanRepo(appDir)) : null;
      }
      return file && !secretAt(file) && inApp(realAt(file)) ? settleApp(file, query, importer) : null;
    };
    const missing = async (source, importer, kind) => {
      const shortcut = await byShortcut(source, importer);
      if (shortcut) return shortcut;
      if (isBare(source)) stampWouldBe(inputs, packageNameOfSpec(source));
      if (kind === 'require-call' && importer && !ownFile(importer)) return { id: source, external: true };
      lacks({ source, importer });
      if (isBare(source) && !installedPackage(source, rootOf())) stampInstalls(inputs, packageNameOfSpec(source));
      return { id: MISSING_ID + source, external: true };
    };
    const settle = (found, source, importer, kind) => {
      if (!found || found.external || !path.isAbsolute(found.id) || !allowed(found.id)) return missing(source, importer, kind);
      if (secretAt(found.id)) {
        lacks({ source, importer, message: secretMessage(secretAt(found.id)) });
        return { id: MISSING_ID + source, external: true };
      }
      if (appDir && !inPackage(realAt(found.id)) && inApp(realAt(found.id))) return settleApp(realAt(found.id), null, importer);
      stampPackage(inputs, found.id);
      if (/\.css$/i.test(found.id)) return styleUnit(found.id);
      if (ASSET.test(found.id)) return ASSET_ID + found.id;
      return found;
    };
    const fromPackage = async (ctx, source, importer, kind) => {
      const found = await ctx.resolve(source, importer, { skipSelf: true });
      if (found && !found.external && !path.isAbsolute(found.id)) return found;
      if (found && !found.external && allowed(found.id)) return settle(found, source, importer, kind);
      if (found && !found.external && isBare(source)) {
        const linked = linkedFrom(importer, packageNameOfSpec(source));
        if (linked && inside(linked, realOf(found.id))) {
          linkedRoots.add(linked);
          verdicts.clear();
          return settle(found, source, importer, kind);
        }
      }
      if (isBare(source) && FLIPBOOK_SHIPS.includes(packageNameOfSpec(source))) {
        stampWouldBe(inputs, packageNameOfSpec(source));
        return settle(await ctx.resolve(source, path.join(projectRoot, 'index.html'), { skipSelf: true }), source, importer, kind);
      }
      return missing(source, importer, kind);
    };
    const fromDesign = async (ctx, source, importer) => {
      const at = isBare(source) ? installedPackage(source, rootOf()) : null;
      if (!at) return missing(source, importer);
      stampWouldBe(inputs, at.name);
      if (at.from === 'workspace') {
        const linked = linkedPackageRoot(source, rootOf());
        if (linked) {
          linkedRoots.add(linked);
          verdicts.clear();
        }
      }
      return settle(await ctx.resolve(source, path.join(at.from === 'flipbook' ? projectRoot : at.dir.slice(0, at.dir.lastIndexOf('node_modules')) || rootOf(), 'index.html'), { skipSelf: true }), source, importer);
    };
    const design = {
      name: 'flipbook-design',
      resolveId: {
        order: 'pre',
        async handler(source, importer, extra) {
          if (source.startsWith(OWN_ID) && importer) return missing(source, importer);
          if (importer && isRelative(source) && inPackage(importer) && !importer.startsWith('\0') && !/\.css$/i.test(source) && !ASSET.test(source)) return null;
          const from = appImporter(importer) ?? (importer && !importer.startsWith('\0') ? importer : null);
          if (source.startsWith(STYLE_UNIT_ID)) return { id: source, external: true, moduleSideEffects: true };
          if (appDir && REACT_PARTS.test(source) && !SHARED.includes(source)) {
            const own = await this.resolve(source, path.join(projectRoot, 'index.html'), { skipSelf: true });
            if (own && !own.external) return own;
          }
          if (appDir && !source.startsWith('\0')) {
            const appFrom = Boolean(from) && inApp(from);
            const old = Boolean(from) && (appFrom || ownFile(from)) && legacyReact(source, appDir, once);
            if (old) return old;
            if (!sharedHere(source, from)) {
              const [spec, asked] = source.split('?');
              const query = OWN_QUERIES.has(asked) && !importer?.startsWith('\0') ? undefined : asked;
              const beside = from && (path.isAbsolute(spec) || (appFrom && isRelative(spec))) ? path.resolve(path.dirname(from), spec) : null;
                  const near = beside && once(`file ${beside}`, () => resolveFile(beside));
              const at = near ?? appTarget(nextPart(spec) ?? spec, { app: appDir, root: rootOf(), setup, fromApp: appFrom });
              if (at && (secretAt(at) || !(inApp(at) ? inApp(realAt(at)) : within(rootOf(), at)))) return missing(source, from);
              if (at && (inApp(at) || OWN_QUERIES.has(query) || /\.module\.css$/i.test(at))) return settleApp(at, query, from);
              if (at && ownFile(at)) return ASSET.test(at) ? ASSET_ID + at : at;
              if (source.startsWith(APP_PREFIX)) return missing(source, from);
              if (query && appFrom) {
                const found = await this.resolve(spec, from, { skipSelf: true });
                if (found && !found.external && path.isAbsolute(found.id) && allowed(found.id) && !secretAt(found.id)) return settleApp(realOf(found.id), query, from);
              }
            }
          }
          if (sharedHere(source, from)) return from && !ownFile(from) ? SHARED_ID + source : { id: source, external: true };
          if (source.startsWith('\0')) return source;
          if (source.startsWith(ICON_PREFIX)) return `\0${source}`;
          if (appDir && from && nextPart(source)) {
            const own = await byShortcut(source, from);
            if (own) return own;
            const next = await readyMade(source, from, { designs: ownFile(from) ? rootOf() : null, resolve: () => this.resolve(source, from, { skipSelf: true }) });
            if (next) {
              stampPackage(inputs, path.join(next.dir, 'package.json'));
              return next.id;
            }
          }
          if (from && !ownFile(from)) return fromPackage(this, source, from, extra?.kind);
          let target = null;
          if (source === '@tokens') target = resolveFile(path.join(rootOf(), 'tokens.ts'));
          else if (source.startsWith('@ds/')) target = resolveFile(path.join(rootOf(), 'components', ...source.slice(4).split('/')));
          else if (isRelative(source) && from) target = resolveFile(path.resolve(path.dirname(from), source.replace(/[?#].*$/, '')));
          else if (from && (path.isAbsolute(source) || /^[a-z]:/i.test(source) || source.startsWith('file:'))) target = null;
          else if (from && !path.isAbsolute(source)) return fromDesign(this, source, from);
          else return null;
          if (target && !within(rootOf(), target)) target = null;
          if (!target) return missing(source, from);
          if (appDir && /\.module\.css$/i.test(target)) return appId(target);
          if (/\.css$/i.test(target)) return styleUnit(target);
          if (ASSET.test(target)) return ASSET_ID + target;
          if (!wrapped && key(target) !== key(file) && isUnitFile(target)) {
            deps.add(target);
            return { id: UNIT_ID + encodeURIComponent(relOf(target)), external: true };
          }
          return target;
        },
      },
      async load(id) {
        const secret = secretAt(id);
        if (secret) throw new Error(secretMessage(secret));
        if (id.startsWith(NEXT_ID)) return { code: nextCode(id, { inputs, addStyle, inline }), moduleType: 'js' };
        const behind = appImporter(id) ?? id;
        if (appDir && path.isAbsolute(behind) && inside(realOf(rootOf()), realAt(behind))) {
          if (id === behind && ownFile(id) && !CODE.test(id) && !DATA.test(id)) throw new Error(`${relOf(id)} is not a kind of file a design can import. Use .tsx, .ts, .jsx, .js, .css, .json, .txt, a picture, a font or a video.`);
          if (CODE.test(behind) || (id === behind && !DATA.test(id))) checkOwnGlobs(readText(behind), behind, rootOf());
        }
        if (appDir) {
          const got = await loadApp(id, { app: appDir, root: rootOf(), home, inputs, addStyle, inline, changes, once });
          if (got) return got;
          if (path.isAbsolute(id) && inApp(id)) {
            const { value: code, stamp } = readStamped(id);
            inputs.set(id, stamp);
            if (CODE.test(id)) {
              const beside = inFolder(path.dirname(id));
              if (!inputs.has(beside)) inputs.set(beside, stampOf(beside));
              for (const at of globFolders(code, id, globRoot)) inputs.set(at, stampOf(at));
              const actions = serverActions(id, code);
              return actions ? { code: actions, moduleType: 'js' } : { code: assetUrls(code, id, { inputs, inApp }), moduleType: /\.[cm]?ts$/i.test(id) ? 'ts' : /\.tsx$/i.test(id) ? 'tsx' : 'jsx' };
            }
          }
        }
        if (id.startsWith(SHARED_ID)) {
          const name = JSON.stringify(id.slice(SHARED_ID.length));
          return `import * as shared from ${name};\nexport * from ${name};\nexport default (shared.default ?? shared);\n`;
        }
        if (path.isAbsolute(id) && !allowed(id)) throw new Error('Flipbook only compiles files inside the workspace.');
        if (id.startsWith(`\0${ICON_PREFIX}`)) {
          const name = id.slice(ICON_PREFIX.length + 1);
          const code = lucide.module(name);
          if (code === null) throw new Error(`The icon "${name}" is not in lucide-react.`);
          return code;
        }
        if (id.startsWith(ASSET_ID)) {
          const asset = id.slice(ASSET_ID.length);
          inputs.set(asset, stampOf(asset));
          const href = inside(rootOf(), asset) ? `${baseOf()}/${encodeURI(relOf(asset))}` : dataUrlOf(asset);
          return { code: `export default ${JSON.stringify(href)};\n${appDir && inApp(asset) ? svgPart(asset, { app: appDir, home, inputs, once }) : ''}`, moduleType: 'js' };
        }
        if (path.isAbsolute(id) && ownFile(id)) inputs.set(id, stampOf(id));
        return null;
      },
      transform(code, id) {
        if (!CODE.test(id) || !path.isAbsolute(id) || !ownFile(id)) return null;
        const out = rewriteLucide(code, lucide.icons());
        return out === null ? null : { code: out, map: null };
      },
    };
    const shared = together ? noting(design, noted) : null;
    const bundle = await rolldown({
      input: together ? Object.fromEntries(files.map((f) => [relOf(f).replace(/[^\w-]+/g, '_'), appEntry(f, rootOf())])) : (wrapped && appEntry(file, rootOf())) || file,
      cwd: projectRoot,
      platform: 'browser',
      logLevel: 'silent',
      experimental: { lazyBarrel: true, ...(together ? { chunkOptimization: false } : {}) },
      tsconfig,
      transform: { jsx: { runtime: 'automatic', development: false }, define: { 'process.env.NODE_ENV': '"production"', 'process.env': '{}', global: 'globalThis', ...(appDir ? appDefine(appDir, setup, home) : {}), ...(wrapped ? PAGE_DEFINE : {}) } },
      plugins: [
        ...(appDir ? [viteImportGlobPlugin({ root: globRoot })] : []),
        shared?.plugin ?? design,
      ],
    });
    try {
      const { output } = await bundle.generate({ format: wrapped ? 'cjs' : 'esm', ...(wrapped ? { exports: 'named' } : {}), minify: false, codeSplitting: together });
      const ms = performance.now() - started;
      stats.builds += 1;
      times.push(ms / files.length);
      if (times.length > MOST_TIMES) times.shift();
      if (!together) return [unitFrom(file, output[0], output[0].code, inputs, unresolved)];
      const entryOf = new Map(files.map((f) => [f, appEntry(f, rootOf())]));
      const reached = new Map(files.map((f) => [f, reachedFrom(entryOf.get(f), (id) => shared.next.get(id) ?? [])]));
      const loose = noted.modules().filter((id) => files.every((f) => !reached.get(f).has(id)));
      if (unresolved.some((u) => u.module === undefined || loose.includes(u.module))) throw new Error('What one of these lacks cannot be told apart, so each is built by itself.');
      return files.map((f) => {
        const chunk = output.find((o) => o.isEntry && o.facadeModuleId === entryOf.get(f));
        const mine = reached.get(f);
        return unitFrom(f, chunk, assembled(chunk, output), noted.of([...mine, ...loose]), unresolved.filter((u) => mine.has(u.module)).map(({ module, ...what }) => what), [...mine]);
      });
    } finally {
      await bundle.close();
    }
    function unitFrom(file, chunk, code, inputs, unresolved, order = []) {
      let css = [];
      for (const m of code.matchAll(STYLE_LITERAL)) {
        const ref = decodeURIComponent(m[2]);
        if (!css.includes(ref) && styles.has(ref)) css.push(ref);
      }
      if (order.length) css = order.map((id) => (id.startsWith(STYLE_UNIT_ID) ? decodeURIComponent(id.slice(STYLE_UNIT_ID.length)) : null)).filter((ref) => css.includes(ref));
      const problems = unresolved.map(({ source, importer, message }) => ({ ...unresolvedProblem(source, importer), ...(message ? { message } : {}) }));
      return { file, rel: relOf(file), code: wrapped ? code.replace(MOVES_PAGE, `${PAGE_LOCATION}.href =`) : code, exports: chunk.exports || [], css: css.map((ref) => ({ file: refFile(ref), rel: ref, id: slash(refFile(ref)), text: styles.get(ref) })), deps: [...deps], inputs, problems, unresolved, swaps: changes.key, framed: wrapped };
    }
  }

  function unresolvedMessage(source, from) {
    const by = from ? `, imported by "${from}",` : '';
    const name = isBare(source) ? packageNameOfSpec(source) : null;
    if (name && installedPackage(name, rootOf())) return `"${source}"${by} is not a file the installed package "${name}" offers. Check the path against the "exports" in its package.json.`;
    if (name && installedPackage(source.toLowerCase(), rootOf())) return `The package "${source}"${by} is not installed. Package names are case-sensitive: did you mean "${source.toLowerCase()}"?`;
    if (isBuiltinName(source)) return `"${source}"${by} is a Node.js module, which a browser does not have. A design cannot use it.`;
    if (name) return `The package "${source}"${by} is not installed. Add it to the workspace's package.json and run npm install in the workspace folder.`;
    if (/^[a-z][\w+.-]+:/i.test(source) && !/^[a-z]:[\\/]/i.test(source)) return `"${source}"${by} is a web address. A design cannot import from one: install the package in the workspace instead.`;
    return `Failed to resolve import "${source}"${from ? ` from "${from}"` : ''}. Does the file exist?`;
  }

  function unresolvedProblem(source, importer) {
    const from = importer ? relOf(importer) : '';
    const inTheApp = importer && inApp(importer) && !source.startsWith('@ds/');
    const problem = { message: `${unresolvedMessage(source, from)}${inTheApp ? ` If ${path.basename(importer)} cannot run here, ${STAND_IN_HELP}` : ''}` };
    if (source.startsWith('@ds/')) {
      const missing = missingParts([`import '${source}';`], rootOf());
      if (missing.length) problem.missing = missing;
    }
    if (importer) {
      problem.file = from;
      const at = importAt(readText(importer), source);
      if (at) Object.assign(problem, at);
    }
    return problem;
  }

  function failed(file, err) {
    const list = Array.isArray(err?.errors) && err.errors.length ? err.errors : [err];
    const inputs = new Map([[file, stampOf(file)]]);
    stampInstalls(inputs);
    for (const e of list) {
      const at = e?.id || e?.loc?.file;
      if (at && path.isAbsolute(at) && ownFile(at)) inputs.set(at, stampOf(at));
    }
    return { file, rel: relOf(file), code: '', exports: [], css: [], deps: [], inputs, problems: list.map((e) => loadProblemOf(e, rootOf())), unresolved: [] };
  }

  const guardStamps = () => workspaceModuleDirs(rootOf()).flatMap((dir) => ['.package-lock.json', '.modules.yaml', '.yarn-integrity', '.yarn-state.yml'].map((n) => [path.join(dir, n), stampOf(path.join(dir, n))])).filter(([, at]) => at !== NONE);
  function restored(file, k, stampFor) {
    const kept = cache?.read(file);
    if (!kept || !kept.framed || !appOf() || !appPreview(rootOf())) return undefined;
    const { guards, ...unit } = kept;
    if (JSON.stringify(guards) !== JSON.stringify(guardStamps()) || !fresh(unit, stampFor)) return undefined;
    keepUnit(k, unit);
    return unit;
  }

  function unitOf(file, again = true, ahead = false) {
    const k = key(file);
    const had = units.get(k) ?? restored(file, k);
    if (had && fresh(had, stampSoon)) {
      stats.hits += 1;
      return Promise.resolve(had);
    }
    let job = inflight.get(k);
    if (job && !ahead) {
      early.delete(k);
      hurry(file);
    }
    if (!job) {
      job = build(file, ahead)
        .catch((err) => failed(file, err))
        .then((unit) => {
          if (unit.problems.length) units.delete(k);
          else {
            keepUnit(k, unit);
            if (unit.framed) cache?.write(file, { ...unit, guards: guardStamps() });
          }
          return unit;
        })
        .finally(() => {
          inflight.delete(k);
          early.delete(k);
        });
      if (ahead) early.add(k);
      inflight.set(k, job);
    }
    return job.then((unit) => (again && !fresh(unit) && fs.existsSync(file) ? unitOf(file, false) : unit));
  }

  async function graphOf(file) {
    const all = new Map();
    const order = [];
    const visit = async (f) => {
      const k = key(f);
      if (all.has(k)) return;
      all.set(k, null);
      order.push(k);
      const unit = await unitOf(f);
      all.set(k, unit);
      await Promise.all(unit.deps.map(visit));
    };
    await visit(file);
    return { all, order };
  }

  function exportProblems(unit, all) {
    const out = [];
    for (const { rel, names } of namesImported(unit.code)) {
      const dep = all.get(key(fileOf(rel)));
      if (!dep || dep.problems.length) continue;
      for (const name of names.filter((n) => !dep.exports.includes(n))) {
        const problem = { message: `"${name}" is not exported by "${rel}".`, file: unit.rel };
        const text = readText(unit.file);
        const spec = name === 'default' ? null : text.match(new RegExp(`\\b${escapeRe(name)}\\b[^;]*?from\\s*["']([^"']+)["']`))?.[1];
        const at = spec ? importAt(text, spec) : null;
        if (at) Object.assign(problem, at);
        out.push(problem);
      }
    }
    return out;
  }

  function link(all) {
    const urls = new Map();
    for (const group of sccs([...all.keys()], (k) => all.get(k).deps.map(key))) {
      const members = group.map((k) => all.get(k)).sort((a, b) => a.rel.localeCompare(b.rel));
      const outside = new Set();
      for (const m of members) for (const d of m.deps) if (!group.includes(key(d))) outside.add(`${relOf(d)}=${urls.get(key(d))}`);
      for (const m of members) {
        for (const c of m.css) {
          const url = styleUrl(c.rel, c.text);
          outside.add(`${c.rel}=${url}`);
          if (!outputs.get(url)) outputs.set(url, { body: c.text, file: c.rel, type: 'text/css' });
        }
      }
      const hash = hashOf([...members.map((m) => `${m.rel}\n${m.code}`), ...[...outside].sort()].join('\0'));
      for (const m of members) urls.set(key(m.file), `${COMPILED_PREFIX}${hash}/${encodeURI(m.rel.replace(/\.[cm]?[jt]sx?$/i, ''))}.js`);
      for (const m of members) {
        const url = urls.get(key(m.file));
        if (outputs.get(url)) continue;
        stats.links += 1;
        const body = m.code.replace(UNIT_LITERAL, (whole, _q, rel) => {
          const to = urls.get(key(fileOf(decodeURIComponent(rel))));
          return to ? JSON.stringify(to) : whole;
        }).replace(STYLE_IMPORT, '');
        outputs.set(url, { body, file: m.rel, type: 'text/javascript' });
      }
    }
    return urls;
  }

  function cssOrder(start, all) {
    const out = [];
    const seen = new Set();
    const visit = (k) => {
      if (seen.has(k)) return;
      seen.add(k);
      const unit = all.get(k);
      for (const d of unit.deps) visit(key(d));
      for (const c of unit.css) if (!out.some((o) => o.id === c.id)) out.push(c);
    };
    visit(start);
    return out;
  }

  async function compile(entry) {
    const started = performance.now();
    readSwaps();
    const file = entryFile(entry);
    if (!fs.existsSync(file)) throw new S.HttpError(404, `${relOf(file)} does not exist.`);
    const { all, order } = await graphOf(file);
    const used = order.map((k) => all.get(k));
    let problems = used.flatMap((u) => u.problems);
    if (!problems.length) problems = used.flatMap((u) => exportProblems(u, all));
    const deps = () => {
      const installs = new Set(installPaths().map(key));
      const inputs = new Set(used.flatMap((u) => [...u.inputs.keys()]));
      return [...new Set([...inputs].filter((f) => !installs.has(key(f)) && ownFile(f) && fs.existsSync(f)).map(relOf))].sort();
    };
    const result = { entry: relOf(file), url: null, css: [], styles: [], get deps() { return deps(); }, problems, ms: 0, ...(all.get(key(file))?.framed ? { framed: true } : {}) };
    if (problems[0]?.missing) {
      const importers = used.flatMap((u) => u.unresolved.filter((x) => x.source.startsWith('@ds/') && x.importer).map((x) => x.importer));
      const missing = missingParts([...new Set(importers)].map(readText), rootOf());
      if (missing.length) problems[0] = { ...problems[0], missing };
    }
    if (!problems.length) {
      const urls = link(all);
      result.url = urls.get(key(file)) ?? null;
      const order = cssOrder(key(file), all);
      result.css = order.map((c) => c.id);
      result.styles = order.map((c) => ({ id: c.id, url: styleUrl(c.rel, c.text) }));
    }
    const watched = new Map();
    for (const u of used) {
      for (const [f, at] of u.inputs) watched.set(f, at === CHANGED ? stampNow(f) : at);
      for (const f of [...u.deps, ...u.unresolved.map(targetOf).filter(Boolean)]) if (!watched.has(f)) watched.set(f, stampNow(f));
    }
    entries.set(key(file), { file, rel: result.entry, keys: new Set(all.keys()), watched, broken: problems.length > 0 });
    result.ms = performance.now() - started;
    return result;
  }

  const pending = new Set();
  let timer = null;
  const flush = () => {
    timer = null;
    const files = [...pending].sort();
    pending.clear();
    if (files.length) onInvalidate({ files });
  };

  function invalidate(changed, event = 'rename') {
    forgetReals();
    stampNow.forget();
    stampSoon.forget?.();
    const touched = new Set();
    const paths = changed == null ? [] : (Array.isArray(changed) ? changed : [changed]).map((p) => (path.isAbsolute(p) ? path.resolve(p) : fileOf(p)));
    const folders = new Set(event === 'change' ? [] : paths.map((p) => key(path.dirname(p))));
    const matched = new Map();
    const matches = (f) => {
      if (!matched.has(f)) matched.set(f, paths.some((p) => inside(p, f)) || (folders.size > 0 && folders.has(key(path.dirname(f)))));
      return matched.get(f);
    };
    if (changed == null) {
      for (const [k, unit] of units.entries()) if (!fresh(unit)) touched.add(k);
    } else {
      for (const [k, unit] of units.entries()) {
        if ([...unit.inputs.keys(), ...unit.deps].some(matches)) touched.add(k);
      }
    }
    for (const k of touched) units.delete(k);
    const hit = (e) => {
      if ([...touched].some((k) => e.keys.has(k))) return true;
      if (changed == null) return [...e.watched].some(([f, at]) => stampOf(f) !== at);
      return [...e.watched.keys(), ...e.keys].some((f) => matches(f));
    };
    const affected = [];
    for (const [k, e] of entries.entries()) {
      if (hit(e)) affected.push(e.rel);
      if ((changed == null || matches(e.file)) && !fs.existsSync(e.file)) entries.delete(k);
    }
    for (const rel of affected) pending.add(rel);
    if (pending.size && !timer) timer = setTimeout(flush, SETTLE_MS);
    return affected;
  }

  function appChanged(files, dir) {
    if (!appOf() || key(dir) !== key(appOf())) return [];
    forgetReals();
    stampNow.forget();
    stampSoon.forget?.();
    const above = (at) => at.slice(0, Math.max(0, at.lastIndexOf('/')));
    const upFrom = (at) => {
      const out = [];
      for (let up = above(at); up; up = above(up)) out.push(up);
      return out;
    };
    const named = new Set(files.flatMap((rel) => [path.join(dir, rel), path.join(realOf(dir), rel)]).map(key));
    const near = new Set([...named].map(above));
    const over = new Set([...named].flatMap(upFrom));
    const listed = (at) => (at.endsWith('/**') ? over.has(above(at)) : at.endsWith('/*') && near.has(above(at)));
    const kinds = new Map();
    const stamps = new Map();
    const once = (map, f, make) => (map.has(f) ? map : map.set(f, make(f))).get(f);
    const kindOf = (f) => {
      const at = key(f);
      return named.has(at) || upFrom(at).some((up) => named.has(up)) ? 'named' : listed(at) ? 'listed' : '';
    };
    const moved = ([f, was]) => {
      const kind = once(kinds, f, kindOf);
      return kind === 'named' || (kind === 'listed' && once(stamps, f, stampOf) !== was);
    };
    const affected = entries.entries().map(([, e]) => e).filter((e) => e.broken || [...e.watched].some(moved)).map((e) => e.rel);
    for (const rel of affected) pending.add(rel);
    if (pending.size && !timer) timer = setTimeout(flush, SETTLE_MS);
    return affected;
  }
  const stopFollowingApp = follow ? onAppFiles(appChanged) : () => {};

  let installTimer = null;
  const stopFollowing = follow
    ? onWorkspaceFile((at, rel, event) => {
        if (key(at) !== key(rootOf())) return;
        if (rel != null && /^(?:runs[\\/]+\.(?:blobs|history|writing)|versions[\\/]+(?:blobs|\.trash))(?:[\\/]|$)/.test(rel)) return;
        const name = rel == null ? null : String(rel).replace(/\\/g, '/');
        if (name !== null && (INSTALL_STAMPS.includes(name) || name === 'node_modules')) {
          clearTimeout(installTimer);
          installTimer = setTimeout(() => {
            realDirs.clear();
            packageReals.clear();
            verdicts.clear();
            sheets.clear();
            invalidate(null);
          }, INSTALL_SETTLE_MS);
          return;
        }
        if (name !== null && inPackage(name)) return;
        if (name !== null && appOf() && /^components(?:\/[^/]+(?:\/spec\.json)?)?$/i.test(name)) {
          const was = swapsNow;
          if (readSwaps() !== was) {
            dropUnits();
            for (const [, e] of entries.entries()) pending.add(e.rel);
            if (pending.size && !timer) timer = setTimeout(flush, SETTLE_MS);
          }
        }
        if (name !== null && /^app\/[^/]+\.json$/.test(name)) return void invalidate([rel], event);
        if (name !== null && path.extname(name) && !CODE.test(name) && !/\.css$/i.test(name) && !ASSET.test(name)) return;
        invalidate(rel == null ? null : [rel], event);
      })
    : () => {};

  return {
    stats,
    async warm() {
      if (!appOf() || !appPreview(rootOf())) return;
      warmStyles(appOf(), rootOf());
      const newest = recentDemo(rootOf());
      if (newest) await compile(newest).catch(() => null);
    },
    letGo: stopHelpers,
    compile,
    async ahead(list = linkedDue()) {
      stampSoon.forget?.();
      if (!appOf() || !appPreview(rootOf())) return;
      readSwaps();
      const once = onceEach();
      const stampFor = (f) => once(f, () => stampOf(f));
      const mine = ++aheadAsked;
      for (const file of list.map(entryFile)) {
        const k = key(file);
        if (units.has(k) || inflight.has(k) || !fs.existsSync(file) || fresh(made.get(k), stampFor)) continue;
        if (!restored(file, k, stampFor)) void unitOf(file, true, true);
        await new Promise((go) => setImmediate(go));
        if (mine !== aheadAsked) return;
      }
    },
    invalidate,
    async compileNow(list) {
      const files = (Array.isArray(list) ? list : [list]).filter(Boolean).map(entryFile);
      invalidate(files);
      const mine = new Set(files.map(key));
      await Promise.all([...inflight].filter(([k]) => mine.has(k) || !early.has(k)).map(([, job]) => job));
      const out = [];
      for (const f of files) {
        if (!CODE.test(f) || !fs.existsSync(f)) continue;
        const { entry, url, problems } = await compile(f);
        out.push({ entry, url, problems });
      }
      return out;
    },
    async problemOf(entry) {
      try {
        const { problems } = await compile(entry);
        return { problem: problems[0] ?? null };
      } catch (err) {
        if (err instanceof S.HttpError && err.status === 404) return { problem: null };
        throw err;
      }
    },
    async serve(urlPath) {
      const clean = decoded(String(urlPath || '').replace(/[?#].*$/, ''));
      if (clean === null || !clean.startsWith(COMPILED_PREFIX) || clean.split(/[\\/]/).includes('..')) return null;
      const url = encodeURI(clean);
      let hit = outputs.get(url);
      if (!hit) {
        const rel = clean.slice(COMPILED_PREFIX.length).split('/').slice(1).join('/').replace(/\.js$/, '');
        const file = rel ? ['.tsx', '.ts', '.jsx', '.js'].map((ext) => fileOf(rel + ext)).find((f) => inside(rootOf(), f) && fs.existsSync(f)) : null;
        const sheet = /\.css$/i.test(rel) ? fileOf(rel) : null;
        if (sheet && within(rootOf(), sheet) && fs.existsSync(sheet)) {
          const text = cssText(designCss(sheet, { root: rootOf(), base: baseOf() }));
          if (styleUrl(rel, text) === url) outputs.set(url, (hit = { body: text, file: rel, type: 'text/css' }));
        } else if (file) {
          await compile(file).catch(() => null);
          hit = outputs.get(url);
        }
      }
      return hit ? { body: hit.body, type: hit.type || 'text/javascript' } : null;
    },
    medianMs() {
      if (!times.length) return 0;
      const sorted = [...times].sort((a, b) => a - b);
      return sorted[Math.floor(sorted.length / 2)];
    },
    sizes: () => ({ units: units.size, entries: entries.size, outputs: outputs.size, bytes: outputs.bytes, inflight: inflight.size }),
    close() {
      clearTimeout(timer);
      clearTimeout(installTimer);
      timer = null;
      pending.clear();
      stopFollowing();
      stopFollowingApp();
      stopHelpers();
      dropUnits();
      sheets.clear();
      outputs.clear();
      entries.clear();
    },
  };
}
