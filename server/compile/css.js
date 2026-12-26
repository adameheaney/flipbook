import fs from 'node:fs';
import path from 'node:path';
import { readStamped, stampOf } from '../fileStamp.js';
import { key, inside, within, readText } from './paths.js';
import { MEDIA_TYPES } from '../mediaTypes.js';
import { slash } from '../paths.js';

const MIME = { js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json', pdf: 'application/pdf', wasm: 'application/wasm', ...MEDIA_TYPES };
export const dataUrlOf = (file) => `data:${MIME[path.extname(file).slice(1).toLowerCase()] || 'application/octet-stream'};base64,${readStamped(file, (f) => fs.readFileSync(f).toString('base64'), 'base64').value}`;

export const ASSET = /\.(?:svg|png|jpe?g|gif|webp|avif|ico|woff2?|ttf|otf|mp4|webm)$/i;

const CSS_IMPORT = /\/\*[\s\S]*?\*\/|@import\s+(?:url\(\s*(["']?)([^"')]+)\1\s*\)|(["'])([^"']+)\3)\s*([^;]*);/g;
const CSS_URL = /url\(\s*(?:(["'])((?:(?!\1)[^\n])+)\1|([^"')]+))\s*\)/g;
const KEEP_URL = /^(?:[a-z][\w+.-]*:|\/|#)/i;

const BARE_CSS = /^(?:@[\w.-]+\/)?[\w][\w.-]*\/[^?#]+\.css$/i;

function cssTarget(file, spec, packages) {
  const near = path.resolve(path.dirname(file), spec.replace(/[?#].*$/, ''));
  if (BARE_CSS.test(spec) && !spec.startsWith('.') && !fs.existsSync(near)) {
    for (const dir of packages) {
      const at = path.join(dir, ...spec.split('/'));
      if (fs.existsSync(at)) return at;
    }
  }
  return near;
}

const LAYER = /^layer(?:\(\s*([^)]*?)\s*\))?(?=\s|$)\s*/i;

function underConditions(css, conditions) {
  let left = conditions;
  let out = css;
  const layer = LAYER.exec(left);
  if (layer) {
    left = left.slice(layer[0].length);
    out = `@layer ${layer[1] ? `${layer[1]} ` : ''}{\n${out}\n}`;
  }
  if (/^supports\(/i.test(left)) {
    let end = left.indexOf('(');
    for (let depth = 0; end < left.length; end++) {
      if (left[end] === '(') depth += 1;
      else if (left[end] === ')' && !--depth) break;
    }
    const asked = left.slice('supports('.length, end).trim();
    left = left.slice(end + 1).trim();
    out = `@supports ${/^(?:\(|not\b|selector\()/i.test(asked) ? asked : `(${asked})`} {\n${out}\n}`;
  }
  return left ? `@media ${left} {\n${out}\n}` : out;
}

export function designCss(file, { root, base, inputs = new Map(), seen = new Set(), allow = () => false, packages = [], text: given = null } = {}) {
  seen.add(key(file));
  inputs.set(file, stampOf(file));
  const imports = [];
  const text = (given ?? readText(file)).replace(CSS_IMPORT, (whole, _q1, url1, _q3, url2, conditions) => {
    if (whole.startsWith('/*')) return whole;
    const spec = String(url1 ?? url2 ?? '').trim();
    const target = KEEP_URL.test(spec) ? null : cssTarget(file, spec, packages);
    if (target && root && !within(root, target) && !allow(target)) return '';
    if (target && /\.css$/i.test(target) && !fs.existsSync(target)) inputs.set(target, stampOf(target));
    if (!target || !/\.css$/i.test(target) || !fs.existsSync(target)) {
      imports.push(whole);
      return '';
    }
    if (seen.has(key(target))) return '';
    const inner = designCss(target, { root, base, inputs, seen, allow, packages });
    imports.push(...inner.imports);
    return underConditions(inner.body, conditions.trim());
  });
  const body = text.replace(CSS_URL, (whole, q, quoted, bare) => {
    const value = (quoted ?? bare).trim();
    if (KEEP_URL.test(value)) return whole;
    const tail = value.match(/[?#].*$/)?.[0] ?? '';
    const target = path.resolve(path.dirname(file), value.slice(0, value.length - tail.length));
    const mark = q || '"';
    if (root && !inside(root, target) && ASSET.test(target)) inputs.set(target, stampOf(target));
    if (root && !inside(root, target)) return allow(target) && ASSET.test(target) && fs.existsSync(target) ? `url(${mark}${dataUrlOf(target)}${mark})` : whole;
    if (!root) return whole;
    return `url(${mark}${base}/${encodeURI(slash(path.relative(root, target)))}${tail}${mark})`;
  });
  return { imports, body, inputs };
}

export const cssText = ({ imports, body }) => [...new Set(imports)].concat(body).join('\n');
