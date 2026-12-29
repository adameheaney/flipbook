import * as S from './store.js';
import * as H from './history/history.js';
import { triedFilesAt, triedScenes } from './versions/tried.js';
import * as V from './versions.js';
import { saidOf } from './diskErrors.js';
import { refuseForeign } from './origin.js';
import { readBody } from './http.js';

function send(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-cache');
  res.end(JSON.stringify(data));
}

export const KEEPS_VERSIONS = new Set([
  'POST /api/agent/selection',
  'POST /api/agent/checker',
  'POST /api/checks',
  'POST /api/share',
  'POST /api/share/picture',
  'PUT /api/background-checks',
  'POST /api/workspace/forget',
  'PUT /api/flavors',
  'POST /api/flavors/remove',
]);

const syncQuietly = () => {
  try {
    V.syncAll();
  } catch {
  }
};

async function handle(route, q, body, onStep) {
  switch (route) {
    case 'GET /api/versions':
      return V.list(q.kind, q.name || q.kind);
    case 'GET /api/versions/tried':
      return triedScenes(q.run, q.variant);
    case 'GET /api/versions/files': {
      const { spec, files, shell = S.previewShell(spec) } = triedFilesAt(q.dir) ?? V.filesAt(q.dir);
      return { spec, ...(q.only === 'spec' ? {} : { files }), shell };
    }
    case 'GET /api/versions/tokens':
      return { flat: V.tokensFlatAt(q.id) };
    case 'GET /api/versions/diff':
      return V.diff(q.kind, q.name || q.kind, q.from, q.to || 'current');
    case 'GET /api/versions/named':
      return { versions: V.named() };
    case 'POST /api/versions/label':
      return V.label(body.kind, body.name || body.kind, body.id, { title: body.title, star: body.star });
    case 'POST /api/versions/delete':
      return V.removeVersion(body.kind, body.name || body.kind, body.id);
    case 'POST /api/versions/restore': {
      const name = body.name || body.kind;
      const what = V.isItem(body.kind) ? name : body.kind === 'tokens' ? 'the tokens' : body.kind === 'product' ? 'the product description' : body.kind === 'design-brief' ? 'the design brief' : 'the rules';
      return H.track(body.part === 'look' ? `Restored the look of an earlier version of ${what}` : `Restored an earlier version of ${what}`, () => V.restore(body.kind, name, body.id, { part: body.part === 'look' ? 'look' : 'all' }), [], { onStep });
    }
    default:
      throw new S.HttpError(404, 'Unknown API route.');
  }
}

export function versionsMiddleware() {
  return async (req, res, next) => {
    if (!req.url || !req.url.startsWith('/api/')) return next();
    if (refuseForeign(req, res)) return;
    const url = new URL(req.url, 'http://localhost');
    if (req.method === 'GET' && url.pathname === '/api/versions/tokens.css') {
      try {
        const css = V.tokensCssAt(url.searchParams.get('id'));
        res.statusCode = 200;
        res.setHeader('Content-Type', 'text/css');
        res.setHeader('Cache-Control', 'private, max-age=3600');
        res.end(css);
      } catch (e) {
        send(res, e.status || 500, { error: saidOf(e) });
      }
      return;
    }
    if (url.pathname === '/api/versions' || url.pathname.startsWith('/api/versions/')) {
      const changes = req.method !== 'GET';
      if (changes) {
        syncQuietly();
        V.appRequest.begin();
      }
      try {
        const body = req.method === 'GET' ? {} : await readBody(req);
        send(res, 200, await handle(`${req.method} ${url.pathname}`, Object.fromEntries(url.searchParams), body, (id) => res.setHeader('X-Flipbook-Step', id)));
      } catch (e) {
        send(res, e.status || 500, { error: saidOf(e) });
      } finally {
        if (changes) V.appRequest.end();
      }
      return;
    }
    if (req.method !== 'GET' && !KEEPS_VERSIONS.has(`${req.method} ${url.pathname}`)) {
      syncQuietly();
      V.appRequest.begin();
      let over = false;
      const done = () => {
        if (over) return;
        over = true;
        syncQuietly();
        V.appRequest.end();
      };
      res.once('finish', done);
      res.once('close', done);
    }
    next();
  };
}
