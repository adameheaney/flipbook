import { ROOT, TMP, TOKENS, put, read } from './setup.js';
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as S from '../server/store.js';
import * as H from '../server/history/history.js';
import * as V from '../server/versions.js';
import { changeLines } from '../src/versions.ts';
import { knobWords } from '../server/rounds/knobs.js';
import { freshVersions, SPEC, round, blobs, numbers, live, inApp } from './fixtures/versions.js';

beforeEach(freshVersions);

describe('names, words and what a version can do', () => {
  test('two approvals of the same letter read differently: the variant\'s title, else what was asked', () => {
    S.createArtifact('component', 'Pill', '');
    round('r1', 'Pill', ['.a{color:red}']);
    round('r2', 'Pill', ['.a{color:blue}']);
    const r2 = S.getRun('r2');
    S.saveRun({ ...r2, picks: [{ runId: 'r1', variant: 'a', note: 'Fade the edge when the options do not fit' }], variants: [{ ...r2.variants[0], notes: 'no title here' }] });
    const r1 = S.getRun('r1');
    S.saveRun({ ...r1, variants: [{ ...r1.variants[0], notes: 'Bigger dot, brighter rings: the approved badge with a larger dot.\nCheck: the dot.' }] });
    S.approveVariant('r1', 'a');
    V.syncAll();
    assert.equal(live('component', 'Pill').label, 'Bigger dot, brighter rings (variant A)');
    S.saveRun({ ...S.getRun('r1'), variants: [{ ...r1.variants[0], notes: 'Look a: a note' }] });
    S.approveVariant('r2', 'a');
    const { versions } = V.list('component', 'Pill');
    assert.deepEqual(versions.map((v) => v.label), ['Variant A: Fade the edge when the options do not fit', 'Bigger dot, brighter rings (variant A)']);
    assert.equal(versions[0].request, 'Fade the edge when the options do not fit');
    round('r3', 'Pill', ['.a{color:green}']);
    round('r4', 'Pill', ['.a{color:pink}']);
    S.approveVariant('r3', 'a');
    V.syncAll();
    S.approveVariant('r4', 'a');
    assert.deepEqual(V.list('component', 'Pill').versions.slice(0, 2).map((v) => v.label), ['Look a (variant A): Brief of r4', 'Look a (variant A): Brief of r3']);
    put('runs/t9/run.json', { id: 't9', kind: 'tokens', name: 'Tokens', brief: 'Make the dots bigger', picks: [], createdAt: new Date().toISOString(), variants: [{ id: 'a', status: 'ready' }] });
    assert.equal(V.requestOf({ brief: 'A brief of the round made from it', parent: 't9', picks: [] }), 'Make the dots bigger');
  });

  test('a tuned knob is said in words, never as CSS; labels written before that are read in words too', () => {
    S.createArtifact('component', 'Pill', '');
    round('r1', 'Pill', ['.a{--knob-corner: var(--radius-md); --knob-speed: 300ms}']);
    const knobs = [
      { id: 'corner', label: 'Corners', type: 'select', default: 'var(--radius-md)', options: [{ label: 'Medium', value: 'var(--radius-md)' }, { label: 'Pill', value: 'var(--radius-full)' }] },
      { id: 'speed', label: 'Speed', type: 'range', min: 100, max: 900, unit: 'ms', default: 300 },
    ];
    put('runs/r1/a/spec.json', { ...SPEC, name: 'Pill', kind: 'component', knobs });
    S.forget();
    S.approveVariant('r1', 'a', { corner: 'var(--radius-full)', speed: 500 });
    const v = live('component', 'Pill');
    assert.equal(v.label, 'Look a (variant A), tuned Corners: Pill, Speed: 500ms');
    assert.match(read('components/Pill/Pill.css'), /--knob-corner: var\(--radius-full\)/);
    assert.equal(knobWords({ options: [] }, 'var(--radius-full)'), 'radius full');
    const file = path.join(ROOT, 'versions/components/Pill/index.json');
    const index = JSON.parse(fs.readFileSync(file, 'utf8'));
    index.versions[0].label = 'Approved variant A, tuned Corners: var(--radius-full)';
    index.versions[0].changes = ['Tuned Corners: var(--radius-full)'];
    fs.writeFileSync(file, JSON.stringify(index));
    S.forget();
    const old = live('component', 'Pill');
    assert.equal(old.label, 'Look a (variant A), tuned Corners: Pill');
    assert.deepEqual(old.changes, ['Tuned Corners: Pill']);
    const spec = S.getArtifact('component', 'Pill').spec;
    inApp(() => S.saveSpec('component', 'Pill', { ...spec, knobs: spec.knobs.map((k) => (k.id === 'corner' ? { ...k, default: 'var(--radius-md)' } : k)) }));
    assert.equal(live('component', 'Pill').changes[0], 'Tuned Corners: Medium');
  });

  test('only the look of a version can be restored, keeping the examples of today, when the props are the same', async () => {
    S.createArtifact('component', 'Pill', '');
    round('r1', 'Pill', ['.a{color:red}', '.a{color:blue}']);
    S.approveVariant('r1', 'a');
    V.syncAll();
    S.approveVariant('r1', 'b');
    V.syncAll();
    assert.equal(V.list('component', 'Pill').versions[1].lookOnly, false, 'nothing differs but the look: a plain restore does the same');
    const spec = S.getArtifact('component', 'Pill').spec;
    inApp(() => S.saveSpec('component', 'Pill', { ...spec, examples: [...spec.examples, { id: 'long', label: 'Long label', props: {} }] }));
    const list = V.list('component', 'Pill').versions;
    assert.deepEqual(list.map((v) => [v.n, v.lookOnly]), [[3, false], [2, false], [1, true]]);
    const done = await H.track('Restored the look', () => V.restore('component', 'Pill', 'v1', { part: 'look' }));
    assert.deepEqual([done.n, done.from, done.part], [4, 1, 'look']);
    assert.equal(read('components/Pill/Pill.css'), '.a{color:red}');
    const now = S.getArtifact('component', 'Pill').spec;
    assert.deepEqual(now.examples.map((e) => e.id), ['plain', 'long'], 'the example added since is kept');
    assert.deepEqual(now.approvedFrom, { run: 'r1', variant: 'a' });
    const v = live('component', 'Pill');
    assert.deepEqual([v.label, v.source.type, v.source.part, v.changes], ['Restored the look of version 1', 'restore', 'look', ['Styles changed']]);
    H.undo();
    assert.equal(live('component', 'Pill').n, 3);
    inApp(() => S.saveSpec('component', 'Pill', { ...S.getArtifact('component', 'Pill').spec, props: [{ name: 'tone', type: 'string' }] }));
    assert.equal(V.list('component', 'Pill').versions.find((x) => x.n === 1).lookOnly, false);
    assert.throws(() => V.restore('component', 'Pill', 'v1', { part: 'look' }), /other props/);
  });

  test('a version knows the tokens version it was made under, and those tokens can be had as CSS', () => {
    V.sync('tokens', 'tokens');
    S.createArtifact('component', 'Pill', '');
    round('r1', 'Pill', ['.a{color:red}', '.a{color:blue}']);
    S.approveVariant('r1', 'a');
    V.syncAll();
    const raw = structuredClone(TOKENS);
    raw.color.bg.$value = '#101010';
    inApp(() => {
      S.saveTokens(raw);
      S.logDecision({ action: 'tokens-changed', note: '' });
    });
    S.approveVariant('r1', 'b');
    const { versions } = V.list('component', 'Pill');
    assert.deepEqual(versions.map((v) => [v.n, v.tokensAt]), [[2, { id: 'v2', n: 2, live: true }], [1, { id: 'v1', n: 1, live: false }]]);
    assert.match(V.tokensCssAt('v1'), /--color-bg: #ffffff;/);
    assert.match(V.tokensCssAt('v2'), /--color-bg: #101010;/);
    assert.throws(() => V.tokensCssAt('v9'), /does not exist/);
  });
});

test('a connected folder keeps its versions inside its own .flipbook folder', () => {
  const repo = path.join(TMP, 'repo');
  fs.mkdirSync(repo, { recursive: true });
  S.setWorkspace(repo);
  try {
    S.prepareRoot(S.getRoot(), { connected: true });
    S.forget();
    S.createArtifact('component', 'Pill', '');
    const dir = path.join(repo, '.flipbook', 'runs', 'r1', 'a');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'Pill.tsx'), 'export const Pill = 1;\n');
    fs.writeFileSync(path.join(dir, 'spec.json'), JSON.stringify({ ...SPEC, name: 'Pill', kind: 'component' }));
    fs.writeFileSync(path.join(repo, '.flipbook', 'runs', 'r1', 'run.json'), JSON.stringify({ id: 'r1', kind: 'component', name: 'Pill', brief: '', picks: [], createdAt: new Date().toISOString(), variants: [{ id: 'a', status: 'ready' }] }));
    S.approveVariant('r1', 'a');
    V.syncAll();
    assert.deepEqual(numbers('component', 'Pill'), [1]);
    assert.ok(fs.existsSync(path.join(repo, '.flipbook', 'versions', 'components', 'Pill', 'index.json')));
    assert.ok(fs.existsSync(path.join(repo, '.flipbook', 'versions', 'tokens', 'index.json')));
    assert.ok(!fs.existsSync(path.join(ROOT, 'versions')), 'nothing is written to the sample workspace');
    V.filesAt('versions/.view/components/Pill/v1');
    assert.equal(fs.readFileSync(path.join(repo, '.flipbook', 'versions', '.gitignore'), 'utf8').includes('.view/'), true);
  } finally {
    S.setWorkspace(null);
  }
});

describe('the app side', () => {
  test('a long list of changes is counted, a short one is listed', () => {
    assert.deepEqual(changeLines(['Adds example "Loud" to Pill', 'Styles changed']), ['Adds example "Loud"', 'Styles changed']);
    const many = ['a', 'b', 'c', 'd', 'e'].map((x) => `Adds example "${x}" to Pill`).concat(['Removes example "z" from Pill', 'Changes state "Default" in Pill']);
    assert.deepEqual(changeLines(many), ['Examples: 5 added, 1 removed', 'Changes state "Default"']);
  });
});

describe('around the store', () => {
  test('the designer is given an earlier version as the design to refine', async () => {
    const { buildPrompt } = await import('../server/rounds/context.js');
    S.createArtifact('component', 'Pill', '');
    round('r1', 'Pill', ['.a{color:red}', '.a{color:blue}']);
    S.approveVariant('r1', 'a');
    V.sync('component', 'Pill');
    S.approveVariant('r1', 'b');
    V.sync('component', 'Pill');
    const prompt = buildPrompt({ kind: 'component', name: 'Pill', brief: 'Refine version 1', index: 0, count: 1, picks: [{ runId: V.VERSION_PICK, variant: 'v1', note: 'the red one' }] });
    const text = typeof prompt === 'string' ? prompt : JSON.stringify(prompt);
    assert.match(text, /Version 1, an earlier approved design of Pill/);
    assert.match(text, /the red one/);
    assert.ok(!text.includes('.a{color:red}'), 'the version\'s code is not pasted into the prompt');
    assert.match(text, /are already in each variant's folder/);
  });
});

describe('rename and delete from the canvas menu, and their undo (server/artifacts.js)', () => {
  const setUp = async () => {
    const A = await import('../server/artifacts.js');
    S.createArtifact('component', 'Pill', '');
    round('r1', 'Pill', ['.ds-pill{color:red}', '.ds-pill{color:blue}']);
    S.approveVariant('r1', 'a');
    V.sync('component', 'Pill');
    S.approveVariant('r1', 'b');
    V.sync('component', 'Pill');
    return A;
  };

  test('a rename takes the versions along; undoing it brings them back under the old name', async () => {
    const A = await setUp();
    await H.track('Renamed', () => A.renameArtifact('component', 'Pill', 'Tag'));
    V.syncAll();
    assert.deepEqual(V.list('component', 'Tag').versions.map((v) => [v.n, v.live]), [[2, true], [1, false]]);
    assert.ok(!fs.existsSync(path.join(ROOT, 'versions/components/Pill')));
    assert.match(V.filesAt('versions/.view/components/Tag/v1').files['Tag.css'], /^\.ds-tag\{color:red\}/);
    H.undo();
    V.syncAll();
    assert.deepEqual(V.list('component', 'Pill').versions.map((v) => [v.n, v.live]), [[2, true], [1, false]]);
    assert.ok(!fs.existsSync(path.join(ROOT, 'versions/components/Tag')));
    assert.equal(V.filesAt('versions/.view/components/Pill/v1').files['Pill.css'], '.ds-pill{color:red}');
    H.redo();
    V.syncAll();
    assert.deepEqual(V.list('component', 'Tag').versions.map((v) => [v.n, v.live]), [[2, true], [1, false]]);
  });

  test('a delete sets the versions aside; undoing it brings the component back with its history', async () => {
    const A = await setUp();
    await H.track('Deleted', () => A.deleteArtifact('component', 'Pill'));
    V.syncAll();
    assert.ok(!fs.existsSync(path.join(ROOT, 'versions/components/Pill')));
    assert.ok(blobs().length > 0, 'its files are kept while the delete can be undone');
    H.undo();
    V.syncAll();
    assert.deepEqual(V.list('component', 'Pill').versions.map((v) => [v.n, v.live]), [[2, true], [1, false]]);
    V.restore('component', 'Pill', 'v1');
    assert.equal(read('components/Pill/Pill.css'), '.ds-pill{color:red}');
  });
});

describe('the example that stands for a version in its thumbnail', () => {
  const ex = (id, text) => ({ id, label: id, props: { text } });
  const v1 = { examples: [ex('default', 'Draft'), ex('long', 'A long label')] };
  const v2 = { examples: [ex('default', 'Draft'), ex('long', 'A much longer label')] };
  test('a version shows the example it changed', () => {
    assert.equal(V.telling(v2, v1), 'long');
  });
  test('the version before it shows the same example, so the two pictures can be told apart', () => {
    assert.equal(V.telling(v1, null, v2), 'long');
    assert.equal(V.telling(v1, null), 'default');
  });
  test('its own change wins over the next version\'s, and an example it does not have is not shown', () => {
    const v0 = { examples: [ex('default', 'New')] };
    assert.equal(V.telling(v1, v0, v2), 'default');
    assert.equal(V.telling({ examples: [ex('default', 'Draft')] }, null, v2), 'default');
  });
});

describe('reading a version and its approval from far back', () => {
  test('versionFiles gives the files a version holds', () => {
    S.createArtifact('component', 'Pill', '');
    round('r1', 'Pill', ['.a{color:red}']);
    S.approveVariant('r1', 'a');
    V.sync('component', 'Pill');
    const files = V.versionFiles('component', 'Pill', 'v1');
    assert.equal(files['Pill.css'], '.a{color:red}');
    assert.ok(files['Pill.tsx'] && files['spec.json']);
    V.sync('tokens', 'tokens');
    assert.deepEqual(JSON.parse(V.versionFiles('tokens', 'tokens', 'v1')['tokens.json']), TOKENS);
    assert.throws(() => V.versionFiles('component', 'Pill', 'v9'), (e) => e.status === 404);
  });

  test('the first version of an item approved more than 200 decisions ago still names its approval and tuning', () => {
    S.createArtifact('component', 'Pill', '');
    round('r1', 'Pill', ['.a{--knob-speed: 300ms}']);
    put('runs/r1/a/spec.json', { ...SPEC, name: 'Pill', kind: 'component', knobs: [{ id: 'speed', label: 'Speed', type: 'range', min: 100, max: 900, unit: 'ms', default: 300 }] });
    S.forget();
    S.approveVariant('r1', 'a', { speed: 500 });
    const at = S.findDecisions((d) => d.action === 'approved')[0].at;
    for (let i = 0; i < 250; i++) S.logDecision({ action: 'tuned', kind: 'component', name: `F${i}` });
    fs.rmSync(path.join(ROOT, 'versions'), { recursive: true, force: true });
    S.forget();
    V.forgetSyncs();
    const v = live('component', 'Pill');
    assert.equal(v.label, 'Look a (variant A), tuned Speed: 500ms');
    assert.equal(v.at, at);
  });

  test('restoring tokens replaces a tokens.json that does not parse', () => {
    V.sync('tokens', 'tokens');
    const raw = structuredClone(TOKENS);
    raw.color.bg.$value = '#fafafa';
    S.saveTokens(raw);
    V.sync('tokens', 'tokens');
    put('tokens.json', '{ "color": ');
    S.forget();
    assert.throws(() => S.saveTokens(TOKENS), (e) => e.status === 409);
    V.restore('tokens', 'tokens', 'v1');
    assert.deepEqual(S.getTokens().raw, TOKENS);
  });
});

test('an earlier version keeps the screen it was made for, and restoring its look brings that back', () => {
  S.createArtifact('page', 'TodayPage', '');
  const save = (css, size) => {
    put('pages/TodayPage/TodayPage.tsx', 'export function TodayPage() { return null; }');
    put('pages/TodayPage/TodayPage.demo.tsx', 'export default function Demo() { return null; }');
    put('pages/TodayPage/TodayPage.css', css);
    put('pages/TodayPage/spec.json', { ...SPEC, name: 'TodayPage', kind: 'page', status: 'approved', ...(size ? { size } : {}) });
    S.forget();
    V.syncAll();
  };
  save('.a{color:red}', 'phone');
  save('.a{color:blue}');
  const sizes = () => V.list('page', 'TodayPage').versions.map((v) => v.size);
  assert.deepEqual(sizes(), [undefined, 'phone']);
  V.restore('page', 'TodayPage', V.list('page', 'TodayPage').versions.at(-1).id, { part: 'look' });
  assert.equal(S.readJson(path.join(ROOT, 'pages/TodayPage/spec.json')).size, 'phone');
  assert.equal(sizes()[0], 'phone');
});
