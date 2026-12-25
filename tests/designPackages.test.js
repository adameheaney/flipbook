import { ROOT, put } from './setup.js';
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { PROJECT } from '../server/packagePaths.js';
import { isBare, isBuiltinName, isInstalled, installedPackage, moduleSpecifiers, packageNames, packageVersions, sharingLookups } from '../server/compile/packages.js';

describe('which imports are packages', () => {
  test('bare names and subpaths are; local paths, the design system, tokens, node: and paths that climb out are not', () => {
    for (const spec of ['react', 'motion/react', '@phosphor-icons/react', '@phosphor-icons/react/dist/ssr', 'date-fns/format', 'events', 'buffer']) assert.ok(isBare(spec), spec);
    for (const spec of ['./A', '../B/B', '@ds/Button/Button', '@tokens', 'C:/x.js', '/abs.js', 'node:fs', 'https://esm.sh/clsx', 'plain/../../tokens.ts', 'pkg/./x']) assert.ok(!isBare(spec), spec);
    for (const spec of ['fs', 'path/posix', 'node:fs', 'events']) assert.ok(isBuiltinName(spec), spec);
    assert.ok(!isBuiltinName('clsx'));
  });

  test('imports are read from the code itself: JSX text, comments and strings are not imports', () => {
    const code = "import x, { type T, y } from 'pkg';\nimport type Z from 'types-only';\nexport * from 'ex';\nconst q = import('dyn');\nconst t = import(`tpl`);\nconst s = require('req');\n// import nope from 'comment'\nconst j = <pre>import x from 'jsx-text'</pre>;\nimport './s.css';\n";
    const found = moduleSpecifiers(code).map((m) => `${m.spec}${m.typeOnly ? ':type' : ''}`);
    assert.deepEqual(found.sort(), ['./s.css', 'dyn', 'ex', 'pkg', 'req', 'tpl', 'types-only:type'].sort());
  });
});

describe('what counts as installed', () => {
  test('a package in the workspace node_modules is, wherever its import points', () => {
    put('node_modules/@phosphor-icons/react/package.json', { name: '@phosphor-icons/react', version: '2.1.10' });
    assert.equal(installedPackage('@phosphor-icons/react/dist/ssr', ROOT).from, 'workspace');
    assert.ok(!isInstalled('not-there', ROOT));
  });

  test('a workspace inside Flipbook\'s own folder does not get Flipbook\'s own packages, only the ones Flipbook ships for designs', () => {
    const inside = path.join(PROJECT, 'workspace');
    assert.ok(!isInstalled('vite', inside));
    assert.ok(!isInstalled('@xyflow/react', inside));
    assert.equal(installedPackage('react', inside).from, 'flipbook');
    assert.equal(installedPackage('motion/react', inside).from, 'flipbook');
  });

  test('the packages a design imports, with their versions, leave out what Flipbook ships', () => {
    const code = "import { useState } from 'react';\nimport { Star } from '@phosphor-icons/react';\nimport { format } from 'date-fns/format';\nconst Lazy = import('lazy-pkg');\n";
    assert.deepEqual(packageNames([code]), ['@phosphor-icons/react', 'date-fns', 'lazy-pkg']);
    assert.deepEqual(packageVersions([code], ROOT), ['@phosphor-icons/react@2.1.10', 'date-fns@-', 'lazy-pkg@-']);
  });
});

test('a require written with an escape still counts', () => {
  assert.deepEqual(moduleSpecifiers("const x = \\u0072equire('escaped');\n").map((s) => s.spec), ['escaped']);
});

test('require() counts only when the code calls it, not in a comment, a string or JSX text', () => {
  const code = "// const x = require('commented')\nconst s = \"require('in-string')\";\nconst j = <pre>require('jsx-text')</pre>;\nconst real = require('real-one');\nimport z = require('ts-style');\n";
  assert.deepEqual(moduleSpecifiers(code).map((m) => m.spec).sort(), ['real-one', 'ts-style']);
});

test('the imports of the same code are read once for each kind of file, and nobody can change what is kept', () => {
  const code = "import { a } from 'kept-once';\nconst el = <b>text</b>;\n";
  const first = moduleSpecifiers(code);
  assert.equal(moduleSpecifiers(code), first);
  assert.deepEqual(moduleSpecifiers(code, 'plain.ts').map((m) => m.spec), ['kept-once']);
  assert.throws(() => first.push({ spec: 'added' }), TypeError);
  assert.throws(() => (first[0].spec = 'changed'), TypeError);
});

test('package lookups are shared only while the shared work runs, so an install shows right after', () => {
  sharingLookups(() => {
    assert.ok(!isInstalled('comes-later', ROOT));
    put('node_modules/comes-later/package.json', { name: 'comes-later', version: '1.0.0' });
    assert.ok(!sharingLookups(() => isInstalled('comes-later', ROOT)));
  });
  assert.ok(isInstalled('comes-later', ROOT));
  assert.throws(() => sharingLookups(() => { throw new Error('stops'); }), /stops/);
  assert.deepEqual(packageVersions(["import 'comes-later';"], ROOT), ['comes-later@1.0.0']);
});
