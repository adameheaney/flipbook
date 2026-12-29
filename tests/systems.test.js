import { TMP, ROOT, CONFIG_DIR, put, read, resetRoot } from './setup.js';
import { test, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as S from '../server/store.js';
import * as W from '../server/workspace.js';
import * as H from '../server/history/history.js';
import { addToLibrary } from '../server/app/library.js';
import { createCompiler } from '../server/compile/compiler.js';
import { stopHelpers } from '../server/app/styles.js';
import { addSystem, systemPlan } from '../server/systems/add.js';
import { deleteSystem, listSystems, systemFolder, systemRoot } from '../server/systems/folder.js';
import { saveSystem, whatToSave } from '../server/systems/save.js';

const item = (dir, name, code, css, spec = {}) => {
  put(`${dir}/${name}/${name}.tsx`, code);
  if (css) put(`${dir}/${name}/${name}.css`, css);
  put(`${dir}/${name}/${name}.demo.tsx`, `import { ${name} } from './${name}';\nexport default function Demo() { return <${name} />; }\n`);
  put(`${dir}/${name}/spec.json`, { status: 'approved', name, kind: { components: 'component', pages: 'page', shells: 'shell' }[dir], description: `The ${name}`, props: [], states: [], uses: {}, builtAgainst: { tokens: {} }, approvedFrom: { run: 'x', variant: 'a' }, ...spec });
};
const fill = () => {
  resetRoot();
  fs.rmSync(path.join(ROOT, 'systems.json'), { force: true });
  item('components', 'Button', "import './Button.css';\nexport const Button = () => <button className=\"b\">Go</button>;\n", '.b { color: var(--color-accent); }\n');
  item('components', 'Card', "import { Button } from '@ds/Button/Button';\nexport const Card = () => <div><Button /></div>;\n");
  item('components', 'Draft', 'export const Draft = () => null;\n', '', { status: 'draft' });
  item('shells', 'Frame', 'export const Frame = ({ children }: any) => <main>{children}</main>;\n', '', { default: true, slots: [] });
  item('pages', 'Home', "import { Card } from '@ds/Card/Card';\nexport const Home = () => <Card />;\n", '', { shell: { name: 'Frame', props: {} } });
};
const empty = () => {
  resetRoot();
  put('tokens.json', { color: { accent: { $value: '#ff0000', $type: 'color' } } });
  put('standards.json', []);
  fs.rmSync(path.join(ROOT, 'systems.json'), { force: true });
};
const says = (status, words) => (e) => e.status === status && words.test(e.message);
const names = (list) => list.map((x) => x.name).sort();

beforeEach(() => {
  W.openWorkspace(null);
  fs.rmSync(path.join(CONFIG_DIR, 'systems'), { recursive: true, force: true });
  S.forgetTree(path.join(CONFIG_DIR, 'systems'));
  fill();
});

test('what can be saved leaves drafts out and says what each design needs', () => {
  const offer = whatToSave();
  assert.deepEqual(names(offer.items), ['Button', 'Card', 'Frame', 'Home']);
  assert.deepEqual(offer.items.find((i) => i.name === 'Home').needs.sort(), ['component/Card', 'shell/Frame']);
});

test('a saved design system is an ordinary Flipbook folder without the history of its project', async () => {
  put('product.md', '# Night Market\n\nSecret plans\n');
  put('tokens.json', { color: { accent: { $value: '#2563eb', $type: 'color', $extensions: { from: ['--brand'], mode: { dark: '#88aaff' } } } } });
  const out = await saveSystem({ name: ' Night  Market ' });
  assert.equal(out.id, 'night-market');
  assert.deepEqual(names(out.saved), ['Button', 'Card', 'Frame', 'Home']);
  const root = systemRoot('night-market');
  const spec = JSON.parse(fs.readFileSync(path.join(root, 'components/Button/spec.json'), 'utf8'));
  assert.equal(spec.status, 'approved');
  assert.ok(!('builtAgainst' in spec) && !('approvedFrom' in spec));
  assert.ok(!fs.readFileSync(path.join(root, 'tokens.json'), 'utf8').includes('--brand'));
  assert.equal(fs.readFileSync(path.join(root, 'product.md'), 'utf8'), '# Night Market\n');
  assert.equal(W.openWorkspace(systemFolder('night-market')).current.name, 'Night Market');
  assert.equal(S.listArtifacts().length, 4);
  W.openWorkspace(null);
  const [listed] = listSystems();
  assert.deepEqual([listed.name, listed.items.length, listed.open, listed.colors[0]], ['Night Market', 4, false, { name: 'color-accent', light: '#2563eb', dark: '#88aaff' }]);
});

test('picking one design brings what it uses, and a name already used asks first', async () => {
  const out = await saveSystem({ name: 'Small', items: ['component/Card'], rules: false });
  assert.deepEqual(names(out.saved), ['Button', 'Card']);
  await assert.rejects(saveSystem({ name: 'small' }), says(409, /already saved/));
  await assert.rejects(saveSystem({ name: 'Other', items: ['component/Draft'] }), says(404, /no approved/));
  await assert.rejects(saveSystem({ name: '  ' }), says(400, /name/));
  const again = await saveSystem({ name: 'small', items: ['component/Button'], replace: true });
  assert.equal(again.replaced, true);
  assert.deepEqual(names(listSystems()[0].items), ['Button']);
  assert.deepEqual(fs.readdirSync(path.join(CONFIG_DIR, 'systems')), ['small']);
});

test('adding keeps what the project has, and is one Undo step', async () => {
  await saveSystem({ name: 'Kit' });
  empty();
  item('components', 'Button', 'export const Button = () => <b>Mine</b>;\n');
  const before = read('tokens.json');
  const out = await H.track('Added Kit', () => addSystem('kit'));
  assert.deepEqual(names(out.added), ['Card', 'Frame', 'Home']);
  assert.deepEqual(out.kept.map((k) => k.name), ['Button']);
  assert.match(read('components/Button/Button.tsx'), /Mine/);
  assert.equal(S.getTokens().flat.find((t) => t.path === 'color.accent').value, '#ff0000');
  assert.ok(S.getTokens().flat.some((t) => t.path === 'space.2'));
  assert.equal(S.getStandards().length, 2);
  assert.equal(S.getArtifact('shell', 'Frame').spec.default, true);
  assert.deepEqual(S.getArtifact('page', 'Home').stale, []);
  await H.undo();
  assert.equal(read('tokens.json'), before);
  assert.ok(!fs.existsSync(path.join(ROOT, 'components/Card')));
  assert.ok(!fs.existsSync(path.join(ROOT, 'systems.json')));
});

test('a clash can take the design system’s side', async () => {
  await saveSystem({ name: 'Kit' });
  empty();
  item('components', 'Button', 'export const Button = () => <b>Mine</b>;\n');
  addSystem('kit', { take: ['component/Button', 'token/color.accent'] });
  assert.match(read('components/Button/Button.tsx'), /className="b"/);
  assert.equal(S.getTokens().flat.find((t) => t.path === 'color.accent').value, '{color.blue.600}');
});

test('one component without the tokens brings only the tokens it needs that are missing', async () => {
  await saveSystem({ name: 'Kit' });
  empty();
  put('tokens.json', {});
  const out = addSystem('kit', { items: ['component/Card'], tokens: false, rules: false });
  assert.deepEqual(names(out.added), ['Button', 'Card']);
  assert.deepEqual(S.getTokens().flat.map((t) => t.path).sort(), ['color.accent', 'color.blue.600']);
  assert.deepEqual(S.getStandards(), []);
});

test('adding again brings what changed and leaves what was edited or deleted here', async () => {
  await saveSystem({ name: 'Kit' });
  empty();
  put('tokens.json', {});
  addSystem('kit');
  const here = fs.mkdtempSync(path.join(TMP, 'project-'));
  for (const name of ['components', 'pages', 'shells', 'tokens.json', 'standards.json', 'systems.json']) fs.cpSync(path.join(ROOT, name), path.join(here, name), { recursive: true });
  fill();
  put('components/Button/Button.css', '.b { color: red; }\n');
  put('components/Card/Card.tsx', "import { Button } from '@ds/Button/Button';\nexport const Card = () => <section><Button /></section>;\n");
  put('tokens.json', { color: { accent: { $value: '#00ff00', $type: 'color' }, bg: { $value: '#111111', $type: 'color' } } });
  await saveSystem({ name: 'Kit', replace: true });
  resetRoot();
  for (const name of fs.readdirSync(here)) fs.cpSync(path.join(here, name), path.join(ROOT, name), { recursive: true });
  put('components/Card/Card.tsx', 'export const Card = () => <i>Edited</i>;\n');
  fs.rmSync(path.join(ROOT, 'pages/Home'), { recursive: true });
  const tokens = JSON.parse(read('tokens.json'));
  tokens.color.bg.$value = '#222222';
  put('tokens.json', tokens);
  const states = Object.fromEntries(systemPlan('kit').items.map((i) => [i.name, i.state]));
  assert.deepEqual(states, { Button: 'update', Card: 'clash', Home: 'removed', Frame: 'same' });
  const out = addSystem('kit');
  assert.deepEqual(names(out.updated), ['Button']);
  assert.deepEqual(names(out.kept), ['Card', 'Home']);
  assert.match(read('components/Card/Card.tsx'), /Edited/);
  const value = (p) => S.getTokens().flat.find((t) => t.path === p).value;
  assert.deepEqual([value('color.accent'), value('color.bg')], ['#00ff00', '#222222']);
});

test('what was deleted here stays deleted until it is picked or needed', async () => {
  await saveSystem({ name: 'Kit' });
  empty();
  put('tokens.json', {});
  addSystem('kit');
  fs.rmSync(path.join(ROOT, 'components/Button'), { recursive: true });
  const tokens = JSON.parse(read('tokens.json'));
  delete tokens.space;
  put('tokens.json', tokens);
  put('standards.json', S.getStandards().slice(1));
  const has = () => [fs.existsSync(path.join(ROOT, 'components/Button')), S.getTokens().flat.some((t) => t.path === 'space.2'), S.getStandards().length];
  assert.deepEqual(names(addSystem('kit').kept), ['Button']);
  assert.deepEqual(has(), [false, false, 1]);
  addSystem('kit', { items: ['component/Card'], take: ['token/space.2', 'rule/focus-visible'] });
  assert.deepEqual(has(), [true, true, 2]);
});

test('a token that cannot go where a group is, and what points at it, still leaves sound tokens', async () => {
  await saveSystem({ name: 'Kit' });
  empty();
  put('tokens.json', { color: { blue: { $value: '#0000aa', $type: 'color' } } });
  addSystem('kit');
  const flat = S.getTokens().flat;
  assert.equal(flat.find((t) => t.path === 'color.accent').value, '#2563eb');
  assert.equal(flat.find((t) => t.path === 'color.blue').value, '#0000aa');
  const state = () => systemPlan('kit').tokens.find((t) => t.path === 'color.accent').state;
  assert.equal(state(), 'same');
  addSystem('kit');
  assert.equal(state(), 'same');
});

test('font files travel with the design system', async () => {
  const from = fs.mkdtempSync(path.join(TMP, 'fonts-from-'));
  const to = fs.mkdtempSync(path.join(TMP, 'fonts-to-'));
  W.openWorkspace(from);
  fs.mkdirSync(path.join(from, 'public'));
  fs.writeFileSync(path.join(from, 'public/Brand.woff2'), Buffer.from([1, 2, 3, 255]));
  S.saveTokens({ $extensions: { fonts: [{ family: 'Brand', src: ['public/Brand.woff2'] }, { family: 'Gone', src: ['public/Gone.woff2'] }] }, font: { family: { sans: { $value: 'Brand, sans-serif', $type: 'fontFamily' } } } });
  const saved = await saveSystem({ name: 'Fonts' });
  assert.deepEqual(saved.lostFonts, ['Gone']);
  W.openWorkspace(to);
  assert.deepEqual(addSystem('fonts').fonts, ['Brand']);
  const [font] = S.getTokens().fonts;
  assert.deepEqual([...fs.readFileSync(path.join(to, font.src[0]))], [1, 2, 3, 255]);
});

test('only a saved design system can be read or deleted, and never the open one', async () => {
  for (const id of ['', '..', '../config', 'nope', 'C:']) assert.throws(() => systemPlan(id), says(404, /no saved/));
  await saveSystem({ name: 'Kit' });
  W.openWorkspace(systemFolder('kit'));
  assert.throws(() => deleteSystem('kit'), says(409, /open/));
  assert.throws(() => addSystem('kit'), says(409, /open/));
  await assert.rejects(saveSystem({ name: 'Kit', replace: true }), says(409, /open/));
  W.openWorkspace(null);
  assert.deepEqual(deleteSystem('kit'), { deleted: 'Kit' });
  assert.deepEqual(listSystems(), []);
  assert.ok(!S.readConfig().recent.some((p) => p.endsWith('kit')));
});

const APP = path.join(TMP, 'linked-app');
let compiler;
before(() => {
  const write = (rel, text) => {
    fs.mkdirSync(path.dirname(path.join(APP, rel)), { recursive: true });
    fs.writeFileSync(path.join(APP, rel), text);
  };
  write('package.json', '{"name":"linked-app","dependencies":{"react":"19.0.0"}}');
  write('src/ui.css', "*, ::before { box-sizing: border-box; }\nbody { color: var(--ink); font: 14px Arial; }\n:root { --ink: #111; --gap: 4px; }\nhtml.dark { --ink: #eee; }\n.pill { gap: var(--gap); color: var(--ink); }\n.pill:hover { opacity: .5; }\n.html-dark .other { color: red; }\n.unused { color: red; }\n@media (min-width: 40em) { .pill { gap: 8px; } }\n");
  write('src/Pill.tsx', "import { Mark } from './Mark';\nexport function Pill({ label }: { label: string }) { return <span className=\"pill\"><Mark />{label}</span>; }\n");
  write('src/Mark.tsx', 'export function Mark() { return <i className="mark">*</i>; }\n');
  write('src/Tag.module.css', '.tag { color: red; }\n');
  write('src/Tag.tsx', "import css from './Tag.module.css';\nexport function Tag() { return <b className={css.tag}>Tag</b>; }\n");
  write('src/App.tsx', "import { Pill } from './Pill';\nimport { Tag } from './Tag';\nimport { Mark } from './Mark';\nimport './ui.css';\nexport function App() { return <main><Pill label=\"One\" /><Pill label=\"Two\" /><Mark /><Tag /></main>; }\n");
  write('src/main.tsx', "import { createRoot } from 'react-dom/client';\nimport { App } from './App';\ncreateRoot(document.body).render(<App />);\n");
  write('.flipbook/tokens.json', '{}');
  write('.flipbook/app/preview.tsx', "import type { ReactNode } from 'react';\nimport '@app/src/ui.css';\nexport const page = { dark: { className: 'dark' } };\nexport default function Preview({ children }: { children: ReactNode }) { return <>{children}</>; }\n");
});
after(async () => {
  compiler?.close();
  await stopHelpers?.();
});

test('linked components are saved with their own code and styles, and work without the app', async () => {
  W.openWorkspace(APP);
  await addToLibrary({ ids: ['src/Pill.tsx#Pill', 'src/Mark.tsx#Mark', 'src/Tag.tsx#Tag'] });
  assert.ok(S.getArtifact('component', 'Pill').spec.link);
  compiler = createCompiler({ root: S.getRoot(), base: '/ws' });
  const out = await saveSystem({ name: 'Linked' }, { compiler });
  assert.deepEqual(out.leftOut.map((l) => l.name), ['Tag']);
  assert.match(out.leftOut[0].why, /CSS modules/);
  assert.ok(names(out.saved).includes('Pill') && names(out.saved).includes('Mark'));
  const at = path.join(systemRoot('linked'), 'components/Pill');
  const code = fs.readFileSync(path.join(at, 'Pill.tsx'), 'utf8');
  const css = fs.readFileSync(path.join(at, 'Pill.css'), 'utf8');
  assert.match(code, /@ds\/Mark\/Mark/);
  assert.ok(!code.includes('@app/'));
  assert.match(css, /\.pill:hover/);
  assert.match(css, /@media/);
  assert.match(css, /\[data-theme="dark"\]/);
  assert.ok(!/unused|\.other/.test(css));
  assert.ok(!('link' in JSON.parse(fs.readFileSync(path.join(at, 'spec.json'), 'utf8'))));
});
