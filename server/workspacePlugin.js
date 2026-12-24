import fs from 'node:fs';
import path from 'node:path';
import { getRoot } from './store/root.js';
import { realPath, slash } from './paths.js';

const NOT_SERVER_CODE = ['sample', 'starter'];
const UNSERVED_DIRS = ['tests', 'docs', 'scripts'];
const WATCH_HOLD_MS = 10000;
const WATCH_SETTLE_MS = 1000;
const norm = (p) => {
  const s = slash(path.resolve(p));
  return process.platform === 'win32' ? s.toLowerCase() : s;
};
const quickNorm = (p) => (!path.isAbsolute(p) ? norm(p) : process.platform === 'win32' ? slash(p).toLowerCase() : p);
export function viteSkipper(projectRoot) {
  const prefix = (dir) => `${norm(dir).replace(/\/$/, '')}/`;
  const unserved = UNSERVED_DIRS.map((dir) => prefix(path.join(projectRoot, dir)));
  const project = prefix(projectRoot);
  let rootSeen = null;
  let roots = [];
  return (root, file, _stats, { hold = false } = {}) => {
    if (root !== rootSeen) {
      rootSeen = root;
      roots = [...new Set([root, realPath(root) ?? root])].map(prefix);
    }
    const f = `${quickNorm(file)}/`;
    if (hold && f === project) return true;
    if (unserved.some((d) => f.startsWith(d))) return true;
    return roots.some((r) => f.startsWith(r) && !(project.startsWith(r) && f.startsWith(project)));
  };
}

export function changedSince(graph, since) {
  const changed = [];
  for (const file of graph?.fileToModulesMap?.keys?.() ?? []) {
    try {
      if (fs.statSync(file).mtimeMs > since) changed.push(file);
    } catch {
    }
  }
  return changed;
}

export function workspacePlugin() {
  const projectRoot = process.cwd();
  let holding = true;

  return {
    name: 'flipbook-workspace',
    enforce: 'pre',

    config() {
      const skips = viteSkipper(projectRoot);
      return { server: { watch: { ignored: [(file, stats) => skips(getRoot(), file, stats, { hold: holding })] } } };
    },

    configureServer(server) {
      const heldSince = Date.now();
      holding = true;
      let timer = null;
      const release = () => {
        clearTimeout(timer);
        if (!holding) return;
        holding = false;
        server.watcher.add(projectRoot);
        for (const file of changedSince(server.environments?.client?.moduleGraph, heldSince)) server.watcher.emit('change', file);
      };
      const releaseIn = (ms) => {
        clearTimeout(timer);
        timer = setTimeout(release, ms);
        timer.unref?.();
      };
      if (!server.httpServer) release();
      else server.httpServer.once('listening', () => holding && releaseIn(WATCH_HOLD_MS));
      server.middlewares.use((req, _res, next) => {
        if (holding && req.url?.startsWith('/api/events')) releaseIn(WATCH_SETTLE_MS);
        next();
      });
      server.watcher.add(path.join(projectRoot, 'server'));
      const serverDir = norm(path.join(projectRoot, 'server'));
      server.watcher.on('change', (file) => {
        const at = norm(file);
        if (!/\.[cm]?js$/.test(at) || !at.startsWith(`${serverDir}/`) || NOT_SERVER_CODE.some((dir) => at.startsWith(`${serverDir}/${dir}/`))) return;
        if (server.config.configFileDependencies.some((dep) => norm(dep) === norm(file))) return;
        server.config.logger.info(`${slash(path.relative(projectRoot, file))} changed, restarting server...`, { clear: true, timestamp: true });
        server.restart();
      });
      server.httpServer?.once('close', () => clearTimeout(timer));
    },
  };
}
