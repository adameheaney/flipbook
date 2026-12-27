import { ROOT, put, resetRoot } from './setup.js';
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as S from '../server/store.js';
import * as A from '../server/artifacts.js';
import * as K from '../server/kinds.js';
import { shellSection, buildPrompt } from '../server/rounds/context.js';
import { recordChecks } from '../server/rounds/generate.js';
import * as AppKinds from '../src/kinds.ts';
import { shellOf, defaultShellName, drawnSpec, shellsStamp } from '../src/shells.ts';

function shell(name, { code = `export const ${name} = ({ children }) => children;\n`, slots = [{ prop: 'current', options: ['home', 'settings'] }, { prop: 'title' }] } = {}) {
  S.createArtifact('shell', name);
  S.saveSpec('shell', name, { ...S.getArtifact('shell', name).spec, status: 'approved', slots });
  put(`shells/${name}/${name}.tsx`, code);
  put(`shells/${name}/${name}.demo.tsx`, `import { ${name} } from './${name}';\nexport default function Demo({ children, ...p }) { return <${name} {...p}>{children}</${name}>; }\n`);
}

function scene(name, extra = {}) {
  S.createArtifact('page', name);
  S.saveSpec('page', name, { ...S.getArtifact('page', name).spec, status: 'approved', ...extra });
  put(`pages/${name}/${name}.tsx`, `export const ${name} = () => null;\n`);
  S.markReviewed('page', name);
}

describe('the kinds table', () => {
  test('the app and the server agree on every kind', () => {
    assert.deepEqual(Object.keys(AppKinds.KINDS), Object.keys(K.KINDS));
    for (const k of K.ITEM_KINDS) {
      for (const field of ['dir', 'section', 'noun', 'nouns', 'title', 'icon', 'wide']) assert.equal(AppKinds.KINDS[k][field], K.KINDS[k][field], `${k}.${field}`);
    }
  });

  test('a shell is wide, is sent the page rules, and reads from words', () => {
    assert.equal(K.isWide('shell'), true);
    assert.equal(K.isWide('component'), false);
    assert.equal(K.ruleScopeOf('shell'), 'page');
    assert.equal(K.kindFromWord('app shell'), 'shell');
    assert.equal(K.kindFromWord('scene'), 'page');
    assert.equal(K.kindFromWord('component'), 'component');
    assert.equal(K.kindOfDir('shells'), 'shell');
  });
});

describe('app shells in the store', () => {
  beforeEach(resetRoot);

  test('the first shell is the default, and making another the default moves it', () => {
    S.createArtifact('shell', 'MainShell');
    S.createArtifact('shell', 'BareShell');
    assert.equal(S.getArtifact('shell', 'MainShell').spec.default, true);
    assert.equal(S.getArtifact('shell', 'BareShell').spec.default, false);
    assert.equal(S.shellIndex().defaultName, 'MainShell');
    S.setDefaultShell('BareShell');
    assert.equal(S.shellIndex().defaultName, 'BareShell');
    assert.equal(S.getArtifact('shell', 'MainShell').spec.default, false);
    assert.throws(() => S.setDefaultShell('Nope'), (e) => e.status === 404);
  });

  test('a scene is drawn in the default, the shell it names, or none', () => {
    shell('MainShell');
    shell('BareShell');
    const index = S.shellIndex();
    assert.deepEqual(S.shellFor({}, index), { name: 'MainShell', props: {}, chosen: false });
    assert.deepEqual(S.shellFor({ shell: { name: 'BareShell', props: { title: 'Settings' } } }, index), { name: 'BareShell', props: { title: 'Settings' }, chosen: true });
    assert.equal(S.shellFor({ shell: 'none' }, index), null);
    assert.equal(S.shellFor({ shell: { name: 'Gone' } }, index).name, 'MainShell');
  });

  test('the app works the shell out the same way', () => {
    shell('MainShell');
    shell('BareShell');
    const artifacts = S.listArtifacts();
    assert.equal(defaultShellName(artifacts), 'MainShell');
    assert.equal(shellOf({ shell: 'none' }, artifacts), null);
    assert.deepEqual(shellOf({ shell: { name: 'BareShell', props: { title: 'X' } } }, artifacts), { name: 'BareShell', props: { title: 'X' }, chosen: true });
    assert.equal(shellOf({}, artifacts).chosen, false);
  });

  test('the app and the server agree on when an option is drawn with no shell', () => {
    for (const status of ['draft', 'approved']) {
      for (const own of [undefined, 'none', { props: { title: 'X' } }, { name: 'MainShell', props: {} }]) {
        for (const designed of [undefined, 'none', { props: { title: 'Y' } }]) {
          const app = drawnSpec({ status, shell: own }, { shell: designed }).shell === 'none';
          assert.equal(app, S.keptShell(own, designed, status === 'draft') === 'none', JSON.stringify([status, own, designed]));
        }
      }
    }
  });

  test('choosing another shell for a scene, or none, draws its options again', () => {
    shell('MainShell');
    scene('Settings');
    const artifacts = S.listArtifacts();
    const settings = artifacts.find((a) => a.name === 'Settings');
    const stamp = (shellNow) => shellsStamp(artifacts, { ...settings, spec: { ...settings.spec, shell: shellNow } });
    assert.notEqual(stamp(undefined), stamp('none'));
    assert.notEqual(stamp('none'), stamp({ name: 'MainShell' }));
    assert.equal(stamp('none'), stamp('none'));
  });

  test('a mockup of a scene is told its shell only once the shell has a design', () => {
    S.createArtifact('shell', 'MainShell');
    assert.equal(S.previewShell({ kind: 'page' }), null);
    put('shells/MainShell/MainShell.tsx', 'export const MainShell = () => null;\n');
    assert.deepEqual(S.previewShell({ kind: 'page', shell: { name: 'MainShell', props: { title: 'T' } } }), { name: 'MainShell', props: { title: 'T' } });
    assert.equal(S.previewShell({ kind: 'component' }), null);
  });

  test('a scene needs review when its shell changes, or when it moves into one', () => {
    scene('Settings');
    assert.deepEqual(S.getArtifact('page', 'Settings').stale, []);
    shell('MainShell');
    assert.deepEqual(S.getArtifact('page', 'Settings').stale.map((r) => r.text), ['Now drawn in app shell MainShell']);
    S.markReviewed('page', 'Settings');
    assert.deepEqual(S.getArtifact('page', 'Settings').stale, []);
    put('shells/MainShell/MainShell.tsx', 'export const MainShell = ({ children }) => <main>{children}</main>;\n');
    assert.deepEqual(S.getArtifact('page', 'Settings').stale, [{ type: 'shell', id: 'MainShell', text: 'App shell MainShell changed' }]);
    S.markReviewed('page', 'Settings');
    S.saveSpec('page', 'Settings', { ...S.getArtifact('page', 'Settings').spec, shell: 'none' });
    assert.deepEqual(S.getArtifact('page', 'Settings').stale.map((r) => r.text), ['No longer drawn in app shell MainShell']);
  });

  test('a component is never judged against a shell, and a shell is sent the page rules', () => {
    shell('MainShell');
    S.createArtifact('component', 'Tag');
    put('components/Tag/Tag.tsx', 'export const Tag = () => null;\n');
    S.markReviewed('component', 'Tag');
    assert.equal(S.getArtifact('component', 'Tag').spec.builtAgainst.shell, undefined);
    S.markReviewed('shell', 'MainShell');
    assert.ok('page-only' in S.getArtifact('shell', 'MainShell').spec.builtAgainst.standards);
  });

  test('approving a scene keeps the shell it was drawn in; approving a shell keeps it the default', () => {
    shell('MainShell');
    S.createArtifact('page', 'Home');
    assert.equal(S.previewShell({ kind: 'page', name: 'Home', states: [], shell: 'none' }), null);
    S.saveSpec('page', 'Home', { ...S.getArtifact('page', 'Home').spec, shell: { name: 'MainShell', props: { title: 'Home' } } });
    S.saveRun({ id: 'r1', kind: 'page', name: 'Home', createdAt: 'x', picks: [], variants: [{ id: 'a', status: 'ready' }] });
    put('runs/r1/a/Home.tsx', 'export const Home = () => null;\n');
    put('runs/r1/a/spec.json', { description: 'Home', states: [{ id: 'default' }], transitions: [] });
    S.approveVariant('r1', 'a');
    const home = S.getArtifact('page', 'Home').spec;
    assert.deepEqual(home.shell, { name: 'MainShell', props: { title: 'Home' } });
    assert.equal(home.builtAgainst.shell.name, 'MainShell');

    S.saveRun({ id: 'r2', kind: 'shell', name: 'MainShell', createdAt: 'x', picks: [], variants: [{ id: 'a', status: 'ready', contentWidths: { 1280: 1040 } }] });
    put('runs/r2/a/MainShell.tsx', 'export const MainShell = ({ children }) => <div>{children}</div>;\n');
    put('runs/r2/a/spec.json', { description: 'Frame', states: [{ id: 'default' }], transitions: [], slots: [{ prop: 'title' }] });
    S.approveVariant('r2', 'a');
    const main = S.getArtifact('shell', 'MainShell').spec;
    assert.equal(main.default, true);
    assert.deepEqual(main.slots, [{ prop: 'title' }]);
    assert.deepEqual(main.contentWidths, { 1280: 1040 });
  });

  test('measured widths are kept with an approved shell, and only sensible ones', () => {
    shell('MainShell');
    recordChecks({ kind: 'shell', name: 'MainShell', findings: [], contentWidths: { 390: 390, 1280: 1040, 768: 9000, bad: 3 } });
    assert.deepEqual(S.getArtifact('shell', 'MainShell').spec.contentWidths, { 390: 390, 1280: 1040 });
  });
});

describe('deleting and renaming a shell', () => {
  beforeEach(resetRoot);

  test('a shell that scenes are drawn in cannot be deleted; a draft one nobody chose can', () => {
    shell('MainShell');
    scene('Settings');
    assert.throws(() => A.deleteArtifact('shell', 'MainShell'), (e) => e.status === 409 && /Settings is drawn in MainShell/.test(e.message));
    S.saveSpec('page', 'Settings', { ...S.getArtifact('page', 'Settings').spec, shell: 'none' });
    A.deleteArtifact('shell', 'MainShell');
    assert.equal(fs.existsSync(path.join(ROOT, 'shells', 'MainShell')), false);

    S.createArtifact('shell', 'Draft');
    S.saveSpec('page', 'Settings', { ...S.getArtifact('page', 'Settings').spec, shell: undefined });
    A.deleteArtifact('shell', 'Draft');
  });

  test('a rename carries the scenes that name it, and touches nothing else of theirs', () => {
    shell('MainShell');
    scene('Settings', { shell: { name: 'MainShell', props: { title: 'Settings' } } });
    const code = fs.readFileSync(path.join(ROOT, 'pages', 'Settings', 'Settings.tsx'), 'utf8');
    A.renameArtifact('shell', 'MainShell', 'Frame');
    assert.deepEqual(S.getArtifact('page', 'Settings').spec.shell, { name: 'Frame', props: { title: 'Settings' } });
    assert.equal(fs.readFileSync(path.join(ROOT, 'pages', 'Settings', 'Settings.tsx'), 'utf8'), code);
    assert.equal(S.getArtifact('shell', 'Frame').spec.default, true);
  });
});

describe('what the designer is told about shells', () => {
  beforeEach(resetRoot);

  test('a scene is told its shell, its slots and to leave the navigation out', () => {
    assert.equal(shellSection({}), '', 'nothing when the workspace has no shell');
    shell('MainShell');
    S.saveSpec('shell', 'MainShell', { ...S.getArtifact('shell', 'MainShell').spec, contentWidths: { 1440: 1200, 390: 390 } });
    const text = shellSection({});
    assert.match(text, /drawn inside the app shell MainShell, the workspace default/);
    assert.match(text, /Do not draw the app's navigation/);
    assert.match(text, /You choose whether this scene needs the shell\.[^\n]*a focused editor[^\n]*set "shell": "none" in its spec\.json[^\n]*tell the person/);
    assert.match(text, /Leave a slot out when none of its values fits this page/);
    assert.match(text, /- current, one of home, settings/);
    assert.match(text, /1200px at a 1440px screen/);
    assert.match(text, /The shell's code, to read and never to import or copy: shells\/MainShell\/MainShell\.tsx in the workspace\.$/);
    assert.doesNotMatch(text, /--- MainShell\.tsx ---/);
    assert.match(shellSection({ shell: 'none' }), /no app shell/);
    S.createArtifact('page', 'Settings');
    assert.match(buildPrompt({ kind: 'page', name: 'Settings', brief: 'A settings page', index: 0, count: 1 }), /## App shell/);
    assert.doesNotMatch(buildPrompt({ kind: 'component', name: 'Tag', brief: 'A tag', index: 0, count: 1 }), /## App shell/);
    S.createArtifact('shell', 'Frame');
    assert.match(buildPrompt({ kind: 'shell', name: 'Frame', brief: 'Regroup the nav', index: 0, count: 1 }), /## What the shell shows\nWhat Frame shows through its props, such as its navigation items[^]*is a change to Frame\.demo\.tsx/);
    assert.doesNotMatch(buildPrompt({ kind: 'page', name: 'Settings', brief: 'x', index: 0, count: 1 }), /What the shell shows/);
  });

  test('a scene is told it may leave the shell out only while Flipbook would follow that', () => {
    shell('MainShell');
    const may = /You choose whether this scene needs the shell/;
    const ask = /Only the person changes which shell this scene sits in[^\n]*ask them to choose None/;
    const told = () => buildPrompt({ kind: 'page', name: 'Checkout', brief: 'x', index: 0, count: 1 });
    S.createArtifact('page', 'Checkout');
    assert.match(told(), may);
    assert.doesNotMatch(told(), ask);
    S.saveSpec('page', 'Checkout', { ...S.getArtifact('page', 'Checkout').spec, shell: { name: 'MainShell' } });
    assert.match(told(), ask, 'the person chose this shell for a draft');
    S.saveSpec('page', 'Checkout', { ...S.getArtifact('page', 'Checkout').spec, shell: undefined, status: 'approved' });
    assert.match(told(), ask);
    assert.doesNotMatch(told(), may);
  });

  test('a slot written as a bare prop name is read with what the shell says about that prop', () => {
    shell('MainShell', { slots: ['page', null, { type: 'string' }, { prop: 'title', options: 'any' }] });
    S.saveSpec('shell', 'MainShell', { ...S.getArtifact('shell', 'MainShell').spec, props: [{ name: 'page', type: "'shifts' | 'people'", description: 'The current page.' }] });
    const text = shellSection({});
    assert.match(text, /- page \('shifts' \| 'people'\): The current page\.\n- title\n/);
    assert.doesNotMatch(text, /undefined/);
  });

  test('a scene is told its Demo is a clickable prototype; a shell and a component are not', () => {
    assert.match(buildPrompt({ kind: 'page', name: 'Settings', brief: 'x', index: 0, count: 1 }), /## A clickable Demo\nSettings\.demo\.tsx is a clickable prototype[^]*No fetching, routing/);
    assert.doesNotMatch(buildPrompt({ kind: 'shell', name: 'Frame', brief: 'x', index: 0, count: 1 }), /A clickable Demo/);
    assert.doesNotMatch(buildPrompt({ kind: 'component', name: 'Tag', brief: 'x', index: 0, count: 1 }), /A clickable Demo/);
  });
});

describe('the shell a scene is in is the person\'s choice', () => {
  beforeEach(resetRoot);

  test('approval keeps the scene\'s own choice and takes the design\'s props', () => {
    assert.equal(S.keptShell('none', { name: 'Other', props: { title: 'X' } }), 'none');
    assert.deepEqual(S.keptShell({ name: 'Main', props: { title: 'Old' } }, { name: 'Other', props: { title: 'New' } }), { name: 'Main', props: { title: 'New' } });
    assert.deepEqual(S.keptShell(undefined, { props: { title: 'New' } }), { props: { title: 'New' } });
    assert.deepEqual(S.keptShell({ name: 'Main', props: { title: 'Old' } }, undefined), { name: 'Main', props: { title: 'Old' } });
    assert.deepEqual(S.keptShell(undefined, { name: 'Main', props: {} }), undefined);
    assert.equal(S.keptShell(undefined, 'none', true), 'none');
    assert.equal(S.keptShell(undefined, 'none'), undefined, 'the person moved it to the default shell');
    assert.deepEqual(S.keptShell({ name: 'Main', props: { title: 'Old' } }, 'none', true), { name: 'Main', props: { title: 'Old' } });
  });

  test('a round of a sign-in page with no shell is previewed with no shell', () => {
    shell('MainShell');
    S.createArtifact('page', 'SignIn');
    S.saveSpec('page', 'SignIn', { ...S.getArtifact('page', 'SignIn').spec, shell: 'none' });
    assert.equal(S.previewShell({ kind: 'page', name: 'SignIn', states: [] }), null);
    S.createArtifact('page', 'Home');
    assert.equal(S.previewShell({ kind: 'page', name: 'Home', states: [], shell: { name: 'MainShell' } }).name, 'MainShell');
  });

  test('a renamed shell leaves its scenes up to date', () => {
    shell('MainShell');
    scene('Settings');
    scene('Pinned', { shell: { name: 'MainShell', props: {} } });
    assert.deepEqual(S.getArtifact('page', 'Settings').stale, []);
    A.renameArtifact('shell', 'MainShell', 'Frame');
    assert.deepEqual(S.getArtifact('page', 'Settings').stale, []);
    assert.deepEqual(S.getArtifact('page', 'Pinned').stale, []);
    assert.equal(S.getArtifact('page', 'Pinned').spec.shell.name, 'Frame');
  });

  test('which shell is the default is not part of a shell\'s versions', async () => {
    const V = await import('../server/versions.js');
    shell('MainShell');
    shell('BareShell');
    V.sync('shell', 'MainShell');
    const before = V.list('shell', 'MainShell').versions.length;
    S.setDefaultShell('BareShell');
    V.sync('shell', 'MainShell');
    assert.equal(V.list('shell', 'MainShell').versions.length, before);
  });

  test('the sample engine\'s shell passes the page through', async () => {
    const { sampleFiles } = await import('./fixtures/sample.js');
    const out = sampleFiles('AppShell', 0, false, 'shell');
    assert.match(out.files['AppShell.demo.tsx'], /\{children\}/);
    assert.equal(out.spec.slots[0].prop, 'current');
  });
});
