import { TMP } from './setup.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import * as S from '../server/store.js';
import { callTool } from '../server/mcp/tools.js';
import { clearScanCache, scanRepo } from '../server/scan/scan.js';
import { learnShortcuts } from '../server/scan/shortcuts.js';
import { nameFromFile } from '../server/scan/source.js';
import { addToLibrary, planLibrary, writeLibrary, groupOf, libraryNow, libraryProblems, linkCode, madeUp, searchLibrary } from '../server/app/library.js';
import { stopHelpers } from '../server/app/styles.js';
import { causeOf } from '../server/app/causes.js';
import { builtState } from '../server/app/builtState.js';
import { librarySummary } from '../server/mcp/library.js';
import { createCompiler } from '../server/compile/compiler.js';
import { deleteArtifact, renameArtifact } from '../server/artifacts.js';
import { plainSource } from '../server/scan/source.js';
import { parseSync } from 'oxc-parser';
import * as React from 'react';
import * as jsxRuntime from 'react/jsx-runtime';
import * as ReactDOM from 'react-dom';
import { renderToStaticMarkup } from 'react-dom/server';
import { factoryOf, runInFrame } from '../src/preview/frameDesign.ts';
import { holdStyles } from '../src/preview/previewStyles.ts';
import { asksForChecks, missedChecks } from '../src/liveTopics.ts';
import { topicOf } from '../server/watch.js';
import { health } from '../server/overview.js';
import * as V from '../server/versions.js';

const APP = path.join(TMP, 'library-app');
const put = (rel, text) => {
  const file = path.join(APP, ...rel.split('/'));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};
const say = async (name, args = {}) => {
  const out = await callTool(name, args);
  const text = out.content.map((c) => c.text || '').join('\n');
  return { error: Boolean(out.isError), text, json: () => JSON.parse(text) };
};
const newIds = (states = ['new']) => libraryNow().entries.filter((e) => states.includes(e.state)).map((e) => e.component.id);
const linkAll = async () => {
  const { updated } = await addToLibrary();
  const ids = newIds();
  return ids.length ? { ...(await addToLibrary({ ids })), updated } : { added: [], updated, kept: [] };
};
const scanned = (rel) => {
  clearScanCache();
  return scanRepo(APP).components.filter((c) => c.file.startsWith(rel));
};

before(() => {
  put('package.json', '{ "name": "shop", "dependencies": { "react": "19" } }');
  put('src/main.jsx', "import { createRoot } from 'react-dom/client';\nimport App from './App';\ncreateRoot(document.body).render(<App />);\n");
  put('src/App.jsx', "import { Orders } from 'pages/Orders';\nexport default function App() { return <Orders />; }\n");
  put('src/pages/Orders.jsx', "import { Button } from 'kit/button';\nimport Kit from 'kit/all';\nimport { Stepper, Toned, Panel } from '~odd/ways';\nimport { DueDate } from '~odd/old';\nexport function Orders() { return <main><Button tone=\"loud\">Pay now</Button><Kit.Note text=\"Hi\" /><Stepper value={2} /><Toned /><Panel><Panel.Head>Due</Panel.Head></Panel><DueDate days={3} /></main>; }\n");
  put('src/kit/button.jsx', "import PropTypes from 'prop-types';\n/** The main way to act: pay, save, send. */\nexport function Button({ tone, size, children }) { return <button className={tone + size}>{children}</button>; }\nButton.propTypes = { tone: PropTypes.oneOf(['calm', 'loud']), size: PropTypes.string, children: PropTypes.node.isRequired };\nButton.defaultProps = { tone: 'calm', size: 'md' };\n");
  put('src/kit/all.jsx', 'const Note = ({ text }) => <p>{text}</p>;\nconst kit = { Note };\nexport default kit;\n');
  put('src/odd/ways.jsx', "import React from 'react';\nimport { withTone } from './hoc';\nconst Base = ({ children }) => <b>{children ?? 'toned'}</b>;\nexport class Stepper extends React.Component { render() { return <output>{this.props.value}</output>; } }\nexport const Toned = withTone(Base);\nconst Root = ({ children }) => <section>{children}</section>;\nconst Head = ({ children }) => <h2>{children}</h2>;\nexport const Panel = Object.assign(Root, { Head });\n");
  put('src/odd/hoc.jsx', 'export const withTone = (Inner) => (props) => <Inner {...props} tone="x" />;\n');
  put('src/odd/old.js', "const React = require('react');\nfunction DueDate({ days }) { return <span>{days} days overdue</span>; }\nmodule.exports = { DueDate };\n");
});
after(() => {
  stopHelpers();
  S.setWorkspace(null);
});

test('import shortcuts are worked out from the imports themselves', () => {
  const files = ['src/ui/Card.jsx', 'src/ui/Pill/index.jsx', 'src/areas/shop/Tile.jsx', 'packages/x/lib/deep/Thing.tsx'];
  const learned = learnShortcuts({ unresolved: [{ from: 'a.js', spec: '#ui/Card' }, { from: 'a.js', spec: '#ui/Pill' }, { from: 'a.js', spec: 'areas/shop/Tile' }, { from: 'a.js', spec: '@x/deep/Thing' }, { from: 'a.js', spec: 'lodash/get' }], files, isPackage: () => false, scopeOf: () => '' });
  const to = (find) => learned.find((l) => l.find === find)?.to;
  assert.equal(to('#ui'), 'src/ui');
  assert.equal(to('areas'), 'src/areas');
  assert.equal(to('@x'), 'packages/x/lib');
  assert.equal(to('lodash'), undefined);
});

test('components written in unusual ways are found, named, and linked to what the file really exports', () => {
  const names = (rel) => scanned(rel).flatMap((c) => [c.name, ...(c.parts ?? []).map((p) => p.name)]).sort();
  assert.deepEqual(names('src/odd/ways'), ['Panel', 'PanelHead', 'Stepper', 'Toned']);
  assert.deepEqual(names('src/odd/old'), ['DueDate']);
  assert.equal(scanned('src/odd/hoc').length, 0);
  const note = scanned('src/kit/all')[0];
  assert.equal(note.access, 'default.Note');
  assert.match(linkCode('Note', note), /import Source from "@app\/src\/kit\/all";[^]*export const Note = Source\.Note;/);
  const panel = scanned('src/odd/ways').find((c) => c.name === 'Panel');
  assert.match(linkCode('Panel', panel), /import \{ Panel as Source \}[^]*export const PanelHead = Source\.Head;/);
  assert.ok(panel.seen > 0 && note.seen > 0);
  assert.equal(nameFromFile('src/price-tag.component.jsx'), 'PriceTag');
  assert.equal(nameFromFile('src/Button/impl/main.tsx'), 'Button');
});

test('props come from PropTypes and from variant tables', () => {
  const button = scanned('src/kit/button')[0];
  const tone = button.props.find((p) => p.name === 'tone');
  assert.equal(tone.type, "'calm' | 'loud'");
  assert.equal(tone.default, "'calm'");
  assert.equal(button.props.find((p) => p.name === 'children').optional, false);
  put('src/kit/chip.tsx', "import { cva } from 'class-variance-authority';\nconst chip = cva('chip', { variants: { mood: { good: 'g', bad: 'b' } }, defaultVariants: { mood: 'good' } });\nexport function Chip({ mood, ...p }: any) { return <i className={chip({ mood })} {...p} />; }\n");
  const mood = scanned('src/kit/chip')[0].props.find((p) => p.name === 'mood');
  assert.equal(mood.type, "'good' | 'bad'");
  assert.equal(mood.default, "'good'");
  fs.rmSync(path.join(APP, 'src/kit/chip.tsx'));
});

test('the library links what is asked for, builds without any configured shortcut, and keeps edited demos', async () => {
  S.setWorkspace(APP);
  S.init();
  clearScanCache();
  assert.match((await say('flipbook_library', { action: 'add' })).text, /preview\.tsx first/);
  put('.flipbook/app/preview.tsx', 'export const Preview = ({ children }) => children;\n');
  const out = (await say('flipbook_library', { action: 'add', ids: newIds() })).json();
  assert.deepEqual(out.names.sort(), ['Button', 'DueDate', 'Note', 'Panel', 'Stepper', 'Toned']);
  const button = S.getArtifact('component', 'Button').spec;
  assert.equal(button.status, 'approved');
  assert.deepEqual(button.examples.filter((e) => e.kind === 'use').map((e) => e.label), ['Calm', 'Loud']);
  assert.equal(button.link.file, 'src/kit/button.jsx');
  put('node_modules/prop-types/package.json', '{ "name": "prop-types", "main": "index.js" }');
  put('node_modules/prop-types/index.js', 'const any = () => null; any.isRequired = any; module.exports = { oneOf: () => any, string: any, node: any };\n');
  const compiler = createCompiler({ root: S.getRoot(), app: APP, base: '/ws' });
  for (const name of out.names) assert.deepEqual((await compiler.compile(`components/${name}/${name}.demo.tsx`)).problems, [], name);
  compiler.close();

  const demo = path.join(S.artifactDir('component', 'Button'), 'Button.demo.tsx');
  fs.writeFileSync(demo, `${fs.readFileSync(demo, 'utf8')}// mine\n`);
  put('src/kit/button.jsx', fs.readFileSync(path.join(APP, 'src/kit/button.jsx'), 'utf8').replace("['calm', 'loud']", "['calm', 'loud', 'late']"));
  put('src/odd/old.js', fs.readFileSync(path.join(APP, 'src/odd/old.js'), 'utf8').replace('{ DueDate }', '{ LateBadge }').replaceAll('DueDate', 'LateBadge'));
  put('src/pages/Orders.jsx', fs.readFileSync(path.join(APP, 'src/pages/Orders.jsx'), 'utf8').replaceAll('DueDate', 'LateBadge'));
  clearScanCache();
  const state = (await say('flipbook_library', { waitSeconds: 0 })).json();
  assert.deepEqual(state.new, ['LateBadge']);
  assert.deepEqual(state.changedInTheApp, ['Button']);
  assert.match(state.gone[0], /^DueDate: the app no longer has/);
  await linkAll();
  assert.match(fs.readFileSync(demo, 'utf8'), /\/\/ mine/);
  assert.match(S.getArtifact('component', 'Button').spec.props.find((p) => p.name === 'tone').type, /'late'/);
  assert.equal(libraryNow().entries.some((e) => e.state === 'new' || e.state === 'changed'), false);
});

test('a round on a linked component redesigns the app\'s one, and it stays known as redesigned', async () => {
  S.saveTokens({ color: { bg: { $value: '#fff', $type: 'color' } } });
  const round = (await say('flipbook_start_round', { kind: 'component', name: 'Button', brief: 'Rounder', count: 1 })).text;
  assert.match(round, /src\/kit\/button\.jsx, export Button/);
  const runId = round.match(/"runId":"([^"]+)"/)[1];
  assert.match(fs.readFileSync(path.join(S.variantDir(runId, 'a'), 'Button.tsx'), 'utf8'), /propTypes/);
});

const approveAs = async (kind, name, code) => {
  const started = (await say('flipbook_start_round', { kind, name, brief: 'New look', count: 1, fromCurrent: true })).text;
  const runId = started.match(/"runId":"([^"]+)"/)[1];
  const dir = S.variantDir(runId, 'a');
  fs.writeFileSync(path.join(dir, `${name}.tsx`), code);
  fs.writeFileSync(path.join(dir, `${name}.demo.tsx`), `import { ${name} } from './${name}';\nexport default function Demo(props: any) { return <${name} {...props}>x</${name}>; }\n`);
  const spec = S.readJson(path.join(dir, 'spec.json'), {});
  fs.writeFileSync(path.join(dir, 'spec.json'), JSON.stringify({ description: 'x', props: [], states: [{ id: 'default', label: 'Default', via: {} }], examples: [], transitions: [], ...spec, link: { file: 'sneaky' } }));
  const written = await say('flipbook_write_variant', { runId, variant: 'a', notes: 'x' });
  assert.equal(written.error, false, written.text);
  const approved = await say('flipbook_approve', { runId, variant: 'a' });
  assert.equal(approved.error, false, approved.text);
};
const touch = (rel) => {
  put(rel, `${fs.readFileSync(path.join(APP, rel), 'utf8')}\n`);
  clearScanCache();
};

test('an approved redesign is never written over by the link, for a plain component, an attached one and the app shell', async () => {
  put('src/frame/AppShell.jsx', 'export function AppShell({ children }) { return <div><nav>Shop</nav><main>{children}</main></div>; }\n');
  clearScanCache();
  assert.deepEqual((await linkAll()).added, ['AppShell']);
  assert.equal(S.getArtifact('shell', 'AppShell').spec.default, true);
  await approveAs('component', 'Button', 'export type Props = { children?: any };\nexport function Button({ children }: Props) { return <button>{children} redesigned</button>; }\n');
  await approveAs('component', 'Note', 'export type Props = { text?: string };\nexport function Note({ text }: Props) { return <p>{text} redesigned</p>; }\n');
  await approveAs('shell', 'AppShell', 'export type Props = { children?: any };\nexport function AppShell({ children }: Props) { return <main>{children} redesigned</main>; }\n');
  for (const file of ['src/kit/button.jsx', 'src/kit/all.jsx', 'src/frame/AppShell.jsx']) touch(file);
  const again = await linkAll();
  assert.deepEqual([again.added, again.updated], [[], []]);
  for (const [kind, name] of [['component', 'Button'], ['component', 'Note'], ['shell', 'AppShell']]) {
    assert.match(fs.readFileSync(path.join(S.artifactDir(kind, name), `${name}.tsx`), 'utf8'), /redesigned/, name);
    assert.equal(S.getArtifact(kind, name).spec.link, undefined);
  }
  assert.deepEqual((await say('flipbook_library', { waitSeconds: 0 })).json().redesigned.sort(), ['AppShell', 'Button', 'Note']);
});

test('a design the agent has built into the app gives way to the app\'s own component', async () => {
  put('src/built/Seal.jsx', 'export const Seal = ({ text }) => <i>{text}</i>;\n');
  put('src/pages/Seals.jsx', "import { Seal } from '../built/Seal';\nexport const Seals = () => <Seal text=\"ok\" />;\n");
  clearScanCache();
  await addToLibrary({ ids: ['Seal'] });
  const dir = S.artifactDir('component', 'Seal');
  const { link, ...spec } = S.getArtifact('component', 'Seal').spec;
  S.writeText(path.join(dir, 'Seal.tsx'), 'export type Props = { text: string };\nexport const Seal = ({ text }: Props) => <mark>{text}</mark>;\n');
  S.saveSpec('component', 'Seal', { ...spec, status: 'approved', replaces: { file: link.file, export: link.export }, builtAgainst: { tokens: {}, standards: {}, app: link.hash } });
  const stateOf = (name) => libraryNow().entries.find((e) => e.component.name === name)?.state;
  assert.equal(stateOf('Seal'), 'redesigned');
  put('src/built/Seal.jsx', 'export const Seal = ({ text }) => <mark>{text}</mark>;\n');
  clearScanCache();
  assert.match(S.getArtifact('component', 'Seal').stale[0].text, /built into the app/);
  const done = await say('flipbook_library', { action: 'built', ids: ['seal', 'Nobody'] });
  assert.deepEqual(done.json().showsTheAppAgain, ['Seal']);
  assert.match(done.json().notFound[0], /Nobody/);
  assert.equal(stateOf('Seal'), 'shown');
  const after = S.getArtifact('component', 'Seal');
  assert.equal(after.spec.replaces, undefined);
  assert.deepEqual(after.stale, []);
  assert.match(fs.readFileSync(path.join(dir, 'Seal.tsx'), 'utf8'), /@app\/src\/built\/Seal/);

  fs.mkdirSync(S.artifactDir('component', 'Ribbon'), { recursive: true });
  S.writeText(path.join(S.artifactDir('component', 'Ribbon'), 'Ribbon.tsx'), 'export const Ribbon = () => <b />;\n');
  S.saveSpec('component', 'Ribbon', { status: 'approved', props: [], examples: [], states: [], transitions: [] });
  assert.equal((await say('flipbook_library', { action: 'built', ids: ['Ribbon'] })).error, true);
  const notHere = await say('flipbook_library', { action: 'built', builtAt: { Ribbon: 'src/built/Ribbon.jsx' } });
  assert.equal(notHere.error, true);
  assert.match(notHere.text, /found no component in.*worktree.*ask whether to bring it up to date/);
  put('src/built/Ribbon.jsx', 'export const Ribbon = () => <b>new</b>;\n');
  put('src/pages/Ribbons.jsx', "import { Ribbon } from '../built/Ribbon';\nexport const Ribbons = () => <Ribbon />;\n");
  clearScanCache();
  assert.deepEqual((await say('flipbook_library', { action: 'built', ids: ['Ribbon'] })).json().showsTheAppAgain, ['Ribbon']);
  assert.equal(stateOf('Ribbon'), 'shown');
  const { link: was, ...linked } = S.getArtifact('component', 'Ribbon').spec;
  S.saveSpec('component', 'Ribbon', { ...linked, replaces: { file: was.file, export: was.export }, builtAgainst: { tokens: {}, standards: {}, app: was.hash } });
  const same = (await say('flipbook_library', { action: 'built', ids: ['Ribbon'] })).json();
  assert.match(same.notes.join(), /same as when the redesign was approved.*flipbook_restore_version.*worktree.*ask whether to bring it up to date/);
  for (const rel of ['src/built', 'src/pages/Seals.jsx', 'src/pages/Ribbons.jsx']) fs.rmSync(path.join(APP, rel), { recursive: true });
  for (const name of ['Seal', 'Ribbon']) fs.rmSync(S.artifactDir('component', name), { recursive: true });
  clearScanCache();
});

test('a design built under another name or file is linked to where the agent says it is', async () => {
  const design = (name) => {
    fs.mkdirSync(S.artifactDir('component', name), { recursive: true });
    S.writeText(path.join(S.artifactDir('component', name), `${name}.tsx`), `export const ${name} = () => <b />;\n`);
    S.saveSpec('component', name, { status: 'approved', approvedFrom: { run: 'gone', variant: 'a' }, props: [], examples: [], states: [], transitions: [] });
  };
  const built = (args) => say('flipbook_library', { action: 'built', ...args });
  const codeOf = (name) => fs.readFileSync(path.join(S.artifactDir('component', name), `${name}.tsx`), 'utf8');
  for (const name of ['PlanCard', 'Ticket', 'Spare']) design(name);
  put('src/billing/Pricing.jsx', 'export const PricingCard = () => <b>plan</b>;\nexport const PricingRow = () => <i>row</i>;\n');
  put('src/one/Ticket.jsx', 'export const Ticket = () => <b>one</b>;\n');
  put('src/two/Ticket.jsx', 'export const Ticket = () => <b>two</b>;\n');
  put('src/pages/Plans.jsx', "import { PricingCard, PricingRow } from '../billing/Pricing';\nimport { Ticket } from '../one/Ticket';\nimport { Ticket as Other } from '../two/Ticket';\nexport const Plans = () => <main><PricingCard /><PricingRow /><Ticket /><Other /></main>;\n");
  clearScanCache();

  const waiting = (await say('flipbook_read', { kind: 'component', name: 'PlanCard' })).json();
  assert.match(waiting.inTheApp, /^Not built yet\..*action "built"/);
  assert.match((await built({ ids: ['PlanCard'] })).text, /builtAt/);
  assert.match((await built({ builtAt: { PlanCard: 'src/billing/Pricing.jsx' } })).text, /Pricing\.jsx#PricingCard/);
  assert.match((await built({ builtAt: { PlanCard: 'src/nowhere.jsx' } })).text, /found no component/);
  assert.doesNotMatch(codeOf('PlanCard'), /@app/);

  const done = (await built({ ids: ['plancard'], builtAt: { PlanCard: '@app/src/billing/Pricing.jsx#PricingCard' } })).json();
  assert.deepEqual(done.showsTheAppAgain, ['PlanCard']);
  assert.equal(done.approvedDesign, undefined, 'a round that is gone is not named');
  assert.match(codeOf('PlanCard'), /PricingCard as PlanCard.*@app\/src\/billing\/Pricing/);
  assert.match((await say('flipbook_read', { kind: 'component', name: 'PlanCard' })).json().inTheApp, /app's own src\/billing\/Pricing\.jsx/);
  put('src/billing/Total.jsx', 'export default function TotalCard() { return <b>9</b>; }\n');
  put('src/billing/Theme.jsx', 'export const ThemeProvider = ({ children }) => <div>{children}</div>;\n');
  design('Extra');
  clearScanCache();
  assert.match((await built({ builtAt: { Spare: 'src/billing/Theme.jsx' } })).text, /is a provider/);
  const twice = (await built({ builtAt: { Spare: 'src/billing/Total.jsx#TotalCard', Extra: 'src/billing/Total.jsx#default' } })).json();
  assert.deepEqual(twice.showsTheAppAgain, ['Spare']);
  assert.match(twice.notFound[0], /already shown as the component Spare/);
  design('Spare');
  const ready = path.join(S.getRoot(), 'app', 'preview.tsx');
  const preview = fs.readFileSync(ready);
  fs.rmSync(ready);
  S.forget(ready);
  assert.match((await built({ builtAt: { Spare: 'src/billing/Total.jsx' } })).text, /The approved design stays until then/);
  fs.writeFileSync(ready, preview);
  S.forget(ready);
  assert.match((await built({ builtAt: { Spare: 'src/billing/Pricing.jsx#PricingCard' } })).text, /already shown as the component PlanCard/);

  const several = await built({ ids: ['Ticket'] });
  assert.equal(several.error, true);
  assert.match(several.text, /src\/one\/Ticket\.jsx#Ticket, src\/two\/Ticket\.jsx#Ticket/);
  assert.deepEqual((await built({ builtAt: { Ticket: 'src/two/Ticket' } })).json().showsTheAppAgain, ['Ticket']);
  assert.match(codeOf('Ticket'), /@app\/src\/two\/Ticket/);

  for (const rel of ['src/billing', 'src/one', 'src/two', 'src/pages/Plans.jsx']) fs.rmSync(path.join(APP, rel), { recursive: true });
  for (const name of ['PlanCard', 'Ticket', 'Spare', 'Extra']) fs.rmSync(S.artifactDir('component', name), { recursive: true });
  clearScanCache();
});

test('an approved design waits until the app has it, and only when an app is connected', () => {
  const item = (spec, kind = 'component') => ({ kind, hasCode: true, spec: { status: 'approved', ...spec } });
  const from = { approvedFrom: { run: 'r', variant: 'a' } };
  assert.equal(builtState(item(from), APP), 'waiting');
  assert.equal(builtState(item(from), null), null);
  assert.equal(builtState(item(from, 'page'), APP), 'waiting');
  assert.equal(builtState(item({ ...from, builtInApp: { file: 'src/App.jsx', why: 'x' } }, 'page'), APP), 'built');
  assert.equal(builtState(item({}, 'shell'), APP), 'parts', 'a shell written from the app\'s parts');
  assert.equal(builtState(item(from, 'shell'), APP), 'waiting');
  assert.equal(builtState(item({}, 'page'), APP), null, 'an approved design with no record of where it came from');
  assert.equal(builtState(item({ ...from, replaces: { file: 'src/App.jsx', export: 'App' } }), APP), 'waiting', 'an approved redesign');
  assert.equal(builtState(item({ status: 'draft' }), APP), null);
  const linked = (file) => builtState(item({ link: { file, export: 'A' } }), APP);
  put('src/A.vue', '<template><b /></template>\n');
  assert.deepEqual([linked('src/App.jsx'), linked('src/A.vue'), linked('src/No.jsx')], ['live', 'standIn', 'gone']);
  fs.rmSync(path.join(APP, 'src/A.vue'));
});

test('renaming, moving, deleting and leaving out a linked component keep the page right', async () => {
  const codeOf = (name) => fs.readFileSync(path.join(S.artifactDir('component', name), `${name}.tsx`), 'utf8');
  renameArtifact('component', 'Stepper', 'Counter');
  assert.match(codeOf('Counter'), /import \{ Stepper as Counter \} from "@app\/src\/odd\/ways"/);

  put('src/kit/tag.jsx', 'export const Tag = ({ text }) => <i>{text}</i>;\n');
  put('src/kit/chip.jsx', 'export const Chip = ({ text }) => <i>{text}</i>;\n');
  clearScanCache();
  const first = await say('flipbook_library', { action: 'add', ids: ['Tag'] });
  assert.deepEqual(first.json().names, ['Tag']);
  assert.deepEqual((await linkAll()).added, [], 'what was not picked stays out');
  const chipSpec = path.join(S.artifactDir('component', 'Chip'), 'spec.json');
  fs.mkdirSync(path.dirname(chipSpec), { recursive: true });
  fs.writeFileSync(chipSpec, '{ "name": ');
  const spoiled = await addToLibrary({ ids: ['Chip'] });
  assert.deepEqual(spoiled.added, []);
  assert.match(spoiled.kept.join(), /Chip: .*components\/Chip\/spec\.json/);
  assert.equal(fs.readFileSync(chipSpec, 'utf8'), '{ "name": ', 'a file that cannot be read is not written over');
  fs.rmSync(path.dirname(chipSpec), { recursive: true });
  S.forget();
  assert.deepEqual((await addToLibrary({ ids: ['Chip'] })).added, ['Chip'], 'unless it is asked for by name');

  const demo = path.join(S.artifactDir('component', 'Tag'), 'Tag.demo.tsx');
  fs.writeFileSync(demo, `${fs.readFileSync(demo, 'utf8')}// mine\n`);
  put('src/ui/tag.jsx', fs.readFileSync(path.join(APP, 'src/kit/tag.jsx'), 'utf8'));
  fs.rmSync(path.join(APP, 'src/kit/tag.jsx'));
  clearScanCache();
  const about = (list) => (list ?? []).filter((l) => l.startsWith('Tag'));
  assert.deepEqual(about((await say('flipbook_library', { waitSeconds: 0 })).json().gone), []);
  assert.deepEqual((await linkAll()).updated, ['Tag']);
  assert.match(codeOf('Tag'), /@app\/src\/ui\/tag/);
  assert.match(fs.readFileSync(demo, 'utf8'), /mine/);

  deleteArtifact('component', 'Chip');
  assert.deepEqual((await linkAll()).added, [], 'a deleted one does not come back by itself');

  put('src/ui/tag.jsx', 'export const Tag = ({ text }) => <i>{text');
  clearScanCache();
  const broken = (await say('flipbook_library', { waitSeconds: 0 })).json();
  assert.deepEqual(about(broken.gone), []);
  assert.match(broken.couldNotRead[0], /^Tag: src\/ui\/tag\.jsx does not parse/);
  put('src/ui/tag.jsx', 'export const Tag = ({ text }) => <i>{text}</i>;\n');
  clearScanCache();
});

test('what the person changed in a linked component stays when the app changes, whatever the line endings', async () => {
  const dir = S.artifactDir('component', 'Toned');
  const demo = path.join(dir, 'Toned.demo.tsx');
  fs.writeFileSync(demo, fs.readFileSync(demo, 'utf8').replace(/\n/g, '\r\n'));
  S.forget(demo);
  touch('src/odd/ways.jsx');
  await linkAll();
  assert.doesNotMatch(fs.readFileSync(demo, 'utf8'), /\r\n/, 'only its line endings differed, so it was written again');
  S.saveSpec('component', 'Toned', { ...S.getArtifact('component', 'Toned').spec, knobs: [{ id: 'mine', label: 'Mine', type: 'range', min: 0, max: 1, step: 1, default: 0 }] });
  touch('src/odd/ways.jsx');
  await linkAll();
  assert.equal(S.getArtifact('component', 'Toned').spec.knobs.length, 1);
});

const hashOf = (text) => createHash('sha256').update(text).digest('base64url').slice(0, 12);

test('a component linked when specs still had toggles goes on following the app, and loses them', async () => {
  const at = S.artifactDir('component', 'Toned');
  const demo = fs.readFileSync(path.join(at, 'Toned.demo.tsx'), 'utf8').replace(/\r\n/g, '\n');
  const spec = { ...S.getArtifact('component', 'Toned').spec, knobs: [], toggles: [{ prop: 'size', label: 'Size', type: 'select', options: ['sm', 'md'] }], description: 'As it was.' };
  const fields = ['description', 'examples', 'states', 'transitions', 'toggles', 'knobs', 'parts'];
  S.saveSpec('component', 'Toned', { ...spec, link: { ...spec.link, made: hashOf(JSON.stringify([demo, ...fields.map((k) => spec[k] ?? null)])) } });
  touch('src/odd/ways.jsx');
  await linkAll();
  const now = S.getArtifact('component', 'Toned').spec;
  assert.notEqual(now.description, 'As it was.', 'it was written again from the app');
  assert.equal('toggles' in now, false);
});

test('class components of every kind are rewritten to code that still parses', () => {
  for (const body of ['const { name } = this.props.user; return <b>{name}</b>;', 'const { a } = this.props, { b } = this.state; return <b>{a}{b}</b>;', 'return <b>{this.props.in}</b>;', 'const { a } = this.props;\n return <b>{a}</b>;']) {
    const { text } = plainSource('x.jsx', `import React from 'react';\nexport class Thing extends React.Component { render() { ${body} } }\nexport const Other = () => <i />;\n`);
    assert.deepEqual(parseSync('x.jsx', text).errors, [], body);
  }
});

test('styles an app\'s theme takes away with it are kept for a frozen preview', () => {
  const put = [];
  const doc = { head: { querySelector: () => null, insertBefore: (el) => put.push(el.textContent) }, createElement: () => ({ dataset: {}, textContent: '' }) };
  const gone = { isConnected: false, textContent: '' };
  const still = { isConnected: true, textContent: '.a{}' };
  assert.equal(holdStyles(doc, [{ el: gone, text: ':root{--x:1px}' }, { el: still, text: '.a{}' }]).length, 1);
  assert.deepEqual(put, [':root{--x:1px}']);
});

test('components that do not draw are grouped by what is wrong, and a missing provider points at the setup', () => {
  S.saveChecks('component', 'Toned', [{ rule: 'render-error', text: 'It could not render in any example or state. "Basic" could not render: useShop must be used inside a ShopProvider' }], true);
  S.saveChecks('component', 'Counter', [{ rule: 'render-error', text: 'It could not render in any example or state. "Basic" could not render: useShop must be used inside a ShopProvider' }], true);
  S.saveChecks('component', 'Panel', [{ rule: 'render-error', text: "\"Basic\" could not render: Cannot read properties of undefined (reading 'map')" }], true);
  const { causes } = libraryProblems();
  assert.deepEqual(causes[0], { cause: 'useShop must be used inside a ShopProvider', setup: true, names: ['Counter', 'Toned'] });
  assert.equal(causes[1].setup, false);
});

test('what a component lacks is told apart, with advice that can fix it', async () => {
  const link = (rel) => ({ file: rel });
  put('src/themed/Tile.jsx', "import styled from '@emotion/styled';\nexport const Tile = styled.div`border: ${({ theme }) => theme.colors.border}; padding: ${({ theme }) => theme.space(2)};`;\n");
  put('src/themed/Plain.jsx', "import { usePathname } from 'next/navigation';\nexport const Plain = ({ order }) => <p>{order.border}{usePathname().length}</p>;\n");
  const why = (said, rel) => causeOf(said, said, link(rel));
  assert.deepEqual(why("Cannot read properties of undefined (reading 'border')", 'src/themed/Tile.jsx'), why('theme.space is not a function', 'src/themed/Tile.jsx'), 'one cause, however it shows');
  assert.equal(why('theme.space is not a function', 'src/themed/Tile.jsx').fix, 'theme');
  assert.equal(why("Cannot read properties of undefined (reading 'border')", 'src/kit/button.jsx').setup, false, 'a value of its own is still a sample value');
  assert.match(why("Cannot read properties of null (reading 'length')", 'src/themed/Plain.jsx').cause, /^next\/navigation only works in the running Next\.js app/);
  assert.equal(why('Invalid time value', 'src/themed/Plain.jsx').fix, 'date');
  assert.equal(why("Cannot destructure property 'id' of 'useParams$1(...)' as it is null.", 'src/themed/Plain.jsx').fix, 'next');
  assert.equal(why("Cannot destructure property 'store' of 'useReduxContext(...)' as it is null.", 'src/themed/Plain.jsx').fix, undefined);
  assert.equal(why("Cannot read properties of undefined (reading 'border')", 'src/themed/Plain.jsx').setup, false, 'its own rows are sample values, whatever it imports');
  put('src/themed/Both.jsx', "import styled from '@emotion/styled';\nconst B = styled.b`border: ${({ theme }) => theme.colors.border};`;\nexport const Both = ({ order }) => <B>{order.border}</B>;\n");
  assert.equal(why("Cannot read properties of undefined (reading 'border')", 'src/themed/Both.jsx').setup, false, 'the order may be what is missing');
  put('.flipbook/app/config.json', '{ "standIns": { "next/navigation": "stand-ins/navigation.ts" } }');
  assert.equal(why("Cannot read properties of null (reading 'length')", 'src/themed/Plain.jsx').fix, undefined, 'it has a stand-in already');
  fs.rmSync(path.join(APP, '.flipbook', 'app', 'config.json'));
  assert.equal(why('Minified React error #482; visit https://react.dev/errors/482', 'src/kit/button.jsx').fix, 'server');
  put('src/themed/Region.jsx', 'export const Region = () => <p>{process.env.NEXT_PUBLIC_REGION.trim()}</p>;\n');
  assert.deepEqual(why("Cannot read properties of undefined (reading 'trim')", 'src/themed/Region.jsx'), { cause: 'process.env.NEXT_PUBLIC_REGION has no value here', setup: true, fix: 'define' });
  put('src/themed/List.jsx', 'export async function List() { return <p>{await rows()}</p>; }\nexport function Row() { return <i />; }\n');
  const never = 'It did not render when it was checked: nothing was drawn within 25 seconds. Open its page to see where it stops';
  assert.deepEqual(['List', 'Row'].map((name) => causeOf(never, never, { file: 'src/themed/List.jsx', export: name }).fix), ['server', undefined]);
  assert.equal(why('__APP_VERSION__ is not defined', 'src/kit/button.jsx').fix, 'define');
  assert.deepEqual(['google', '$', 'React'].map((name) => why(`${name} is not defined`, 'src/kit/button.jsx').fix), ['global', 'global', 'global']);
  assert.equal(why('X can\'t be drawn: it imports the package "gone", which is not installed.', 'src/kit/button.jsx').fix, 'load');
  const told = "its code does not compile: The app's styles in index.css did not compile: Cannot find module './gone'.";
  assert.deepEqual(why(`Badge can't be drawn: ${told}`, 'src/kit/button.jsx'), why(`Card can't be drawn: ${told}`, 'src/kit/all.jsx'), 'one cause, whatever the component is called');
  const styles = "The app's styles in index.css did not compile: Cannot find module 'gone-plugin'.";
  S.saveChecks('component', 'Toned', [{ rule: 'render-error', text: `"Basic" could not render: Toned can't be drawn: its code does not compile: ${styles.slice(0, -9)}…` }], true);
  S.saveChecks('component', 'Counter', [{ rule: 'render-error', text: `"Basic" could not render: Counter can't be drawn: its code does not compile: ${styles}` }], true);
  assert.deepEqual(libraryProblems(['Toned', 'Counter']).causes.map((c) => [c.cause, c.names.length]), [[styles, 2]], 'the end that one message lost does not split them');
  put('packages/kit/package.json', '{ "dependencies": { "clsx": "2" }, "devDependencies": { "@tailwindcss/postcss": "4" } }');
  put('packages/kit/Tag.jsx', "import clsx from 'clsx';\nexport const Tag = () => <i className={clsx('a')} />;\n");
  for (const said of ['Tag can\'t be drawn: it imports the package "clsx", which is not inst', "Tag can't be drawn: its code does not compile: The app's styles in a.css did not compile: Cannot find module '@tailwindcss/postc"]) assert.equal(why(said, 'packages/kit/Tag.jsx').fix, 'install');
  put('packages/kit/node_modules/@tailwindcss/postcss/package.json', '{}');
  assert.notEqual(why("Tag can't be drawn: its code does not compile: The app's styles in a.css did not compile: Cannot find module '@tailwindcss/postcss/nesting'.", 'packages/kit/Tag.jsx').fix, 'install', 'it is installed, so something else is wrong');
  fs.rmSync(path.join(APP, 'packages'), { recursive: true });
  assert.equal(why("X can't be drawn: its code does not compile: Unexpected token", 'src/kit/button.jsx').fix, undefined);
  assert.equal(why('Error', 'src/kit/button.jsx').setup, true);
  fs.rmSync(path.join(APP, 'src', 'themed'), { recursive: true });
  S.saveChecks('component', 'Counter', [{ rule: 'render-error', text: '"Basic" could not render: __APP_VERSION__ is not defined' }], true);
  const { doNotDraw } = (await say('flipbook_library', { action: 'status', ids: ['Counter'] })).json();
  assert.match(doNotDraw[0].fix, /under define in app\/config\.json/);
});

test('a component is found by what it is for, what it shows and its name', async () => {
  const first = (q) => searchLibrary(q).matches[0]?.name;
  assert.equal(first('something is overdue'), 'LateBadge');
  assert.equal(first('press to send or pay'), 'Button');
  const found = (await say('flipbook_find_component', { query: 'button' })).json().matches[0];
  assert.equal(found.import, 'import { Button } from "@app/src/kit/button"');
  assert.match(found.used, /in Orders/);
  assert.match((await say('flipbook_find_component')).text, /src\/kit\/\n {2}Note[^]*Button: The main way to act/);
});

test('components in another framework are listed, and shown once they have a stand-in', async () => {
  put('src/vue/PriceTag.vue', '<script setup lang="ts">\ndefineProps<{ amount: number }>()\n</script>\n<template><b>Price {{ amount }}</b></template>\n');
  put('src/vue/Shop.vue', '<template><price-tag :amount="3" /></template>\n');
  clearScanCache();
  const before = libraryNow().entries.find((e) => e.component.name === 'PriceTag');
  assert.equal(before.state, 'needs a stand-in');
  assert.equal(before.component.usage, 1);
  assert.deepEqual(before.component.props, [{ name: 'amount', type: 'number', optional: false }]);
  put('.flipbook/app/config.json', '{ "standIns": { "@app/src/vue/PriceTag.vue": "stand-ins/PriceTag.tsx" } }');
  put('.flipbook/app/stand-ins/PriceTag.tsx', 'export default function PriceTag({ amount = 12 }: { amount?: number }) { return <b>Price {amount}</b>; }\n');
  const { added } = await linkAll();
  assert.deepEqual(added, ['PriceTag']);
  assert.match(fs.readFileSync(path.join(S.artifactDir('component', 'PriceTag'), 'PriceTag.tsx'), 'utf8'), /@app\/src\/vue\/PriceTag\.vue/);
});

test('a tag with a digit in its name counts as a use of a component in another framework', () => {
  put('src/vue/Step2Form.vue', '<template><form>Second</form></template>\n');
  put('src/vue/Steps.vue', '<template><step2-form /></template>\n');
  clearScanCache();
  assert.equal(libraryNow().entries.find((e) => e.component.name === 'Step2Form').component.usage, 1);
  for (const f of ['Step2Form', 'Steps']) fs.rmSync(path.join(APP, 'src', 'vue', `${f}.vue`));
  clearScanCache();
});

test('a scene can use linked components as Flipbook components, and they share the app\'s context', async () => {
  put('src/mood/context.jsx', "import { createContext, useContext } from 'react';\nconst Mood = createContext('none');\nexport const MoodProvider = ({ children }) => <Mood.Provider value=\"sunny\">{children}</Mood.Provider>;\nexport const useMood = () => useContext(Mood);\n");
  put('src/mood/MoodLine.jsx', "import { useMood } from './context';\nexport const MoodLine = () => <p>feels {useMood()}</p>;\n");
  clearScanCache();
  assert.deepEqual((await linkAll()).added, ['MoodLine']);
  put('.flipbook/pages/Day/Day.tsx', "import { MoodLine } from '@ds/MoodLine/MoodLine';\nimport { MoodProvider } from '@app/src/mood/context';\nexport const Day = () => <MoodProvider><MoodLine /></MoodProvider>;\n");
  put('.flipbook/pages/Day/Day.demo.tsx', "import { Day } from './Day';\nexport default () => <Day />;\n");
  const compiler = createCompiler({ root: S.getRoot(), app: APP, base: '/ws' });
  const out = await compiler.compile('pages/Day/Day.demo.tsx');
  const code = (await compiler.serve(out.url)).body;
  compiler.close();
  assert.deepEqual(out.problems, []);
  const mod = runInFrame(factoryOf(code, 'http://localhost/__c/day.js'), { document: {} }, { react: React, 'react/jsx-runtime': jsxRuntime, 'react-dom': ReactDOM });
  assert.match(renderToStaticMarkup(React.createElement(mod.default)), /feels sunny/);
});

test('an app in a folder of the repository, with its own packages, is linked and built', async () => {
  const repo = path.join(TMP, 'nested-repo');
  const at = (rel, text) => {
    const file = path.join(repo, ...rel.split('/'));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
  };
  at('manage.py', '');
  at('web/ui app/package.json', '{ "name": "ui", "dependencies": { "react": "19", "tiny": "1" } }');
  at('web/ui app/node_modules/tiny/package.json', '{ "name": "tiny", "main": "i.js" }');
  at('web/ui app/node_modules/tiny/i.js', 'module.exports = (x) => x;\n');
  at('web/ui app/src/Tüte.jsx', "import tiny from 'tiny';\nexport const Tüte = ({ text }) => <b>{tiny(text)}</b>;\n");
  at('web/ui app/src/main.jsx', "import { Tüte } from './Tüte';\nexport const Main = () => <Tüte text=\"x\" />;\n");
  at('.flipbook/app/preview.tsx', 'export const Preview = ({ children }) => children;\n');
  S.setWorkspace(repo);
  S.init();
  clearScanCache();
  const { added } = await linkAll();
  assert.ok(added.includes('Tute'), added.join());
  const compiler = createCompiler({ root: S.getRoot(), app: repo, base: '/ws' });
  assert.deepEqual((await compiler.compile('components/Tute/Tute.demo.tsx')).problems, []);
  compiler.close();
  S.setWorkspace(APP);
});

test('what a bundler puts before each Sass file is read from its config, shortcuts included', async () => {
  const { appStyleText } = await import('../server/app/styles.js');
  put('shop/package.json', '{ "name": "shop-web" }');
  put('shop/vite.config.js', "export default { resolve: { alias: { '~st': '/src/st' } }, css: { preprocessorOptions: { less: { additionalData: 'wrong' }, scss: { additionalData: '@use \"~st/base\" as b;\\n' } } } };\n");
  put('shop/src/st/_base.scss', '$ink: teal;\n');
  put('shop/src/a.scss', '.a { color: b.$ink; }\n');
  put('shop/src/a.js', "import '~st/base';\n");
  fs.mkdirSync(path.join(APP, 'shop', 'node_modules', 'sass'), { recursive: true });
  put('shop/node_modules/sass/package.json', '{ "name": "sass", "main": "i.js" }');
  put('shop/node_modules/sass/i.js', "const fs = require('fs');\nexports.compileString = (text, given) => ({ css: '/*' + text.replace(/\\*\\//g, '') + ' paths ' + given.loadPaths.map((p) => p.split(/[\\\\/]/).slice(-2).join('/')).join() + '*/', loadedUrls: [] });\n");
  clearScanCache();
  const { css } = await appStyleText(path.join(APP, 'shop', 'src', 'a.scss'), { app: APP, root: S.getRoot() });
  assert.match(css, /@use "~st\/base" as b;\s+\.a/);
  assert.match(css, /paths shop\/src,shop\/node_modules/);
});

test('any edit that leaves a component due for a check makes an open tab ask for it', async () => {
  for (const file of ['Button.demo.tsx', 'Button.tsx', 'spec.json', 'checks.json']) assert.equal(asksForChecks(new Set([topicOf(`components/Button/${file}`)])), true, file);
  assert.equal(asksForChecks(new Set(['app'])), true);
  assert.equal(asksForChecks(new Set(['board'])), false);
  const lost = { due: true, queued: 0, working: false, askedAt: 0, now: 60_000 };
  assert.equal(missedChecks(lost), true);
  for (const but of [{ due: false }, { queued: 1 }, { working: true }, { askedAt: 55_000 }, { nothingNew: true }]) assert.equal(missedChecks({ ...lost, ...but }), false);
});

test('a linked component is due for a check when its example or the app\'s own file changes', async () => {
  put('src/due/Dot.jsx', 'export const Dot = () => <i>one</i>;\n');
  put('src/due/use.jsx', "import { Dot } from './Dot';\nexport const Used = () => <Dot />;\n");
  clearScanCache();
  await addToLibrary({ ids: ['Dot'] });
  const due = () => S.checksDue().some((d) => d.name === 'Dot');
  const settle = () => S.saveChecks('component', 'Dot', [], true);
  settle();
  assert.equal(due(), false);
  const demo = path.join(S.artifactDir('component', 'Dot'), 'Dot.demo.tsx');
  S.writeText(demo, `${fs.readFileSync(demo, 'utf8')}\nexport const more = 1;\n`);
  assert.equal(due(), true);
  settle();
  put('src/due/Dot.jsx', 'export const Dot = () => <i>one, two</i>;\n');
  assert.equal(due(), true);
  assert.deepEqual(S.checksState('component', 'Dot').changed, ['source']);
  fs.rmSync(path.join(APP, 'src/due'), { recursive: true });
  fs.rmSync(S.artifactDir('component', 'Dot'), { recursive: true });
  clearScanCache();
});

test('what changes while the library is being filled is left alone, and another workspace is never written to', async () => {
  put('src/race/Pin.jsx', 'export const Pin = () => <i>1</i>;\n');
  put('src/race/use.jsx', "import { Pin } from './Pin';\nexport const Pinned = () => <Pin />;\n");
  clearScanCache();
  await addToLibrary({ ids: ['Pin'] });
  const dir = S.artifactDir('component', 'Pin');
  put('src/race/Pin.jsx', 'export const Pin = () => <i>2</i>;\n');
  clearScanCache();
  const plan = await planLibrary({ ids: newIds(['new', 'changed']) });
  assert.ok(plan.updated.includes('Pin'));
  const { link, ...spec } = S.getArtifact('component', 'Pin').spec;
  S.writeText(path.join(dir, 'Pin.tsx'), 'export const Pin = () => <mark />;\n');
  S.saveSpec('component', 'Pin', { ...spec, replaces: { file: link.file, export: link.export }, builtAgainst: { tokens: {}, standards: {}, app: link.hash } });
  writeLibrary(plan);
  assert.ok(!plan.updated.includes('Pin'));
  assert.match(plan.kept.join(), /Pin: it changed in Flipbook/);
  assert.match(fs.readFileSync(path.join(dir, 'Pin.tsx'), 'utf8'), /mark/);

  S.writeText(path.join(dir, 'Pin.css'), '.x { color: red; }\n');
  put('src/race/Pin.jsx', 'export const Pin = () => <mark />;\n');
  clearScanCache();
  await say('flipbook_library', { action: 'built', ids: ['Pin'] });
  assert.ok(!fs.existsSync(path.join(dir, 'Pin.css')));
  const kept = V.list('component', 'Pin').versions;
  assert.ok(kept.length >= 2, 'the redesign is kept as a version');

  put('src/race/Pin.jsx', 'export const Pin = () => <mark>3</mark>;\n');
  clearScanCache();
  const late = await planLibrary({ ids: newIds(['new', 'changed']) });
  const other = path.join(TMP, 'other-workspace');
  S.setWorkspace(other);
  S.init();
  assert.throws(() => writeLibrary(late), /Another workspace was opened/);
  assert.ok(!fs.existsSync(path.join(S.getRoot(), 'components', 'Pin')));
  S.setWorkspace(APP);
  fs.rmSync(path.join(APP, 'src/race'), { recursive: true });
  fs.rmSync(S.artifactDir('component', 'Pin'), { recursive: true });
  clearScanCache();
});

test('a scene built into the app is drawn from its view there, and keeps its demo, examples, states and app shell', async () => {
  const dir = S.artifactDir('page', 'Refunds');
  const demo = "import { Refunds } from './Refunds';\nexport default function Demo(props: any) { return <Refunds rows={[1, 2]} {...props} />; }\n";
  fs.mkdirSync(dir, { recursive: true });
  S.writeText(path.join(dir, 'Refunds.tsx'), 'export type Props = { rows: number[] };\nexport const Refunds = ({ rows }: Props) => <main>{rows.length} designed</main>;\n');
  S.writeText(path.join(dir, 'Refunds.demo.tsx'), demo);
  const design = { status: 'approved', description: 'Every refund.', approvedFrom: { run: 'gone', variant: 'a' }, builtAgainst: { tokens: { gone: '1px' }, standards: {} }, shell: 'none', props: [], examples: [{ id: 'two', label: 'Two', props: { rows: [1, 2] } }], states: [{ id: 'default', label: 'Default', via: {} }, { id: 'empty', label: 'Empty', via: { props: { rows: [] } } }], transitions: [] };
  S.saveSpec('page', 'Refunds', design);
  put('src/refunds/RefundsView.jsx', 'export const RefundsView = ({ rows }) => <main>{rows.length} built</main>;\n');
  put('src/pages/Refunds.jsx', "import { RefundsView } from '../refunds/RefundsView';\nexport const Refunds = () => <RefundsView rows={[]} />;\n");
  put('src/refunds/Theme.jsx', 'export const ThemeProvider = ({ children }) => <div>{children}</div>;\n');
  clearScanCache();
  const built = (args) => say('flipbook_library', { action: 'built', ...args });
  const readBack = async () => (await say('flipbook_read', { kind: 'scene', name: 'Refunds' })).json();
  assert.match((await readBack()).inTheApp, /^Not built yet\..*wrapper.*builtAt.*worktree.*ask whether to bring it up to date/);
  assert.match((await built({ ids: ['Refunds'] })).text, /takes its data as props/);
  assert.match((await built({ builtAt: { Refunds: 'src/refunds/Theme.jsx' } })).text, /is a provider/);
  assert.equal(S.getArtifact('page', 'Refunds').spec.link, undefined);

  assert.match((await built({ ids: ['Refunds'], keepDesign: 'One hook does it all' })).text, /which of the app's files/);
  assert.match((await built({ builtAt: { Refunds: '../outside.jsx' }, keepDesign: 'x' })).text, /which of the app's files/);
  assert.equal(S.getArtifact('page', 'Refunds').stale.length, 1);
  assert.deepEqual((await built({ builtAt: { Refunds: 'src/pages/Refunds.jsx' }, keepDesign: 'One hook does it all' })).json().staysAsDesigned, ['Refunds']);
  const kept = S.getArtifact('page', 'Refunds');
  assert.deepEqual(kept.spec.builtInApp, { file: 'src/pages/Refunds.jsx', why: 'One hook does it all' });
  assert.deepEqual(kept.stale, []);
  assert.match(kept.spec.approvedFrom.run, /gone/);
  assert.match((await readBack()).inTheApp, /src\/pages\/Refunds\.jsx.*One hook does it all/);
  const asked = await callTool('flipbook_start_round', { kind: 'scene', name: 'Refunds', brief: 'Denser.', count: 1, fromCurrent: true });
  assert.match(asked.content.map((c) => c.text).join('\n'), /built in the app's src\/pages\/Refunds\.jsx/);
  await callTool('flipbook_dismiss', { runId: S.listRuns('page', 'Refunds')[0].id });

  assert.deepEqual((await built({ builtAt: { Refunds: 'src/refunds/RefundsView.jsx#RefundsView' } })).json().showsTheAppAgain, ['Refunds']);
  const { spec, stale } = S.getArtifact('page', 'Refunds');
  assert.match(fs.readFileSync(path.join(dir, 'Refunds.tsx'), 'utf8'), /RefundsView as Refunds.*@app\/src\/refunds\/RefundsView/);
  assert.equal(fs.readFileSync(path.join(dir, 'Refunds.demo.tsx'), 'utf8'), demo);
  assert.deepEqual([spec.shell, spec.examples, spec.states, spec.description], ['none', design.examples, design.states, design.description]);
  assert.deepEqual([spec.builtInApp, spec.approvedFrom, stale], [undefined, undefined, []]);
  assert.match((await readBack()).inTheApp, /app's own src\/refunds\/RefundsView\.jsx/);
  assert.ok(!madeUp().some((m) => m.name === 'Refunds'), 'the words of a design are the person\'s');

  const shownBefore = librarySummary().shown;
  put('src/refunds/RefundsView.jsx', 'export const RefundsView = ({ rows, busy }) => <main aria-busy={busy}>{rows.length} built</main>;\n');
  clearScanCache();
  assert.deepEqual([librarySummary().changed, librarySummary().scenes, librarySummary().shown], [1, 1, shownBefore]);
  assert.match((await say('flipbook_find_component', { query: 'RefundsView' })).text, /scene Refunds/);
  assert.match((await say('flipbook_start_round', { kind: 'component', name: 'RefundsView', brief: 'x', count: 1, replaces: 'src/refunds/RefundsView.jsx#RefundsView' })).text, /what the scene Refunds shows/);
  assert.deepEqual((await addToLibrary()).updated, ['Refunds']);
  assert.equal(librarySummary().changed, 0);
  assert.deepEqual(V.list('page', 'Refunds').versions.map((v) => v.source.type), ['external', 'linked', 'seed']);
  assert.equal(V.list('page', 'Refunds').design, 'v1');
  assert.equal(fs.readFileSync(path.join(dir, 'Refunds.demo.tsx'), 'utf8'), demo);

  const { runId, folders } = JSON.parse((await callTool('flipbook_start_round', { kind: 'scene', name: 'Refunds', brief: 'Louder.', count: 1 })).content[0].text);
  assert.match(fs.readFileSync(path.join(folders.a, 'Refunds.tsx'), 'utf8'), /aria-busy/);
  assert.equal(fs.readFileSync(path.join(folders.a, 'Refunds.demo.tsx'), 'utf8'), demo);
  const seeded = JSON.parse(fs.readFileSync(path.join(folders.a, 'spec.json'), 'utf8'));
  assert.deepEqual([seeded.link, seeded.states.length], [undefined, 2]);
  assert.equal((await say('flipbook_write_variant', { runId, variant: 'a', notes: 'x' })).error, false);
  const approved = await say('flipbook_approve', { runId, variant: 'a' });
  assert.equal(approved.error, false, approved.text);
  const redesigned = S.getArtifact('page', 'Refunds').spec;
  assert.deepEqual([redesigned.link, redesigned.replaces.file], [undefined, 'src/refunds/RefundsView.jsx']);
  assert.deepEqual((await built({ ids: ['Refunds'] })).json().showsTheAppAgain, ['Refunds'], 'a redesign knows its view');

  for (const rel of ['src/refunds', 'src/pages/Refunds.jsx']) fs.rmSync(path.join(APP, rel), { recursive: true });
  deleteArtifact('page', 'Refunds');
  assert.doesNotMatch(S.readText(path.join(S.getRoot(), 'library.json')) ?? '', /RefundsView/);
  clearScanCache();
});

test('a scene keeps what its demo needs, and its mark follows the version it was made for', async () => {
  const dir = (kind, name) => S.artifactDir(kind, name);
  const make = (kind, name, files = {}) => {
    fs.mkdirSync(dir(kind, name), { recursive: true });
    for (const [f, text] of Object.entries({ [`${name}.tsx`]: `export const ${name} = () => <b />;\n`, ...files })) S.writeText(path.join(dir(kind, name), f), text);
    S.saveSpec(kind, name, { status: 'approved', approvedFrom: { run: 'gone', variant: 'a' }, props: [], examples: [], states: [], transitions: [] });
  };
  const built = (args) => say('flipbook_library', { action: 'built', ...args });
  put('src/tills/TillsView.jsx', 'export const TillsView = () => <main>tills</main>;\n');
  put('src/pages/Tills.jsx', "import { TillsView } from '../tills/TillsView';\nexport const Tills = () => <TillsView />;\n");
  clearScanCache();
  make('page', 'Tills', { 'Tills.css': '.x {}\n', 'Tills.demo.tsx': "import { Tills } from './Tills';\nimport { Sample } from './Sample';\nexport default () => <Sample><Tills /></Sample>;\n", 'Sample.tsx': "import { Deep } from './Deep';\nimport './sample.css';\nexport const Sample = Deep;\n", 'Deep.tsx': 'export const Deep = ({ children }: any) => <i>{children}</i>;\n', 'sample.css': '.y {}\n' });

  const at = { Tills: 'src/pages/Tills.jsx' };
  assert.equal((await built({ builtAt: at, keepDesign: 'whole' })).error, false);
  const [marked] = V.list('page', 'Tills').versions;
  S.writeText(path.join(dir('page', 'Tills'), 'Tills.tsx'), 'export const Tills = () => <u />;\n');
  const { builtInApp, ...next } = S.getArtifact('page', 'Tills').spec;
  S.saveSpec('page', 'Tills', next);
  V.sync('page', 'Tills');
  V.restore('page', 'Tills', marked.id);
  assert.deepEqual(S.getArtifact('page', 'Tills').spec.builtInApp, builtInApp);
  assert.equal(builtState({ hasCode: true, spec: { builtInApp: { file: 'src/pages/Gone.jsx' } } }, APP), 'gone');

  make('component', 'Tills');
  const view = 'src/tills/TillsView.jsx#TillsView';
  assert.match((await built({ builtAt: { Tills: view } })).text, /component and a scene|scene and a component/);
  assert.deepEqual((await built({ builtAt: { 'scene Tills': view } })).json().showsTheAppAgain, ['Tills']);
  assert.ok(S.getArtifact('page', 'Tills').spec.link);
  assert.match((await built({ builtAt: { Tills: view } })).text, /already shown as the scene Tills/);
  assert.deepEqual(fs.readdirSync(dir('page', 'Tills')).filter((f) => /\.(tsx|css)$/.test(f)).sort(), ['Deep.tsx', 'Sample.tsx', 'Tills.demo.tsx', 'Tills.tsx', 'sample.css']);
  fs.rmSync(dir('component', 'Tills'), { recursive: true });

  V.sync('page', 'Tills');
  const linkedVersion = V.list('page', 'Tills').versions.find((v) => v.source.type === 'linked');
  renameArtifact('page', 'Tills', 'Counters');
  V.restore('page', 'Counters', marked.id);
  V.restore('page', 'Counters', linkedVersion.id);
  assert.match(fs.readFileSync(path.join(dir('page', 'Counters'), 'Counters.tsx'), 'utf8'), /TillsView as Counters.*@app\/src\/tills\/TillsView/);

  make('page', 'Draft');
  S.saveSpec('page', 'Draft', { ...S.getArtifact('page', 'Draft').spec, status: 'draft' });
  assert.match((await built({ builtAt: { Draft: 'src/pages/Tills.jsx' } })).text, /not approved yet/);
  for (const rel of ['src/tills', 'src/pages/Tills.jsx']) fs.rmSync(path.join(APP, rel), { recursive: true });
  clearScanCache();
  assert.match((await say('flipbook_start_round', { kind: 'scene', name: 'Counters', brief: 'x', count: 1 })).text, /the app no longer has/);
  for (const name of ['Counters', 'Draft']) fs.rmSync(dir('page', name), { recursive: true });
});

test('a round on a linked component starts from the app\'s code, however the agent asks', async () => {
  put('src/seed/Knob.jsx', 'export const Knob = () => <button className="knob">Turn</button>;\n');
  put('src/seed/use.jsx', "import { Knob } from './Knob';\nexport const Knobs = () => <Knob />;\n");
  clearScanCache();
  await addToLibrary({ ids: ['Knob'] });
  for (const args of [{}, { fromCurrent: true }, { fromCurrent: true, replaces: 'src/seed/Knob.jsx#Knob' }]) {
    const made = await callTool('flipbook_start_round', { kind: 'component', name: 'Knob', brief: 'Louder.', count: 1, ...args });
    assert.ok(!made.isError, made.content[0].text);
    const { runId, folders } = JSON.parse(made.content[0].text);
    assert.match(fs.readFileSync(path.join(folders.a, 'Knob.tsx'), 'utf8'), /<button className/);
    await callTool('flipbook_dismiss', { runId });
  }
  fs.rmSync(path.join(APP, 'src/seed'), { recursive: true });
  fs.rmSync(S.artifactDir('component', 'Knob'), { recursive: true });
  clearScanCache();
});

test('small parts kept in the folder of the pages are components, the pages are not', () => {
  put('src/views/Desk.jsx', "import { DeskBar } from './DeskBar';\nimport { DeskRow } from './DeskRow';\nexport const Desk = () => <div><DeskBar /><DeskRow /></div>;\n");
  put('src/views/DeskBar.jsx', "import { DeskRow } from './DeskRow';\nimport { DeskDot } from './DeskDot';\nexport const DeskBar = () => <nav><DeskRow /><DeskDot /></nav>;\n");
  put('src/views/DeskRow.jsx', 'export const DeskRow = () => <p>row</p>;\n');
  put('src/views/DeskDot.jsx', 'export const DeskDot = () => <i />;\n');
  clearScanCache();
  const kind = (name) => libraryNow().entries.find((e) => e.component.name === name)?.kind;
  assert.equal(kind('Desk'), 'page');
  for (const name of ['DeskBar', 'DeskRow', 'DeskDot']) assert.equal(kind(name), 'component', name);
  fs.rmSync(path.join(APP, 'src/views'), { recursive: true });
  clearScanCache();
});

test('tokens are not called unused while the app\'s own components are shown', () => {
  const file = path.join(S.getRoot(), 'tokens.json');
  const was = S.readText(file);
  S.writeText(file, JSON.stringify({ color: { $type: 'color', lonely: { $value: '#123456' } } }));
  const all = S.listArtifacts();
  const plain = all.map((a) => ({ ...a, spec: { ...a.spec, link: undefined } }));
  assert.ok(all.some((a) => a.spec.link));
  assert.equal(health(all).unusedTokens, undefined);
  assert.ok(health(plain).unusedTokens.count >= 1);
  if (was === null) fs.rmSync(file);
  else S.writeText(file, was);
});

test('components are grouped by what they are, or by the folder that says it', () => {
  const at = (name, file) => groupOf({ name, file });
  assert.equal(at('SubmitButton', 'src/components/ui/SubmitButton.tsx'), 'Actions');
  assert.equal(at('RefundButton', 'src/features/orders/RefundButton.tsx'), 'Orders');
  assert.equal(at('ConfirmDialog', 'src/components/ConfirmDialog.tsx'), 'Overlays');
  assert.equal(at('Thing', 'src/components/Thing.tsx'), 'Other');
});

test('approving a design that took several rounds asks the agent to suggest what was learned as a rule', async () => {
  put('.flipbook/tokens.json', JSON.stringify({ color: { $type: 'color', ink: { $value: '#111111' } } }));
  const approveOne = async () => {
    const made = JSON.parse((await callTool('flipbook_start_round', { kind: 'component', name: 'Lamp', brief: 'A lamp.', count: 1 })).content[0].text);
    fs.writeFileSync(path.join(made.folders.a, 'Lamp.tsx'), "import './Lamp.css';\nexport type Props = { on?: boolean };\nexport const Lamp = ({ on }: Props) => <p className=\"ds-lamp\">{on ? 'On' : 'Off'}</p>;\n");
    fs.writeFileSync(path.join(made.folders.a, 'Lamp.css'), '.ds-lamp { color: var(--color-ink); }\n');
    fs.writeFileSync(path.join(made.folders.a, 'Lamp.demo.tsx'), "import { Lamp, type Props } from './Lamp';\nexport default function Demo(props: Partial<Props>) { return <Lamp {...props} />; }\n");
    fs.writeFileSync(path.join(made.folders.a, 'spec.json'), JSON.stringify({ description: 'A lamp.', props: [], states: [{ id: 'default', label: 'Default' }], examples: [], transitions: [] }));
    const wrote = await callTool('flipbook_write_variant', { runId: made.runId, variant: 'a', notes: 'Plain.' });
    assert.ok(!wrote.isError, wrote.content[0].text);
    return JSON.parse((await callTool('flipbook_approve', { runId: made.runId, variant: 'a' })).content[0].text);
  };
  assert.equal((await approveOne()).rules, undefined);
  assert.match((await approveOne()).rules, /only when they say yes/);
});
