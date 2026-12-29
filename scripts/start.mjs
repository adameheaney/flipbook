import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = fileURLToPath(import.meta.url);
export const PROJECT = path.resolve(path.dirname(HERE), '..');
export const DIST = path.join(PROJECT, 'dist');
export const DEFAULT_PORT = 5199;

for (const name of ['FLIPBOOK_WORKSPACE', 'FLIPBOOK_CONFIG_DIR']) if (process.env[name]) process.env[name] = path.resolve(process.env[name]);
process.env.NODE_ENV ??= 'production';

const { createFlipbook } = await import('../server/handlers.js');
const { importMapTag } = await import('../server/compile/sharedModules.js');
const { MEDIA_TYPES } = await import('../server/mediaTypes.js');
const { forThisMachine } = await import('../server/origin.js');
const { samePath } = await import('../server/paths.js');

const IMMUTABLE = 'public, max-age=31536000, immutable';
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.map': 'application/json',
  '.txt': 'text/plain; charset=utf-8',
  ...Object.fromEntries(Object.entries(MEDIA_TYPES).map(([ext, type]) => [`.${ext}`, type])),
};
const NOT_FALLBACK = /^\/(?:api|assets|mcp|__c|__shared|@fs|@id)(?:\/|$)/;

export function withImportMap(html, tag = importMapTag()) {
  const head = /<head(?:\s[^>]*)?>/i.exec(html);
  if (!head) return `${tag}\n${html}`;
  const at = head.index + head[0].length;
  return `${html.slice(0, at)}\n    ${tag}${html.slice(at)}`;
}

function sendText(res, status, text) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(text);
}

function fileIn(dist, pathname) {
  const parts = pathname.split('/').filter(Boolean);
  if (parts.some((p) => p === '.' || p === '..' || p.includes('\\') || p.includes('\0'))) return null;
  return path.join(dist, ...parts);
}

function statFile(file) {
  try {
    const stat = fs.statSync(file);
    return stat.isFile() ? stat : null;
  } catch {
    return null;
  }
}

export function staticFiles({ dist = DIST } = {}) {
  const pages = new Map();
  const page = (file, stat) => {
    const seen = pages.get(file);
    if (seen && seen.mtimeMs === stat.mtimeMs && seen.size === stat.size) return seen.body;
    const body = withImportMap(fs.readFileSync(file, 'utf8'));
    pages.set(file, { mtimeMs: stat.mtimeMs, size: stat.size, body });
    return body;
  };
  return (req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return sendText(res, 404, 'Not found.');
    let pathname;
    try {
      pathname = decodeURIComponent(new URL(req.url || '/', 'http://localhost').pathname);
    } catch {
      return sendText(res, 400, 'Bad address.');
    }
    let file = fileIn(dist, pathname);
    if (!file) return sendText(res, 404, 'Not found.');
    let stat = statFile(file);
    if (!stat && pathname.endsWith('/')) stat = statFile((file = path.join(file, 'index.html')));
    if (!stat) {
      if (NOT_FALLBACK.test(pathname) || path.extname(pathname)) return sendText(res, 404, 'Not found.');
      file = path.join(dist, 'index.html');
      stat = statFile(file);
      if (!stat) return sendText(res, 404, 'Not found.');
    }
    const ext = path.extname(file).toLowerCase();
    res.statusCode = 200;
    res.setHeader('Content-Type', TYPES[ext] || 'application/octet-stream');
    if (ext === '.html') {
      const body = page(file, stat);
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Content-Length', Buffer.byteLength(body));
      return res.end(req.method === 'HEAD' ? undefined : body);
    }
    const etag = `W/"${stat.size.toString(36)}-${stat.mtimeMs.toString(36)}"`;
    res.setHeader('Cache-Control', pathname.startsWith('/assets/') ? IMMUTABLE : 'no-cache');
    res.setHeader('ETag', etag);
    if (req.headers['if-none-match'] === etag) {
      res.statusCode = 304;
      return res.end();
    }
    res.setHeader('Content-Length', stat.size);
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
  };
}

export function flipbookApp({ dist = DIST, flipbook }) {
  const files = staticFiles({ dist });
  return (req, res) => {
    if (!forThisMachine(req)) return sendText(res, 403, 'Flipbook answers only on this machine.');
    const fail = (err) => {
      if (res.headersSent) return res.destroy();
      sendText(res, 500, String(err?.message || err));
    };
    try {
      flipbook.handle(req, res, (err) => (err ? fail(err) : files(req, res)));
    } catch (err) {
      fail(err);
    }
  };
}

export function listen(server, { port = DEFAULT_PORT, strict = false, host = '127.0.0.1', onBusy = () => {} } = {}) {
  return new Promise((resolve, reject) => {
    const attempt = (at) => {
      const onError = (err) => {
        server.off('listening', onListening);
        if (err.code === 'EADDRINUSE' && !strict && at < 65535) {
          onBusy(at);
          return attempt(at + 1);
        }
        reject(err);
      };
      const onListening = () => {
        server.off('error', onError);
        resolve(server.address().port);
      };
      server.once('error', onError);
      server.once('listening', onListening);
      server.listen(at, host);
    };
    attempt(port);
  });
}

export function hasBuild(dist = DIST) {
  return Boolean(statFile(path.join(dist, 'index.html')));
}

export const cannotStart = (err, port) => `Flipbook cannot start: ${err.code === 'EADDRINUSE' ? `port ${port} is in use.` : err.message}`;

export async function run({ port = DEFAULT_PORT, strict = false } = {}) {
  const flipbook = createFlipbook();
  const server = http.createServer(flipbookApp({ flipbook }));
  let at;
  try {
    at = await listen(server, { port, strict, onBusy: (busy) => console.log(`Port ${busy} is in use, trying another one...`) });
  } catch (err) {
    flipbook.close();
    throw err;
  }
  flipbook.listening(server.address());
  let closing = false;
  const stop = () => {
    if (closing) return;
    closing = true;
    flipbook.close();
    server.close(() => process.exit(0));
    server.closeAllConnections();
    setTimeout(() => process.exit(0), 2000).unref();
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  return `http://127.0.0.1:${at}`;
}

export const connectLine = (base) => `claude mcp add --transport http --scope user flipbook ${base}/mcp`;

async function main(argv) {
  const began = performance.now();
  if (!hasBuild()) {
    console.error('\nFlipbook has not been built yet. Run `npm run build` first, then `npm start`.\n');
    process.exit(1);
  }
  const strict = argv.includes('--strictPort');
  const asked = Number(process.env.PORT || DEFAULT_PORT);
  if (!Number.isInteger(asked) || asked < 0 || asked > 65535) {
    console.error(`\nFlipbook cannot start: PORT must be a port number, not "${process.env.PORT}".\n`);
    process.exit(1);
  }
  let base;
  try {
    base = await run({ port: asked, strict });
  } catch (err) {
    console.error(`\n${cannotStart(err, asked)}\n`);
    process.exit(1);
  }
  console.log(`\n  Flipbook ready in ${Math.round(performance.now() - began)} ms\n`);
  console.log(`  Local:  ${base}/`);
  console.log(`  MCP:    ${base}/mcp`);
  console.log(`\n  Connect Claude Code:  ${connectLine(base)}\n`);
}

if (process.argv[1] && samePath(path.resolve(process.argv[1]), HERE)) await main(process.argv.slice(2));
