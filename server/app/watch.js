import fs from 'node:fs';
import path from 'node:path';
import * as S from '../store.js';
import { onWorkspaceChange } from '../workspace.js';
import { gitignoreFilter } from '../scan/gitignore.js';
import { clearScanCache } from '../scan/scan.js';
import { samePath, slash } from '../paths.js';

export const WHOLE_APP = '.';
const QUIET_MS = 300;
const MAX_WAIT_MS = 10_000;
const LOOK_MS = 3_000;
const OLD_MS = 60_000;
const MOST_NAMED = 200;
const MOST_PENDING = 2_000;
const MOST_FOLDERS = 5_000;

const SKIPPED_FOLDERS = new Set(['node_modules', 'bower_components', 'dist', 'build', 'out', 'target', 'coverage', 'storybook-static', 'playwright-report', 'test-results']);
const MEDIA = /\.(?:svg|png|jpe?g|gif|webp|avif|ico|woff2?|ttf|otf|mp4|webm)$/i;
const SOURCE = /\.(?:[cm]?[jt]sx?|vue|svelte|astro|mdx|css|s[ac]ss|less|styl|json)$/i;
const NEVER_DRAWN = /(?:\.(?:test|spec|cy|e2e)\.[a-z]+|(?:^|\/)(?:package-lock|npm-shrinkwrap)\.json)$/i;


export const folderId = (dir) => {
  try {
    const s = fs.statSync(dir, { bigint: true });
    return s.isDirectory() ? `${s.dev}:${s.ino}` : null;
  } catch {
    return null;
  }
};

export function namesRoot(root, filename) {
  if (filename == null) return false;
  const name = String(filename).replace(/^\\\\\?\\/, '');
  return path.isAbsolute(name) && samePath(path.resolve(name), path.resolve(root));
}

const statOf = (file) => {
  try {
    return fs.statSync(file);
  } catch {
    return null;
  }
};

export function appFilter(app, root) {
  let ignored = gitignoreFilter(app);
  const own = slash(path.relative(app, root));
  const holdsWorkspace = own !== '' && !own.startsWith('..') && !path.isAbsolute(own);
  const folder = (rel) => {
    const parts = rel.split('/');
    if (parts.some((p) => p.startsWith('.') || SKIPPED_FOLDERS.has(p.toLowerCase()))) return false;
    if (holdsWorkspace && (samePath(rel, own) || samePath(rel.slice(0, own.length + 1), `${own}/`))) return false;
    return !parts.some((_, i) => ignored(parts.slice(0, i + 1).join('/'), true));
  };
  const file = (rel) => {
    const at = rel.lastIndexOf('/');
    if (rel[at + 1] === '.' || !(SOURCE.test(rel) || MEDIA.test(rel)) || NEVER_DRAWN.test(rel)) return false;
    return (at < 0 || folder(rel.slice(0, at))) && !ignored(rel, false);
  };
  return {
    file,
    folder,
    reread() {
      ignored = gitignoreFilter(app);
    },
  };
}

let scanIsOld = false;

export function forgetOldScan() {
  if (!scanIsOld) return;
  scanIsOld = false;
  clearScanCache();
}

export function watchApp(notify, { app = S.repoRoot, root = S.getRoot, quietMs = QUIET_MS, maxWaitMs = MAX_WAIT_MS, lookEvery = LOOK_MS, watch = fs.watch, recursive = process.platform === 'win32' || process.platform === 'darwin' } = {}) {
  let at = null;
  let id = null;
  let filter = null;
  let timer = null;
  let firstAt = 0;
  let whole = false;
  const pending = new Map();
  const watchers = new Map();
  const seen = new Map();

  const really = (rel, renamed) => {
    const s = statOf(path.join(at, rel));
    const stamp = s ? `${s.mtimeMs}:${s.size}` : '-';
    const had = seen.get(rel);
    if (seen.size > MOST_PENDING) seen.clear();
    seen.set(rel, stamp);
    if (renamed || !s) return true;
    return had === undefined ? Date.now() - s.ctimeMs < OLD_MS : had !== stamp;
  };

  const flush = () => {
    timer = null;
    firstAt = 0;
    const all = whole || pending.size > MOST_PENDING;
    const files = all || !at ? [] : [...pending].filter(([rel, renamed]) => really(rel, renamed)).map(([rel]) => rel).sort();
    whole = false;
    pending.clear();
    if (!at || (!all && !files.length)) return;
    if (all || files.some((f) => !MEDIA.test(f))) scanIsOld = true;
    try {
      notify(all || files.length > MOST_NAMED ? [WHOLE_APP] : files, at);
    } catch {
    }
  };

  const queue = (rel, event) => {
    if (rel === null) whole = true;
    else if (pending.size <= MOST_PENDING) pending.set(rel, pending.get(rel) || event !== 'change');
    const now = Date.now();
    firstAt ||= now;
    clearTimeout(timer);
    timer = setTimeout(flush, Math.max(0, Math.min(quietMs, firstAt + maxWaitMs - now)));
  };

  const drop = (rel, watcher) => {
    if (watchers.get(rel) === watcher) watchers.delete(rel);
    try {
      watcher.close();
    } catch {
    }
  };

  const dropUnder = (rel) => {
    for (const [dir, watcher] of [...watchers]) if (rel === '' || dir === rel || dir.startsWith(`${rel}/`)) drop(dir, watcher);
  };

  const lost = () => {
    id = null;
    dropUnder('');
    queue(null);
  };

  const heard = (rel, event) => {
    if (/(?:^|\/)\.gitignore$/.test(rel)) return filter.reread();
    if (filter.file(rel)) return queue(rel, event);
    if (event === 'change' || !filter.folder(rel)) return;
    const s = statOf(path.join(at, rel));
    if (s ? !s.isDirectory() : path.posix.extname(rel)) return;
    if (!recursive) {
      dropUnder(rel);
      if (s) watchFolders(rel);
    }
    queue(rel, event);
  };

  const watchOne = (rel) => {
    const from = at;
    const watcher = watch(path.join(at, rel), { recursive }, (event, filename) => {
      if (from !== at || watchers.get(rel) !== watcher) return;
      try {
        const name = filename == null ? null : filename.toString();
        if (rel === '' && (namesRoot(at, name) || (name === null && folderId(at) !== id))) return lost();
        if (name === null) return queue(null);
        heard(slash(rel ? `${rel}/${name}` : name), event);
      } catch {
      }
    });
    watchers.set(rel, watcher);
    watcher.on('error', () => {
      const current = watchers.get(rel) === watcher;
      drop(rel, watcher);
      if (current && rel === '') lost();
    });
  };

  const watchFolders = (start) => {
    const left = [start];
    while (left.length && watchers.size < MOST_FOLDERS) {
      const rel = left.shift();
      try {
        watchOne(rel);
        for (const e of fs.readdirSync(path.join(at, rel), { withFileTypes: true })) {
          const inner = rel ? `${rel}/${e.name}` : e.name;
          if (e.isDirectory() && filter.folder(inner)) left.push(inner);
        }
      } catch {
      }
    }
  };

  const start = () => {
    const now = folderId(at);
    if (now === null) return false;
    try {
      filter = appFilter(at, root());
      if (recursive) watchOne('');
      else watchFolders('');
    } catch {
    }
    id = watchers.has('') ? now : null;
    return id !== null;
  };

  const follow = () => {
    dropUnder('');
    clearTimeout(timer);
    timer = null;
    firstAt = 0;
    whole = false;
    pending.clear();
    seen.clear();
    id = null;
    at = app() || null;
    if (at) start();
  };

  const look = () => {
    try {
      if ((app() || null) !== at) return follow();
      if (!at) return;
      if (id !== null && folderId(at) !== id) lost();
      if (id === null && start()) queue(null);
    } catch {
    }
  };

  follow();
  const unsubscribe = onWorkspaceChange(follow);
  const looking = setInterval(look, lookEvery);
  looking.unref();
  return () => {
    unsubscribe();
    clearInterval(looking);
    clearTimeout(timer);
    at = null;
    dropUnder('');
  };
}
