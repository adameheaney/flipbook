import fs from 'node:fs';
import path from 'node:path';
import { appPublicFile, workspaceAsset } from '../compile/routes.js';
import { dataUrlOf } from '../compile/css.js';
import { fontFile } from '../fonts.js';

export const MOST_FILE_BYTES = 20 * 1024 * 1024;
const ADDRESS = /(?<=["'`(\s,])\/(?!\/)[^\s"'`()<>\\,?#]+\.(?:svg|png|jpe?g|gif|webp|avif|ico|woff2?|ttf|otf|mp4|webm)(?:\?[^\s"'`()<>\\,#]*)?(#[^\s"'`()<>\\,]*)?(?=["'`)\s,])/gi;
const FACE = /@font-face\s*\{[^}]*\}/gi;
const FONT_IMPORT = /@import\s+url\("(\/api\/fonts\/[^"]+)"\);\n?/g;
const FONT_URL = /url\("(\/api\/fonts\/[^"]+)"\)/g;
const CSS_URL = /url\(\s*(["']?)(?!data:|https?:|\/|#)([^"')]+)\1\s*\)/gi;

export function inlineFiles(text, missing = new Set(), find = (at) => workspaceAsset(at) ?? appPublicFile(at)) {
  return text.replace(ADDRESS, (whole, hash = '') => {
    const at = whole.replace(/[?#].*$/, '');
    const file = find(at);
    if (file && fs.statSync(file).size <= MOST_FILE_BYTES) return `${dataUrlOf(file)}${hash}`;
    missing.add(path.posix.basename(at));
    return whole;
  });
}

export function lettersIn(texts) {
  const seen = new Set();
  for (let c = 0x20; c < 0x7f; c++) seen.add(c);
  for (const text of texts) {
    for (const letter of text) seen.add(letter.codePointAt(0));
    for (const [, long, short] of text.matchAll(/\\u(?:\{([\da-f]{1,6})\}|([\da-f]{4}))/gi)) seen.add(parseInt(long ?? short, 16));
  }
  return [...seen];
}

const spans = (range) => range.split(',').map((part) => {
  const [from, to] = part.trim().replace(/^u\+/i, '').split('-');
  return [parseInt(from.replaceAll('?', '0'), 16), parseInt((to ?? from).replaceAll('?', 'f'), 16)];
});

export const neededFaces = (css, letters) => css.replace(FACE, (face) => {
  const range = /unicode-range\s*:\s*([^;}]+)/i.exec(face)?.[1];
  return !range || spans(range).some(([from, to]) => letters.some((c) => c >= from && c <= to)) ? face : '';
});

export function inlineFonts(css, where, letters) {
  const at = (url) => fontFile(url.slice('/api/fonts/'.length), where);
  const imported = (url) => {
    const file = at(url);
    if (!file) return '';
    return neededFaces(fs.readFileSync(file, 'utf8'), letters).replace(CSS_URL, (whole, _quote, rel) => {
      const font = path.resolve(path.dirname(file), rel.replace(/[?#].*$/, ''));
      return fs.existsSync(font) ? `url("${dataUrlOf(font)}")` : whole;
    });
  };
  return css.replace(FONT_IMPORT, (_whole, url) => imported(url)).replace(FONT_URL, (whole, url) => {
    const file = at(url);
    return file ? `url("${dataUrlOf(file)}")` : whole;
  });
}
