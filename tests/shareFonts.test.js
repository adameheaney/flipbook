import { TMP } from './setup.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { inlineFonts, lettersIn } from '../server/share/inline.js';

const HOME = path.join(TMP, 'share-fonts');
const APP = path.join(HOME, 'project');
const put = (rel, text) => {
  const file = path.join(HOME, ...rel.split('/'));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};

const packedFrom = (pack, sheet = 'index.css') => {
  const css = inlineFonts(`@import url("/api/fonts/package/${pack}/${sheet}");\n`, { fonts: [{ family: 'Some', package: pack, file: sheet }], repo: APP }, lettersIn([]));
  return [...css.matchAll(/base64,([^"]+)/g)].map((m) => Buffer.from(m[1], 'base64').toString());
};

test('a shared page packs the fonts of ordinary packages', () => {
  const icons = 'project/node_modules/icons';
  put(`${icons}/package.json`, '{ "name": "icons" }');
  put(`${icons}/webfonts/solid.woff2`, 'solid');
  put(`${icons}/webfonts/old.eot`, 'old');
  put(`${icons}/css/all.css`, "@font-face { src: url(../webfonts/old.eot?#iefix), url( '../webfonts/solid.woff2?v=6' ); }\n");
  assert.deepEqual(packedFrom('icons', 'css/all.css'), ['solid']);
  const spaced = 'project/node_modules/spaced';
  put(`${spaced}/package.json`, '{ "name": "spaced" }');
  put(`${spaced}/Some Variable[wght].woff2`, 'spaced');
  put(`${spaced}/index.css`, '@font-face { src: url("./Some Variable[wght].woff2"); }\n@font-face { src: url("./Some%20Variable[wght].woff2"); }\n');
  assert.deepEqual(packedFrom('spaced'), ['spaced', 'spaced']);
});

test('a shared page packs only font files from inside the font\'s package', () => {
  put('private/hidden-name.txt', 'private text');
  put('project/.git/config', 'private text');
  const font = 'project/node_modules/@some/font';
  put(`${font}/package.json`, '{ "name": "@some/font" }');
  put(`${font}/files/a.woff2`, 'font bytes');
  put(`${font}/secret.txt`, 'private text');
  put(`${font}/index.css`, '@font-face { src: url(./files/a.woff2); }\n.b { background: url(../../../../private/hidden-name.txt); }\n.c { background: url("./secret.txt"); }\n.d { background: url(../../../.git/config); }\n');
  const css = inlineFonts('@import url("/api/fonts/package/@some/font/index.css");\n', { fonts: [{ family: 'Some', package: '@some/font', file: 'index.css' }], repo: APP }, lettersIn([]));
  const packed = [...css.matchAll(/base64,([^"]+)/g)].map((m) => Buffer.from(m[1], 'base64').toString());
  assert.deepEqual(packed, ['font bytes']);
});
