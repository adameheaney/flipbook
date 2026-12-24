import { createHash } from 'node:crypto';
import * as S from './store.js';
import { moduleBase } from './workspace.js';
import { viewOrigin } from './viewAddress.js';

export const DESIGNS_PATH = '/designs';
export const FRAME_PATH = '/frame';
export const DESIGNS_PAGE = '/preview/designs.html';
export const FRAME_DOC = '<!doctype html><html lang="en"><head><meta charset="UTF-8" /><title>Preview</title></head><body><div id="root"></div></body></html>';

const DESIGNS = /^localhost(:\d+)?$/i;
const READS = new Set(['/api/files', '/api/compiled', '/api/load-problem', '/api/tokens.css', '/api/versions/files', '/api/versions/tokens.css']);

const inDesktop = () => viewOrigin().startsWith('flipbook:');
const portOf = (req) => /:(\d+)$/.exec(String(req.headers.host || ''))?.[0] ?? '';
export const onDesignsHost = (req) => DESIGNS.test(String(req.headers.host || ''));
export const appOriginOf = (req) => (inDesktop() ? 'flipbook://localhost' : `http://127.0.0.1${portOf(req)}`);
export const designsOriginOf = (req) => (inDesktop() ? 'flipbook://designs' : `http://localhost${portOf(req)}`);

export const designsPolicy = (app) => [
  "default-src 'self' blob: data:",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:",
  "style-src 'self' 'unsafe-inline' https:",
  "font-src 'self' data: https:",
  "img-src 'self' data: blob: https:",
  "media-src 'self' data: blob: https:",
  "connect-src 'self' data: blob:",
  "frame-src 'self' data: blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  `frame-ancestors 'self' ${app}`,
].join('; ');

export const appPolicy = (designs) => [`frame-src ${designs}`, "object-src 'none'", "base-uri 'self'", "frame-ancestors 'none'"].join('; ');

const asPage = (req) => req.headers['sec-fetch-dest'] === 'document' || (!req.headers['sec-fetch-dest'] && /\btext\/html\b/.test(String(req.headers.accept || '')));
function strange(pathname) {
  try {
    const plain = decodeURIComponent(pathname).toLowerCase();
    return /(?:^|[\\/])\.\.?(?:[\\/]|$)/.test(plain) || plain.includes('open-in-editor');
  } catch {
    return true;
  }
}
const byPage = (req) => Boolean(req.headers.origin || req.headers['sec-fetch-site']);

function send(res, status, type, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', type);
  res.end(body);
}

const refuse = (res) => send(res, 403, 'application/json', JSON.stringify({ error: 'A design cannot ask Flipbook for that.' }));

function designsWorkspace(res) {
  const root = createHash('sha256').update(S.getRoot()).digest('base64url').slice(0, 16);
  res.setHeader('Cache-Control', 'no-store');
  send(res, 200, 'application/json', JSON.stringify({ current: { root, base: moduleBase() } }));
}

export function designsMiddleware() {
  return (req, res, next) => {
    const raw = String(req.url || '/');
    const pathname = raw.replace(/[?#].*$/, '');
    const reads = req.method === 'GET' || req.method === 'HEAD';
    if (!onDesignsHost(req)) {
      if (pathname === DESIGNS_PATH || pathname === FRAME_PATH || pathname === DESIGNS_PAGE) return send(res, 404, 'text/plain', 'Not found.');
      if (reads) res.setHeader('Content-Security-Policy', appPolicy(designsOriginOf(req)));
      return next();
    }
    res.setHeader('Content-Security-Policy', designsPolicy(appOriginOf(req)));
    if (/^\/mcp(?:\/|$)/.test(pathname)) return byPage(req) ? refuse(res) : next();
    if (!reads || strange(pathname)) return refuse(res);
    if (pathname === FRAME_PATH) {
      res.setHeader('Cache-Control', 'private, max-age=3600');
      return send(res, 200, 'text/html; charset=utf-8', FRAME_DOC);
    }
    if (pathname === DESIGNS_PATH) {
      req.url = DESIGNS_PAGE;
      return next();
    }
    if (pathname === '/api/workspace') return designsWorkspace(res);
    if (pathname.startsWith('/api/')) return READS.has(pathname) || pathname.startsWith('/api/fonts/') ? next() : refuse(res);
    if (asPage(req)) {
      res.statusCode = 302;
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Location', `${appOriginOf(req)}${raw}`);
      return res.end();
    }
    return next();
  };
}
