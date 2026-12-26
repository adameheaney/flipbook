import { TMP } from './setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { checkedFonts, fontEntry, fontFile, fontPackageDir, fontsNotFound, fontsOf } from '../server/fonts.js';
import { tokensCss } from '../server/store.js';

function repoWith(files) {
  const dir = fs.mkdtempSync(path.join(TMP, 'fonts-'));
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), text);
  }
  return dir;
}

const INTER = { family: 'Inter Variable', package: '@fontsource-variable/inter', file: 'index.css' };
const BRAND = { family: 'Brand Sans', src: ['src/fonts/brand.woff2'], weight: '400 700', style: 'normal' };

test('a font is a package stylesheet or font files in the repository; anything else is not a font', () => {
  assert.deepEqual(fontEntry({ family: 'Inter Variable', package: '@fontsource-variable/inter' }), INTER, 'the file defaults to index.css');
  assert.deepEqual(fontEntry(BRAND), BRAND);
  for (const bad of [
    { package: '@fontsource/inter' },
    { family: 'A"; } body { color: red', package: '@fontsource/inter' },
    { family: 'A', package: '../up' },
    { family: 'A', package: '@fontsource/inter', file: '../../secret.css' },
    { family: 'A', package: '@fontsource/inter', file: 'index.js' },
    { family: 'A', src: ['../outside.woff2'] },
    { family: 'A', src: ['notes.txt'] },
    { family: 'A', src: ['a.woff2'], weight: '400; color: red' },
    { family: 'A\fB', package: '@fontsource/inter' },
    { family: 'A\u0000', package: '@fontsource/inter' },
    { family: 'A\u007f', package: '@fontsource/inter' },
  ])
    assert.equal(fontEntry(bad), null, JSON.stringify(bad));
  assert.deepEqual(fontsOf({ $extensions: { fonts: [INTER, { family: 'A', package: '../up' }] } }), [INTER], 'a bad font in the file is skipped when read');
  assert.throws(() => checkedFonts([INTER, { family: 'A' }]), /font 2 is not a font/);
  assert.throws(() => checkedFonts('Inter'), /not a list/);
  assert.deepEqual(checkedFonts(null), []);
});

test('tokens.css loads the fonts before the tokens: a package by @import, repository files by @font-face', () => {
  const css = tokensCss([{ path: 'font.family.sans', name: 'font-family-sans', value: '"Inter Variable", sans-serif' }], [INTER, BRAND]);
  const lines = css.split('\n');
  assert.match(lines[0], /^\/\* Generated/);
  assert.equal(lines[1], '@import url("/api/fonts/package/@fontsource-variable/inter/index.css");');
  assert.equal(lines[2], '@font-face { font-family: "Brand Sans"; src: url("/api/fonts/repo/src/fonts/brand.woff2") format("woff2"); font-weight: 400 700; font-style: normal; font-display: swap; }');
  assert.equal(lines[3], ':root {');
  assert.doesNotMatch(tokensCss([{ path: 'x', name: 'x', value: '1' }]), /@import|@font-face/, 'no fonts, no font lines');
});

test('only the files of listed fonts are served: package files from the repository or Flipbook, repository font files by their path', () => {
  const repo = repoWith({
    'node_modules/@fontsource-variable/inter/package.json': '{ "name": "@fontsource-variable/inter", "main": "index.css" }',
    'node_modules/@fontsource-variable/inter/index.css': '@font-face {}',
    'node_modules/@fontsource-variable/inter/files/inter.woff2': 'x',
    'node_modules/@fontsource-variable/inter/README.md': 'x',
    'node_modules/@fontsource/roboto/package.json': '{ "name": "@fontsource/roboto", "style": "./latin.css" }',
    'node_modules/@fontsource/roboto/latin.css': '@font-face {}',
    'src/fonts/brand.woff2': 'x',
    'src/fonts/other.woff2': 'x',
  });
  const where = { fonts: [INTER, BRAND], repo };
  const pkg = path.join(repo, 'node_modules/@fontsource-variable/inter');
  assert.equal(fontFile('package/@fontsource-variable/inter/index.css', where), fs.realpathSync.native(path.join(pkg, 'index.css')));
  assert.equal(fontFile('package/@fontsource-variable/inter/files/inter.woff2', where), fs.realpathSync.native(path.join(pkg, 'files/inter.woff2')));
  assert.equal(fontFile('package/@fontsource-variable/inter/README.md', where), null, 'only stylesheets and font files');
  assert.equal(fontFile('package/@fontsource-variable/inter/..%2F..%2F..%2Fsrc%2Ffonts%2Fother.woff2', where), null, 'nothing outside the package');
  assert.equal(fontFile('package/@fontsource/roboto/latin.css', where), null, 'a package no font names is not served');
  assert.equal(fontFile('repo/src/fonts/brand.woff2', where), fs.realpathSync.native(path.join(repo, 'src/fonts/brand.woff2')));
  assert.equal(fontFile('repo/src/fonts/other.woff2', where), null, 'a repository file no font names is not served');
  const nested = path.join(repo, 'apps/web');
  fs.mkdirSync(nested, { recursive: true });
  assert.equal(fontPackageDir('@fontsource-variable/inter', nested), pkg, 'node_modules is looked up from the folder upward, as Node does');
});

test('a link out of the repository or the package is not followed, and an encoded backslash or slash is refused', (t) => {
  const outside = repoWith({ 'secret.ttf': 'x', 'pkg/package.json': '{ "name": "@fontsource/linked" }', 'pkg/index.css': '@font-face {}' });
  const repo = repoWith({ 'src/fonts/brand.woff2': 'x', 'node_modules/@fontsource/inter/package.json': '{}', 'node_modules/@fontsource/inter/index.css': 'x' });
  try {
    fs.symlinkSync(outside, path.join(repo, 'src/fonts/out'), 'junction');
    fs.symlinkSync(outside, path.join(repo, 'node_modules/@fontsource/inter/up'), 'junction');
    fs.symlinkSync(path.join(outside, 'pkg'), path.join(repo, 'node_modules/@fontsource/linked'), 'junction');
  } catch {
    t.skip('this system cannot make links');
    return;
  }
  const fonts = [
    { family: 'Out', src: ['src/fonts/out/secret.ttf', 'src/fonts/brand.woff2'] },
    { family: 'Inter', package: '@fontsource/inter', file: 'index.css' },
    { family: 'Linked', package: '@fontsource/linked', file: 'index.css' },
  ];
  const where = { fonts, repo };
  assert.equal(fontFile('repo/src/fonts/out/secret.ttf', where), null, 'a junction inside the repository leads outside it');
  assert.equal(fontFile('package/@fontsource/inter/up/secret.ttf', where), null, 'a junction inside the package leads outside it');
  assert.equal(fontFile('repo/src%5Cfonts%5Cbrand.woff2', where), null, 'an encoded backslash is refused');
  assert.equal(fontFile('repo/src%2Ffonts%2Fbrand.woff2', where), null, 'an encoded slash is refused');
  assert.equal(fontFile('repo/src/fonts/brand.woff2', where), fs.realpathSync.native(path.join(repo, 'src/fonts/brand.woff2')));
  assert.equal(fontFile('package/@fontsource/linked/index.css', where), fs.realpathSync.native(path.join(outside, 'pkg/index.css')), 'a linked package (pnpm) is served from its real folder');
});

test('a past tokens version loads its own fonts from its own address', () => {
  const repo = repoWith({ 'node_modules/@fontsource/old/package.json': '{}', 'node_modules/@fontsource/old/index.css': 'x' });
  const old = { family: 'Old', package: '@fontsource/old', file: 'index.css' };
  const css = tokensCss([{ path: 'x', name: 'x', value: '1' }], [old], '/api/fonts/at/v3');
  assert.match(css, /@import url\("\/api\/fonts\/at\/v3\/package\/@fontsource\/old\/index\.css"\);/);
  const fontsAt = (id) => (id === 'v3' ? [old] : []);
  const where = { fonts: [], repo, fontsAt };
  assert.equal(fontFile('package/@fontsource/old/index.css', where), null, 'the current list does not have it');
  assert.equal(fontFile('at/v3/package/@fontsource/old/index.css', where), fs.realpathSync.native(path.join(repo, 'node_modules/@fontsource/old/index.css')));
  assert.equal(fontFile('at/v4/package/@fontsource/old/index.css', where), null);
  assert.equal(fontFile('at/latest/package/@fontsource/old/index.css', where), null);
});

test('the fonts that cannot be found are named, with what is missing', () => {
  const repo = repoWith({
    'node_modules/@fontsource-variable/fraunces/package.json': '{}',
    'node_modules/@fontsource-variable/fraunces/index.css': '@font-face {}',
    '.flipbook/node_modules/@fontsource/lost/package.json': '{}',
    '.flipbook/node_modules/@fontsource/lost/index.css': '@font-face {}',
    'src/fonts/brand.woff2': 'x',
  });
  const found = { family: 'Fraunces Variable', package: '@fontsource-variable/fraunces', file: 'index.css' };
  assert.deepEqual(fontsNotFound([found, BRAND], repo), []);
  assert.deepEqual(fontsNotFound([{ family: 'Lost', package: '@fontsource/lost', file: 'index.css' }, { ...found, file: '900.css' }, { ...BRAND, src: ['src/fonts/gone.woff2'] }], repo), [
    'Lost: the package @fontsource/lost is not installed',
    'Fraunces Variable: @fontsource-variable/fraunces has no 900.css',
    'Brand Sans: there is no src/fonts/gone.woff2',
  ]);
  assert.deepEqual(fontsNotFound([BRAND], null), ['Brand Sans: no app is linked to find src/fonts/brand.woff2 in']);
});
