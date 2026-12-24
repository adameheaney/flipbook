import { resetRoot, put } from './setup.js';
import { test, describe, before } from 'node:test';
import assert from 'node:assert/strict';
import { lintFiles, disallowedImports, BREAKS } from '../server/checks/lint.js';

before(resetRoot);

describe('a design may import any installed package, approved components, @tokens and its own files', () => {
  test('a package nobody installed breaks the design; what Flipbook ships and type imports pass', () => {
    const tsx = 'import { createPortal } from "react-dom";\nimport { useState } from "react";\nimport { motion } from "motion/react";\nimport { X } from "lucide-react";\nimport { Button } from "@ds/Button/Button";\nimport { motionTokens } from "@tokens";\nimport "./Pop.css";\nimport type { Root } from "react-dom/client";\nimport {\n  clsx,\n} from "clsx";';
    assert.deepEqual([...disallowedImports(tsx)], ['clsx']);
    const found = lintFiles({ 'Pop.tsx': tsx }).filter((w) => w.rule === 'missing-package');
    assert.equal(found.length, 1);
    assert.match(found[0].text, /the package "clsx" is not installed.*npm install in the workspace folder/);
    assert.ok(BREAKS.has('missing-package'));
    assert.ok(!BREAKS.has('disallowed-import'));
  });
  test('a package installed in the workspace passes, wherever it comes from', () => {
    put('node_modules/@phosphor-icons/react/package.json', { name: '@phosphor-icons/react', version: '2.1.10' });
    put('node_modules/clsx/package.json', { name: 'clsx', version: '2.1.1' });
    assert.deepEqual([...disallowedImports('import { Acorn } from "@phosphor-icons/react";\nimport { Acorn as A2 } from "@phosphor-icons/react/dist/ssr";\nimport clsx from "clsx";\nimport x from "node:fs";')], ['node:fs']);
    const rules = (tsx) => lintFiles({ 'P.tsx': tsx }).filter((w) => w.rule === 'missing-package' || w.rule === 'disallowed-import').map((w) => `${w.rule}: ${w.text}`);
    assert.match(rules('import x from "node:fs";')[0], /^missing-package: "node:fs" is a Node.js module/);
    assert.match(rules('import x from "fs";')[0], /^missing-package: "fs" is a Node.js module/);
    assert.match(rules('import x from "Clsx";')[0], /^missing-package: .*did you mean "clsx"/);
    assert.match(rules('import x from "../Other/Other";')[0], /^disallowed-import: "..\/Other\/Other" is not something a design can import/);
    put('node_modules/events/package.json', { name: 'events', version: '3.3.0' });
    assert.deepEqual(rules('import { EventEmitter } from "events";'), [], 'an installed npm package named like a Node module is fine');
    assert.deepEqual(rules('export const A = () => <pre>{"x"}</pre>;\nconst B = () => <pre>\nimport x from "not-a-real-import"\n</pre>;'), [], 'JSX text is not an import');
    assert.deepEqual(rules('import type { T } from "types-only-pkg";\nimport { type U } from "types-only-pkg2";'), [], 'type-only imports are erased');
    assert.match(rules('const m = await import(`zz-dynamic`);')[0], /zz-dynamic/);
  });
  test('text that mentions an import is not one', () => {
    assert.deepEqual([...disallowedImports('// import x from "y"\nexport const A = () => <p>Import from "repo"</p>;')], []);
  });
});

describe('review fixes', () => {
  test('imports: erased types, jsx-runtime and lucide subpaths pass; another item\'s folder and template text are judged right', () => {
    assert.deepEqual([...disallowedImports('import { type Root } from "react-dom/client";\nimport { jsx } from "react/jsx-runtime";\nimport { DynamicIcon } from "lucide-react/dynamic";\nconst s = `\nimport x from "nope"\n`;')], []);
    assert.deepEqual([...disallowedImports('import { Other } from "../Other/Other";\nimport { type A, b } from "lib";')], ['../Other/Other', 'lib']);
  });
});
