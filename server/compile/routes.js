import fs from 'node:fs';
import path from 'node:path';
import * as S from '../store.js';
import { forThisMachine, refuseCrossSite } from '../origin.js';
import { moduleBase } from '../workspace.js';
import { ASSET } from './css.js';
import { COMPILED_PREFIX } from './compiler.js';
import { frontendFolders } from './packages.js';
import { SHARED_PREFIX, sharedModules } from './sharedModules.js';
import { MEDIA_TYPES } from '../mediaTypes.js';
import { realPath, slash } from '../paths.js';

const FLIPBOOK_PATH = /^\/(?:api|assets|src|vendor|node_modules|preview|view|@[^/]*|__[^/]*)(?:\/|$)/;
const IMMUTABLE = 'public, max-age=31536000, immutable';

const key = (p) => (process.platform === 'win32' ? slash(path.resolve(p)).toLowerCase() : path.resolve(p));
const inside = (dir, file) => {
  const d = key(dir);
  const f = key(file);
  return f.startsWith(d.endsWith('/') ? d : `${d}/`);
};
const decoded = (text) => {
  try {
    return decodeURI(text);
  } catch {
    return null;
  }
};

function refuse(req, res) {
  if (!forThisMachine(req)) {
    res.statusCode = 403;
    res.setHeader('Content-Type', 'text/plain');
    res.end('Flipbook serves designs only to this machine.');
    return true;
  }
  return refuseCrossSite(req, res);
}

function sendCode(req, res, body, cache, type = 'text/javascript') {
  res.statusCode = 200;
  res.setHeader('Content-Type', type);
  res.setHeader('Cache-Control', cache);
  res.end(req.method === 'HEAD' ? undefined : body);
}

function notThere(res) {
  res.statusCode = 404;
  res.setHeader('Content-Type', 'text/plain');
  res.setHeader('Cache-Control', 'no-store');
  res.end('Not found.');
}

export function workspaceAsset(pathname, root = S.getRoot()) {
  const clean = decoded(pathname);
  const at = decoded(moduleBase(root));
  if (clean === null || at === null || !clean.startsWith(`${at}/`)) return null;
  const parts = clean.slice(at.length + 1).split('/');
  if (!parts.length || parts.some((p) => !p || p === '.' || p === '..' || p.includes('\\'))) return null;
  if (!ASSET.test(clean)) return null;
  const file = path.join(root, ...parts);
  const real = realPath(file);
  const realRoot = realPath(root);
  if (!real || !realRoot || !inside(root, file) || !inside(realRoot, real)) return null;
  try {
    if (!fs.statSync(real).isFile()) return null;
  } catch {
    return null;
  }
  return real;
}

export function appPublicFile(pathname, repo = S.repoRoot(), root = S.getRoot()) {
  const clean = decoded(pathname);
  if (!repo || clean === null || !ASSET.test(clean)) return null;
  const parts = clean.split('/').filter(Boolean);
  if (!parts.length || parts.some((p) => p === '..' || p.startsWith('.') || p.includes('\\'))) return null;
  for (const dir of [repo, ...frontendFolders(root)].map((d) => path.join(d, 'public'))) {
    const file = path.join(dir, ...parts);
    const real = realPath(file);
    const realDir = realPath(dir);
    if (real && realDir && inside(realDir, real) && fs.statSync(real).isFile()) return real;
  }
  return null;
}

export function compiledMiddleware({ compiler, shared = sharedModules() }) {
  return (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    const raw = String(req.url || '');
    const pathname = raw.replace(/[?#].*$/, '');
    if (pathname.startsWith(COMPILED_PREFIX)) {
      if (refuse(req, res)) return;
      compiler.serve(pathname).then(
        (hit) => (hit ? sendCode(req, res, hit.body, IMMUTABLE, hit.type) : notThere(res)),
        () => notThere(res),
      );
      return;
    }
    if (pathname.startsWith(SHARED_PREFIX)) {
      if (refuse(req, res)) return;
      shared.serve(pathname).then(
        (body) => (body === null ? notThere(res) : sendCode(req, res, body, 'no-cache')),
        (err) => next(err),
      );
      return;
    }
    const file = workspaceAsset(pathname) ?? (FLIPBOOK_PATH.test(pathname) ? null : appPublicFile(pathname));
    if (!file) return next();
    if (refuse(req, res)) return;
    res.statusCode = 200;
    res.setHeader('Content-Type', MEDIA_TYPES[path.extname(file).slice(1).toLowerCase()] || 'application/octet-stream');
    res.setHeader('Cache-Control', 'no-cache');
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
  };
}
