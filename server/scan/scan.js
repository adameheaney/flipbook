import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { safeRead } from './safeRead.js';
import { readModules } from './readModules.js';
import { moduleLinks } from './links.js';
import { findRoutes } from './routes.js';
import { candsOf, collectItems, nameItems, reachable } from './items.js';
import { nextImports } from '../app/next.js';
import { itemLinks, noteProvided, placesSeen } from './usage.js';
import { findShell } from './shell.js';
import { appItems, itemsMounted } from './appItems.js';
import { entryStyles } from './entryStyles.js';
import { improveProps, propHints } from './propHints.js';
import { placesStamp, treeStamps } from './walk.js';
import { statCache, buildResolver, listingFolders, resolvers } from './resolve.js';

const MAX_SKIPPED = 200;
const MAX_STYLE_BYTES = 300 * 1024;
const CACHE_MS = 30 * 1000;

const STYLE_CODE = /(?:\.css|(?:^|[./_-])(?:variants?|styles?|recipes?|theme))\.[cm]?[jt]sx?$/i;

const PLAIN_HOOK = /^use(?:Is|Media|Mobile|Window|Click|Outside|Key|Focus|Scroll|Resize|Element|Size|Debounce|Throttle|Previous|Merged?|Compos|Controll|Refs?|Event|Theme|Id|Portal|Hover|Measure|Interval|Timeout|Mount|Isomorphic|Latest|Callback|Toggle|Disclosure)/;
const PLAIN_TYPE = /^(?:.*Icon|.*Props|.*(?:Size|Tone|Color|Variant|Theme|Option|Item|Segment))$/;

function ofTheApp(mod, cands, props) {
  const here = path.posix.dirname(mod.rel);
  const from = (name) => {
    const b = mod.bindings.get(name);
    const hit = b && mod.resolved.get(b.spec);
    return hit?.kind === 'file' ? hit.file : null;
  };
  const hooks = reachable(mod, cands).cands.flatMap((c) => [...(c.reach ?? [])]).filter((n) => /^use[A-Z]/.test(n) && !PLAIN_HOOK.test(n) && from(n));
  const types = props.flatMap((p) => String(p.type ?? '').match(/\b[A-Z]\w+/g) ?? []).filter((n) => !PLAIN_TYPE.test(n) && from(n) && path.posix.dirname(from(n)) !== here);
  return [...new Set([...hooks, ...types])];
}

const cache = new Map();
const scanning = new Map();

export function clearScanCache() {
  for (const { stop } of scanning.values()) stop();
  cache.clear();
  scanning.clear();
  statCache.clear();
}

export function scanFresh(key, texts) {
  const { tree, stamp, places } = treeStamps(key);
  return { value: listingFolders(() => computeScan(key, tree, texts)), stamp, places };
}

const keep = (key, { value, stamp, places }) => cache.set(key, { at: Date.now(), placesAt: Date.now(), value, stamp, places });

const REST_MS = 2 * 60 * 1000;
let resting = null;
function wake() {
  const had = resting;
  resting = null;
  clearTimeout(had?.timer);
  if (had) return had.worker;
  const worker = new Worker(new URL('./scanWorker.js', import.meta.url), { resourceLimits: { maxYoungGenerationSizeMb: 16 } });
  worker.on('error', () => {});
  worker.on('exit', () => {
    if (resting?.worker === worker) resting = null;
  });
  worker.unref();
  return worker;
}
function rest(worker) {
  if (resting) return void worker.terminate();
  const timer = setTimeout(() => {
    resting = null;
    void worker.terminate();
  }, REST_MS).unref();
  resting = { worker, timer };
}

function inWorker(key) {
  const worker = wake();
  const stop = () => void worker.terminate();
  const done = new Promise((resolve) => {
    const over = (made) => {
      worker.off('message', finished).off('error', failed).off('exit', failed);
      resolve(made);
    };
    const failed = () => over(null);
    const finished = (made) => {
      over(made);
      rest(worker);
    };
    worker.on('message', finished).on('error', failed).on('exit', failed);
  });
  worker.postMessage(key);
  return { done, stop };
}

export function scanSoon(repo, begin = inWorker) {
  if (!repo) return Promise.resolve();
  const key = path.resolve(repo);
  if (cache.has(key)) return Promise.resolve();
  const had = scanning.get(key);
  if (had) return had.kept;
  const { done, stop } = begin(key);
  const mine = { stop };
  mine.kept = done.then((made) => {
    if (scanning.get(key) !== mine) return true;
    scanning.delete(key);
    if (!made || cache.has(key)) return;
    statCache.clear();
    keep(key, made);
  });
  scanning.set(key, mine);
  return mine.kept;
}

const MOST_STOPPED = 3;
export async function scanReady(repo, begin) {
  for (let tries = 0; tries < MOST_STOPPED; tries += 1) {
    const stopped = await scanSoon(repo, begin);
    if (!stopped) return;
  }
}

export function scanRepo(repo) {
  if (!repo) return null;
  const key = path.resolve(repo);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
  const { tree, stamp, places } = treeStamps(key);
  if (hit && hit.stamp === stamp) {
    hit.at = Date.now();
    return hit.value;
  }
  const value = listingFolders(() => computeScan(key, tree));
  keep(key, { value, stamp, places });
  return value;
}

export function scanForImports(repo) {
  const key = path.resolve(repo);
  const hit = cache.get(key);
  if (!hit || hit.value.learned.length) return scanRepo(repo);
  if (Date.now() - hit.placesAt < CACHE_MS) return hit.value;
  if (placesStamp(key) !== hit.places) return scanRepo(repo);
  hit.placesAt = Date.now();
  return hit.value;
}

const customProperties = (root, files) => [...files].filter((f) => !/\.module\.[a-z]+$/i.test(f)).reduce((n, f) => n + (safeRead(root, f, MAX_STYLE_BYTES).text?.match(/(^|[\s;{])--[\w-]+\s*:/g) ?? []).length, 0);

function skipList() {
  const skipped = [];
  const skip = (p, reason) => {
    if (skipped.length < MAX_SKIPPED && !skipped.some((s) => s.path === p && s.reason === reason)) skipped.push({ path: p, reason });
  };
  return { skipped, skip };
}

function computeScan(root, tree, texts) {
  statCache.clear();
  const { skipped, skip } = skipList();

  const { deps, nearestPkgDir, resolveImport, learn, shortcuts } = buildResolver(root, tree, skip);

  const { mods, styleFiles, truncated, learned } = readModules({ root, tree, deps, nearestPkgDir, resolveImport, learn, skip, texts });

  const { fileOf, resolveExport, locate, eachIn } = moduleLinks(mods, resolveImport);
  const { items, addItem } = collectItems({ mods, deps, locate, eachIn, fileOf, resolveExport });
  const giveName = nameItems(items);

  const { refTarget, countUsage, link } = itemLinks({ mods, items, locate });
  link();
  noteProvided({ mods, items, fileOf, refTarget });

  const { roleOf, layouts, nextShell, nextRoots } = findRoutes({ mods, deps, fileOf, resolveExport, refTarget });

  const mountedItems = () => itemsMounted(mods, refTarget);
  const { shell, shellFrom } = findShell({ roleOf, layouts, nextShell, refTarget, addItem, giveName, link, mountedItems });

  const mounted = mountedItems();
  const { app, inApp } = appItems({ root, mods, items, roleOf, layouts, nextRoots, mounted, refTarget, countUsage });
  const { seenAt, mountedApp, rendered, passedOn, called } = placesSeen({ mods, items, refTarget, locate });
  const hintsOf = new Map();
  const propsOf = (rel, cand) => {
    const read = (at) => {
      if (!hintsOf.has(at)) hintsOf.set(at, propHints(at, mods.get(at)?.plain ?? ''));
      return hintsOf.get(at);
    };
    let props = improveProps(cand.props, read(rel), cand.local);
    if (props.some((p) => !p.type)) for (const hit of mods.get(rel).resolved.values()) if (hit?.kind === 'file' && STYLE_CODE.test(hit.file)) props = improveProps(props, read(hit.file), cand.local);
    return props;
  };
  const components = [];
  for (const it of items) {
    const mod = it.mod;
    const c = it.cand;
    if (mod.maybe.has(it.exportName) && !rendered.has(it)) continue;
    if (c.opens && called.has(c) && !rendered.has(it)) continue;
    if (mod.renamed && it.exportName === 'default' && passedOn.has(it) && !rendered.has(it)) continue;
    const role = roleOf.get(it);
    const props = propsOf(mod.rel, c);
    const knows = ofTheApp(mod, candsOf(it), props);
    const out = {
      id: it.id,
      name: it.name,
      file: mod.rel,
      exportName: it.exportName,
      ...(mod.via.has(it.exportName) ? { access: mod.via.get(it.exportName) } : {}),
      role: role ? role.role : 'component',
      ...(role && role.route !== undefined ? { route: role.route } : {}),
      props,
      ...(it.parts.length ? { parts: it.parts.map((p) => ({ name: p.name, suffix: p.suffix ?? p.name.slice(it.base.length), ...(p.suffix ? { ownName: true } : {}), exportName: p.exportName, ...(mod.via.has(p.exportName) ? { access: mod.via.get(p.exportName) } : {}), ...(p.cand.alias ? { alias: true } : {}), props: propsOf(mod.rel, p.cand) })) } : {}),
      uses: [...it.uses].map((u) => u.id).sort(),
      usage: it.usage,
      seen: seenAt.get(it) ?? 0,
      ...(knows.length ? { knows } : {}),
      ...(mountedApp.has(it) ? { mounted: true } : {}),
      ...(it.provided.length ? { provided: it.provided } : {}),
      ...(it.local ? { local: true } : {}),
      ...(app && !inApp.has(it) ? { outsideApp: true } : {}),
      ...(c.takesProps && !c.props.length ? { propsUnread: true } : {}),
    };
    components.push(out);
  }
  components.sort((a, b) => a.file.localeCompare(b.file) || a.id.localeCompare(b.id));

  const scan = {
    root,
    at: Date.now(),
    counts: { code: tree.code.length, packages: tree.pkgs.length, customProperties: customProperties(root, styleFiles) },
    components,
    shell: shell ? shell.id : null,
    ...(shellFrom ? { shellFrom } : {}),
    app,
    skipped: skipped.slice(0, MAX_SKIPPED),
    entryStyles: entryStyles(mods, resolveImport),
    galleries: tree.galleries,
    next: nextImports(mods),
    learned,
    shortcuts: [...shortcuts, ...learned],
    truncated,
  };
  resolvers.set(scan, resolveImport);
  return scan;
}
