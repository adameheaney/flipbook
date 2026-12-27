import fs from 'node:fs';
import path from 'node:path';
import { GLOBAL_STYLE } from '../scan/entryStyles.js';
import { resolverFor } from '../scan/resolve.js';
import { within } from '../paths.js';
import { appFile, appImports, appPreview, standInFor } from './files.js';

const NOT_STYLES = /\/\*[\s\S]*?\*\/|@charset[^;]*;|@font-face\s*\{[^}]*\}|@import\s+(?:url\(\s*)?(["']?)[^"')]*font[^"')]*\1\s*\)?[^;]*;/gi;
const VANILLA = /\.css\.[cm]?[jt]s$/i;
const STYLE_PACKAGE = /css|style/i;
const OWN_STYLE_TAG = /<(?:style|link)\b|createElement\(\s*["'](?:style|link)["']|adoptedStyleSheets/;

const textOf = (file) => {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return '';
  }
};
const hasStyles = (file) => textOf(file).replace(NOT_STYLES, '').trim() !== '';

function loadsStyles(files, { app, root, scan }) {
  const home = appFile(root, '');
  const tagged = (file) => within(home, file) && OWN_STYLE_TAG.test(textOf(file));
  if (files.some(tagged)) return true;
  const starts = files.map((file) => ({ code: textOf(file), from: file }));
  for (const { spec, file } of appImports(starts, { app, root, resolve: resolverFor(scan) })) {
    if (file ? VANILLA.test(file) || (GLOBAL_STYLE.test(file) && hasStyles(file)) || tagged(file) : STYLE_PACKAGE.test(spec) && !/fontsource/i.test(spec)) return true;
  }
  return false;
}

export function stylesNotLoaded({ app, root, scan, component = '' }) {
  const preview = app && scan ? appPreview(root) : null;
  if (!preview) return [];
  const sheets = scan.entryStyles.filter((rel) => hasStyles(path.join(app, rel)));
  if (!sheets.length) return [];
  const at = component && path.join(app, component);
  return loadsStyles([preview, ...(at ? [standInFor(at, { app, root }) ?? at] : [])], { app, root, scan }) ? [] : sheets;
}
