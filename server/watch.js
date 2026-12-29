import fs from 'node:fs';
import path from 'node:path';
import * as S from './store.js';
import { onWorkspaceChange } from './workspace.js';
import { ITEM_KINDS, dirOf, kindOfDir } from './kinds.js';
import { INSTALL_STAMPS } from './compile/packages.js';
import { folderId, namesRoot, watchApp } from './app/watch.js';

export { namesRoot };

export const TOPICS = ['tokens', 'standards', 'product', 'artifacts', 'checks', 'runs', 'board', 'flows', 'app'];
const DEBOUNCE_MS = 150;
const MAX_WAIT_MS = 1000;
const POLL_MS = 1000;
const HEARTBEAT_MS = 25000;
const fileListeners = new Set();
const appListeners = new Set();

export function onWorkspaceFile(fn) {
  fileListeners.add(fn);
  return () => fileListeners.delete(fn);
}

export function onAppFiles(fn) {
  appListeners.add(fn);
  return () => appListeners.delete(fn);
}

function appChanged(files, app) {
  for (const fn of appListeners) {
    try {
      fn(files, app);
    } catch {
    }
  }
}

function fileChanged(root, rel, event) {
  for (const fn of fileListeners) {
    try {
      fn(root, rel, event);
    } catch {
    }
  }
}

export const isItemFolder = (rel) => {
  const parts = String(rel || '').split(/[\\/]+/).filter(Boolean);
  return parts.length === 2 && Boolean(kindOfDir(parts[0])) && !path.extname(parts[1]);
};

export function topicOf(rel) {
  const parts = String(rel || '').split(/[\\/]+/).filter(Boolean);
  if (!parts.length) return null;
  const [first] = parts;
  if (INSTALL_STAMPS.includes(parts.join('/')) || (parts.length === 1 && first === 'node_modules')) return 'checks';
  if (parts.length === 1 && first === 'tokens.json') return 'tokens';
  if (parts.length === 1 && first === 'standards.json') return 'standards';
  if (parts.length === 1 && (first === 'product.md' || first === 'design-brief.md' || first === 'design-guide.md')) return 'product';
  if (first === 'board' || (parts.length === 1 && first === 'board.json')) return 'board';
  if (first === S.FLOW_DIR) return 'flows';
  if (first === 'app') return parts.some((p) => p === 'node_modules' || p.startsWith('.')) ? null : 'artifacts';
  if (kindOfDir(first)) return parts.length === 3 && parts[2] === 'checks.json' ? 'checks' : 'artifacts';
  if (first === 'runs') return ['.history', '.blobs', '.writing'].includes(parts[1]) ? null : 'runs';
  return null;
}

const mtime = (file) => {
  try {
    return fs.statSync(file).mtimeMs;
  } catch {
    return -1;
  }
};

export function syncCompiledTokens() {
  const root = S.getRoot();
  const source = path.join(root, 'tokens.json');
  try {
    JSON.parse(fs.readFileSync(source, 'utf8'));
  } catch {
    return false;
  }
  const changed = mtime(source);
  if (mtime(path.join(root, 'tokens.css')) >= changed && mtime(path.join(root, 'tokens.ts')) >= changed) return true;
  try {
    S.compileTokens();
  } catch {
    return false;
  }
  return true;
}

export function snapshot(root) {
  const stamp = (file) => {
    try {
      const s = fs.statSync(file);
      return `${s.size}:${s.mtimeMs}`;
    } catch {
      return '-';
    }
  };
  const list = (dir) => {
    try {
      return fs.readdirSync(dir).sort();
    } catch {
      return [];
    }
  };
  const artifacts = S.appFiles(root).map((f) => `app/${f}=${stamp(path.join(root, 'app', f))}`);
  const checks = [];
  for (const kind of ITEM_KINDS.map(dirOf)) {
    for (const name of list(path.join(root, kind))) {
      for (const f of list(path.join(root, kind, name))) (f === 'checks.json' ? checks : artifacts).push(`${kind}/${name}/${f}=${stamp(path.join(root, kind, name, f))}`);
    }
  }
  for (const rel of INSTALL_STAMPS) checks.push(`${rel}=${stamp(path.join(root, ...rel.split('/')))}`);
  const runs = list(path.join(root, 'runs')).filter((id) => !id.startsWith('.')).map((id) => `${id}=${stamp(path.join(root, 'runs', id, 'run.json'))}`);
  runs.push(...list(path.join(root, 'runs', '.comments')).map((f) => `.comments/${f}=${stamp(path.join(root, 'runs', '.comments', f))}`));
  return {
    tokens: stamp(path.join(root, 'tokens.json')),
    standards: stamp(path.join(root, 'standards.json')),
    product: [stamp(path.join(root, 'product.md')), stamp(path.join(root, 'design-brief.md')), stamp(path.join(root, 'design-guide.md'))].filter((x, i) => i === 0 || x !== '-').join('|'),
    artifacts: artifacts.join('\n'),
    checks: checks.join('\n'),
    runs: runs.join('\n'),
    flows: list(path.join(root, S.FLOW_DIR)).map((f) => `${f}=${stamp(path.join(root, S.FLOW_DIR, f))}`).join('\n'),
    board: `${stamp(path.join(root, 'board.json'))}|${list(path.join(root, 'board')).map((f) => `${f}=${stamp(path.join(root, 'board', f))}`).join(',')}`,
  };
}

const isFolder = (dir) => {
  try {
    return fs.statSync(dir).isDirectory();
  } catch {
    return false;
  }
};

function pollRoot(root, queue, every = POLL_MS, onState = () => {}) {
  let last = snapshot(root);
  let there = isFolder(root);
  onState(there ? 'polling' : 'missing');
  const timer = setInterval(() => {
    const now = isFolder(root);
    if (now !== there) onState(now ? 'polling' : 'missing');
    there = now;
    const next = snapshot(root);
    const changed = TOPICS.filter((t) => next[t] !== last[t]);
    last = next;
    if (changed.length) {
      fileChanged(root, null);
      queue(changed);
    }
  }, every);
  return () => clearInterval(timer);
}

function watchRoot(root, queue, { pollEvery = POLL_MS, watch = fs.watch, onState = () => {} } = {}) {
  let stopped = false;
  let current = () => {};
  const poll = () => {
    current = pollRoot(root, queue, pollEvery, onState);
  };
  const waitForRoot = () => {
    if (!isFolder(root)) onState('missing');
    const timer = setInterval(() => {
      if (stopped) return clearInterval(timer);
      if (!isFolder(root)) return onState('missing');
      clearInterval(timer);
      start();
      queue(TOPICS);
    }, pollEvery);
    current = () => clearInterval(timer);
  };
  const start = () => {
    let watcher;
    let dead = false;
    let check = null;
    const close = () => {
      if (dead) return;
      dead = true;
      clearInterval(check);
      S.watching(root, false);
      S.changed(root, null);
      fileChanged(root, null);
      try {
        watcher.close();
      } catch {
      }
    };
    const lost = () => {
      close();
      queue(TOPICS);
      waitForRoot();
    };
    try {
      watcher = watch(root, { recursive: true }, (event, filename) => {
        if (dead) return;
        const name = filename == null ? null : filename.toString();
        if (namesRoot(root, name) || (name === null && !isFolder(root))) return lost();
        S.changed(root, name, event);
        if (event === 'change' && isItemFolder(name)) return;
        fileChanged(root, name, event);
        if (name === null) return queue(TOPICS);
        const topic = topicOf(name);
        if (topic) queue([topic]);
      });
    } catch {
      if (!isFolder(root)) return waitForRoot();
      return poll();
    }
    const id = folderId(root);
    if (id === null) return lost();
    check = setInterval(() => {
      if (folderId(root) !== id) lost();
    }, pollEvery);
    S.watchingFromNow(root);
    onState('watching');
    watcher.on('error', () => {
      if (dead) return;
      if (!isFolder(root)) return lost();
      close();
      poll();
    });
    current = close;
  };
  start();
  return () => {
    stopped = true;
    current();
  };
}

function openTokenRound() {
  try {
    return S.listAllRuns().some((r) => r.kind === 'tokens' && !r.approved);
  } catch {
    return false;
  }
}

export function watchWorkspace(notify, { debounceMs = DEBOUNCE_MS, pollEvery = POLL_MS, forcePoll = false, watch = fs.watch, onState = () => {} } = {}) {
  let pending = new Set();
  let timer = null;
  let firstAt = 0;
  const flush = () => {
    timer = null;
    firstAt = 0;
    const topics = pending;
    pending = new Set();
    if (topics.has('tokens')) syncCompiledTokens();
    if (topics.has('tokens') && !topics.has('runs') && openTokenRound()) topics.add('runs');
    const out = TOPICS.filter((t) => topics.has(t));
    if (!out.length) return;
    try {
      notify(out);
    } catch {
    }
  };
  const queue = (topics) => {
    for (const t of topics) pending.add(t);
    const now = Date.now();
    if (!firstAt) firstAt = now;
    clearTimeout(timer);
    timer = setTimeout(flush, now - firstAt >= MAX_WAIT_MS ? 0 : debounceMs);
  };
  let stopRoot = () => {};
  const follow = (root) => {
    stopRoot();
    stopRoot = forcePoll ? pollRoot(root, queue, pollEvery, onState) : watchRoot(root, queue, { pollEvery, watch, onState });
  };
  follow(S.getRoot());
  const unsubscribe = onWorkspaceChange((root) => {
    follow(root);
    queue(TOPICS);
  });
  return () => {
    unsubscribe();
    stopRoot();
    clearTimeout(timer);
  };
}

const workspaceMessage = (root) => `data: ${JSON.stringify({ workspace: { root } })}\n\n`;

export function createEvents({ onChange = () => {} } = {}) {
  const clients = new Map();
  const drop = (res) => {
    clients.delete(res);
  };
  const write = (text) => {
    for (const res of clients.keys()) {
      try {
        res.write(text);
      } catch {
        drop(res);
      }
    }
  };
  const announce = (topics) => {
    write(`data: ${JSON.stringify({ topics })}\n\n`);
    onChange();
  };
  const stop = watchWorkspace(announce);
  const stopApp = watchApp((files, app) => {
    appChanged(files, app);
    announce(['app']);
  });
  const stopFollowing = onWorkspaceChange((root) => {
    write(workspaceMessage(root));
    onChange();
  });
  const heartbeat = setInterval(() => write(': keep-alive\n\n'), HEARTBEAT_MS);
  return {
    broadcast(data) {
      write(`data: ${JSON.stringify(data)}\n\n`);
    },
    count: () => [...clients.values()].filter((role) => role === 'app').length,
    serve(req, res) {
      const role = new URLSearchParams(String(req.url || '').split('?')[1] || '').get('role');
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
      res.write(`retry: 1000\n: connected\n\n${workspaceMessage(S.getRoot())}`);
      clients.set(res, role === 'view' || role === 'checker' ? role : 'app');
      req.on('close', () => drop(res));
    },
    close() {
      clearInterval(heartbeat);
      stop();
      stopApp();
      stopFollowing();
      for (const res of clients.keys()) {
        try {
          res.end();
        } catch {
        }
      }
      clients.clear();
    },
  };
}
