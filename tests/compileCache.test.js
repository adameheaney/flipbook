import { TMP } from './setup.js';
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createCompiler } from '../server/compile/compiler.js';
import { compileCache } from '../server/compile/cache.js';

const APP = path.join(TMP, 'cached-app');
const ROOT = path.join(APP, '.flipbook');
const DIR = path.join(TMP, 'design-cache');
const DEMO = 'pages/Home/Home.demo.tsx';
const put = (rel, text) => {
  const file = path.join(APP, ...rel.split('/'));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};
const start = async (cache = compileCache(DIR)) => {
  const compiler = createCompiler({ root: ROOT, app: APP, base: '/ws', cache });
  const out = await compiler.compile(DEMO);
  const code = out.url ? (await compiler.serve(out.url)).body : '';
  const css = (await Promise.all(out.styles.map((s) => compiler.serve(s.url)))).map((s) => s.body).join('\n');
  await cache.settled();
  compiler.close();
  return { builds: compiler.stats.builds, code, css, out };
};

before(() => {
  put('package.json', '{ "dependencies": { "react": "19" } }');
  put('node_modules/.package-lock.json', '{}');
  put('tsconfig.json', '{ "extends": "./tsconfig.base.json" }');
  put('tsconfig.base.json', '{}');
  put('src/Bar.jsx', "import './bar.css';\nimport docs from './docs';\nexport const Bar = () => <p>first text {docs}</p>;\n");
  put('src/bar.css', '.bar { color: red; }\n');
  put('src/docs/index.js', "const all = import.meta.glob('./**/*.md', { query: '?raw', import: 'default', eager: true });\nexport default Object.values(all).join(' ');\n");
  put('src/docs/one.md', 'doc one');
  put('.flipbook/tokens.ts', 'export const motionTokens = {};\n');
  put('.flipbook/app/preview.tsx', 'export const Preview = ({ children }) => children;\n');
  put('.flipbook/pages/Home/Home.demo.tsx', "import { Bar } from '@app/src/Bar';\nexport default () => <Bar />;\n");
});

test('a design built before Flipbook restarted is not built again, and is the same', async () => {
  const first = await start();
  assert.equal(first.builds, 1);
  assert.match(first.code, /first text/);
  const again = await start();
  assert.equal(again.builds, 0);
  assert.equal(again.code, first.code);
  assert.equal(again.css, first.css);
  assert.equal(again.out.framed, true);
});

test('anything the design was built from, changed while Flipbook was closed, builds it again', async () => {
  const changes = [
    ['a component', () => put('src/Bar.jsx', "import './bar.css';\nimport docs from './docs';\nexport const Bar = () => <p>second text {docs}</p>;\n"), (r) => assert.match(r.code, /second text/)],
    ['a stylesheet', () => put('src/bar.css', '.bar { color: rebeccapurple; }\n'), (r) => assert.match(r.css, /rebeccapurple/)],
    ['a new file a glob finds', () => put('src/docs/two.md', 'doc two'), (r) => assert.match(r.code, /doc two/)],
    ['a file in a deeper glob folder', () => put('src/docs/more/three.md', 'doc three'), () => {}],
    ['a file that now comes first for an import', () => put('src/docs.js', "export default 'nearer docs';\n"), (r) => assert.match(r.code, /nearer docs/)],
    ['a tsconfig another one extends', () => put('tsconfig.base.json', '{ "compilerOptions": { "paths": { "~/*": ["./src/*"] } } }'), () => {}],
    ['a PostCSS config that was not there', () => put('postcss.config.cjs', 'module.exports = { plugins: [] };\n'), () => {}],
    ['the setup', () => put('.flipbook/app/preview.tsx', 'export const Preview = ({ children }) => <main>wrapped{children}</main>;\n'), (r) => assert.match(r.code, /wrapped/)],
    ['the sample data', () => put('.flipbook/app/answers.json', '{ "/api/x": "sample answer" }'), (r) => assert.match(r.code, /sample answer/)],
    ['an approved redesign', () => {
      put('.flipbook/components/Bar/Bar.tsx', 'export const Bar = () => <b>redesigned bar</b>;\n');
      put('.flipbook/components/Bar/spec.json', '{ "status": "approved", "replaces": { "file": "src/Bar.jsx", "export": "Bar" } }');
    }, (r) => assert.match(r.code, /redesigned bar/)],
    ['the installed packages', () => put('node_modules/.package-lock.json', '{ "changed": true }'), () => {}],
  ];
  for (const [what, change, check] of changes) {
    await new Promise((r) => setTimeout(r, 15));
    change();
    const next = await start();
    assert.equal(next.builds, 1, what);
    check(next);
    assert.equal((await start()).builds, 0, `${what}, then unchanged`);
  }
});

test('a damaged entry is ignored, and a full cache drops its oldest entries', async () => {
  for (const name of fs.readdirSync(DIR)) fs.writeFileSync(path.join(DIR, name), '{ not json');
  assert.equal((await start()).builds, 1);
  const small = path.join(TMP, 'small-cache');
  const cache = compileCache(small, { limit: 400 });
  for (let i = 0; i < 27; i++) await cache.write(path.join(APP, `f${i}.tsx`), { inputs: new Map(), code: 'x'.repeat(100) });
  assert.ok(fs.readdirSync(small).length < 5);
  assert.equal(cache.read(path.join(APP, 'f0.tsx')), null);
});

test('designs past the memory limit come back from the cache, and are not read again only to be ready', async () => {
  const names = ['First', 'Second', 'Third'];
  for (const name of names) put(`.flipbook/pages/${name}/${name}.demo.tsx`, `import { Bar } from '@app/src/Bar';\nexport default () => <Bar title="${name}" />;\n`);
  const kept = compileCache(path.join(TMP, 'memory-cache'));
  let reads = 0;
  const cache = { ...kept, read: (file) => (reads++, kept.read(file)) };
  const compiler = createCompiler({ root: ROOT, app: APP, base: '/ws', cache, unitBytes: 1 });
  const list = names.map((name) => `pages/${name}/${name}.demo.tsx`);
  for (const file of list) assert.deepEqual((await compiler.compile(file)).problems, []);
  await kept.settled();
  assert.equal(compiler.sizes().units, 1);
  const { builds } = compiler.stats;
  reads = 0;
  await compiler.ahead(list);
  assert.equal(reads, 0);
  const again = await compiler.compile(list[0]);
  assert.match((await compiler.serve(again.url)).body, /First/);
  assert.equal(compiler.stats.builds, builds);
  put('.flipbook/pages/First/First.demo.tsx', "import { Bar } from '@app/src/Bar';\nexport default () => <Bar title=\"Changed\" />;\n");
  compiler.invalidate(['pages/First/First.demo.tsx']);
  await compiler.compile(list[2]);
  await compiler.ahead(list);
  const edited = await compiler.compile(list[0]);
  assert.match((await compiler.serve(edited.url)).body, /Changed/);
  compiler.close();
});

test('without a cache nothing is kept', async () => {
  const compiler = createCompiler({ root: ROOT, app: APP, base: '/ws' });
  await compiler.compile(DEMO);
  assert.equal(compiler.stats.builds, 1);
  compiler.close();
});

test('a stylesheet edited while it is being built is built again, not kept', async () => {
  put('node_modules/slowly/package.json', '{ "name": "slowly", "main": "index.js" }');
  put('node_modules/slowly/index.js', "module.exports = () => ({ postcssPlugin: 'slowly', Once: () => new Promise((r) => setTimeout(r, 700)) });\nmodule.exports.postcss = true;\n");
  put('postcss.config.cjs', 'module.exports = { plugins: { slowly: {} } };\n');
  fs.rmSync(path.join(ROOT, 'components'), { recursive: true, force: true });
  put('src/bar.css', '.bar { color: black; }\n');
  const running = start();
  await new Promise((r) => setTimeout(r, 500));
  put('src/bar.css', '.bar { color: orange; }\n');
  await running;
  assert.match((await start()).css, /orange/);
});
