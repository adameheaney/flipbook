import fs from 'node:fs';
import path from 'node:path';
import { PROJECT, nodeModulesDirs } from './packagePaths.js';

const PACKAGE_NAME = /^(?:@[a-z0-9][\w.-]*\/)?[a-z0-9][\w.-]*$/;
const FILE_PART = /^[\w.@+-]+$/;
const FONT_FILE = /\.(woff2|woff|ttf|otf)$/i;
const SERVED = /\.(css|woff2|woff|ttf|otf)$/i;
const WEIGHT = /^(?:normal|bold|\d{1,4}(?:\s+\d{1,4})?)$/;
const STYLE = /^(?:normal|italic|oblique(?:\s+-?\d+deg(?:\s+-?\d+deg)?)?)$/;
const RANGE = /^U\+[0-9A-Fa-f?]+(?:-[0-9A-Fa-f]+)?(?:\s*,\s*U\+[0-9A-Fa-f?]+(?:-[0-9A-Fa-f]+)?)*$/;
const MAX_FONTS = 40;
const TYPES = { css: 'text/css', woff2: 'font/woff2', woff: 'font/woff', ttf: 'font/ttf', otf: 'font/otf' };
const FORMATS = { woff2: 'woff2', woff: 'woff', ttf: 'truetype', otf: 'opentype' };

const cleanFile = (f) => {
  if (typeof f !== 'string') return null;
  const parts = f.replace(/\\/g, '/').split('/').filter(Boolean);
  return parts.length && parts.every((p) => FILE_PART.test(p) && p !== '..' && p !== '.') ? parts.join('/') : null;
};
const cleanFamily = (f) => (typeof f === 'string' && f.trim() && f.length <= 100 && !/[\x00-\x1f\x7f"\\;{}<>]/.test(f) ? f.trim() : null);

export function fontEntry(x) {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return null;
  const family = cleanFamily(x.family);
  if (!family) return null;
  if (x.package !== undefined) {
    const file = cleanFile(x.file ?? 'index.css');
    if (typeof x.package !== 'string' || !PACKAGE_NAME.test(x.package) || !file || !/\.css$/i.test(file)) return null;
    return { family, package: x.package, file };
  }
  const src = Array.isArray(x.src) ? x.src.map(cleanFile) : [];
  if (!src.length || src.some((s) => !s || !FONT_FILE.test(s))) return null;
  const out = { family, src };
  for (const [key, re] of [['weight', WEIGHT], ['style', STYLE], ['unicodeRange', RANGE]]) {
    if (x[key] === undefined) continue;
    if (typeof x[key] !== 'string' || !re.test(x[key].trim())) return null;
    out[key] = x[key].trim();
  }
  return out;
}

export function fontsOf(raw) {
  const list = raw?.$extensions?.fonts;
  return Array.isArray(list) ? list.map(fontEntry).filter(Boolean).slice(0, MAX_FONTS) : [];
}

export function checkedFonts(list) {
  if (list === null) return [];
  if (!Array.isArray(list)) throw new Error('The tokens.json patch has "fonts" that is not a list. Send a list of fonts, or [] to clear them.');
  if (list.length > MAX_FONTS) throw new Error(`The tokens.json patch has ${list.length} fonts; at most ${MAX_FONTS} are kept.`);
  return list.map((x, i) => {
    const got = fontEntry(x);
    if (!got) throw new Error(`The tokens.json patch's font ${i + 1} is not a font: give {"family", "package", "file"} for a package's stylesheet, or {"family", "src": ["path/in/the/repository.woff2"]} with optional "weight", "style" and "unicodeRange".`);
    return got;
  });
}

const urlPath = (p) => p.split('/').map(encodeURIComponent).join('/');

export function fontsCss(fonts, base = '/api/fonts') {
  const imports = [];
  const faces = [];
  for (const f of fonts || []) {
    if (f.package) {
      imports.push(`@import url("${base}/package/${f.package}/${urlPath(f.file)}");`);
      continue;
    }
    const src = f.src.map((s) => `url("${base}/repo/${urlPath(s)}") format("${FORMATS[s.split('.').pop().toLowerCase()]}")`).join(', ');
    const more = [f.weight && `font-weight: ${f.weight};`, f.style && `font-style: ${f.style};`, f.unicodeRange && `unicode-range: ${f.unicodeRange};`].filter(Boolean);
    faces.push(`@font-face { font-family: "${f.family}"; src: ${src}; ${[...more, 'font-display: swap;'].join(' ')} }`);
  }
  return [...imports, ...faces].map((l) => `${l}\n`).join('');
}

function insideDir(dir, p) {
  const rel = path.relative(dir, p);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

function realInside(dir, file) {
  try {
    const base = fs.realpathSync.native(dir);
    const real = fs.realpathSync.native(file);
    return insideDir(base, real) && fs.statSync(real).isFile() ? real : null;
  } catch {
    return null;
  }
}

export function fontPackageDir(name, repo) {
  if (!PACKAGE_NAME.test(name)) return null;
  const tried = [];
  for (let dir = repo ? path.resolve(repo) : null; dir; ) {
    tried.push(path.join(dir, 'node_modules', name));
    const up = path.dirname(dir);
    dir = up === dir ? null : up;
  }
  for (const dir of nodeModulesDirs(PROJECT)) tried.push(path.join(dir, name));
  return tried.find((d) => fs.existsSync(path.join(d, 'package.json'))) ?? null;
}

export function fontsNotFound(fonts, repo) {
  const lost = (font) => {
    if (font.package) {
      const dir = fontPackageDir(font.package, repo);
      if (!dir) return `${font.family}: the package ${font.package} is not installed`;
      return realInside(dir, path.resolve(dir, font.file)) ? '' : `${font.family}: ${font.package} has no ${font.file}`;
    }
    if (!repo) return `${font.family}: no app is linked to find ${font.src.join(' or ')} in`;
    const gone = font.src.filter((file) => !realInside(repo, path.resolve(repo, file)));
    return gone.length ? `${font.family}: there is no ${gone.join(' or ')}` : '';
  };
  return fonts.map(lost).filter(Boolean);
}

export const fontFile = (rel, where) => fontPlace(rel, where)?.file ?? null;

export function fontBeside({ home, file }, name) {
  for (const spelled of [name, decoded(name)]) {
    const font = spelled && !spelled.includes('\0') && FONT_FILE.test(spelled) ? realInside(home, path.resolve(path.dirname(file), spelled)) : null;
    if (font && FONT_FILE.test(font)) return font;
  }
  return null;
}

function decoded(name) {
  try {
    return decodeURIComponent(name);
  } catch {
    return null;
  }
}

const placeIn = (home, name) => {
  const file = realInside(home, path.resolve(home, name));
  return file ? { home, file } : null;
};

export function fontPlace(rel, { fonts, repo, fontsAt }) {
  let parts = String(rel || '').split('/').map((p) => decoded(p) ?? '\\');
  if (parts.some((p) => /[\\/\0]/.test(p))) return null;
  let listed = fonts || [];
  if (parts[0] === 'at') {
    if (!/^v[0-9]+$/.test(parts[1] || '') || typeof fontsAt !== 'function') return null;
    try {
      listed = fontsAt(parts[1]) || [];
    } catch {
      return null;
    }
    parts = parts.slice(2);
  }
  if (!SERVED.test(parts.at(-1) || '')) return null;
  if (parts[0] === 'package') {
    const scoped = parts[1]?.startsWith('@');
    const name = parts.slice(1, scoped ? 3 : 2).join('/');
    const file = cleanFile(parts.slice(scoped ? 3 : 2).join('/'));
    if (!file || !listed.some((f) => f.package === name)) return null;
    const dir = fontPackageDir(name, repo);
    return dir ? placeIn(dir, file) : null;
  }
  if (parts[0] === 'repo' && repo) {
    const file = cleanFile(parts.slice(1).join('/'));
    if (!file || !listed.some((f) => f.src?.includes(file))) return null;
    return placeIn(repo, file);
  }
  return null;
}

export function serveFont(req, res, where) {
  const url = new URL(req.url, 'http://localhost');
  const full = fontFile(url.pathname.slice('/api/fonts/'.length), where);
  if (!full) {
    res.statusCode = 404;
    res.end();
    return;
  }
  let stat;
  try {
    stat = fs.statSync(full);
  } catch {
    res.statusCode = 404;
    res.end();
    return;
  }
  const etag = `"${stat.size.toString(36)}-${Math.floor(stat.mtimeMs).toString(36)}"`;
  res.setHeader('Content-Type', TYPES[full.split('.').pop().toLowerCase()]);
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('ETag', etag);
  if (req.headers?.['if-none-match'] === etag) {
    res.statusCode = 304;
    res.end();
    return;
  }
  fs.createReadStream(full).on('error', () => res.destroy()).pipe(res);
}
