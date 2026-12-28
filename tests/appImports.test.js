import { TMP } from './setup.js';
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createCompiler } from '../server/compile/compiler.js';
import { frontendHome } from '../server/compile/packages.js';
import { appPublicFile } from '../server/compile/routes.js';
import * as React from 'react';
import * as jsxRuntime from 'react/jsx-runtime';
import * as ReactDOM from 'react-dom';
import { renderToStaticMarkup } from 'react-dom/server';
import { factoryOf, runInFrame } from '../src/preview/frameDesign.ts';
import { alreadyReplaced, appSeed, appSeedFiles, replacedFrom } from '../server/app/redesigns.js';
import { appStyleText } from '../server/app/styles.js';
import { standInsUsed } from '../server/app/files.js';

const APP = path.join(TMP, 'live-app');
const ROOT = path.join(APP, '.flipbook');
const put = (rel, text) => {
  const file = path.join(APP, ...rel.split('/'));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};
const built = async (code) => {
  put('.flipbook/pages/Home/Home.tsx', code);
  const compiler = createCompiler({ root: ROOT, app: APP, base: '/ws' });
  try {
    const out = await compiler.compile('pages/Home/Home.tsx');
    return { ...out, code: out.url ? (await compiler.serve(out.url)).body : '', css: (await Promise.all(out.styles.map((s) => compiler.serve(s.url)))).map((s) => s.body).join('\n') };
  } finally {
    compiler.close();
  }
};

before(() => {
  put('package.json', '{ "name": "live-app" }');
  put('tsconfig.json', '{ "compilerOptions": { "paths": { "@/*": ["./src/*"] } }, "include": ["src"] }');
  put('.flipbook/tokens.ts', 'export const motionTokens = {};\n');
  put('src/ui/shared.module.css', '.ring { outline: 1px solid red; }\n');
  put('src/ui/Button.module.css', ".button { composes: ring from './shared.module.css'; color: teal; }\n");
  put('src/ui/Button.tsx', "import styles from './Button.module.css';\nexport const Button = () => <button className={styles.button}>app button</button>;\n");
  put('src/ui/Bar.tsx', "import { Button } from '@/ui/Button';\nimport note from './note.txt?raw';\nexport const Bar = () => <div title={note}><Button /></div>;\n");
  put('src/ui/note.txt', 'a raw note');
});

test('a design imports the app\'s own component with its alias, CSS module and raw file', async () => {
  const out = await built("import { Bar } from '@app/src/ui/Bar';\nexport default Bar;\n");
  assert.deepEqual(out.problems, []);
  assert.match(out.code, /app button/);
  assert.match(out.code, /a raw note/);
  assert.match(out.css, /color: teal/);
  assert.match(out.css, /outline: 1px solid red/);
});

test('a redesigned component takes the place of the app\'s inside its other components', async () => {
  put('.flipbook/components/Button/Button.tsx', 'export const Button = () => <button>new button</button>;\n');
  put('.flipbook/app/preview.tsx', 'export const Preview = ({ children }) => children;\n');
  put('.flipbook/components/Button/spec.json', '{ "status": "approved", "replaces": { "file": "src/ui/Button.tsx", "export": "Button" } }');
  const out = await built("import { Bar } from '@app/src/ui/Bar';\nexport default Bar;\n");
  for (const dir of ['components', 'app']) fs.rmSync(path.join(ROOT, dir), { recursive: true, force: true });
  assert.match(out.code, /new button/);
});

test('a server action is replaced by one that never finishes, and its server code stays out', async () => {
  put('src/actions.ts', "'use server';\nimport { db } from 'some-database';\nexport async function addNote() { return db.write('secret query'); }\n");
  const out = await built("import { addNote } from '@app/src/actions';\nexport default () => <form action={addNote} />;\n");
  assert.deepEqual(out.problems, []);
  assert.doesNotMatch(out.code, /secret query|some-database/);
});

test('an app file that does not exist is reported, not built', async () => {
  const out = await built("import { Gone } from '@app/src/ui/Gone';\nexport default Gone;\n");
  assert.equal(out.url, null);
  assert.match(out.problems[0].message, /@app\/src\/ui\/Gone/);
});

test('the preview wraps a demo, brings the sample answers and gives the page its look', async () => {
  put('.flipbook/app/preview.tsx', "export const page = { light: { className: 'app-light' } };\nexport const Preview = ({ children, path }) => <main data-path={path}>{children}</main>;\n");
  put('.flipbook/app/answers.json', '{ "/api/orders": ["sample order"] }');
  put('.flipbook/tokens.json', '{ "color": { "accent": { "$value": "teal", "$type": "color", "$extensions": { "from": ["--primary"] } } } }');
  put('.flipbook/pages/Home/Home.tsx', "export const Home = () => <p>home page</p>;\n");
  put('.flipbook/pages/Home/Home.demo.tsx', "import { Home } from './Home';\nexport const preview = { path: '/orders/42' };\nexport default () => <Home />;\n");
  const compiler = createCompiler({ root: ROOT, app: APP, base: '/ws' });
  const out = await compiler.compile('pages/Home/Home.demo.tsx');
  const code = (await compiler.serve(out.url)).body;
  const css = (await Promise.all(out.styles.map((s) => compiler.serve(s.url)))).map((s) => s.body).join('\n');
  compiler.close();
  fs.rmSync(path.join(ROOT, 'app'), { recursive: true, force: true });
  assert.deepEqual(out.problems, []);
  for (const part of [/data-path/, /\/orders\/42/, /sample order/, /app-light/, /flipbookPage/]) assert.match(code, part);
  assert.match(css, /--primary: var\(--color-accent\)/);
});

test('Flipbook\'s guard sits inside the app\'s preview, right around the design, and the design never sees it', async () => {
  put('.flipbook/app/preview.tsx', 'export const Preview = ({ children }) => <main>{children}</main>;\n');
  put('.flipbook/pages/Home/Home.tsx', 'export const Home = (props) => <p>{Object.keys(props).join()}</p>;\n');
  put('.flipbook/pages/Home/Home.demo.tsx', "import { Home } from './Home';\nexport default (props) => <Home {...props} />;\n");
  const compiler = createCompiler({ root: ROOT, app: APP, base: '/ws' });
  const out = await compiler.compile('pages/Home/Home.demo.tsx');
  const code = (await compiler.serve(out.url)).body;
  compiler.close();
  fs.rmSync(path.join(ROOT, 'app'), { recursive: true, force: true });
  assert.deepEqual(out.problems, []);
  const Demo = runInFrame(factoryOf(code, out.url), {}, { react: React, 'react/jsx-runtime': jsxRuntime, 'react-dom': ReactDOM }).default;
  const flipbookGuard = ({ children }) => React.createElement('section', null, children);
  assert.equal(renderToStaticMarkup(React.createElement(Demo, { flipbookTheme: 'light', flipbookGuard, label: 'Save' })), '<main><section><p>label</p></section></main>');
  assert.equal(renderToStaticMarkup(React.createElement(Demo, { flipbookTheme: 'light', label: 'Save' })), '<main><p>label</p></main>');
});

test('a redesign starts from the app\'s code, with its imports turned into @app paths', () => {
  const where = { app: APP, root: ROOT };
  const replaces = replacedFrom('src/ui/Bar.tsx', 'Bar', where);
  assert.deepEqual(replaces, { file: 'src/ui/Bar.tsx', export: 'Bar' });
  const code = appSeed(replaces, 'Bar', where);
  assert.match(code, /from '@app\/src\/ui\/Button'/);
  assert.match(code, /from '@app\/src\/ui\/note.txt\?raw'/);
  assert.match(replacedFrom('src/ui/Bar.tsx#Nope', 'Bar', where).error, /does not export Nope/);
  put('src/ui/Named.tsx', 'const Inner = () => null;\nexport { Inner as Outer };\n');
  assert.match(replacedFrom('src/ui/Named.tsx#Inner', 'Named', where).error, /does not export Inner/);
  assert.equal(replacedFrom('src/ui/Named.tsx#Outer', 'Named', where).export, 'Outer');
  assert.match(replacedFrom('../secrets.tsx', 'Bar', where).error, /is not a component file/);
});

test('a default export can be redesigned under Flipbook\'s own name', () => {
  put('src/ui/Tag.js', "import React from 'react';\nexport default function Tag() { return <b>app tag</b>; }\n");
  put('src/ui/Row.tsx', "import Tag from './Tag';\nexport const Row = () => <Tag />;\n");
  const where = { app: APP, root: ROOT };
  const replaces = replacedFrom('src/ui/Tag', 'Tag', where);
  assert.equal(replaces.export, 'default');
  assert.match(appSeed(replaces, 'Tag', where), /export function Tag\(/);
});

const approve = (name, file, exported) => {
  put(`.flipbook/components/${name}/${name}.tsx`, `export const ${name} = () => <button>${name} redesigned</button>;\n`);
  put(`.flipbook/components/${name}/spec.json`, JSON.stringify({ status: 'approved', replaces: { file, export: exported } }));
};
const clear = () => {
  for (const dir of ['components', 'app']) fs.rmSync(path.join(ROOT, dir), { recursive: true, force: true });
};
const withPreview = () => put('.flipbook/app/preview.tsx', 'export const Preview = ({ children }) => children;\n');

test('a scene compiled before a redesign existed shows it once it is approved, and the app\'s own again once it is not', async () => {
  withPreview();
  put('.flipbook/pages/Home/Home.tsx', "import { Bar } from '@app/src/ui/Bar';\nexport default Bar;\n");
  const compiler = createCompiler({ root: ROOT, app: APP, base: '/ws' });
  const code = async () => (await compiler.serve((await compiler.compile('pages/Home/Home.tsx')).url)).body;
  assert.match(await code(), /app button/);
  approve('Button', 'src/ui/Button.tsx', 'Button');
  assert.match(await code(), /Button redesigned/);
  fs.rmSync(path.join(ROOT, 'components'), { recursive: true });
  assert.match(await code(), /app button/);
  compiler.close();
  clear();
});

test('two redesigns of one export are refused, and never stop the app\'s file from building', async () => {
  withPreview();
  approve('Button', 'src/ui/Button.tsx', 'Button');
  approve('ButtonB', 'src/ui/Button.tsx', 'Button');
  assert.match(alreadyReplaced({ file: 'src/ui/Button.tsx', export: 'Button' }, 'Third', ROOT), /already the approved redesign/);
  assert.equal(alreadyReplaced({ file: 'src/ui/Button.tsx', export: 'Other' }, 'Third', ROOT), null);
  const out = await built("import { Bar } from '@app/src/ui/Bar';\nexport default Bar;\n");
  clear();
  assert.deepEqual(out.problems, []);
  assert.match(out.code, /Button redesigned/);
});

test('a component exported by name and as the default is replaced both ways', async () => {
  withPreview();
  put('src/ui/Chip.tsx', 'export const Chip = () => <i>app chip</i>;\nexport default Chip;\n');
  put('src/ui/Both.tsx', "import Chip, { Chip as Named } from './Chip';\nexport const Both = () => <><Chip /><Named /></>;\n");
  approve('Chip', 'src/ui/Chip.tsx', 'Chip');
  const out = await built("import { Both } from '@app/src/ui/Both';\nexport default Both;\n");
  clear();
  assert.match(out.code, /Chip redesigned/);
});

test('every kind of default export gives the redesign its name to start from', () => {
  const where = { app: APP, root: ROOT };
  for (const code of ['function Tag() { return null; }\nexport default Tag\n', 'const Inner = () => null;\nexport default memo(Inner);\n', 'export default () => null;\n', 'const Tag = () => null;\nexport { Tag as default };\n']) {
    put('src/ui/Tag2.tsx', code);
    const seeded = appSeed({ file: 'src/ui/Tag2.tsx', export: 'default' }, 'Tag', where);
    assert.match(seeded, /export \{[^}]*\bTag\b[^}]*\}|export (?:const|function) Tag/, code);
  }
});

test('a secret, and a file linked in from outside the app, never reach the page', async () => {
  put('.env', 'DATABASE_PASSWORD=hunter2\n');
  fs.mkdirSync(path.join(TMP, 'outside'), { recursive: true });
  fs.writeFileSync(path.join(TMP, 'outside', 'key.txt'), 'outside text');
  if (!fs.existsSync(path.join(APP, 'src', 'link'))) fs.symlinkSync(path.join(TMP, 'outside'), path.join(APP, 'src', 'link'), 'junction');
  for (const at of ['.env', 'src/link/key.txt']) {
    const out = await built(`import text from '@app/${at}?raw';\nexport default () => <p>{text}</p>;\n`);
    assert.equal(out.url, null, at);
  }
  fs.rmSync(path.join(APP, '.env'));
});

test('a changed VITE_ value reaches the design', async () => {
  put('.env', 'VITE_NAME=first\n');
  put('src/name.ts', 'export const name = import.meta.env.VITE_NAME;\n');
  put('.flipbook/pages/Home/Home.tsx', "import { name } from '@app/src/name';\nexport default () => <p>{name}</p>;\n");
  const compiler = createCompiler({ root: ROOT, app: APP, base: '/ws' });
  const code = async () => (await compiler.serve((await compiler.compile('pages/Home/Home.tsx')).url)).body;
  assert.match(await code(), /first/);
  put('.env', 'VITE_NAME=second one\n');
  assert.match(await code(), /second one/);
  compiler.close();
  fs.rmSync(path.join(APP, '.env'));
});

test('an app whose tsconfig cannot be read does not stop a plain design', async () => {
  const was = fs.readFileSync(path.join(APP, 'tsconfig.json'), 'utf8');
  put('tsconfig.json', '{ "extends": "@nobody/tsconfig-that-is-not-installed" }');
  const out = await built('export default () => <p>plain</p>;\n');
  put('tsconfig.json', was);
  assert.deepEqual(out.problems, []);
  assert.match(out.code, /plain/);
});

test('with an app set up, a design is compiled to run once per preview, on that preview\'s own page', async () => {
  withPreview();
  put('.flipbook/pages/Home/Home.css', '.home { color: red; }\n');
  put('.flipbook/pages/Home/Home.tsx', "import { createPortal } from 'react-dom';\nimport './Home.css';\nlet opened = 0;\nexport const Home = () => { opened += 1; return createPortal(<p>{opened}</p>, document.body); };\n");
  put('.flipbook/pages/Home/Home.demo.tsx', "import { Home } from './Home';\nexport default () => <Home />;\n");
  const compiler = createCompiler({ root: ROOT, app: APP, base: '/ws' });
  const out = await compiler.compile('pages/Home/Home.demo.tsx');
  const code = (await compiler.serve(out.url)).body;
  compiler.close();
  clear();
  assert.deepEqual(out.problems, []);
  assert.equal(out.framed, true);
  const factory = factoryOf(code, 'http://localhost/__c/x.js');
  const jsx = (type, props) => ({ type, props });
  const shared = { react: {}, 'react/jsx-runtime': { jsx, jsxs: jsx }, 'react-dom': { createPortal: (child, into) => ({ child, into }) } };
  const draw = (page) => {
    const mod = runInFrame(factory, page, shared);
    const demo = mod.default({}).props.children.props.children;
    return demo.type(demo.props).type({});
  };
  const [one, two] = [{ document: { body: 'first' } }, { document: { body: 'second' } }].map(draw);
  assert.deepEqual([one.into, two.into], ['first', 'second']);
  assert.deepEqual([one.child.props.children, two.child.props.children], [1, 1]);
});

test('an app in a subfolder is found with its packages, and its globs and url imports work', async () => {
  const REPO = path.join(TMP, 'nested-app');
  const root = path.join(REPO, '.flipbook');
  const write = (rel, text) => {
    const file = path.join(REPO, ...rel.split('/'));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
  };
  write('package.json', '{ "name": "repo" }');
  write('frontend/package.json', '{ "dependencies": { "react": "19", "tiny-thing": "1" } }');
  write('frontend/node_modules/tiny-thing/package.json', '{ "name": "tiny-thing", "main": "index.js" }');
  write('frontend/node_modules/tiny-thing/index.js', 'export const tiny = "from the package";\n');
  write('frontend/node_modules/tiny-thing/worker.js', 'postMessage("worker");\n');
  write('frontend/src/docs/one.md', '# One doc');
  write('frontend/src/Docs.jsx', "import worker from 'tiny-thing/worker.js?url';\nconst docs = import.meta.glob('./docs/*.md', { query: '?raw', import: 'default', eager: true });\nexport const Docs = () => <p title={worker}>{Object.values(docs)}</p>;\n");
  write('.flipbook/tokens.ts', 'export const motionTokens = {};\n');
  write('.flipbook/pages/Home/Home.tsx', "import { tiny } from 'tiny-thing';\nimport { Docs } from '@app/frontend/src/Docs';\nexport default () => <div>{tiny}<Docs /></div>;\n");
  const compiler = createCompiler({ root, app: REPO, base: '/ws' });
  const out = await compiler.compile('pages/Home/Home.tsx');
  const code = out.url ? (await compiler.serve(out.url)).body : '';
  compiler.close();
  assert.deepEqual(out.problems, []);
  for (const part of [/from the package/, /# One doc/, /data:text\/javascript;base64,/]) assert.match(code, part);
  assert.doesNotMatch(code, /import\.meta\.glob/);
});

test('Tailwind\'s Vite plugin is used even when its packages only offer an ES module', async () => {
  const REPO = path.join(TMP, 'vite-tailwind-app');
  const root = path.join(REPO, '.flipbook');
  const write = (rel, text) => {
    const file = path.join(REPO, ...rel.split('/'));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
  };
  const esm = (name, code, deps = '{}') => {
    write(`node_modules/${name}/package.json`, JSON.stringify({ name, type: 'module', exports: { '.': { import: './index.mjs' } }, dependencies: JSON.parse(deps) }));
    write(`node_modules/${name}/index.mjs`, code);
  };
  write('package.json', '{ "dependencies": { "react": "19", "@tailwindcss/vite": "4" } }');
  esm('@tailwindcss/vite', 'export default () => [];\n');
  esm('@tailwindcss/node', 'export const compile = async (css) => ({ root: null, sources: [], build: (found) => `.built { content: "${found.join(" ")}"; }` });\n');
  esm('@tailwindcss/oxide', 'export class Scanner { constructor({ sources }) { this.sources = sources; } scan() { return this.sources.map((s) => s.pattern); } }\n');
  write('src/index.css', '@import "tailwindcss" source(".");\n');
  write('.flipbook/tokens.ts', 'export const motionTokens = {};\n');
  write('.flipbook/pages/Home/Home.tsx', "import '@app/src/index.css';\nexport default () => <p>home</p>;\n");
  const compiler = createCompiler({ root, app: REPO, base: '/ws' });
  const out = await compiler.compile('pages/Home/Home.tsx');
  const css = (await Promise.all(out.styles.map((s) => compiler.serve(s.url)))).map((s) => s.body).join('\n');
  compiler.close();
  assert.deepEqual(out.problems, []);
  assert.match(css, /\.built/);
  assert.match(css, /tsx,jsx/);
});

test('an app\'s public images are served, and nothing else of the app is', () => {
  put('public/logos/mark.svg', '<svg/>');
  put('src/assets/inner.svg', '<svg/>');
  assert.ok(appPublicFile('/logos/mark.svg', APP, ROOT));
  for (const at of ['/src/assets/inner.svg', '/../src/assets/inner.svg', '/logos/none.svg', '/logos', '/package.json']) assert.equal(appPublicFile(at, APP, ROOT), null, at);
  assert.equal(appPublicFile('/logos/mark.svg', null, ROOT), null);
});

test('a redesign reaches the uses of a component inside the file that defines it', async () => {
  withPreview();
  put('src/ui/List.jsx', "import { useState } from 'react';\nexport function Due({ day }) { return <i>app due {day}</i>; }\nDue.displayName = 'Due';\nfunction Row() { const Dues = Due; return <li><Due day=\"Mon\" /><Dues day=\"Tue\" /></li>; }\nexport default function List() { useState(0); return <ul><Row /></ul>; }\n");
  approve('Due', 'src/ui/List.jsx', 'Due');
  const own = await built("import List, { Due } from '@app/src/ui/List';\nexport default () => <><List /><Due /></>;\n");
  put('.flipbook/components/Due/Due.tsx', "import { Due as Before } from '@app/src/ui/List';\nexport const Due = (props: any) => <b>new due <Before {...props} /></b>;\n");
  const wrapping = await built("import List from '@app/src/ui/List';\nexport default List;\n");
  clear();
  assert.deepEqual([...own.problems, ...wrapping.problems], []);
  assert.match(own.code, /Due redesigned/);
  assert.match(wrapping.code, /new due/);
  assert.match(wrapping.code, /app due/);
});

const shown = async (code) => {
  withPreview();
  put('.flipbook/pages/Shown/Shown.demo.tsx', code);
  const compiler = createCompiler({ root: ROOT, app: APP, base: '/ws' });
  const out = await compiler.compile('pages/Shown/Shown.demo.tsx');
  const text = out.url ? (await compiler.serve(out.url)).body : '';
  compiler.close();
  assert.deepEqual(out.problems, []);
  const mod = runInFrame(factoryOf(text, 'http://localhost/__c/shown.js'), { document: {} }, { react: React, 'react/jsx-runtime': jsxRuntime, 'react-dom': ReactDOM });
  return renderToStaticMarkup(React.createElement(mod.default));
};
const redesign = (name, file, exported, code) => {
  approve(name, file, exported);
  put(`.flipbook/components/${name}/${name}.tsx`, code);
};

test('a redesign shows in its own file, by name and as the default, and nothing of the original does', async () => {
  redesign('Due', 'src/ui/List.jsx', 'Due', 'export const Due = ({ day }: any) => <b>new {day}</b>;\n');
  assert.equal(await shown("import List, { Due } from '@app/src/ui/List';\nexport default () => <><List /><Due day=\"Wed\" /></>;\n"), '<ul><li><b>new Mon</b><b>new Tue</b></li></ul><b>new Wed</b>');
  redesign('Chip', 'src/ui/Chip.tsx', 'Chip', 'export const Chip = () => <b>new chip</b>;\n');
  assert.equal(await shown("import { Both } from '@app/src/ui/Both';\nexport default () => <Both />;\n"), '<b>new chip</b><b>new chip</b>');
  clear();
});

test('a redesign works for overloads, reassigned components, and parts attached to a component', async () => {
  put('src/ui/Over.tsx', 'export function Over(p: { a: string }): any;\nexport function Over(p: { b: string }): any;\nexport function Over(p: any) { return <i>old {p.a}</i>; }\nexport const Uses = () => <Over a="x" />;\n');
  redesign('Over', 'src/ui/Over.tsx', 'Over', 'export const Over = (p: any) => <b>new {p.a}</b>;\n');
  assert.equal(await shown("import { Uses } from '@app/src/ui/Over';\nexport default () => <Uses />;\n"), '<b>new x</b>');
  clear();
  put('src/ui/Again.jsx', 'let Again = () => <i>old</i>;\nAgain = Object.assign(Again, { Part: () => <u>part</u> });\nexport { Again };\n');
  redesign('Again', 'src/ui/Again.jsx', 'Again', 'export const Again = () => <b>new</b>;\n');
  assert.equal(await shown("import { Again } from '@app/src/ui/Again';\nexport default () => <Again />;\n"), '<b>new</b>');
  clear();
  put('src/ui/Card.jsx', "export function Card({ children }) { return <i>{children}</i>; }\nCard.displayName = 'Card';\nCard.Header = () => <i>old header</i>;\nCard.Footer = () => <i>old footer</i>;\n");
  redesign('Card', 'src/ui/Card.jsx', 'Card', "export function Card({ children }: any) { return <b>{children}</b>; }\nCard.Header = () => <b>new header</b>;\n");
  assert.equal(await shown("import { Card } from '@app/src/ui/Card';\nexport default () => <Card><Card.Header /><Card.Footer /></Card>;\n"), '<b><b>new header</b><i>old footer</i></b>');
  clear();
});

test('a redesign that wraps the original shares its context, also when it wraps it while loading', async () => {
  put('src/ui/Panel.jsx', "import { createContext, useContext } from 'react';\nconst Tone = createContext('none');\nexport const Panel = ({ children }) => <Tone.Provider value=\"set\"><i>{children}</i></Tone.Provider>;\nexport const PanelTitle = () => <u>{useContext(Tone)}</u>;\n");
  redesign('Panel', 'src/ui/Panel.jsx', 'Panel', "import { Panel as Before } from '@app/src/ui/Panel';\nexport const Panel = (p: any) => <b><Before {...p} /></b>;\n");
  const page = "import { Panel, PanelTitle } from '@app/src/ui/Panel';\nexport default () => <Panel><PanelTitle /></Panel>;\n";
  assert.equal(await shown(page), '<b><i><u>set</u></i></b>');
  put('.flipbook/components/Panel/Panel.tsx', "import { memo } from 'react';\nimport { Panel as Before } from '@app/src/ui/Panel';\nconst Kept = memo(Before);\nexport const Panel = (p: any) => <b><Kept {...p} /></b>;\n");
  assert.match(await shown(page), /^<b><i><u>/);
  clear();
});

test('a redesign and the app\'s files can import each other', async () => {
  put('src/ui/Tip.jsx', "import { Press } from './Press';\nexport const Tip = () => <u>tip <Press small /></u>;\n");
  put('src/ui/Press.jsx', "export const Press = () => <i>old</i>;\nPress.displayName = 'Press';\n");
  redesign('Press', 'src/ui/Press.jsx', 'Press', "import { Tip } from '@app/src/ui/Tip';\nexport const Press = ({ small }: any) => (small ? <b>new</b> : <b>new <Tip /></b>);\n");
  assert.equal(await shown("import { Press } from '../../components/Press/Press';\nexport default () => <Press />;\n"), '<b>new <u>tip <b>new</b></u></b>');
  clear();
});

test('app code may declare the names of the page\'s globals, and cannot leave the page or empty Flipbook\'s storage', async () => {
  put('src/names.js', "export const Image = 'my image';\nconst history = ['mine'];\nexport const count = history.length;\nexport const act = () => { window.location.href = '/login'; location.assign('/x'); window.location = '/y'; localStorage.setItem('theme', 'dark'); window.localStorage.clear(); return innerWidth; };\n");
  put('.flipbook/pages/Shown/Shown.demo.tsx', "import { Image, act, count } from '@app/src/names';\nexport const run = act;\nexport default () => <p>{Image} {count}</p>;\nexport const preview = { run: act };\n(globalThis as any).run = act;\n");
  withPreview();
  const compiler = createCompiler({ root: ROOT, app: APP, base: '/ws' });
  const out = await compiler.compile('pages/Shown/Shown.demo.tsx');
  const text = (await compiler.serve(out.url)).body;
  compiler.close();
  clear();
  const kept = new Map([['studio.route', '#/x']]);
  const localStorage = { get length() { return kept.size; }, key: (i) => [...kept.keys()][i] ?? null, getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v), removeItem: (k) => void kept.delete(k) };
  const location = { href: 'http://localhost/view', assign: () => assert.fail('it left the page') };
  const win = { document: {}, location, localStorage, sessionStorage: localStorage, innerWidth: 390 };
  runInFrame(factoryOf(text, 'http://localhost/__c/names.js'), win, { react: React, 'react/jsx-runtime': jsxRuntime, 'react-dom': ReactDOM });
  assert.equal(win.run(), 390);
  win.innerWidth = 800;
  assert.equal(win.run(), 800);
  assert.equal(location.href, 'http://localhost/view');
  assert.deepEqual([...kept.keys()], ['studio.route']);
});

test('a style tool that never answers is given up on', async () => {
  put('slow/package.json', '{ "dependencies": { "stuck": "1" } }');
  put('slow/node_modules/stuck/package.json', '{ "name": "stuck", "main": "index.js" }');
  put('slow/node_modules/stuck/index.js', "module.exports = () => ({ postcssPlugin: 'stuck', Once: () => new Promise(() => {}) });\nmodule.exports.postcss = true;\n");
  put('slow/postcss.config.cjs', 'module.exports = { plugins: { stuck: {} } };\n');
  put('slow/a.css', 'a { color: red; }\n');
  await assert.rejects(appStyleText(path.join(APP, 'slow', 'a.css'), { app: APP, root: ROOT, limit: 1500 }), /did not answer within/);
});

const card = () => {
  put('src/ui/Card.vue', '<template><div class="card"><slot /></div></template>\n');
  put('src/ui/Wraps.tsx', "import Card from './Card.vue';\nimport { Total } from '@/ui/Total';\nexport const Wraps = () => <Card title=\"t\"><Total /></Card>;\n");
  put('src/ui/Total.tsx', "import { db } from 'only-on-the-server';\nexport async function Total() { return <i>{await db.total()}</i>; }\n");
  put('.flipbook/app/config.json', '{ "standIns": { "@app/src/ui/Card.vue": "stand-ins/Card.tsx", "@app/src/ui/Total.tsx": "stand-ins/Total.tsx" } }');
  put('.flipbook/app/stand-ins/Card.css', '.card { color: plum; }\n');
  put('.flipbook/app/stand-ins/Card.tsx', "import './Card.css';\nexport default function Card({ title, children }: any) { return <div className=\"card\">{title}{children}</div>; }\n");
  put('.flipbook/app/stand-ins/Total.tsx', 'export const Total = () => <i>42</i>;\n');
};

test('a stand-in is used for an app file that cannot run here, in designs and in the app\'s own files', async () => {
  card();
  assert.equal(await shown("import Card from '@app/src/ui/Card.vue';\nimport { Wraps } from '@app/src/ui/Wraps';\nexport default () => <Card title=\"a\"><Wraps /></Card>;\n"), '<div class="card">a<div class="card">t<i>42</i></div></div>');
  assert.match((await built("import Card from '@app/src/ui/Card.vue';\nexport default Card;\n")).css, /plum/);
  clear();
});

test('a file that is not React and has no stand-in says what to do', async () => {
  card();
  put('.flipbook/app/config.json', '{}');
  for (const code of ["import Card from '@app/src/ui/Card.vue';\nexport default Card;\n", "import { Total } from '@app/src/ui/Total';\nexport default Total;\n"]) {
    const out = await built(code);
    assert.equal(out.url, null);
    assert.match(out.problems[0].message, /stand-in/);
  }
  assert.match(replacedFrom('src/ui/Card.vue', 'Card', { app: APP, root: ROOT }).error, /stand-in first/);
  clear();
});

test('a redesign of a part with a stand-in starts from the stand-in and then takes its place', async () => {
  card();
  const where = { app: APP, root: ROOT };
  const replaces = replacedFrom('src/ui/Card.vue', 'Card', where);
  assert.deepEqual(replaces, { file: 'src/ui/Card.vue', export: 'default' });
  const files = appSeedFiles(replaces, 'Card', where);
  assert.match(files['Card.tsx'], /export function Card/);
  assert.match(files['Card.css'], /plum/);
  redesign('Card', 'src/ui/Card.vue', 'default', 'export const Card = ({ children }: any) => <b>{children}</b>;\n');
  assert.equal(await shown("import { Wraps } from '@app/src/ui/Wraps';\nexport default () => <Wraps />;\n"), '<b><i>42</i></b>');
  clear();
});

test('the app files a design\'s stand-ins copy are found through the app\'s own files', () => {
  card();
  const files = { 'Home.tsx': "import { Wraps } from '@app/src/ui/Wraps';\nexport const Home = () => <Wraps />;\n" };
  const used = standInsUsed(files, { app: APP, root: ROOT });
  assert.deepEqual(Object.keys(used).sort(), ['src/ui/Card.vue', 'src/ui/Total.tsx']);
  put('src/ui/Card.vue', '<template><div class="card wide"><slot /></div></template>\n');
  assert.notEqual(standInsUsed(files, { app: APP, root: ROOT })['src/ui/Card.vue'], used['src/ui/Card.vue']);
  clear();
});

test('a stand-in has to be a file in the app folder, never a secret one, and a missing one is reported until it is written', async () => {
  card();
  put('.env', 'SECRET_KEY=hunter2');
  put('outside.txt', 'outside');
  for (const to of ['../../.env', '../../outside.txt', 'stand-ins/Later.tsx']) {
    put('.flipbook/app/config.json', JSON.stringify({ standIns: { '@app/src/ui/Card.vue': to } }));
    const out = await built("import text from '@app/src/ui/Card.vue?raw';\nexport default text;\n");
    assert.equal(out.url, null);
    assert.match(out.problems[0].message, /stand-in for @app\/src\/ui\/Card\.vue/);
  }
  put('src/ui/Plain.tsx', 'export const Plain = () => <i>original</i>;\n');
  put('.flipbook/app/config.json', '{ "standIns": { "@app/src/ui/Plain.tsx": "stand-ins/Plain.tsx" } }');
  put('.flipbook/pages/Home/Home.tsx', "import { Plain } from '@app/src/ui/Plain';\nexport default Plain;\n");
  const compiler = createCompiler({ root: ROOT, app: APP, base: '/ws' });
  assert.match((await compiler.compile('pages/Home/Home.tsx')).problems[0].message, /no such file/);
  put('.flipbook/app/stand-ins/Plain.tsx', 'export const Plain = () => <i>stand-in</i>;\n');
  assert.deepEqual((await compiler.compile('pages/Home/Home.tsx')).problems, []);
  compiler.close();
  fs.rmSync(path.join(APP, '.env'));
  clear();
});

test('a redesign can wrap a stand-in, and a stand-in can use its original', async () => {
  card();
  redesign('Card', 'src/ui/Card.vue', 'default', "import Before from '@app/src/ui/Card.vue';\nexport const Card = (p: any) => <b><Before {...p} /></b>;\n");
  const page = "import { Wraps } from '@app/src/ui/Wraps';\nexport default () => <Wraps />;\n";
  assert.equal(await shown(page), '<b><div class="card">t<i>42</i></div></b>');
  clear();
  put('src/ui/Two.tsx', 'export const Kept = () => <u>kept</u>;\nexport const Two = () => <i>old</i>;\n');
  put('.flipbook/app/config.json', '{ "standIns": { "@app/src/ui/Two.tsx": "stand-ins/Two.tsx" } }');
  put('.flipbook/app/stand-ins/Two.tsx', "import { Kept } from '@app/src/ui/Two';\nexport { Kept };\nexport const Two = () => <i>stand-in</i>;\n");
  const both = "import { Kept, Two } from '@app/src/ui/Two';\nexport default () => <><Kept /><Two /></>;\n";
  assert.equal(await shown(both), '<u>kept</u><i>stand-in</i>');
  redesign('Two', 'src/ui/Two.tsx', 'Two', 'export const Two = () => <b>new</b>;\n');
  assert.equal(await shown(both), '<u>kept</u><b>new</b>');
  clear();
});

test('two app files that share a stand-in are refused once one of them is redesigned', async () => {
  card();
  put('src/ui/Panel.vue', '<template />');
  put('.flipbook/app/config.json', '{ "standIns": { "@app/src/ui/Card.vue": "stand-ins/Card.tsx", "@app/src/ui/Panel.vue": "stand-ins/Card.tsx" } }');
  redesign('Card', 'src/ui/Card.vue', 'default', 'export const Card = () => <b>new</b>;\n');
  assert.match((await built("import Panel from '@app/src/ui/Panel.vue';\nexport default Panel;\n")).problems[0].message, /share one stand-in/);
  clear();
});

test('stand-ins inside stand-ins and behind a large barrel count as used', () => {
  card();
  put('src/ui/Panel.vue', '<template />');
  put('.flipbook/app/config.json', '{ "standIns": { "@app/src/ui/Card.vue": "stand-ins/Card.tsx", "@app/src/ui/Panel.vue": "stand-ins/Panel.tsx" } }');
  put('.flipbook/app/stand-ins/Panel.tsx', "import Card from '@app/src/ui/Card.vue';\nexport default Card;\n");
  put('src/many/Uses.tsx', "import Panel from '../ui/Panel.vue';\nexport const Uses = Panel;\n");
  for (let i = 0; i < 450; i += 1) put(`src/many/I${i}.tsx`, `export const I${i} = 1;\n`);
  put('src/many/index.ts', `export * from './Uses';\n${Array.from({ length: 450 }, (_, i) => `export * from './I${i}';`).join('\n')}\n`);
  assert.deepEqual(Object.keys(standInsUsed({ 'A.tsx': "import { Uses } from '@app/src/many';\n" }, { app: APP, root: ROOT })).sort(), ['src/ui/Card.vue', 'src/ui/Panel.vue']);
  clear();
});

test('a round that starts from a stand-in keeps its helpers, images and styles working', async () => {
  card();
  put('.flipbook/app/stand-ins/Card.tsx', "import './box.css';\nimport { rows } from './rows';\nimport { Card as Helper } from './parts/Card';\nimport logo from './logo.svg';\nexport default function Box() { return <div title={rows}><Helper />{logo.slice(0, 4)}</div>; }\n");
  put('.flipbook/app/stand-ins/box.css', 'div { color: plum; }\n');
  put('.flipbook/app/stand-ins/rows.ts', "export const rows = 'rows';\n");
  put('.flipbook/app/stand-ins/parts/Card.tsx', 'export const Card = () => <u>helper</u>;\n');
  put('.flipbook/app/stand-ins/logo.svg', '<svg />');
  const files = appSeedFiles({ file: 'src/ui/Card.vue', export: 'default' }, 'Card', { app: APP, root: ROOT });
  assert.deepEqual(Object.keys(files).sort(), ['Card.tsx', 'box.css']);
  for (const [n, text] of Object.entries(files)) put(`.flipbook/components/Card/${n}`, text);
  assert.match(await shown("import { Card } from '../../components/Card/Card';\nexport default () => <Card />;\n"), /^<div title="rows"><u>helper<\/u>/);
  clear();
});

test('an approved design needs review once the original of its stand-in changes, unless a redesign took its place', async () => {
  const S = await import('../server/store.js');
  card();
  S.setWorkspace(APP);
  S.init();
  try {
    put('.flipbook/pages/Used/Used.tsx', "import Card from '@app/src/ui/Card.vue';\nexport const Used = () => <Card />;\n");
    put('.flipbook/pages/Used/spec.json', '{ "kind": "page", "name": "Used", "status": "approved" }');
    await S.markReviewed('page', 'Used');
    const why = () => S.getArtifact('page', 'Used').stale.map((r) => r.text);
    assert.deepEqual(why(), []);
    put('src/ui/Card.vue', '<template><p>another card</p></template>\n');
    assert.match(why()[0], /src\/ui\/Card\.vue changed, so the stand-in/);
    redesign('Card', 'src/ui/Card.vue', 'default', 'export const Card = () => <b>new</b>;\n');
    assert.deepEqual(why(), []);
  } finally {
    S.setWorkspace(null);
    S.init();
    clear();
  }
});

test('an inline style on an svg brought in as a component reaches React as an object', async () => {
  put('src/ui/dot.svg', '<svg xmlns="http://www.w3.org/2000/svg" style="fill:red; stroke-width: 2; --tone: 1" viewBox="0 0 4 4"><circle r="2"/></svg>');
  const { code, problems } = await built("import Dot from '@app/src/ui/dot.svg?react';\nexport const Home = () => <Dot />;\n");
  assert.deepEqual(problems, []);
  assert.match(code, /"?style"?: \{\s*"?fill"?: "red",\s*"?strokeWidth"?: "2",\s*"--tone": "1"\s*\}/);
});

const icon = (attrs = '') => `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"${attrs}><path d="M4 4h16"/></svg>`;
const drawnWith = async (config, code) => {
  for (const [name, text] of Object.entries(config)) put(name, text);
  try {
    return await shown(code);
  } finally {
    for (const name of Object.keys(config)) fs.rmSync(path.join(APP, name));
  }
};

test('an svg component gets the size the app\'s own svgr setting gives it', async () => {
  put('src/ui/anchor.svg', icon());
  const code = "import Anchor from '@app/src/ui/anchor.svg?react';\nexport default () => <Anchor />;\n";
  assert.match(await shown(code), /<svg width="24" height="24"/);
  assert.match(await drawnWith({ 'vite.config.ts': "import svgr from 'vite-plugin-svgr';\nexport default { plugins: [svgr({ svgrOptions: { icon: true } })] };\n" }, code), /<svg width="1em" height="1em"/);
  assert.match(await drawnWith({ 'vite.config.ts': "import svgr from 'vite-plugin-svgr';\nexport default { plugins: [svgr({ svgrOptions: { dimensions: false } })] };\n" }, code), /<svg viewBox=/);
});

test('an svg is a component without a query when the app\'s bundler makes it one, and a picture otherwise', async () => {
  put('src/ui/anchor.svg', icon());
  put('src/ui/Both.tsx', "import Anchor, { ReactComponent as Named } from './anchor.svg';\nimport address from './anchor.svg?url';\nexport const Both = () => <p>{typeof Anchor === 'string' ? <img src={Anchor} /> : <Anchor />}<Named className=\"named\" /><img src={address} /></p>;\n");
  const code = "import { Both } from '@app/src/ui/Both';\nexport default () => <Both />;\n";
  assert.match(await shown(code), /^<p><img src="data:image\/svg[^>]*><svg[^>]*class="named"/);
  for (const config of [
    { 'next.config.mjs': "export default { turbopack: { rules: { '*.svg': { loaders: ['@svgr/webpack'], as: '*.js' } } } };\n" },
    { 'webpack.config.js': "module.exports = { module: { rules: [{ test: /\\.svg$/, use: [{ loader: '@svgr/webpack', options: { icon: true } }] }] } };\n" },
    { 'vite.config.ts': "import svgr from 'vite-plugin-svgr';\nexport default { plugins: [svgr({ include: '**/*.svg' })] };\n" },
    { 'vite.config.ts': "import svgr from 'vite-plugin-svgr';\nexport default { plugins: [svgr({ include: /\\.svg$/ })] };\n" },
    { 'rsbuild.config.ts': "import { pluginSvgr } from '@rsbuild/plugin-svgr';\nexport default { plugins: [pluginSvgr({ svgrOptions: { exportType: 'default' } })] };\n" },
    { 'vite.config.ts': "export default { test: {} };\n", 'next.config.mjs': "export default { turbopack: { rules: { '*.svg': { loaders: ['@svgr/webpack'], as: '*.js' } } } };\n" },
  ]) assert.match(await drawnWith(config, code), /^<p><svg[^>]*>.*<img src="data:image\/svg/, Object.keys(config)[0]);
  for (const config of [
    { 'webpack.config.js': "module.exports = { module: { rules: [{ test: /\\.svg$/, use: ['@svgr/webpack', 'url-loader'] }] } };\n" },
    { 'webpack.config.js': "module.exports = { module: { rules: [{ test: /\\.svg$/, resourceQuery: /react/, use: ['@svgr/webpack'] }] } };\n" },
    { 'vite.config.ts': "import svgr from 'vite-plugin-svgr';\nexport default { plugins: [svgr({ include: '**/*.svg?react' })] };\n" },
  ]) assert.match(await drawnWith(config, code), /^<p><img/, Object.keys(config)[0]);
});

test('which svgs a config makes components', async () => {
  const { svgSettings } = await import('../server/app/svg.js');
  const dir = path.join(APP, 'app (1)');
  const as = (name, text, major) => {
    const { componentAt } = svgSettings(path.join(dir, name), text, major);
    return ['src/icons/a.svg', 'src/ui/a.svg'].map((file) => (componentAt(path.join(dir, file)) ? 'component' : 'picture')).join(' ');
  };
  const [ICONS, NOT_UI, BOTH, NONE] = ['component picture', 'component picture', 'component component', 'picture picture'];
  const webpack = (rule, before = '') => as('webpack.config.js', `const path = require('path');\n${before}\nmodule.exports = { module: { rules: [${rule}] } };`);
  const vite = (options, major) => as('vite.config.ts', `export default { plugins: [svgr(${options})] };`, major);
  const next = (rules) => as('next.config.mjs', `export default { turbopack: { rules: ${rules} } };`);
  const TEST = 'test: /\\.svg$/';
  const IN = `${TEST}, include: path.resolve(__dirname, 'src/icons')`;
  const cases = [
    [webpack(`{ ${IN}, use: [svgr] }`, "const svgr = { loader: '@svgr/webpack' };"), ICONS, 'a loader kept in a variable'],
    [webpack(`{ ${IN}, use: [{ loader: SVGR }] }`, "const SVGR = require.resolve('@svgr/webpack');"), ICONS, 'its name kept in one'],
    [webpack(`{ ${TEST}, use: [other] }`, "const svgr = '@svgr/webpack';"), NONE, 'a loader no rule uses'],
    [webpack(`{ ${TEST}, use: [{ loader: '@svgr/webpack', options: { exportType: 'named' } }] }`), NONE, 'named exports'],
    [webpack(`{ ${TEST}, use: [{ loader: require.resolve('@svgr/webpack') }, { loader: require.resolve('file-loader') }] }`), NONE, 'the address kept as the default'],
    [webpack(`{ oneOf: [{ include: path.resolve(__dirname, 'src/ui'), type: 'asset' }, { ${TEST}, use: ['@svgr/webpack'] }] }`), NOT_UI, 'an earlier rule takes a folder'],
    [webpack(`{ oneOf: [{ ${TEST}, resourceQuery: /url/, type: 'asset' }, { ${TEST}, use: ['@svgr/webpack'] }] }`), BOTH, 'an earlier rule only for ?url'],
    [webpack(`{ oneOf: [{ include: other, type: 'asset' }, { ${TEST}, use: ['@svgr/webpack'] }] }`), NONE, 'an earlier rule that cannot be read'],
    [webpack(`{ ${TEST}, oneOf: [{ issuer: /\\.s?css$/, type: 'asset' }, { use: ['@svgr/webpack'] }] }`), BOTH, 'an earlier rule only for styles'],
    [webpack(`{ oneOf: [{ test: /\\.(js|mjs|jsx|ts|tsx)$/, include: paths.appSrc, loader: 'babel-loader' }, { ${TEST}, use: ['@svgr/webpack'] }] }`), BOTH, 'the order of create-react-app'],
    [webpack("{ include: path.resolve(__dirname, 'src/icons'), rules: [R] }", `const R = { ${TEST}, use: ['@svgr/webpack'] };`), ICONS, 'a whole rule kept in a variable'],
    [webpack(`{ oneOf: [{ ${TEST}, include: path.resolve(__dirname, 'src/ui'), type: 'asset' }, R] }`, `const R = { ${TEST}, use: ['@svgr/webpack'] };`), NOT_UI, 'the same after another rule'],
    [webpack('R', `const R = { ${TEST}, use: ['@svgr/webpack'] };`), BOTH, 'the same at the top'],
    [as('webpack.config.js', `const config = { module: { rules: [{ ${TEST}, use: ['@svgr/webpack'] }] }, again: () => config };\nmodule.exports = config;`), BOTH, 'a config kept in a variable that names itself'],
    [webpack("{ test: /\\.(png|jpe?g|gif|svg|webp|avif|bmp|ico)$/, use: ['@svgr/webpack'] }"), BOTH, 'a long list of endings'],
    [webpack(`{ ${TEST}, issuer: /\\.mdx$/, use: ['@svgr/webpack'] }`), NONE, 'only from other files'],
    [webpack(`{ ${TEST}, issuer: /\\.[jt]sx?$/, use: ['@svgr/webpack'] }`), BOTH, 'only from code'],
    [webpack(`{ ${TEST}, issuer: old.issuer, resourceQuery: { not: [/url/] }, use: ['@svgr/webpack'] }`), BOTH, "the rule in Next's docs"],
    [vite("{ include: '**/*.svg', exclude: 'src/ui/**' }"), NOT_UI, 'an exclude it can read'],
    [vite("{ include: '**/*.svg', exclude: 'src/{ui,logos}/**' }"), NOT_UI, 'with plain choices'],
    ...['src/{ui/**,logos/**}', 'src/{ui,{a,b}}/**', '**/@(ui|logos)/**', 'src/u?/**', 'src/[u]i/**', '!src/icons/**'].map((glob) => [vite(`{ include: '**/*.svg', exclude: '${glob}' }`), NONE, glob]),
    [vite("{ include: '**/*.svg' }", 3), NONE, 'version 3 of the plugin keeps the address'],
    [vite("{ include: '**/*.svg', exportAsDefault: true }", 3), BOTH, 'unless it is told not to'],
    [next("{ '*.svg': { loaders: ['@svgr/webpack'] } }"), BOTH, 'every svg'],
    [next("{ '*.svg': { condition: { path: /icons/ }, loaders: ['@svgr/webpack'] } }"), NONE, 'a condition that cannot be told'],
    [next("{ '*.svg': { condition: { not: 'foreign' }, loaders: ['@svgr/webpack'] } }"), BOTH, 'only the own files of the app'],
    [next("{ 'src/icons/**': { loaders: ['@svgr/webpack'] } }"), ICONS, 'a folder key'],
    [next("{ 'src/icons/*.{svg,x}': { loaders: ['@svgr/webpack'] } }"), ICONS, 'a key with choices'],
    [as('rsbuild.config.ts', "import path from 'node:path';\nexport default { plugins: [pluginSvgr({ svgrOptions: { exportType: 'default' }, exclude: path.resolve(__dirname, 'src/ui') })] };"), NOT_UI, 'an exclude of Rsbuild is a folder'],
  ];
  for (const [got, wanted, what] of cases) assert.equal(got, wanted, what);
});

test('a config made to be slow to read does not hold the server up', async () => {
  const { svgSettings } = await import('../server/app/svg.js');
  const long = path.join(APP, `${'ab/'.repeat(80)}${'a'.repeat(200)}.svg`);
  const started = performance.now();
  const plugin = (include) => `svgr({ include: ${include} });`;
  const texts = [
    plugin(`/^${'.?'.repeat(28)}!/`),
    plugin('/.*.*.*!/'),
    plugin(`/${'(a|aa)'.repeat(24)}!/`),
    plugin(`/^${`(${Array(50).fill('[^!]').join('|')})`.repeat(3)}.*.*!/`),
    plugin(`'**/${`{${Array(300).fill('a').join(',')}}`.repeat(3)}!.svg'`),
    plugin(`'**/${'{a,aa}'.repeat(24)}!.svg'`),
    plugin(`'**/${'*a'.repeat(6)}!.svg'`),
    plugin(`${'['.repeat(1500)}'svgr'${']'.repeat(1500)}`),
    `${Array.from({ length: 30 }, (_, i) => `const v${i} = [v${i + 1}, v${i + 1}];`).join('\n')}\nconst v30 = '@svgr/webpack';\nmodule.exports = { module: { rules: [{ test: /svg/, use: v0 }] } };`,
    "const a = [b]; const b = [a, '@svgr/webpack']; module.exports = { module: { rules: [{ test: a, use: a }] } };",
  ];
  for (const text of texts) svgSettings(path.join(APP, 'vite.config.ts'), text).componentAt(long);
  assert.ok(performance.now() - started < 2000, `it took ${Math.round(performance.now() - started)} ms`);
});

test('a svgr setting that keeps pictures, or names a folder, leaves the other svgs pictures', async () => {
  for (const [at, folder] of [['src/ui/anchor.svg', 'ui'], ['src/icons/anchor.svg', 'icons']]) put(at, icon()) ?? put(`src/${folder}/Mark.tsx`, "import Anchor from './anchor.svg';\nexport const Mark = () => <p>{typeof Anchor === 'string' ? <img src={Anchor} /> : <Anchor />}</p>;\n");
  const draws = (folder) => `import { Mark } from '@app/src/${folder}/Mark';\nexport default () => <Mark />;\n`;
  const vite = (options) => ({ 'vite.config.ts': `import path from 'node:path';\nimport svgr from 'vite-plugin-svgr';\nexport default { plugins: [svgr(${options})] };\n` });
  const webpack = (rule) => ({ 'webpack.config.js': `const path = require('path');\nmodule.exports = { module: { rules: [{ ${rule}, use: ['@svgr/webpack'] }] } };\n` });
  const picture = /^<p><img/;
  const component = /^<p><svg/;
  for (const options of ["{ exportAsDefault: false, include: '**/*.svg' }", "{ include: '**/*.svg', exportAsDefault: false }", "{ include: '**/*.svg', svgrOptions: { exportType: 'named' } }"]) assert.match(await drawnWith(vite(options), draws('ui')), picture, options);
  for (const config of [
    vite("{ include: 'src/icons/**/*.svg' }"),
    vite("{ include: ['src/icons/*.svg', 'src/other/*.svg'] }"),
    vite("{ include: /icons\\/.*\\.svg$/ }"),
    vite("{ include: '**/*.svg', exclude: '**/ui/**' }"),
    vite("{ include: path.resolve(__dirname, 'src/icons/*.svg') }"),
    webpack("test: /\\.svg$/, include: path.resolve(__dirname, 'src/icons')"),
    webpack("test: /\\.svg$/, include: [path.join(__dirname, 'src', 'icons')]"),
    webpack("test: /\\.svg$/, exclude: /src\\/ui/"),
    webpack("test: /icons\\/[a-z]+\\.svg$/"),
    { 'next.config.mjs': "export default { turbopack: { rules: { 'src/icons/*.svg': { loaders: ['@svgr/webpack'], as: '*.js' } } } };\n" },
    { 'webpack.config.js': "const path = require('path');\nmodule.exports = { module: { rules: [{ include: path.resolve('src/icons'), rules: [{ test: /\\.svg$/, use: ['@svgr/webpack'] }] }] } };\n" },
  ]) {
    const said = Object.values(config)[0];
    assert.match(await drawnWith(config, draws('ui')), picture, said);
    assert.match(await drawnWith(config, draws('icons')), component, said);
  }
  for (const rule of ['test: /\\.svg$/, include: ICONS', 'test: /\\.svg$/, exclude: LOGOS', 'test: /^(([a-z])+.)+\\.svg$/']) assert.match(await drawnWith(webpack(rule), draws('icons')), picture, `${rule}: what cannot be told stays a picture`);
  assert.match(await drawnWith(webpack('test: /\\.svg$/, exclude: /node_modules/'), draws('icons')), component);
});

test('an svg with a comment, single quotes and aria attributes becomes a component as it is', async () => {
  put('src/ui/odd.svg', "<?xml version='1.0'?>\n<!-- <svg> by hand -->\n<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 4 4' aria-hidden='true' stroke-width='2'><circle r='2'/></svg>\n");
  assert.equal(await shown("import Odd from '@app/src/ui/odd.svg?react';\nexport default () => <Odd />;\n"), '<svg viewBox="0 0 4 4" aria-hidden="true" stroke-width="2"><circle r=\'2\'/></svg>');
});

test('a shared package\'s svg follows the app that bundles it, and an edit to that config is noticed', async () => {
  put('package.json', '{ "name": "live", "workspaces": ["packages/*", "apps/*"], "devDependencies": { "react": "19" } }');
  put('packages/icons/package.json', '{ "name": "icons" }');
  put('packages/icons/anchor.svg', icon());
  put('apps/shop/package.json', '{ "name": "shop", "dependencies": { "react": "19" } }');
  put('apps/shop/.env', 'VITE_REGION=shop\n');
  put('apps/shop/Mark.tsx', "import Anchor from '../../packages/icons/anchor.svg';\nexport const Mark = () => <p>{typeof Anchor === 'string' ? 'picture' : <Anchor />}{import.meta.env.VITE_REGION}</p>;\n");
  const svgr = (options) => `import svgr from 'vite-plugin-svgr';\nexport default { plugins: [svgr({ include: '**/*.svg', svgrOptions: { ${options} } })] };\n`;
  put('apps/shop/vite.config.ts', svgr(''));
  put('.flipbook/pages/Home/Home.tsx', "import { Mark } from '@app/apps/shop/Mark';\nexport default Mark;\n");
  const compiler = createCompiler({ root: ROOT, app: APP, base: '/ws' });
  const code = async () => (await compiler.serve((await compiler.compile('pages/Home/Home.tsx')).url)).body;
  try {
    assert.match(await code(), /"?width"?: "24"[^]*shop/);
    put('apps/shop/vite.config.ts', svgr('icon: true, titleProp: true'));
    assert.match(await code(), /"?width"?: "1em"/);
    put('packages/icons/vite.config.ts', 'export default {};\n');
    assert.doesNotMatch(await code(), /"?width"?: "1em"/, 'a package with a config of its own follows no other');
    fs.rmSync(path.join(APP, 'packages', 'icons', 'vite.config.ts'));
    assert.match(appSeed({ file: 'apps/shop/Mark.tsx', export: 'Mark' }, 'Mark', { app: APP, root: ROOT }), /@app\/packages\/icons\/anchor\.svg\?react'/);
  } finally {
    compiler.close();
    put('package.json', '{ "name": "live-app" }');
    for (const at of ['packages', 'apps']) fs.rmSync(path.join(APP, at), { recursive: true, force: true });
  }
});

test('the frontend package is the only one with React and a bundler, and never a guess', () => {
  const home = () => frontendHome(ROOT) && path.basename(frontendHome(ROOT));
  const react = '{ "dependencies": { "react": "19" } }';
  try {
    put('packages/ui/package.json', '{ "peerDependencies": { "react": "19" } }');
    put('packages/ui/node_modules/.keep', '');
    assert.equal(home(), null);
    put('apps/shop/package.json', react);
    put('apps/shop/vite.config.ts', '');
    assert.equal(home(), 'shop');
    put('apps/admin/package.json', react);
    put('apps/admin/next.config.mjs', '');
    assert.equal(home(), null, 'two could be it');
    put('.flipbook/app/config.json', '{ "package": "apps/admin" }');
    assert.equal(home(), 'admin');
    fs.rmSync(path.join(ROOT, 'app', 'config.json'));
    fs.rmSync(path.join(APP, 'apps', 'admin'), { recursive: true });
    put('package.json', react);
    assert.equal(home(), null, 'a root with React is the app, whatever bundles it');
    put('pnpm-workspace.yaml', 'packages: ["apps/*"]\n');
    assert.equal(home(), 'shop');
    put('pnpm-workspace.yaml', 'onlyBuiltDependencies: [esbuild]\n');
    assert.equal(home(), null, 'a pnpm file of settings alone lists no packages');
    fs.rmSync(path.join(APP, 'pnpm-workspace.yaml'));
    put('package.json', '{ "workspaces": ["apps/*"], "dependencies": { "react": "19" } }');
    put('vite.config.ts', '');
    assert.equal(home(), null, 'the app at the root is the frontend itself');
  } finally {
    put('package.json', '{ "name": "live-app" }');
    for (const at of ['packages', 'apps', 'vite.config.ts', '.flipbook/app/config.json']) fs.rmSync(path.join(APP, at), { recursive: true, force: true });
  }
});

test('a root app with workspaces and no config file is still the app, and shared tooling is not', () => {
  const home = () => frontendHome(ROOT) && path.basename(frontendHome(ROOT));
  const root = (tool) => put('package.json', JSON.stringify({ workspaces: ['packages/*'], dependencies: { react: '19' }, devDependencies: { [tool]: '1' } }));
  const moved = path.join(APP, 'src-away');
  const clear = (...files) => files.forEach((at) => fs.rmSync(path.join(APP, at), { recursive: true, force: true }));
  fs.renameSync(path.join(APP, 'src'), moved);
  try {
    put('packages/docs/package.json', '{ "dependencies": { "react": "19" } }');
    put('packages/docs/vite.config.ts', '');
    for (const tool of ['react-scripts', 'next', 'vite', 'esbuild']) {
      root(tool);
      assert.equal(home(), 'docs', `${tool} shared from a root without code`);
    }
    put('src/server.ts', '');
    assert.equal(home(), 'docs', 'a server at the root, built with esbuild');
    root('next');
    assert.equal(home(), null, 'an app tool with code at the root');
    clear('src');
    put('src/web/package.json', '{ "name": "web" }');
    assert.equal(home(), 'docs', 'a src folder of packages is not the code of the root');
    put('src/scripts/release.js', '');
    assert.equal(home(), 'docs', 'nor with a script beside them');
    put('pages/readme.md', '# Notes');
    assert.equal(home(), 'docs', 'a folder of text alone is not code');
    for (const page of ['index.astro', 'notes.mdx', 'Cart.vue', 'Cart.svelte', 'api.mjs']) {
      put(`pages/shop/${page}`, '');
      assert.equal(home(), null, `${page} is code`);
      clear('pages/shop');
    }
    put('pages/shop/orders/index.tsx', '');
    assert.equal(home(), null, 'code further down is');
    clear('pages');
    clear('src/scripts');
    root('react-scripts');
    put('src/App.js', '');
    assert.equal(home(), null, 'a package file inside src does not hide the code beside it');
    clear('src');
    put('app/package.json', '{ "name": "app" }');
    assert.equal(home(), 'docs', 'an app folder that is a package is not the code of the root');
    clear('app');
    root('vite');
    put('src/main.tsx', '');
    assert.equal(home(), null, 'a bundler with a React entry at the root');
    clear('src');
    put('index.html', '<div id="root"></div>');
    assert.equal(home(), null, 'a bundler with a page at the root');
    root('typescript');
    assert.equal(home(), 'docs', 'nothing at the root builds an app');
  } finally {
    clear('src', 'app', 'pages', 'packages', 'index.html');
    fs.renameSync(moved, path.join(APP, 'src'));
    put('package.json', '{ "name": "live-app" }');
  }
});

test('a picture named with new URL and import.meta.url is found', async () => {
  put('src/ui/anchor.svg', icon());
  put('src/ui/Pictured.tsx', "const at = new URL('./anchor.svg', import.meta.url).href;\nexport const Pictured = () => <img src={at} />;\n");
  const { code, problems } = await built("import { Pictured } from '@app/src/ui/Pictured';\nexport default Pictured;\n");
  assert.deepEqual(problems, []);
  assert.match(code, /data:image\/svg/);
  assert.match(code, /new URL\(\w+, location\.href\)/);
  put('src/ui/Pictured.tsx', "const at = () => new URL('./gone.png', import.meta.url).href;\nexport const Pictured = () => <p>{typeof at}</p>;\n");
  assert.equal(await shown("import { Pictured } from '@app/src/ui/Pictured';\nexport default Pictured;\n"), '<p>function</p>', 'one that is not there stops nothing');
  fs.writeFileSync(path.join(TMP, 'outside.png'), 'x');
  put('src/ui/Pictured.tsx', "const at = () => new URL('../../../outside.png', import.meta.url).href;\nexport const Pictured = () => <p>{typeof at}</p>;\n");
  assert.equal(await shown("import { Pictured } from '@app/src/ui/Pictured';\nexport default Pictured;\n"), '<p>function</p>', 'nor one outside the app');
});

test('the frontend package of a monorepo gives its own VITE_ values, before the root\'s', async () => {
  put('.env', 'VITE_REGION=root\nVITE_SHARED=both\n');
  put('apps/shop/package.json', '{ "name": "shop", "dependencies": { "react": "19" } }');
  put('apps/shop/.env', 'VITE_REGION=shop\n');
  put('apps/shop/Where.tsx', 'export const Where = () => <p>{import.meta.env.VITE_REGION} {import.meta.env.VITE_SHARED}</p>;\n');
  put('.flipbook/app/config.json', '{ "package": "apps/shop" }');
  try {
    assert.equal(await shown("import { Where } from '@app/apps/shop/Where';\nexport default Where;\n"), '<p>shop both</p>');
  } finally {
    for (const at of ['.env', 'apps', '.flipbook/app/config.json']) fs.rmSync(path.join(APP, at), { recursive: true, force: true });
  }
});
