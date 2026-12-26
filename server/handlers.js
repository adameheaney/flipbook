import path from 'node:path';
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
import { packageVersion } from './about.js';
import { onWorkspaceChange } from './workspace.js';
import { readAhead, readFirst } from './readAhead.js';

const READ_AHEAD_MS = 1000;
const READ_BY_MS = 15_000;

export { packageVersion };

export function notFound(_req, res) {
  res.statusCode = 404;
  res.setHeader('Content-Type', 'text/plain');
  res.end('Not found.');
}

export function createFlipbook({ version = packageVersion(), browser, host = null } = {}) {
  const unhost = setHost(host);
  const api = apiHandlers({ loadProblem: (url) => compiler.problemOf(url), compiled: (entry) => compiler.compile(entry), ahead: () => compiler.ahead(), browser, itemsRead: () => itemsRead });
  const readItems = () => readFirst().catch(() => {});
  let itemsRead = readItems();
  const compiler = createCompiler({ follow: true, cache: compileCache(path.join(configDir(), 'cache', 'designs')), onInvalidate: ({ files }) => api.events.broadcast({ compiled: { files } }) });
  const forget = setActiveCompiler(compiler);
  const warm = () => void compiler.warm().catch(() => {});
  const first = setTimeout(warm, 0);
  let reading = null;
  let round = 0;
  const readSoon = () => {
    const mine = ++round;
    clearTimeout(reading);
    return new Promise((done) => {
      reading = setTimeout(() => void readAhead(() => mine !== round).catch(() => {}).finally(done), READ_AHEAD_MS);
      reading.unref();
      setTimeout(done, READ_BY_MS).unref();
    });
  };
  const unfollow = onWorkspaceChange(() => {
    itemsRead = readItems();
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
      api.listening(address, readSoon());
      shared.warm();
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
