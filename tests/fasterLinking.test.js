import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import * as jsxRuntime from 'react/jsx-runtime';
import * as ReactDOM from 'react-dom';
import { renderToStaticMarkup } from 'react-dom/server';
import { TMP } from './setup.js';
import { factoryOf, runInFrame } from '../src/preview/frameDesign.ts';

const APP = path.join(TMP, 'many-app');
const at = (rel, text) => {
  const file = path.join(APP, ...rel.split('/'));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  return file;
};
at('package.json', '{ "name": "many", "dependencies": { "react": "19" } }');
at('src/base.css', '.base { color: red; }');
at('src/shared.js', 'export const word = "shared";\n');
at('src/kit.css', '.kit { color: blue; }');
at('src/One.jsx', "import './kit.css';\nimport { word } from './shared';\nexport const One = () => <b className=\"kit\">one {word}</b>;\n");
at('src/Two.jsx', "import { word } from './shared';\nexport const Two = () => <i>two {word}</i>;\n");
at('src/Broken.jsx', 'const Broken = () => null;\n');
at('src/Lost.jsx', "import { gone } from './nowhere';\nexport const Lost = () => <u>{gone}</u>;\n");
at('.flipbook/tokens.json', '{}');
at('.flipbook/app/preview.tsx', "import '@app/src/base.css';\nexport const Preview = ({ children }) => <main>{children}</main>;\n");
const NAMES = ['One', 'Two', 'Broken', 'Lost'];
for (const n of NAMES) {
  at(`.flipbook/components/${n}/${n}.tsx`, `export { ${n} } from "@app/src/${n}";\n`);
  at(`.flipbook/components/${n}/${n}.demo.tsx`, `import { ${n} } from './${n}';\nexport default () => <${n} />;\n`);
  at(`.flipbook/components/${n}/spec.json`, JSON.stringify({ kind: 'component', name: n, status: 'approved', description: 'Says its own name, once per page.', states: [{ id: 'default' }], examples: [], link: { file: `src/${n}.jsx`, export: n } }));
}

const S = await import('../server/store.js');
S.setWorkspace(APP);
const { createCompiler } = await import('../server/compile/compiler.js');
const { apart, namedIn, reachedFrom, inputsByModule } = await import('../server/compile/buildTogether.js');
const { fixGroups, splitWork, tellOnce } = await import('../server/mcp/fixPlan.js');
const { libraryProblems } = await import('../server/app/library.js');
const { libraryTool } = await import('../server/mcp/library.js');
const { isItemFolder } = await import('../server/watch.js');
const { askIn, takeJob, LINKED_AT_ONCE } = await import('../src/checks/recheck.ts');

const entry = (n) => `components/${n}/${n}.demo.tsx`;
const compiler = () => createCompiler({ root: S.getRoot(), app: APP, base: '/ws' });
const draw = async (c, out) => {
  const mod = runInFrame(factoryOf((await c.serve(out.url)).body, 'http://localhost/x.js'), { document: {} }, { react: React, 'react/jsx-runtime': jsxRuntime, 'react-dom': ReactDOM });
  return renderToStaticMarkup(React.createElement(mod.default));
};

describe('linked components built together', () => {
  test('give the same markup, styles, files and problems as built apart, in fewer builds', async () => {
    const together = compiler();
    const alone = compiler();
    await together.ahead(NAMES.map(entry));
    const many = await Promise.all(NAMES.map((n) => together.compile(entry(n))));
    const single = [];
    for (const n of NAMES) single.push(await alone.compile(entry(n)));
    for (const [i, n] of NAMES.entries()) {
      assert.deepEqual(many[i].problems, single[i].problems, n);
      assert.deepEqual(many[i].css, single[i].css, n);
      assert.deepEqual(many[i].deps, single[i].deps, n);
    }
    assert.equal(await draw(together, many[0]), '<main><b class="kit">one shared</b></main>');
    assert.equal(await draw(together, many[1]), '<main><i>two shared</i></main>');
    assert.ok(many[2].problems.length, 'the one that does not compile fails by itself');
    assert.match(many[3].problems[0].message, /nowhere/);
    together.close();
    alone.close();
  });

  test('a change to one file of the app builds only what uses it', async () => {
    const c = compiler();
    await Promise.all(['One', 'Two'].map((n) => c.compile(entry(n))));
    const [one, two] = [(await c.compile(entry('One'))).url, (await c.compile(entry('Two'))).url];
    at('src/Two.jsx', "import { word } from './shared';\nexport const Two = () => <i>two changed {word}</i>;\n");
    const before = c.stats.builds;
    assert.equal((await c.compile(entry('One'))).url, one);
    const next = await c.compile(entry('Two'));
    assert.notEqual(next.url, two);
    assert.equal(c.stats.builds, before + 1);
    assert.match(await draw(c, next), /two changed/);
    c.close();
  });

  test('a stylesheet two components share is followed for both, and one that is written later is picked up', async () => {
    at('.flipbook/app/stand.css', '.stand { color: green; }\n@import "./later.css";\n');
    for (const n of ['A', 'B']) at(`.flipbook/app/stand-ins/${n}.tsx`, `import '../stand.css';\nexport const ${n} = () => <b>${n}</b>;\n`);
    for (const n of ['A', 'B']) {
      at(`.flipbook/components/Of${n}/Of${n}.tsx`, `export { ${n} as Of${n} } from '../../app/stand-ins/${n}';\n`);
      at(`.flipbook/components/Of${n}/Of${n}.demo.tsx`, `import { Of${n} } from './Of${n}';\nexport default () => <Of${n} />;\n`);
    }
    const c = compiler();
    const styles = async () => {
      const out = [];
      for (const n of ['OfA', 'OfB']) {
        const { styles, problems } = await c.compile(entry(n));
        assert.deepEqual(problems, []);
        out.push((await Promise.all(styles.map(async (s) => (await c.serve(s.url)).body))).join('\n'));
      }
      return out;
    };
    await c.compile(entry('One'));
    await Promise.all(['OfA', 'OfB'].map((n) => c.compile(entry(n))));
    for (const css of await styles()) assert.match(css, /green/);
    at('.flipbook/app/stand.css', '.stand { color: purple; }\n@import "./later.css";\n');
    for (const css of await styles()) assert.match(css, /purple/);
    at('.flipbook/app/later.css', '.later { color: teal; }\n');
    for (const css of await styles()) assert.match(css, /teal/);
    c.close();
  });

  test('what one component lacks behind a barrel is not blamed on another that uses the same barrel', async () => {
    at('src/barrel/package.json', '{ "name": "barrel", "sideEffects": false }');
    at('src/barrel/index.js', "export { Good } from './Good';\nexport { Bad } from './Bad';\n");
    at('src/barrel/Good.jsx', 'export const Good = () => <b>good</b>;\n');
    at('src/barrel/Bad.jsx', "import { gone } from './not-here';\nexport const Bad = () => <b>{gone}</b>;\n");
    for (const n of ['Good', 'Bad']) {
      at(`.flipbook/components/${n}/${n}.tsx`, `export { ${n} } from "@app/src/barrel";\n`);
      at(`.flipbook/components/${n}/${n}.demo.tsx`, `import { ${n} } from './${n}';\nexport default () => <${n} />;\n`);
    }
    const together = compiler();
    const alone = compiler();
    await together.compile(entry('One'));
    const [good, bad] = await Promise.all(['Good', 'Bad'].map((n) => together.compile(entry(n))));
    assert.equal(good.problems.length, (await alone.compile(entry('Good'))).problems.length);
    assert.match(bad.problems[0].message, /not-here/);
    together.close();
    alone.close();
  });

  test('the ones an error names are set apart, and a group with no name is cut in half', () => {
    const jobs = NAMES.map((n) => ({ file: `C:\\ws\\components\\${n}\\${n}.demo.tsx` }));
    const names = (groups) => groups.map((g) => g.map((j) => j.file.match(/(\w+)\.demo/)[1]).join());
    assert.deepEqual(names(apart(jobs, namedIn({ errors: [{ id: 'C:\\ws\\components\\Broken\\Broken.tsx' }] }))), ['One,Two,Lost', 'Broken']);
    assert.deepEqual(names(apart(jobs, namedIn(new Error('no')))), ['One,Two', 'Broken,Lost']);
  });

  test('modules are walked in the order they run, and a file that changed during the build is never taken as fresh', () => {
    const next = { a: ['b', 'c'], b: ['d'], c: ['d', 'a'], d: [] };
    assert.deepEqual([...reachedFrom('a', (id) => next[id])], ['d', 'b', 'c', 'a']);
    const noted = inputsByModule();
    noted.inputs.set('config', '1');
    noted.during('a', () => noted.inputs.set('x', '1'));
    noted.during('b', () => noted.inputs.set('x', '2'));
    assert.deepEqual([...noted.of(['a'])], [['config', '1'], ['x', 'changed while it was read']]);
    assert.deepEqual([...noted.of([])], [['config', '1']]);
  });
});

describe('checks after a change to the setup', () => {
  test('the ones that failed come first, and the ones that drew are not waited for', () => {
    S.saveChecks('component', 'One', [], true);
    S.saveChecks('component', 'Two', [{ rule: 'render-error', text: '"Basic" could not render: no' }], true);
    S.saveChecks('component', 'Lost', [], true);
    S.saveChecks('component', 'Broken', [], true);
    assert.deepEqual(libraryProblems(), { linked: 4, waiting: 0, again: 0, causes: [{ cause: 'no', setup: false, names: ['Two'] }] });
    at('.flipbook/app/preview.tsx', "import '@app/src/base.css';\nexport const Preview = ({ children }) => <main id=\"new\">{children}</main>;\n");
    S.forget();
    return Promise.resolve().then(async () => {
      const due = S.checksDue();
      assert.equal(due[0].name, 'Two');
      assert.equal(due[0].first, true);
      assert.equal(due.length, 4);
      assert.ok(due.slice(1).every((d) => !d.first));
      const seen = libraryProblems();
      assert.deepEqual([seen.waiting, seen.again], [1, 3]);
      assert.deepEqual([libraryProblems(['one']).linked, libraryProblems(['one']).waiting], [1, 0]);
      const said = async (ids) => JSON.parse((await libraryTool({ action: 'status', waitSeconds: 0, ...(ids ? { ids } : {}) })).content[0].text);
      const one = await said(['One']);
      assert.match(one.notDrawnYet, /^1 of 1/);
      assert.doesNotMatch(one.next, /All of these draw/);
      S.saveChecks('component', 'Two', [], true);
      const all = await said();
      assert.match(all.drewBefore, /^3 drew before/);
      assert.doesNotMatch(all.next, /All of them draw/);
      for (const n of ['One', 'Broken', 'Lost']) S.saveChecks('component', n, [], true);
      assert.equal((await said(['One'])).next, 'All of these draw.');
      assert.match((await said()).next, /^All of them draw/);
    });
  });

  test('up to a set number of linked checks run at once, and any other runs alone', () => {
    const job = (name, linked) => ({ kind: 'component', name, against: {}, key: name, linked });
    const queue = [job('a', true), job('own', false), job('b', true)];
    assert.equal(takeJob(queue, 0).name, 'a');
    assert.equal(takeJob(queue, 1).name, 'b');
    assert.equal(takeJob(queue, 2), null);
    assert.equal(takeJob(queue, 0).name, 'own');
    assert.equal(takeJob([job('c', true)], LINKED_AT_ONCE), null);
  });

  test('a stream of changes cannot put off asking what is due', () => {
    assert.equal(askIn(1000, 1000), 1000);
    assert.equal(askIn(3500, 1000), 500);
    assert.equal(askIn(9000, 1000), 0);
    assert.equal(askIn(1000, 1000, true), 0, 'a page that just opened asks at once');
  });

  test('only the folder of an item is an item folder', () => {
    assert.equal(isItemFolder('components\\Button'), true);
    for (const rel of ['components', 'components/helpers.ts', 'components/Button/Button.tsx', 'app/stand-ins', 'runs/x']) assert.equal(isItemFolder(rel), false, rel);
  });
});

describe('splitting the fixes', () => {
  const many = (n) => Array.from({ length: n }, (_, i) => ({ name: `C${i}`, near: `src/f${i % 3}/C${i}.tsx` }));
  test('a few are not split, and many go into groups that share no component', () => {
    assert.equal(splitWork(many(11), '/ws'), null);
    const groups = fixGroups(many(30));
    assert.equal(groups.length, 4);
    assert.equal(new Set(groups.flat()).size, 30);
    assert.ok(groups.every((g) => g.length >= 7 && g.length <= 8));
    assert.match(splitWork(many(20), 'C:\\ws').tellEach, /C:\/ws\/components\/<Name>/);
  });

  test('a cause that several share stops the wait once, until the setup changes', () => {
    const news = tellOnce();
    const causes = [{ cause: 'no router', setup: true, names: ['A', 'B', 'C'] }];
    assert.equal(news.fresh([{ ...causes[0], names: ['A'] }], '1'), false);
    assert.equal(news.fresh(causes, '1'), true);
    news.said(causes, '1');
    assert.equal(news.fresh(causes, '1'), false);
    const other = { cause: 'no store', setup: true, names: ['D', 'E', 'F', 'G'] };
    assert.equal(news.fresh([other, ...causes], '1'), true);
    news.said([other, ...causes], '1');
    assert.equal(news.fresh(causes, '1'), false, 'one of two told causes that is left is not news');
    assert.equal(news.fresh(causes, '2'), true);
  });
});
