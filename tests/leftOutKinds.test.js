import { TMP } from './setup.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import * as S from '../server/store.js';
import { apiHandlers } from '../server/api.js';
import { syncRequest } from '../server/agents/link.js';
import { callTool } from '../server/mcp/tools.js';
import { clearScanCache } from '../server/scan/scan.js';
import { hasPicked } from '../server/app/candidates.js';
import { stylesNotLoaded } from '../server/app/globalStyles.js';
import { libraryNow } from '../server/app/library.js';
import { addedText, leftOutGroups, newsOf, pickLine, waitsForPick } from '../src/flipbook/item/linked.ts';
import { syncView } from '../src/flipbook/sync/syncing.ts';

const APP = path.join(TMP, 'kinds-app');
const put = (rel, text) => {
  const file = path.join(APP, ...rel.split('/'));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};
const flipbook = apiHandlers();
const api = (method, url, body) => {
  const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]);
  Object.assign(req, { method, url, headers: { host: 'localhost' } });
  return new Promise((resolve) => {
    const res = { statusCode: 200, setHeader: () => {}, end: (text) => resolve({ status: res.statusCode, body: text ? JSON.parse(text) : null }) };
    flipbook.handle(req, res, () => resolve({ status: 404, body: null }));
  });
};
const library = async (args) => JSON.parse((await callTool('flipbook_library', args)).content[0].text);
const seen = async () => (await api('GET', '/api/library')).body;
const PLAIN = 'export const Preview = ({ children }) => children;\n';
const PARTS = Array.from({ length: 14 }, (_, i) => `Part${String.fromCharCode(65 + i)}`);
const MAIN = `import { createRoot } from 'react-dom/client';\nimport './index.css';\n${PARTS.map((n) => `import { ${n} } from './ui/${n}';\n`).join('')}const App = () => <main>${PARTS.map((n) => `<${n} />`).join('')}</main>;\ncreateRoot(document.body).render(<App />);\n`;

before(() => {
  put('package.json', '{ "name": "kinds", "dependencies": { "react": "19" } }');
  put('src/main.tsx', MAIN);
  put('src/index.css', '.part { color: red }\n');
  for (const name of PARTS) put(`src/ui/${name}.tsx`, `export const ${name} = () => <b className="part">${name}</b>;\n`);
  put('.flipbook/app/preview.tsx', PLAIN);
  S.setWorkspace(APP);
  S.init();
  clearScanCache();
});
after(() => {
  flipbook.close();
  S.setWorkspace(null);
});

const missing = (preview, component = 'src/ui/PartA.tsx') => {
  put('.flipbook/app/preview.tsx', preview);
  return stylesNotLoaded({ app: APP, root: S.getRoot(), scan: libraryNow().scan, component });
};

test('the app\'s styles are missing only when nothing the component is drawn with loads any', () => {
  put('.flipbook/app/fonts.css', "@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500');\n@font-face { font-family: Own; src: url(own.woff2); }\n");
  put('.flipbook/app/copied.css', '.part { color: red }\n');
  put('src/Theme.tsx', "import './index.css';\nexport const Theme = ({ children }) => children;\n");
  put('src/ui/Tagged.tsx', "import './tagged.css';\nexport const Tagged = () => <i />;\n");
  put('src/ui/tagged.css', 'i { color: red }\n');
  put('src/ui/Boxed.tsx', "import css from './Boxed.module.css';\nexport const Boxed = () => <i className={css.box} />;\n");
  put('src/ui/Boxed.module.css', '.box { color: var(--ink) }\n');
  assert.deepEqual(missing(PLAIN), ['src/index.css']);
  assert.deepEqual(missing(`import './fonts.css';\nimport '@fontsource/inter/400.css';\n${PLAIN}`), ['src/index.css'], 'fonts are not its styles');
  assert.deepEqual(missing(PLAIN, 'src/ui/Boxed.tsx'), ['src/index.css'], 'nor is a CSS module');
  assert.deepEqual(missing(`import '@app/src/index.css';\n${PLAIN}`), []);
  assert.deepEqual(missing(`import './copied.css';\n${PLAIN}`), []);
  assert.deepEqual(missing(`import { Theme } from '@app/src/Theme';\n${PLAIN}`), [], 'through a component');
  assert.deepEqual(missing(`import '@acme/ui/dist/ui.css';\n${PLAIN}`), [], 'through a package');
  assert.deepEqual(missing('export const Preview = ({ children }) => <><link rel="stylesheet" href="/app.css" />{children}</>;\n'), []);
  assert.deepEqual(missing(PLAIN, 'src/ui/Tagged.tsx'), [], 'the component brings its own');
});

test('no styles are said to be missing when the app\'s entry has none, or cannot be told', () => {
  const scan = libraryNow().scan;
  const at = { app: APP, root: S.getRoot(), component: 'src/ui/PartA.tsx' };
  put('.flipbook/app/preview.tsx', PLAIN);
  assert.deepEqual(stylesNotLoaded({ ...at, scan: { ...scan, entryStyles: [] } }), []);
  assert.deepEqual(stylesNotLoaded({ ...at, scan: null }), []);
  put('src/index.css', '/* nothing yet */\n');
  assert.deepEqual(stylesNotLoaded({ ...at, scan }), []);
  put('src/index.css', '.part { color: red }\n');
  assert.deepEqual(stylesNotLoaded({ ...at, scan }), ['src/index.css']);
});

test('until the agent picks, the long list waits, also after the person adds one by hand', async () => {
  put('.flipbook/app/preview.tsx', PLAIN);
  const first = await seen();
  assert.equal(first.library.picked, false);
  assert.ok(first.leftOut.length > 12 && first.leftOut.every((c) => !c.fresh), 'none is marked new before a pick');
  assert.equal(waitsForPick(first), true);
  const { body } = await api('POST', '/api/library/add', { id: 'src/ui/PartA.tsx#PartA' });
  assert.deepEqual(body.added, ['PartA']);
  assert.equal(body.unstyled, true);
  const after = await seen();
  assert.equal(after.library.picked, false);
  assert.match(newsOf(after.library, true, true).title, /^\d+ more components in your app$/);
  put('.flipbook/app/preview.tsx', `import '@app/src/index.css';\n${PLAIN}`);
  assert.equal((await api('POST', '/api/library/add', { id: 'src/ui/PartB.tsx#PartB' })).body.unstyled, undefined);
});

test('the agent is told about missing styles, in a sync and by status', async () => {
  const here = { items: new Set(['component/PartA']), locked: [] };
  assert.doesNotMatch(syncRequest(here), /global stylesheets/);
  assert.equal((await library({ action: 'status', waitSeconds: 0 })).stylesNotLoaded, undefined);
  put('.flipbook/app/preview.tsx', PLAIN);
  assert.match(syncRequest(here), /none of the global stylesheets that the app's entry file imports \(src\/index\.css\)/);
  assert.match((await library({ action: 'status', waitSeconds: 0 })).stylesNotLoaded, /src\/index\.css/);
});

test('a pick by the agent settles it, and a later component is new', async () => {
  await library({ action: 'add', ids: ['PartC'] });
  assert.equal((await seen()).library.picked, true);
  put('src/ui/Late.tsx', 'export const Late = () => <b>Late</b>;\n');
  put('src/main.tsx', MAIN.replace("import './index.css';", "import './index.css';\nimport { Late } from './ui/Late';").replace('<main>', '<main><Late />'));
  clearScanCache();
  const now = await seen();
  assert.equal(now.library.picked, true);
  assert.deepEqual(now.leftOut.filter((c) => c.fresh).map((c) => c.name), ['Late']);
});

test('a pick is told from how many components are settled', () => {
  const entries = (fresh, linked, passed) => [
    ...Array.from({ length: fresh }, () => ({ kind: 'component', state: 'new' })),
    ...Array.from({ length: linked }, () => ({ kind: 'component', state: 'shown', item: {} })),
    ...Array.from({ length: passed }, () => ({ kind: 'component', state: 'left out', passedOver: true })),
    { kind: 'page', state: 'shown', item: {} },
    { kind: 'component', state: 'left out', why: 'a provider', passedOver: true },
  ];
  assert.equal(hasPicked({ entries: entries(217, 0, 0) }), false);
  assert.equal(hasPicked({ entries: entries(215, 1, 1) }), false, 'one added and one deleted by hand');
  assert.equal(hasPicked({ entries: entries(3, 20, 194) }), true);
  assert.equal(hasPicked({ entries: entries(1, 14, 0) }), true, 'everything was picked');
  assert.equal(hasPicked({ entries: entries(0, 0, 0) }), true);
});

const one = (name, hint, fresh = false) => ({ id: name, name, file: `src/${name}.tsx`, hint, places: 1, fresh });
const many = [...Array.from({ length: 12 }, (_, i) => one(`Part${i}`, 'page part', i === 11)), one('PinDialog', 'one job'), one('Frame', 'app shell'), one('Chip', 'building block')];

test('Left out is grouped by kind, building blocks first and the rest folded', () => {
  assert.deepEqual(leftOutGroups(many, '').map((g) => [g.title, g.items.length, g.fresh, g.open]), [['Building blocks', 1, 0, true], ['App shell', 1, 0, false], ['Parts of a page', 12, 1, false], ['For one job', 1, 0, false]]);
  assert.equal(leftOutGroups(many, '')[2].items[0].name, 'Part11', 'a new one leads its group');
  assert.ok(leftOutGroups(Array.from({ length: 13 }, (_, i) => one(`Part${i}`, 'page part')), '').every((g) => g.open), 'the only group is open');
  assert.ok(leftOutGroups([...many, one('PartX', 'one job')], 'part').every((g) => g.open), 'a search folds nothing');
});

test('one line stands for the list while it waits, and never repeats the notice', () => {
  const library = { picked: false, shown: 0, new: 15, changed: 0, gone: 0 };
  const linked = { library, ready: true, leftOut: many };
  const news = (l) => newsOf(l.library, l.ready, waitsForPick(l));
  assert.deepEqual(news(linked), { title: 'Your app has 15 components', line: 'Sync first, so your agent picks the building blocks.' });
  assert.equal(pickLine(linked), 'To add one yourself, find it by name.');
  const changed = { ...linked, library: { ...library, shown: 1, changed: 1 } };
  assert.equal(news(changed).update, true);
  assert.equal(pickLine(changed), 'Sync first, so your agent picks the building blocks. To add one yourself, find it by name.');
  assert.equal(pickLine({ ...linked, leftOut: many.slice(0, 12) }), '', 'a short list is shown as it is');
  assert.equal(pickLine({ ...linked, library: { ...library, picked: true } }), '');
  assert.equal(pickLine({ ...linked, ready: false }), '');
  const at = { ready: true, known: true, seen: 0 };
  assert.equal(syncView({ ...at, library: { ...library, shown: 1 } }), 'first');
  assert.equal(syncView({ ...at, library: { ...library, shown: 1, picked: true } }), 'quick');
});

test('the message after Add says when the app\'s styles are not loaded', () => {
  assert.equal(addedText('Button'), 'Button added');
  assert.equal(addedText('Button', true), 'Button added, but your app’s styles aren’t loaded here, so it may look unstyled. Sync with your agent to fix that');
});
