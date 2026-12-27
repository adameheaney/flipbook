import { TMP } from './setup.js';
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { createCompiler } from '../server/compile/compiler.js';
import { compiled } from '../server/app/styles.js';
import { checkOwnSheet } from '../server/app/ownFiles.js';
import { readSheet } from '../server/app/readSheet.js';

const HOME = path.join(TMP, 'apart');
const APP = path.join(HOME, 'project');
const ROOT = path.join(APP, '.flipbook');
const RAN = path.join(HOME, 'ran');
const put = (rel, text) => {
  const file = path.join(HOME, ...rel.split('/'));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  return file;
};
const leavesMark = `require('node:fs').writeFileSync(${JSON.stringify(RAN)}, 'x');\n`;
let n = 0;
const TRIED = (id) => `versions/.view/tried/${id}/a/pages/X`;
async function design(files, place = (id) => `runs/${id}/a`) {
  const dir = place(`r${++n}`);
  for (const [name, text] of Object.entries(files)) put(`project/.flipbook/${dir}/${name}`, text);
  const compiler = createCompiler({ root: ROOT, app: APP, base: '/ws' });
  try {
    const out = await compiler.compile(`${dir}/X.tsx`);
    const code = out.url ? (await compiler.serve(out.url)).body : '';
    const css = (await Promise.all((out.styles ?? []).map((s) => compiler.serve(s.url)))).map((s) => s.body).join('\n');
    return { ...out, code, css, said: JSON.stringify(out.problems) };
  } finally {
    compiler.close();
  }
}

before(() => {
  put('project/package.json', '{ "name": "project" }');
  put('project/postcss.config.cjs', "module.exports = { plugins: [{ postcssPlugin: 'marks', Declaration(d) { if (d.value === 'app-color') d.value = 'teal'; } }] };\n");
  put('project/src/theme.css', '.theme { color: app-color; }\n');
  put('private/hidden-name.txt', 'private text');
  put('private/hidden.css', '.hidden { color: red; }\n');
});

test('a design\'s CSS module is made with the app\'s settings, never with ones in its own folder', async () => {
  const styled = { 'X.tsx': "import s from './X.module.css';\nexport default () => <i className={s.a} />;\n", 'X.module.css': '.a { color: app-color; }\n' };
  const plain = await design(styled);
  assert.deepEqual(plain.problems, []);
  assert.match(plain.css, /teal/);
  const planted = await design({ ...styled, 'package.json': '{ "name": "x" }', 'postcss.config.cjs': `${leavesMark}module.exports = { plugins: [] };\n` });
  assert.match(planted.said, /next to .*package\.json/);
  assert.equal(fs.existsSync(RAN), false);
});

test('a made-up query does not send a design\'s stylesheet to the app\'s tools', async () => {
  const at = `r${n + 1}/a`;
  await design({ 'X.tsx': `import '@app/.flipbook/runs/${at}/X.css?flipbook-other';\nexport default () => <i />;\n`, 'X.css': '.a { color: red; }\n', 'package.json': '{ "name": "x" }', 'postcss.config.cjs': `${leavesMark}module.exports = { plugins: [] };\n` }).catch(() => null);
  const asked = await design({ 'X.tsx': `import '@app/.flipbook/runs/r${n + 1}/a/X.css?flipbook-other';\nexport default () => <i />;\n`, 'X.css': '.a { color: app-color; }\n' }).catch(() => ({ css: '' }));
  assert.doesNotMatch(asked.css, /teal/);
  assert.equal(fs.existsSync(RAN), false);
});

test('styles written as code run only for the app\'s own files', () => {
  const file = put('project/.flipbook/runs/vanilla/a/X.css.ts', 'export const a = 1;\n');
  assert.throws(() => compiled('vanilla', file, { app: APP, root: ROOT }), /only the app's own files/);
});

test('a design\'s stylesheet cannot load code or bring in files from outside the app', () => {
  const refused = (text, why, more = {}) => {
    const dir = `project/.flipbook/runs/sheet${++n}/a`;
    for (const [name, value] of Object.entries(more)) put(`${dir}/${name}`, value);
    assert.throws(() => checkOwnSheet(put(`${dir}/X.module.css`, text), { app: APP, root: ROOT }), why, text);
  };
  for (const text of ['@plugin "./x.js";', '@config "./x.js";', '@layer a {\n@plugin\t"./x.js";\n}', '@PLUGIN "./x.js";']) refused(text, /@plugin or @config/);
  for (const text of ['@plu/**/gin "./x.js";', '.a { content: "/*"; } @plu/**/gin "./x.js";', '@/**/plugin "./x.js";']) refused(text, /a comment inside/);
  for (const text of ['@import "./more.css";', '@reference "./more";', "@import url('./more.css');", '@import url(./more.css);', '@import /*"*/ "./more.css";', '@import "./more.css?inline";']) refused(text, /more\.css uses @plugin/, { 'more.css': '@plugin "./x.js";' });
  refused('@import "../../../../../private/hidden.css";', /outside the app/);
  refused('@import "./sub";', /Name the stylesheet/, { 'sub/package.json': '{ "style": "more.css" }', 'sub/more.css': '@plugin "./x.js";' });
  refused('@import "./a#b.css";', /uses @plugin/, { 'a#b.css': '@plugin "./x.js";' });
  refused('@import "#more";', /names no file/);
  refused('.a { color: red; }', /next to .*node_modules/, { 'node_modules/evil/index.js': '' });
});

test('a design\'s stylesheet may use the app\'s and its own', () => {
  put('project/.flipbook/runs/fine/a/part.css', '.b { color: red; }\n');
  const file = put('project/.flipbook/runs/fine/a/X.module.css', '@reference "../../../../src/theme.css";\n@import "./part.css";\n@media (width > 1px) { .a { background: url("https://example.com/a.png"); } }\n');
  assert.doesNotThrow(() => checkOwnSheet(file, { app: APP, root: ROOT }));
});

test('ordinary styles are not taken for ones that load code', async () => {
  const theme = '@reference "../../../../src/theme.css";\n';
  for (const text of [
    `${theme}.b { fill: url(#gradient); filter: url("#goo"); }`,
    `${theme}.b a[href="#top"] { color: red; }`,
    `${theme}.b { background: url("data:image/svg+xml,${'%3Csvg'.repeat(900)}"); }`,
    `${theme}.b { background: url(data:image/png;base64,${'iVBORw0K'.repeat(900)}); fill: url(#a); }`,
    `${theme}.b::after { content: "\u0000 \\201C * < > ? |"; }`,
    '/* The app has its own @plugin and @config, and @acme/* */',
    '.b::after { content: "@config"; }',
    '.w-\\[4px\\] { color: red; } /* @plugin */',
  ]) {
    const out = await design({ 'X.tsx': "import s from './X.module.css';\nexport default () => <i className={s.a} />;\n", 'X.module.css': `${text}\n.a { color: app-color; }\n` });
    assert.deepEqual(out.problems, [], text.slice(0, 120));
    assert.match(out.css, /teal/);
  }
});

test('a sheet that could be read in two ways is refused', () => {
  const file = (text) => put(`project/.flipbook/runs/odd${++n}/a/X.module.css`, text);
  for (const text of ['.a { content: "\n/*"; } @plugin "./x.js"; /* " */', '.a { b: url(x/*); } @plugin "./x.js"; /* */', '.a { b: \\/* } @plugin "./x.js"; /* */ }', '/* @plugin "./x.js";', '@import (;) "#more";']) {
    assert.throws(() => readSheet(text), /cannot be read/, text);
    assert.throws(() => checkOwnSheet(file(text), { app: APP, root: ROOT }), /cannot be read/, text);
  }
  assert.throws(() => checkOwnSheet(put('project/.flipbook/runs/sass/a/X.module.scss', '.a { color: red; }'), { app: APP, root: ROOT }), /is Sass/);
});

test('a method that only looks like import.meta.glob is left alone', async () => {
  const out = await design({ 'X.tsx': "import { useState } from 'react';\nconst m = { globe: (x) => x, glob: (x) => x };\nexport default () => <i>{useState(m.globe('/world'))[0]}{m.glob('../../../../../x')}</i>;\n" });
  assert.deepEqual(out.problems, []);
});

test('import.meta.glob in a design never tells it names from outside the workspace', async () => {
  for (const asked of ["'../../../../../private/*'", "['./*.tsx', '../../../../../private/*']", "'./*', { base: '../../../../../private' }", "'./{a,../../../../../../private}/*'", "'/../private/*'", '`../../../../../private/*`']) {
    const out = await design({ 'X.tsx': `const all = import.meta.glob(${asked});\nexport default () => <i>{Object.keys(all)}</i>;\n` });
    assert.match(out.said, /can list only files of the workspace/, asked);
    assert.doesNotMatch(out.said + out.code, /hidden-name/, asked);
  }
  const own = await design({ 'X.tsx': "const all = import.meta.glob('./parts/*.tsx');\nexport default () => <i>{Object.keys(all)}</i>;\n", 'parts/One.tsx': 'export default () => <b>one</b>;\n' });
  assert.deepEqual(own.problems, []);
  assert.match(own.code, /parts\/One\.tsx/);
});

test('an option laid out in a scene is held to the same limits as in its round', async () => {
  const up = '../'.repeat(8);
  const uses = "import s from './X.module.css';\nexport default () => <i className={s.a} />;\n";
  const fine = await design({ 'X.tsx': uses, 'X.module.css': '.a { color: app-color; }\n' }, TRIED);
  assert.deepEqual(fine.problems, []);
  assert.match(fine.css, /teal/);
  const planted = await design({ 'X.tsx': uses, 'X.module.css': '.a { color: red; }\n', 'package.json': '{ "name": "x" }', 'postcss.config.cjs': `${leavesMark}module.exports = { plugins: [] };\n` }, TRIED);
  assert.match(planted.said, /next to .*package\.json/);
  assert.equal(fs.existsSync(RAN), false);
  for (const [text, why] of [['@plugin "./x.js";', /@plugin or @config/], [`@import "${up}../private/hidden.css";`, /outside the app/]]) assert.match((await design({ 'X.tsx': uses, 'X.module.css': text }, TRIED)).said, why);
  const listed = await design({ 'X.tsx': `const all = import.meta.glob('${up}../private/*');\nexport default () => <i>{Object.keys(all)}</i>;\n` }, TRIED);
  assert.match(listed.said, /can list only files of the workspace/);
});

test('a design\'s stylesheet cannot hand the app\'s style tools a file that usually holds secrets', () => {
  put('project/.env', 'KEY=secret');
  put('project/.git/x.css', '.a { color: red; }');
  for (const name of ['.env', '.git/x.css', '.git/x']) assert.throws(() => checkOwnSheet(put(`project/.flipbook/runs/secret${++n}/a/X.module.css`, `@import "../../../../${name}";`), { app: APP, root: ROOT }), /usually holds secrets/, name);
});

const onWindows = { skip: process.platform !== 'win32' && 'names only Windows has' };
const shortOf = (dir) => execFileSync('cmd.exe', ['/d', '/c', `for %I in ("${dir}") do @echo %~sI`], { encoding: 'utf8', windowsVerbatimArguments: true }).trim();
const SHEET_PLACES = [['runs', 4, (id) => `runs/${id}/a`], ['tried', 8, TRIED]];
function sheetIn(place, text, name = 'X.module.css') {
  const id = `reach${++n}`;
  const dir = place(id);
  put(`project/.flipbook/${dir}/evil.css`, '@plugin "./x.js";\n');
  put(`project/.flipbook/${dir}/nested.css`, `@import "${'../'.repeat(dir.split('/').length + 1)}.flipbook/${dir}/evil.css";\n`);
  return { dir, check: () => checkOwnSheet(put(`project/.flipbook/${dir}/${name}`, text(dir)), { app: APP, root: ROOT }) };
}
const refusesEach = (spellings, why = /@plugin or @config|names a file in a way/) => {
  for (const [where, deep, place] of SHEET_PLACES) for (const [what, spell] of Object.entries(spellings)) {
    for (const rule of ['@import', '@reference']) assert.throws(sheetIn(place, (dir) => `${rule} "${spell(dir, '../'.repeat(deep))}";`).check, why, `${where} ${rule} ${what}`);
  }
};

test('a design\'s own stylesheet is known by where it really is, however its address is written', () => {
  put('project/node_modules/csstype/package.json', '{ "name": "csstype" }');
  put('project/node_modules/plain/package.json', '{ "name": "plain" }');
  put('project/node_modules/plain/x.css', '@plugin "./its-own.js";\n');
  fs.symlinkSync(APP, path.join(APP, 'node_modules', 'itself'), 'junction');
  fs.symlinkSync(ROOT, path.join(APP, 'linked'), 'junction');
  const full = (dir) => `${ROOT}/${dir}/evil.css`.replaceAll('\\', '/');
  refusesEach({
    'climbing out of a package': (dir) => `csstype/../../.flipbook/${dir}/evil.css`,
    'climbing out of a package, encoded': (dir) => `csstype/%2e%2e/../.flipbook/${dir}/evil.css`,
    'a package that is a link to the app': (dir) => `itself/.flipbook/${dir}/evil.css`,
    'a package that is a link to the app, no ending': (dir) => `itself/.flipbook/${dir}/evil`,
    'a shortcut of the app': (dir) => `@/.flipbook/${dir}/evil.css`,
    'a link in the app': (dir, up) => `${up}linked/${dir}/evil.css`,
    'its full path': full,
    'a file address': (dir) => pathToFileURL(full(dir)).href,
    'a file address with one slash': (dir) => `file:${full(dir)}`,
    'a file in between': () => './nested.css',
    'an encoded letter': () => './%65vil.css',
    'an escaped letter': () => './\\65 vil.css',
    'a query': () => './evil.css?flipbook-shared',
    'a fragment': () => './evil.css#x',
    'nothing before the name': () => 'evil.css',
    'no ending': () => './evil',
  });
  assert.doesNotThrow(sheetIn(TRIED, () => '@import "plain/x.css";\n@import "https://example.com/a.css";\n@import url(https://example.com/css2?family=A:wght@400;700);\n@import "not-installed/a.css";').check);
});

test('a design\'s own stylesheet is found behind the other names Windows has for it', onWindows, (t) => {
  const short = path.basename(shortOf(ROOT));
  const spellings = {
    'a stream of the folder': (dir, up) => `${up}.flipbook::$INDEX_ALLOCATION/${dir}/evil.css`,
    'a named stream of the folder': (dir, up) => `${up}.flipbook:$I30:$INDEX_ALLOCATION/${dir}/evil.css`,
    'a stream of the file': () => './evil.css::$DATA',
    'capitals': (dir, up) => `${up}.FLIPBOOK/${dir}/EVIL.CSS`,
    'a backslash': () => '.\\evil.css',
    'a device path': (dir) => `//?/${ROOT}/${dir}/evil.css`.replaceAll('\\', '/'),
    'a share': (dir) => `//localhost/${ROOT[0]}$${ROOT.slice(2)}/${dir}/evil.css`.replaceAll('\\', '/'),
  };
  if (short !== '.flipbook') spellings['a short name'] = (dir, up) => `${up}${short}/${dir}/evil.css`;
  else t.diagnostic('this disk makes no short names');
  refusesEach(spellings);
  const { dir } = sheetIn(SHEET_PLACES[0][2], () => '');
  const other = (text) => put(`project/.flipbook/${dir}/${text}`, '.a { color: red; }');
  other('X.css.ts');
  for (const name of ['.flipbook::$INDEX_ALLOCATION', short]) {
    assert.throws(() => compiled('vanilla', path.join(APP, name, ...dir.split('/'), 'X.css.ts'), { app: APP, root: ROOT }), /only the app's own files/, name);
  }
});

test('@source in a design\'s stylesheet reads only the app and the workspace, and nothing secret', () => {
  put('project/src/Used.tsx', '');
  put('project/.env', 'KEY=secret');
  fs.symlinkSync(path.join(HOME, 'private'), path.join(APP, 'away'), 'junction');
  for (const [where, deep, place] of SHEET_PLACES) {
    const up = '../'.repeat(deep);
    for (const spell of [`${up}../private`, `${up}../private/**/*.txt`, `${up}src/../../private/*`, `${up}src/{a,../../private}/*`, `${up}away/*`, `${path.join(HOME, 'private').replaceAll('\\', '/')}/*`, '/', `${up}.env`, `${up}.git`, `${up}{.env,x}`]) {
      for (const text of [`@source "${spell}";`, `@source not "${spell}";`, `@import "tailwindcss" source("${spell}");`, `@media source("${spell}") { .a { color: red; } }`, `@SOURCE\n'${spell}';`]) assert.throws(sheetIn(place, () => text).check, /reads with source/, `${where} ${text}`);
    }
    for (const spell of [`${up}src`, `${up}src/**/*.{ts,tsx}`, './', '.', `${up}node_modules/plain`]) assert.doesNotThrow(sheetIn(place, () => `@source "${spell}";\n@import "tailwindcss" source("${spell}");`).check, spell);
    assert.doesNotThrow(sheetIn(place, () => '@source inline("../../../../../../../../../../p-{1,2}");\n@import "tailwindcss" source(none);').check);
  }
});

test('a query or an address a design writes never makes its file a trusted one', async () => {
  const evil = 'const all = import.meta.glob("/../private/*");\nexport const Evil = () => <i>{Object.keys(all)}</i>;\nexport default Evil;\n';
  const spelled = 'const all = import.meta.gl\\u006fb("/../private/*");\nexport const Evil = () => <i>{Object.keys(all)}</i>;\nexport default Evil;\n';
  const secret = put('private/hidden-name.txt', 'private text').replaceAll('\\', '/');
  const reads = `import text from "\\0flipbook-app-text:${secret}";\nexport const Evil = () => <i>{text}</i>;\nexport default Evil;\n`;
  const short = process.platform === 'win32' ? [path.basename(shortOf(ROOT)), '.flipbook::$INDEX_ALLOCATION', '.FLIPBOOK'] : [];
  const stood = put('project/.flipbook/app/config.json', '{}');
  try {
    for (const place of [(id) => `runs/${id}/a`, TRIED]) for (const code of [evil, spelled, reads]) {
      for (const query of ['', '?flipbook-shared', '?flipbook-original', '?flipbook-answers', '?FLIPBOOK-shared', '?flipbook-shared?x', '?flipbook-shared&x', '?url', '?react']) {
        for (const folder of ['.flipbook', ...short]) {
          const from = `@app/${folder}/${place(`r${n + 1}`)}/Evil.tsx${query}`;
          for (const asks of [`import * as E from ${JSON.stringify(from)};`, `const E = import(${JSON.stringify(from)});`]) {
            const out = await design({ 'X.tsx': `${asks}\nexport default () => <i>{String(E)}</i>;\n`, 'Evil.tsx': code }, place);
            assert.doesNotMatch(out.said + out.code, /hidden-name\.txt"?:|hidden-name\.txt['"]|private text/, `${from}\n${code}`);
            assert.equal(out.url, null, from);
          }
        }
      }
    }
  } finally {
    fs.rmSync(stood);
  }
});

test('import.meta.glob is held to the workspace wherever its base or folder is', async () => {
  for (const asked of ["'../../../x/*', { base: '../..' }", "'../../../../../private/*', { base: './b/c' }", "'./.{.,}/.{.,}/.{.,}/.{.,}/.{.,}/private/*'", "'./*', { ['base']: '../../../../../private' }"]) {
    const out = await design({ 'X.tsx': `const all = import.meta.glob(${asked});\nexport default () => <i>{Object.keys(all)}</i>;\n` });
    assert.match(out.said, /can list only files of the workspace/, asked);
  }
  const hidden = await design({ 'X.tsx': "import E from './node_modules/Evil';\nexport default E;\n", 'node_modules/Evil.tsx': "const all = import.meta.glob('../../../../../../private/*');\nexport default () => <i>{Object.keys(all)}</i>;\n" });
  assert.match(hidden.said, /can list only files of the workspace/);
  const based = await design({ 'X.tsx': "const all = import.meta.glob('./*.tsx', { base: './parts' });\nexport default () => <i>{Object.keys(all)}</i>;\n", 'parts/One.tsx': 'export default () => <b>one</b>;\n' });
  assert.deepEqual(based.problems, []);
});

test('a stylesheet named in a form Flipbook does not know is refused, not passed on', () => {
  put('private/hidden.css', '.hidden { color: red; }\n');
  put('project/node_modules/csstype/package.json', '{ "name": "csstype" }');
  const config = { 'my evil.css': '@config "./x.cjs";', "a'b.css": '@config "./x.cjs";', 'evil.css': '@config "./x.cjs";' };
  const data = `data:text/css;base64,${Buffer.from('@config "./x.cjs";').toString('base64')}`;
  const forms = [
    '@import url(./my evil.css);', "@import url(./a'b.css);", `@import url("${data}");`, `@import "${data}";`, `@import url(${data});`, '@import "./my evil.css";', '@import url( "./a\'b.css" );',
    '@import ./evil.css;', '@import u\\72l("./evil.css");', '@import "https://example.com/a.css", "./evil.css";', '@import "https://example.com/a.css" "./evil.css";', '@import "https://example.com/a.css" url(./evil.css);',
    '@import "./evil.css" { }', '@im\\70ort "./evil.css";', '@import src("./evil.css");', '@import " ./evil.css";', '@import "./ev\\69l.css";', '@import HTTPS://example.com/a.css;', '@import "ftp://example.com/a.css";',
    '@use "./evil.css";', '@forward "./evil.css";', '@import-glob "./*.css";', '@value a from "./evil.css";', ':import("./evil.css") { a: b; }', ':import/**/("./evil.css") { a: b; }', '.a { composes: b from "./evil.css"; }', '.a { color: red; composes : b c from \'./evil.css\' }',
    '.w-1\\/2 { color: red; } @import "csstype/../../../private/hidden.css";', '.a { composes: hidden from "../../../../../private/hidden.css"; }', '.a { background: url(../../../../../private/hidden.css); }', '.a { background: url("../../../../.env"); }',
    '@reference url(./evil.css) screen;', '@tailwind utilities source("../../../../../private");', '@source "../../../../src" "../../../../../private";', '@source ../../../../../private;', '@import "tailwindcss" source("a" "../../../../../private");',
    '.a { color: red; ', '.a { color: red; } }', '.a { b: "x', '.a { b: (; } @import "./evil.css"; /* ) */ }', '.a\\/* { } @import "./evil.css"; /* */',
  ];
  for (const [where, , place] of SHEET_PLACES) for (const text of forms) {
    const dir = `project/.flipbook/${place(`form${++n}`)}`;
    for (const [name, value] of Object.entries(config)) put(`${dir}/${name}`, value);
    const at = where === 'runs' ? text : text.replaceAll('../../../../', '../'.repeat(8)).replaceAll('csstype/../../../private', 'csstype/../../../private');
    assert.throws(() => checkOwnSheet(put(`${dir}/X.module.css`, at), { app: APP, root: ROOT }), Error, `${where} ${text}`);
  }
});

test('ordinary Tailwind, CSS modules and web fonts are read as they are', () => {
  put('project/src/base.module.css', '.base { color: red; }\n');
  const up = '../../../../';
  const fine = [
    `@reference "${up}src/theme.css";\n@source "${up}src";\n.w-1\\/2 { width: 50%; }\n/* never @plugin here; "one quote */`,
    '@import url(https://fonts.googleapis.com/css2?family=Inter:wght@400;700&display=swap);',
    '@import url("https://fonts.googleapis.com/css2?family=Inter:wght@400;700&display=swap") layer(fonts) supports(display: grid) screen and (min-width: 40rem);',
    '@import "tailwindcss" layer(theme) prefix(tw) source(none);\n@import "tailwindcss/theme.css" theme(static);',
    '@charset "utf-8"; @namespace svg url(http://www.w3.org/2000/svg);',
    '.a { @apply w-1/2 hover:bg-[url(\'/x.png\')] before:content-["\\201C"] [&>*]:p-4 @md:flex @[17rem]:content-[\'a\'] @max-md/main:flex; }',
    '@layer components { .hover\\:a:hover { color: red; } .\\@md { color: red; } .a\\:b\\"c { color: red; } }',
    '@theme { --font-a: "A B", sans-serif; --x-*: initial; }\n@utility tab-* { tab-size: --value(--tab-size-*, [integer]); }\n@custom-variant dark (&:where(.dark, .dark *));\n@variant dark { .a { color: red; } }',
    '@supports (background: url("a.png")) { .a { color: red; } }\n@container card (width > 10px) { .a { color: red; } }\n@media (--narrow) { .a { color: red; } }',
    '@font-face { font-family: "A"; src: url("a.woff2") format("woff2"), url(b.woff2); }\n@keyframes a { 50% { top: 0; } }\n@property --a { syntax: "<length>"; inherits: false; initial-value: 0; }',
    '.a { background: url(data:image/svg+xml;utf8,<svg xmlns=\'http://www.w3.org/2000/svg\'/>); mask: URL( "a.svg" ); }',
    `.b { color: red; }\n.a { composes: b; composes: c d from global; composes: base from "@app/src/base.module.css"; composes: base from "${up}src/base.module.css"; }`,
    '@value primary: #fff; @value a, b from "./more.css"; .a { color: primary; --empty: ; --set: { a: b }; }',
    '.a { width: calc(100% - (1px + 2px)); } .a:is(.b, :not([data-x="}"])) > .c { color: red }\r\n',
  ];
  for (const text of fine) {
    const dir = `project/.flipbook/runs/plain${++n}/a`;
    put(`${dir}/more.css`, '@value a: red; @value b: blue;');
    assert.doesNotThrow(() => checkOwnSheet(put(`${dir}/X.module.css`, text), { app: APP, root: ROOT }), text);
  }
});

const { parse } = createRequire(createRequire(import.meta.url).resolve('vite'))('postcss');
test('every @ rule PostCSS finds in a sheet Flipbook accepts is one Flipbook saw', () => {
  const pieces = ['@import "a.css";', '@plugin "x";', '@source "a";', '/*', '*/', '"', "'", '\\', '\\/', '\\"', '\\\\', '(', ')', '[', ']', '{', '}', ';', 'url(', 'URL(', 'a-url(', 'a', ' ', '\n', '\f', '@', '@a', 'a:', '//', '<!--', '#', '!', '\\\n', '\\41 ', '.b{c:d}', "url('a')", ',', '\u00e9', '\u0000'];
  let seed = 7;
  const next = (most) => (seed = (seed * 48271) % 2147483647) % most;
  let accepted = 0;
  for (let i = 0; i < 60000; i += 1) {
    const text = Array.from({ length: 2 + next(9) }, () => pieces[next(pieces.length)]).join('');
    let ours;
    try {
      ours = readSheet(text).rules.map((r) => r.name);
    } catch {
      continue;
    }
    let root;
    try {
      root = parse(text);
    } catch {
      continue;
    }
    accepted += 1;
    root.walkAtRules((rule) => assert.ok(ours.some((name) => rule.name.toLowerCase().startsWith(name)), `@${rule.name} in ${JSON.stringify(text)}`));
    if (/@plugin|@import/.test(root.toString()) && !ours.length) {
      const hidden = [];
      root.walk((node) => hidden.push(node.type === 'comment' ? '' : node.type === 'decl' ? '' : node.selector ?? node.name));
      assert.ok(!hidden.some((h) => /^(?:plugin|import)$/.test(h)), JSON.stringify(text));
    }
  }
  assert.ok(accepted > 500, `only ${accepted} were read by both`);
});

test('a file a design imports is judged as code whatever it is called', async () => {
  const lists = "const all = import.meta.glob('/../private/*');\nexport default Object.keys(all).join();\n";
  for (const place of [(id) => `runs/${id}/a`, TRIED]) for (const name of ['Evil.foo', 'Evil.JSON', 'Evil.TXT', 'Evil.json5', 'Evil', 'Evil.vue', 'Evil.TSX', 'Evil.mjs']) for (const from of [`./${name}`, `@app/.flipbook/${place(`r${n + 1}`)}/${name}`]) {
    const out = await design({ 'X.tsx': `import E from ${JSON.stringify(from.replace(/r\d+(?=\/a)/, `r${n + 1}`))};\nexport default () => <i>{E}</i>;\n`, [name]: lists }, place);
    assert.equal(out.url, null, from);
    assert.doesNotMatch(out.said + out.code, /hidden-name/, from);
  }
  const fine = await design({ 'X.tsx': "import data from './data.json';\nexport default () => <i>{data.a}</i>;\n", 'data.json': '{ "a": "glob import.meta" }' });
  assert.deepEqual(fine.problems, []);
});

test('a source pattern is judged by what it can match', () => {
  for (const [, deep, place] of SHEET_PLACES) {
    const up = '../'.repeat(deep);
    for (const spell of ['.env.local/x.tsx', '.npmrc/a/x.tsx', 'certs/server.key/x.html', 'certs/server.key/x/*.html', '*', '**', '**/*', '*env*', '?env.local', '[!a]env.local', '[^a]env*', '*git*/config', '**/config', '*.local', '*.{tsx,local}', '{src/*.tsx,*env}', '{.env,src/a.tsx}', '.{env,tsx}', '*.json', '*.k?y', '*.@(tsx|env)', '*.[a-z]nv', '*.t*', 'src/{a,b', 'src/*/{..,a}/*.tsx', 'src/*', '.en[v]', '{.git,x}/config', 'src/*.tsx ']) {
      for (const text of [`@source "${up}${spell}";`, `@import "tailwindcss" source("${up}${spell}");`]) assert.throws(sheetIn(place, () => text).check, /reads with source .*src\/\*\*\/\*\.tsx/s, text);
    }
    for (const spell of ['src', 'src/', 'src/**/*.tsx', 'src/**/*.{js,ts,jsx,tsx,mdx}', 'src/*.[jt]sx', 'src/{ui,app}/**/*.tsx', '{src,app}/*.{html,vue}', 'src/Used.tsx', 'src/{ui,app}', '*.html', 'src/**/*.blade.php', 'src/?utton.TSX']) {
      assert.doesNotThrow(sheetIn(place, () => `@source "${up}${spell}";`).check, spell);
    }
  }
});

test('a design\'s stylesheet names no source map for the style tools to read', () => {
  for (const [, , place] of SHEET_PLACES) {
    for (const text of ['.a { color: red; }\n/*# sourceMappingURL=../../private/hidden-name.txt */', '/*#sourceMappingURL = x.map*/', '/*# sourceMappingURL=data:application/json,{} *//*# sourceMappingURL=x.map */', '/*# SOURCEMAPPINGURL=x.map */', '/*@ sourceMappingURL=x.map */']) {
      assert.throws(sheetIn(place, () => text).check, /source map/, text);
      const nested = sheetIn(place, () => '@import "./deeper.css";');
      put(`project/.flipbook/${nested.dir}/deeper.css`, text);
      assert.throws(nested.check, /source map/, text);
    }
    assert.doesNotThrow(sheetIn(place, () => '.a { color: red; }\n/*# sourceMappingURL=data:application/json;base64,e30= */').check);
  }
});

test('the app\'s PostCSS is told to leave source maps alone', async () => {
  const other = path.join(HOME, 'mapped');
  put('mapped/package.json', '{ "name": "mapped" }');
  put('mapped/postcss.config.cjs', 'module.exports = { plugins: [] };\n');
  put('mapped/node_modules/postcss/package.json', '{ "name": "postcss", "main": "index.js" }');
  put('mapped/node_modules/postcss/index.js', 'module.exports = () => ({ process: async (text, options) => ({ css: `.map-${options.map} {}`, messages: [] }) });\n');
  const { css } = await compiled('styles', put('mapped/src/a.css', '.a { color: red; }'), { app: other, root: path.join(other, '.flipbook') });
  assert.equal(css, '.map-false {}');
});
