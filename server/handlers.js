import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { apiHandlers } from './api.js';
import { versionsMiddleware } from './versionsApi.js';
import { viewMiddleware } from './viewRoute.js';
import { designsMiddleware } from './designsHost.js';
import { mcpMiddleware } from './mcp/server.js';
import { createCompiler, setActiveCompiler } from './compile/compiler.js';
import { compiledMiddleware } from './compile/routes.js';
import { sharedModules } from './compile/sharedModules.js';
import { compileCache } from './compile/cache.js';
import { configDir } from './brand.js';
import { setHost } from './host.js';
import { onWorkspaceChange } from './workspace.js';
import { readAhead } from './readAhead.js';

const READ_AHEAD_MS = 3000;
const PACKAGE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'package.json');

export const packageVersion = () => JSON.parse(fs.readFileSync(PACKAGE, 'utf8')).version;

export function notFound(_req, res) {
  res.statusCode = 404;
  res.setHeader('Content-Type', 'text/plain');
  res.end('Not found.');
}

export function createFlipbook({ version = packageVersion(), browser, host = null } = {}) {
  const unhost = setHost(host);
  const api = apiHandlers({ loadProblem: (url) => compiler.problemOf(url), compiled: (entry) => compiler.compile(entry), ahead: () => compiler.ahead(), browser });
  const compiler = createCompiler({ follow: true, cache: compileCache(path.join(configDir(), 'cache', 'designs')), onInvalidate: ({ files }) => api.events.broadcast({ compiled: { files } }) });
  const forget = setActiveCompiler(compiler);
  const warm = () => void compiler.warm().catch(() => {});
  const first = setTimeout(warm, 0);
  let reading = null;
  let round = 0;
  const readSoon = () => {
    const mine = ++round;
    clearTimeout(reading);
    reading = setTimeout(() => void readAhead(() => mine !== round).catch(() => {}), READ_AHEAD_MS);
    reading.unref();
  };
  const unfollow = onWorkspaceChange(() => {
    compiler.letGo();
    warm();
    readSoon();
  });
  const shared = sharedModules();
  const chain = [designsMiddleware(), compiledMiddleware({ compiler, shared }), viewMiddleware(), versionsMiddleware(), api.handle, mcpMiddleware({ version })];
  return {
    handle(req, res, next = () => notFound(req, res)) {
      let at = 0;
      const step = (err) => {
        if (err) return next(err);
        const layer = chain[at++];
        if (!layer) return next();
        return layer(req, res, step);
      };
      return step();
    },
    listening(address) {
      api.listening(address);
      shared.warm();
      readSoon();
    },
    compiler,
    close() {
      clearTimeout(first);
      clearTimeout(reading);
      round += 1;
      unfollow();
      api.close();
      compiler.close();
      forget();
      unhost();
    },
  };
}
