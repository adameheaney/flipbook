import { TMP } from './setup.js';
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createCompiler } from '../server/compile/compiler.js';
import { appStyleText, stopHelpers } from '../server/app/styles.js';
import { clearScanCache, scanSoon } from '../server/scan/scan.js';

const APP = path.join(TMP, 'build-scan');
const ROOT = path.join(APP, '.flipbook');
const put = (rel, text) => {
  const file = path.join(APP, ...rel.split('/'));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};

before(() => {
  put('package.json', '{ "dependencies": { "react": "19" } }');
  put('vite.config.js', "import path from 'node:path';\nexport default { resolve: { alias: { '~ui': path.resolve(__dirname, 'src/ui') } } };\n");
  put('src/ui/Card.jsx', 'export const Card = () => <p>the card</p>;\n');
  put('src/Home.jsx', "import { Card } from '~ui/Card';\nexport const Home = () => <Card />;\n");
  put('src/Unrelated.jsx', 'export const Unrelated = () => <i />;\n');
  put('src/plain.scss', '.a { color: red; }\n');
  put('src/uses.scss', "@use '~ui/colors';\n");
  put('.flipbook/tokens.ts', 'export const motionTokens = {};\n');
  put('.flipbook/app/preview.tsx', 'export const Preview = ({ children }) => children;\n');
  put('.flipbook/pages/Home/Home.demo.tsx', "import { Home } from '@app/src/Home';\nexport default () => <Home />;\n");
});

test('a build that needs the scan of the app waits for the one beside the server', async (t) => {
  clearScanCache();
  const read = t.mock.method(fs, 'readFileSync');
  const compiler = createCompiler({ root: ROOT, app: APP, base: '/ws' });
  const out = await compiler.compile('pages/Home/Home.demo.tsx');
  const readHere = read.mock.calls.filter((c) => String(c.arguments[0]).endsWith('Unrelated.jsx'));
  read.mock.restore();
  assert.deepEqual(out.problems, []);
  assert.match((await compiler.serve(out.url)).body, /the card/);
  assert.equal(readHere.length, 0);
  compiler.close();
});

test('a Sass file waits for the scan only when it loads another file', async (t) => {
  t.after(stopHelpers);
  clearScanCache();
  let finish;
  const scan = scanSoon(APP, () => ({ done: new Promise((done) => (finish = done)), stop: () => finish(null) }));
  const settled = [];
  const style = (name) => appStyleText(path.join(APP, 'src', name), { app: APP, root: ROOT }).then(() => {}, () => {}).then(() => settled.push(name));
  const uses = style('uses.scss');
  await style('plain.scss');
  assert.deepEqual(settled, ['plain.scss']);
  finish(null);
  await Promise.all([scan, uses]);
  assert.deepEqual(settled, ['plain.scss', 'uses.scss']);
});
