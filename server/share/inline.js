import fs from 'node:fs';
import path from 'node:path';
import { appPublicFile, workspaceAsset } from '../compile/routes.js';
import { dataUrlOf } from '../compile/css.js';
import { fontBeside, fontFile, fontPlace } from '../fonts.js';

export const MOST_FILE_BYTES = 20 * 1024 * 1024;
const FILE = String.raw`\.(?:svg|png|jpe?g|gif|webp|avif|ico|woff2?|ttf|otf|mp4|webm)`;
const QUOTED = new RegExp(String.raw`(\(\s*)?(["'\`])(\/(?!\/)(?:(?!\2)[^\\\n<>]|\\.){1,600}?${FILE})(\?(?:(?!\2)[^\\\n#])*)?(#(?:(?!\2)[^\\\n])*)?\2`, 'gi');
const BARE = new RegExp(String.raw`(?<=["'\`]|\(\s*|,\s*)\/(?!\/)[^\s"'\`()<>\\,?#]+${FILE}(?:\?[^\s"'\`()<>\\,#]*)?(#[^\s"'\`()<>\\,]*)?(?=\s*\)|\s+[\d.]+[wx]\b|["'\`])`, 'gi');
const FACE = /@font-face\s*\{[^}]*\}/gi;
const FONT_IMPORT = /@import\s+url\("(\/api\/fonts\/[^"]+)"\);\n?/g;
const FONT_URL = /url\("(\/api\/fonts\/[^"]+)"\)/g;
const CSS_URL = /url\(\s*(["']?)(?!data:|https?:|\/|#)([^"')]+)\1\s*\)/gi;

function nameIn(at) {
  const name = path.posix.basename(at);
  try {
    return decodeURI(name);
  } catch {
    return name;
  }
}

export function inlineFiles(text, missing = new Set(), find = (at) => workspaceAsset(at) ?? appPublicFile(at)) {
  const dataOf = (at) => {
    const file = find(at);
    return file && fs.statSync(file).size <= MOST_FILE_BYTES ? dataUrlOf(file) : null;
  };
  const lose = (at) => void missing.add(nameIn(at));
  return text.replace(QUOTED, (whole, inUrl = '', quote, address, _query, hash = '') => {
    const at = address.replace(/\\(.)/g, '$1');
    if (hash && !inUrl && /\.svg$/i.test(at)) return lose(at), whole;
    const data = dataOf(at);
    if (data) return `${inUrl}${quote}${data}${hash}${quote}`;
    if (!/\s/.test(at)) lose(at);
    return whole;
  }).replace(BARE, (whole, hash = '') => {
    const at = whole.replace(/[?#].*$/, '');
    if (hash && /\.svg$/i.test(at)) return whole;
    const data = dataOf(at);
    if (data) return `${data}${hash}`;
    lose(at);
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
  const under = (url) => url.slice('/api/fonts/'.length);
  const at = (url) => fontFile(under(url), where);
  const imported = (url) => {
    const place = fontPlace(under(url), where);
    if (!place) return '';
    return neededFaces(fs.readFileSync(place.file, 'utf8'), letters).replace(CSS_URL, (whole, _quote, rel) => {
      const font = fontBeside(place, rel.trim().replace(/[?#].*$/, ''));
      return font ? `url("${dataUrlOf(font)}")` : whole;
    });
  };
  return css.replace(FONT_IMPORT, (_whole, url) => imported(url)).replace(FONT_URL, (whole, url) => {
    const file = at(url);
    return file ? `url("${dataUrlOf(file)}")` : whole;
  });
}
