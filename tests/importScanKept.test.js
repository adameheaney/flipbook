import { ROOT, TMP, put, resetRoot } from './setup.js';
import { test, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { clearScanCache, scanForImports, scanRepo } from '../server/scan/scan.js';
import { resolverFor } from '../server/scan/resolve.js';
import { readAhead } from '../server/readAhead.js';
import * as S from '../server/store.js';

const APP = path.join(TMP, 'kept-scan');
const write = (rel, text) => {
  const file = path.join(APP, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};
const later = (run) => {
  mock.timers.enable({ apis: ['Date'], now: Date.now() + 31_000 });
  try {
    return run();
  } finally {
    mock.timers.reset();
  }
};
const config = (dir) => `import path from 'node:path';\nexport default { resolve: { alias: { '~ui': path.resolve(__dirname, '${dir}') } } };\n`;

beforeEach(() => {
  fs.rmSync(APP, { recursive: true, force: true });
  write('package.json', '{ "dependencies": { "react": "19" } }');
  write('vite.config.js', config('src/ui'));
  write('src/ui/Card.jsx', 'export const Card = () => <p>card</p>;\n');
  write('src/new/Card.jsx', 'export const Card = () => <p>new card</p>;\n');
  write('src/Home.jsx', "import { Card } from '~ui/Card';\nexport const Home = () => <Card />;\n");
  clearScanCache();
});

test('an edit to a source file keeps the scan imports are resolved with, and the component list still follows it', () => {
  const first = scanRepo(APP);
  write('src/Home.jsx', "import { Card } from '~ui/Card';\nexport const Home = () => <main><Card /></main>;\nexport const Extra = () => <Card />;\n");
  assert.equal(later(() => scanForImports(APP)), first);
  const next = later(() => scanRepo(APP));
  assert.notEqual(next, first);
  assert.ok(next.components.some((c) => c.name === 'Extra'));
});

test('a changed alias, a new file and a removed one are scanned again', () => {
  for (const change of [() => write('vite.config.js', config('src/new')), () => write('src/ui/Pill.jsx', 'export const Pill = () => <i />;\n'), () => fs.rmSync(path.join(APP, 'src/ui/Pill.jsx'))]) {
    const had = scanRepo(APP);
    change();
    const next = later(() => scanForImports(APP));
    assert.notEqual(next, had);
    clearScanCache();
  }
  assert.equal(resolverFor(scanForImports(APP))('src/Home.jsx', '~ui/Card').file, 'src/new/Card.jsx');
});

test('an app whose aliases Flipbook learned from its source is scanned again after any edit', () => {
  write('src/Home.jsx', "import { Card } from '#parts/ui/Card';\nexport const Home = () => <Card />;\n");
  const first = scanRepo(APP);
  assert.ok(first.learned.length > 0);
  write('src/Home.jsx', "import { Card } from '#parts/new/Card';\nexport const Home = () => <Card />;\n");
  assert.notEqual(later(() => scanForImports(APP)), first);
});

test('reading ahead changes no file, and stops when it is told to or the workspace changes', async () => {
  resetRoot();
  for (const name of ['One', 'Two', 'Three']) {
    put(`components/${name}/spec.json`, '{ "status": "approved" }');
    put(`components/${name}/${name}.tsx`, `export const ${name} = () => null;\n`);
  }
  const listed = () => fs.readdirSync(ROOT, { recursive: true }).sort();
  const before = listed();
  assert.equal(await readAhead(), true);
  assert.equal(await readAhead(() => true, -1), false);
  assert.deepEqual(listed(), before);
  S.watching(ROOT, true);
  try {
    await readAhead();
    const file = path.join(ROOT, 'components/One/One.tsx');
    const read = mock.method(fs, 'readFileSync');
    assert.match(S.readText(file), /One/);
    assert.equal(read.mock.callCount(), 0);
    read.mock.restore();
  } finally {
    S.watching(ROOT, false);
  }
});
