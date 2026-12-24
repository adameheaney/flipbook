import { TMP } from './setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scanRepo } from '../server/scan/scan.js';

function scan(files) {
  const root = fs.mkdtempSync(path.join(TMP, 'scan-odd-'));
  for (const [file, text] of Object.entries({ 'package.json': '{"name":"shop","dependencies":{"react":"19.0.0"}}', ...files })) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), text);
  }
  const { components } = scanRepo(root);
  return { ids: components.map((c) => c.id).sort(), at: (id) => components.find((c) => c.id === id) };
}

test('createElement is followed under any name it is given', () => {
  const { ids } = scan({
    'a.js': "import { createElement as el } from 'react';\nexport function Lamp({ on }) { return el('i', null, on); }\n",
    'b.js': "import React from 'react';\nconst make = React.createElement;\nexport function Shade() { return make('b'); }\n",
    'c.js': "const { createElement: h } = window.React;\nexport function Bulb() { return h('u'); }\n",
  });
  assert.deepEqual(ids, ['a.js#Lamp', 'b.js#Shade', 'c.js#Bulb']);
});

test('components put on a window global are found where they are destructured', () => {
  const { at, ids } = scan({
    'kit/lamp.js': 'const lamp = ({ on }) => <i>{on}</i>;\nexport default lamp;\n',
    'kit/shade.js': 'export function plainShade() { return <b />; }\n',
    'kit/all.js': "import lamp from './lamp';\nimport { plainShade } from './shade';\nwindow.shop = window.shop || {};\nwindow.shop.ui = { ...window.shop.ui, Lamp: lamp };\nObject.assign(window.shop.ui, { Shade: plainShade });\n",
    'room.js': 'const { Lamp } = window.shop.ui;\nexport function Room() {\n  const { Shade } = window.shop.ui;\n  return <div><Lamp on /><Shade /></div>;\n}\n',
  });
  assert.deepEqual(ids, ['kit/lamp.js#default', 'kit/shade.js#plainShade', 'room.js#Room']);
  assert.equal(at('kit/lamp.js#default').name, 'Lamp');
  assert.equal(at('kit/shade.js#plainShade').usage, 1);
  assert.deepEqual(at('room.js#Room').uses, ['kit/lamp.js#default', 'kit/shade.js#plainShade']);
});

test('lower-case functions count once something renders them', () => {
  const { ids } = scan({
    'bits.jsx': 'export function hours() { return <i />; }\nexport function days() { return <b />; }\nexport function weeks() { return <u />; }\nexport function months() { return <s />; }\nconst Weeks = weeks;\nexport function Calendar() { return <Weeks />; }\n',
    'page.jsx': "import * as bits from './bits';\nimport { days as Days } from './bits';\nexport function Plan({ kind }) {\n  const View = { months: bits.months }[kind];\n  return <div><bits.hours /><Days /><View /></div>;\n}\n",
  });
  assert.deepEqual(ids, ['bits.jsx#Calendar', 'bits.jsx#days', 'bits.jsx#hours', 'bits.jsx#months', 'bits.jsx#weeks', 'page.jsx#Plan']);
});

test('a TypeScript namespace, export = and import = require are read', () => {
  const { at, ids } = scan({
    'ctl.tsx': 'namespace Ctl {\n  export interface Props { label: string }\n  export function Knob({ label }: Props) { return <button>{label}</button>; }\n}\nexport default Ctl;\n',
    'bar.tsx': "import React = require('react');\nclass bar extends React.Component<{ at: string }> { render() { return <nav>{this.props.at}</nav>; } }\nexport = bar;\n",
    'win.tsx': "import Ctl from './ctl';\nimport Bar = require('./bar');\nexport function Win() { return <div><Bar at=\"x\" /><Ctl.Knob label=\"a\" /></div>; }\n",
  });
  assert.deepEqual(ids, ['bar.tsx#default', 'ctl.tsx#Knob', 'win.tsx#Win']);
  assert.equal(at('ctl.tsx#Knob').access, 'default.Knob');
  assert.deepEqual(at('ctl.tsx#Knob').props.map((p) => p.name), ['label']);
  assert.equal(at('ctl.tsx#Knob').usage, 1);
});

test('a tagged template factory makes a component only when it is rendered', () => {
  const { ids } = scan({
    'make.jsx': 'export const make = (Tag) => (css) => (props) => <Tag data-css={css[0]} {...props} />;\n',
    'kit.js': "import { make } from './make';\nexport const Pill = make('span')`color: red;`;\nexport const Query = make('list')`select 1`;\n",
    'use.jsx': "import { Pill, Query } from './kit';\nexport function Use() { return <Pill>{String(Query)}</Pill>; }\n",
  });
  assert.deepEqual(ids, ['kit.js#Pill', 'use.jsx#Use']);
});

test('late values, exports.X = function and required tables are read', () => {
  const { at, ids } = scan({
    'late.jsx': 'let Lid, Pot, count;\nLid = () => <i />;\nPot = () => <b><Lid /></b>;\nexport { Lid, Pot };\n',
    'note.jsx': 'exports.Note = function Note({ text }) { return <p>{text}</p>; };\n',
    'parts.js': "const parts = {};\nparts.Note = require('./note.jsx').Note;\nexport default parts;\n",
    'use.jsx': "import parts from './parts';\nexport function Use() { return <parts.Note text=\"a\" />; }\n",
  });
  assert.deepEqual(ids, ['late.jsx#Lid', 'late.jsx#Pot', 'note.jsx#Note', 'use.jsx#Use']);
  assert.equal(at('note.jsx#Note').usage, 1);
});

test('components read from a module object, an adapter and a dynamic import are seen as used', () => {
  const { at } = scan({
    'grid.jsx': "import { gridTemplate } from './grid.template';\nexport function GridComponent({ rows }) { return gridTemplate(rows); }\n",
    'grid.template.jsx': 'export const gridTemplate = (rows) => <table>{rows}</table>;\n',
    'shared.js': "import { GridComponent } from './grid';\nexport const Shared = { exports: { Grid: GridComponent } };\n",
    'mod.js': "import { Shared } from './shared';\nexport const Mod = { exports: { ...Shared.exports } };\n",
    'site.jsx': 'export default { match: /x/, Extra({ home }) { return <p>{home}</p>; } };\n',
    'toast.jsx': 'export const Toast = () => <p />;\n',
    'start.jsx': "import('./toast').then(({ Toast }) => { root.render(<Toast />); });\n",
    'use.jsx': "import { Mod } from './mod';\nconst M = Mod.exports;\nexport function Use({ site }) { return <div><M.Grid rows={[]} />{site.Extra && <site.Extra />}</div>; }\n",
  });
  assert.equal(at('grid.jsx#GridComponent').usage, 1);
  assert.equal(at('site.jsx#Extra').access, 'default.Extra');
  assert.equal(at('site.jsx#Extra').seen, 1);
  assert.equal(at('toast.jsx#Toast').seen, 1);
  assert.equal(at('grid.template.jsx#gridTemplate'), undefined);
});

test('module federation names and package imports lead to the real file', () => {
  const { at } = scan({
    'rent/federation.config.js': "module.exports = { name: 'rent', exposes: { './Balance': './src/T-1/Widget' } };\n",
    'rent/src/T-1/Widget.jsx': 'export default function Widget() { return <b />; }\n',
    'host/package.json': '{"name":"host","imports":{"#screens/*":"./src/screens/*/screen.jsx"}}',
    'host/src/screens/list/screen.jsx': 'export default function Screen() { return <ul />; }\n',
    'host/src/home.jsx': "import { lazy } from 'react';\nimport List from '#screens/list';\nconst far = { Balance: lazy(() => import('rent/Balance')) };\nexport function Home() { return <div><List /><far.Balance /></div>; }\n",
  });
  assert.equal(at('rent/src/T-1/Widget.jsx#default').usage, 1);
  assert.equal(at('host/src/screens/list/screen.jsx#default').usage, 1);
});

test('an unused full copy of a folder is left out, and a copy with its own changes is kept', () => {
  const kit = { 'a.jsx': 'export const Aa = () => <i />;\n', 'b.jsx': 'export const Bb = () => <b />;\n', 'c.jsx': 'export const Cc = () => <u />;\n' };
  const under = (dir, files) => Object.fromEntries(Object.entries(files).map(([f, t]) => [`${dir}/${f}`, t]));
  const main = { 'main.jsx': "import { Aa } from './ext/a';\nexport function Main() { return <Aa />; }\n" };
  assert.deepEqual(scan({ ...main, ...under('ext', kit), ...under('ext-old', kit) }).ids, ['ext/a.jsx#Aa', 'ext/b.jsx#Bb', 'ext/c.jsx#Cc', 'main.jsx#Main']);
  assert.equal(scan({ ...main, ...under('ext', kit), ...under('fork', { ...kit, 'c.jsx': 'export const Cc = () => <s />;\n' }) }).ids.length, 7);
});

test('a brand variant beside the main file is used wherever the main file is', () => {
  const { at } = scan({
    'logo.jsx': 'export default function Logo() { return <i />; }\n',
    'logo.city.jsx': 'export default function Logo() { return <b />; }\n',
    'top.jsx': "import Logo from './logo';\nexport function Top() { return <Logo />; }\n",
  });
  assert.equal(at('logo.city.jsx#default').seen, 1);
});

test('helpers, save functions, factories and dialog openers are not components', () => {
  const { ids } = scan({
    'save.js': 'export default function save({ id }) { return <div data-id={id} />; }\n',
    'register.js': "import blockSave from './save';\nwindow.blocks.register('a', { save: blockSave });\n",
    'cells.jsx': 'export const moneyCell = (row) => <b>{row.price}</b>;\nexport function useRows() { return [<i key="a" />]; }\n',
    'withUser.jsx': 'export default (Inner) => function WithUser(props) { return <Inner {...props} user="a" />; };\n',
    'open.js': "export function OpenBox(build) { const host = document.createElement('div'); document.body.append(host); return build(host); }\n",
    'ask.jsx': "import { OpenBox } from './open';\nexport function Dialog({ text }) { return <dialog>{text}</dialog>; }\nexport const Ask = (text) => OpenBox(() => <Dialog text={text} />);\n",
    'table.jsx': "import { moneyCell, useRows } from './cells';\nimport { Ask } from './ask';\nexport function Table() { const rows = useRows(); return <button onClick={() => Ask('Sure?')}>{moneyCell({ price: 1 })}{rows}</button>; }\n",
  });
  assert.deepEqual(ids, ['ask.jsx#Dialog', 'table.jsx#Table']);
});
