import { ROOT, put, resetRoot } from './setup.js';
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as S from '../server/store.js';
import * as H from '../server/history/history.js';
import * as V from '../server/versions.js';
import * as St from '../server/storage.js';
import * as G from '../server/rounds/generate.js';
import * as T from '../server/rounds/tokenRound.js';
import { renameArtifact } from '../server/artifacts.js';
import { overview } from '../server/mcp/overview.js';
import { callTool } from '../server/mcp/tools.js';
import { createCompiler } from '../server/compile/compiler.js';

const exists = (rel) => fs.existsSync(path.join(ROOT, rel));
const stored = (id) => JSON.parse(fs.readFileSync(path.join(ROOT, 'runs', id, 'run.json'), 'utf8'));
const live = (id) => S.getRun(id).variants.map((v) => v.id);
const refusal = (text) => (e) => [400, 404, 409].includes(e.status) && text.test(e.message);

function tree(rel) {
  const out = {};
  const walk = (dir) => {
    for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
      const next = `${dir}/${e.name}`;
      if (e.isDirectory()) {
        out[next] = 'folder';
        walk(next);
      } else out[next] = e.name === 'run.json' ? JSON.parse(fs.readFileSync(path.join(ROOT, next), 'utf8')) : fs.readFileSync(path.join(ROOT, next)).toString('base64');
    }
  };
  if (exists(rel)) walk(rel);
  return out;
}

function round(id, statuses = { a: 'ready', b: 'ready', c: 'ready' }, extra = {}) {
  const run = { id, kind: 'component', name: 'Chip', brief: 'b', engine: 'agent', picks: [], createdAt: `2026-01-01T00:00:0${id.slice(-1)}Z`, planned: Object.keys(statuses).length, ...extra };
  if (run.kind === 'component' && !S.itemHomes(run.name).length) S.createArtifact('component', run.name);
  run.plan = Object.keys(statuses).map((x) => ({ id: x, name: `Name ${x}`, idea: '', axes: [] }));
  run.variants = Object.entries(statuses).map(([x, status]) => ({ id: x, status, notes: `Look ${x}`, ...(status === 'generating' ? { startedAt: 1 } : { finishedAt: 2 }) }));
  for (const v of run.variants) {
    fs.mkdirSync(path.join(ROOT, 'runs', id, v.id), { recursive: true });
    if (v.status !== 'ready') continue;
    put(`runs/${id}/${v.id}/${run.name}.tsx`, `import './${run.name}.css';\nexport const ${run.name} = () => <b className="ds-chip">${v.id}</b>;\n`);
    put(`runs/${id}/${v.id}/${run.name}.css`, '.ds-chip { color: var(--color-bg); }\n');
    put(`runs/${id}/${v.id}/spec.json`, { description: `Look ${v.id}`, states: [{ id: 'default' }], transitions: [] });
    v.codeHash = S.codeHash(S.readCode(S.variantDir(id, v.id)));
  }
  S.saveStoredRun(run);
  return run;
}

const DECISIONS = [{ n: 1, name: 'Header', fidelity: 'design', options: ['1a', '1b'] }, { n: 2, name: 'Footer', fidelity: 'design', options: ['2a', '2b'] }];
const FOUR = { '1a': 'ready', '1b': 'ready', '2a': 'ready', '2b': 'ready' };

const approve = (id, x) => H.track(`Approved ${x}`, () => S.approveVariant(id, x), [id]);
const dismiss = (id, x) => H.track('Dismissed', () => (x ? G.dismissVariant(id, x) : G.dismissRun(id)), G.optionRunIds(id));
const restore = (id, x) => H.track('Brought back', () => G.restoreDismissed(id, x), G.optionRunIds(id));
const remove = (id, x) => H.track('Deleted', () => G.deleteForGood(id, x), G.optionRunIds(id), { runDirs: [id] });
const use = (id, x, knobs) => H.track('Used', () => G.useOption(id, x, knobs), [id]);
const steps = async (n) => {
  for (let i = 0; i < n; i += 1) await H.track(`Step ${i}`, () => S.saveProduct(`Text ${i}`));
};
const cleanItem = (id) => St.cleanupPlan().items.find((i) => i.id === id);

beforeEach(() => {
  resetRoot();
  for (const f of ['versions', 'decisions.jsonl']) fs.rmSync(path.join(ROOT, f), { recursive: true, force: true });
  S.forget();
  V.forgetSyncs();
});

describe('a dismissed variant is put aside', () => {
  test('no reader of rounds shows it, and the file keeps everything about it', () => {
    round('r1', FOUR, { decisions: DECISIONS, chosen: { 1: '1b', 2: '2a' }, recommend: { variant: '1b', why: 'w', at: 1 } });
    G.dismissVariant('r1', '1b');
    const run = S.getRun('r1');
    assert.deepEqual(live('r1'), ['1a', '2a', '2b']);
    assert.deepEqual(run.decisions[0].options, ['1a']);
    assert.deepEqual(run.chosen, { 2: '2a' });
    assert.equal(run.recommend, undefined);
    assert.deepEqual(run.plan.map((p) => p.id), ['1a', '2a', '2b']);
    assert.equal(run.planned, 4);
    assert.doesNotMatch(JSON.stringify(S.runsSince('').runs), /"1b"|Name 1b|Look 1b/);
    assert.doesNotMatch(JSON.stringify(overview().recentRounds), /"1b"|Name 1b|Look 1b/i);
    const file = stored('r1');
    assert.deepEqual(file.decisions[0].options, ['1a', '1b']);
    assert.equal(file.recommend.variant, '1b');
    assert.equal(file.plan.length, 4);
    assert.ok(file.variants[1].dismissed > 0);
  });

  test('a later save of the shown round keeps it, and bringing it back gives it back whole', () => {
    round('r1', FOUR, { decisions: DECISIONS, recommend: { variant: '1b', why: 'w', at: 1 } });
    const before = stored('r1');
    G.dismissVariant('r1', '1b');
    S.saveRun({ ...S.getRun('r1'), note: 'later' });
    S.chooseOption('r1', 1, '1a');
    G.restoreDismissed('r1', '1b');
    assert.deepEqual(stored('r1'), { ...before, note: 'later', chosen: { 1: '1a' } });
    assert.throws(() => G.restoreDismissed('r1', '1b'), refusal(/not dismissed/));
  });

  test('one still being written becomes stopped, and the agent is told when it writes it late', async () => {
    round('r1', { a: 'ready', b: 'generating' });
    G.dismissVariant('r1', 'b');
    assert.equal(stored('r1').variants[1].status, 'stopped');
    assert.equal(S.isGenerating(), false);
    const late = await callTool('flipbook_write_variant', { runId: 'r1', variant: 'b' });
    assert.equal(late.isError, true);
    assert.match(late.content[0].text, /Variant B was dismissed, so nothing was saved/);
    G.dismissRun('r1');
    const gone = await callTool('flipbook_write_variant', { runId: 'r1', variant: 'a' });
    assert.match(gone.content[0].text, /round was dismissed, so nothing was saved/);
  });

  test('one that was never finished can be dismissed too, and takes the round only when it is all there is', () => {
    round('r1', { a: 'ready', b: 'stopped' });
    assert.equal(G.dismissVariant('r1', 'b').round, false);
    assert.deepEqual(live('r1'), ['a']);
    G.restoreDismissed('r1', 'b');
    assert.deepEqual(live('r1'), ['a', 'b']);
    round('r2', { a: 'stopped' }, { kind: 'component', name: 'Badge' });
    assert.equal(G.dismissVariant('r2', 'a').round, true);
  });

  test('the last one shown takes the round, and the round brings it back', () => {
    round('r1', { a: 'ready', b: 'ready' });
    G.dismissVariant('r1', 'a');
    assert.equal(G.dismissVariant('r1', 'b').round, true);
    assert.throws(() => G.restoreDismissed('r1', 'a'), refusal(/whole round is dismissed/));
    G.restoreDismissed('r1');
    assert.deepEqual(live('r1'), ['b']);
    G.restoreDismissed('r1', 'a');
    assert.deepEqual(live('r1'), ['a', 'b']);
  });

  test('one dismissed before the round was decided cannot go back to waiting, nor be approved from an old tab', () => {
    round('r1');
    G.dismissVariant('r1', 'a');
    assert.throws(() => S.approveVariant('r1', 'a'), refusal(/was dismissed/));
    S.approveVariant('r1', 'b');
    assert.throws(() => G.restoreDismissed('r1', 'a'), refusal(/round is decided/));
  });

  test('its preview still reads and compiles', async () => {
    round('r1');
    G.dismissVariant('r1', 'a');
    G.dismissRun('r1');
    assert.match(S.readCode(S.variantDir('r1', 'a'))['Chip.tsx'], /<b/);
    const compiler = createCompiler({ root: ROOT, base: '/ws' });
    const [out] = await compiler.compileNow([path.join(S.variantDir('r1', 'a'), 'Chip.tsx')]);
    compiler.close?.();
    assert.deepEqual(out.problems || [], []);
  });
});

describe('a dismissed round', () => {
  test('is not there for any reader, but renames still reach it', () => {
    round('r1');
    round('r2', { a: 'ready' });
    const first = S.runsSince('');
    G.dismissRun('r1');
    assert.throws(() => S.getRun('r1'), refusal(/Run not found/));
    assert.deepEqual(S.listAllRuns().map((r) => r.id), ['r2']);
    assert.deepEqual(S.listRuns('component', 'Chip').map((r) => r.id), ['r2']);
    assert.deepEqual(S.runsSince(first.version).ids, ['r2']);
    renameArtifact('component', 'Chip', 'Pill');
    assert.equal(stored('r1').name, 'Pill');
    assert.ok(exists('runs/r1/a/Pill.tsx'));
    G.restoreDismissed('r1');
    assert.deepEqual(live('r1'), ['a', 'b', 'c']);
    assert.equal(S.getRun('r1').name, 'Pill');
    S.approveVariant('r1', 'a');
  });

  test('restoring one whose empty draft went with it makes the draft again, also from an older round of it', () => {
    round('r1', { a: 'ready' }, { created: true });
    S.saveSpec('component', 'Chip', { ...S.getArtifact('component', 'Chip').spec, description: 'A small label.' });
    round('r2', { a: 'ready' });
    G.dismissRun('r2');
    assert.equal(G.dismissRun('r1').removed, 'Chip');
    assert.equal(exists('components/Chip'), false);
    assert.equal(G.restoreDismissed('r2').created, 'Chip');
    assert.equal(S.getArtifact('component', 'Chip').spec.description, 'A small label.');
    assert.equal(G.restoreDismissed('r1').created, null);
    assert.equal('draft' in stored('r1'), false);
  });

  test('is refused when its name now belongs to something else, or its item is gone', () => {
    round('r1', { a: 'ready' }, { created: true });
    G.dismissRun('r1');
    S.createArtifact('component', 'Chip');
    assert.throws(() => G.restoreDismissed('r1'), refusal(/made again since/));
    fs.rmSync(path.join(ROOT, 'components', 'Chip'), { recursive: true });
    S.forget();
    S.createArtifact('page', 'Chip');
    assert.throws(() => G.restoreDismissed('r1'), refusal(/belongs to the scene Chip/));
    fs.rmSync(path.join(ROOT, 'pages', 'Chip'), { recursive: true });
    S.forget();
    round('r2', { a: 'ready' }, { name: 'Tag' });
    G.dismissRun('r2');
    fs.rmSync(path.join(ROOT, 'components', 'Tag'), { recursive: true });
    S.forget();
    assert.throws(() => G.restoreDismissed('r2'), refusal(/no longer in the workspace/));
  });

  test('a refine is refused from a dismissed option, and from one that was not picked', async () => {
    round('r1');
    G.dismissVariant('r1', 'a');
    const pick = (variant) => callTool('flipbook_start_round', { kind: 'component', name: 'Chip', brief: 'again', picks: [{ runId: 'r1', variant }] });
    assert.match((await pick('a')).content[0].text, /was dismissed, so it cannot be refined/);
    G.dismissRun('r1');
    assert.match((await pick('b')).content[0].text, /was dismissed, so it cannot be refined/);
  });
});

describe('deleting for good', () => {
  test('takes a dismissed or unpicked option, never a shown one or the approved one', () => {
    round('r1');
    assert.throws(() => G.deleteForGood('r1', 'a'), refusal(/Dismiss it first/));
    G.dismissVariant('r1', 'a');
    G.deleteForGood('r1', 'a');
    assert.equal(exists('runs/r1/a'), false);
    assert.deepEqual(stored('r1').variants.map((v) => v.id), ['b', 'c']);
    S.approveVariant('r1', 'b');
    assert.throws(() => G.deleteForGood('r1', 'b'), refusal(/is the approved one/));
    G.deleteForGood('r1', 'c');
    assert.equal(exists('runs/r1/c'), false);
    assert.equal(S.getRun('r1').planned, 1);
    G.deleteForGood('r1');
    assert.equal(exists('runs/r1'), false);
  });

  test('is refused while a later round was made from it, dismissed or not', () => {
    round('r1');
    S.approveVariant('r1', 'b');
    round('r2', { a: 'ready' }, { picks: [{ runId: 'r1', variant: 'a', note: '' }] });
    assert.throws(() => G.deleteForGood('r1', 'a'), refusal(/^Round 2 was made from variant A\. Delete round 2 first, or keep A\.$/));
    G.dismissRun('r2');
    assert.throws(() => G.deleteForGood('r1'), refusal(/^A dismissed round of Chip was made from variant A\. Delete that round first/));
    G.deleteForGood('r2');
    G.deleteForGood('r1', 'a');
    assert.equal(exists('runs/r1/a'), false);
  });

  test('a removed draft is handed to another dismissed round of it', () => {
    round('r1', { a: 'ready' }, { created: true });
    round('r2', { a: 'ready' });
    G.dismissRun('r2');
    G.dismissRun('r1');
    G.deleteForGood('r1');
    assert.equal(G.restoreDismissed('r2').created, 'Chip');
  });
});

describe('Undo puts each of them back exactly', () => {
  const same = async (act, id = 'r1') => {
    const before = [tree(`runs/${id}`), tree('components')];
    await act();
    const after = [tree(`runs/${id}`), tree('components')];
    assert.notDeepEqual(after, before);
    H.undo();
    assert.deepEqual([tree(`runs/${id}`), tree('components')], before);
    H.redo();
    assert.deepEqual([Object.keys(tree(`runs/${id}`)), tree('components')], [Object.keys(after[0]), after[1]]);
    H.undo();
    assert.deepEqual([tree(`runs/${id}`), tree('components')], before);
  };

  test('dismissing and bringing back a variant', async () => {
    round('r1', FOUR, { decisions: DECISIONS, chosen: { 1: '1b' }, recommend: { variant: '1b', why: 'w', at: 1 } });
    await same(() => dismiss('r1', '1b'));
    G.dismissVariant('r1', '1b');
    await same(() => restore('r1', '1b'));
  });

  test('dismissing and bringing back a round, with the draft it made', async () => {
    round('r1', { a: 'ready' }, { created: true });
    await same(() => dismiss('r1'));
    G.dismissRun('r1');
    await same(() => restore('r1'));
  });

  test('deleting a variant or a round, with files of any kind and empty folders', async () => {
    round('r1', { a: 'ready', b: 'ready', c: 'stopped' }, { recommend: { variant: 'a', why: 'w', at: 1 } });
    put('runs/r1/a/showcase.txt', 'component Chip default: x');
    fs.writeFileSync(path.join(ROOT, 'runs/r1/a/photo.png'), Buffer.from([0x89, 0x50, 0, 255, 254, 10]));
    G.dismissVariant('r1', 'a');
    await same(() => remove('r1', 'a'));
    await same(() => remove('r1'));
  });

  test('a change to the rest of the round does not stop Undo of a delete', async () => {
    round('r1');
    G.dismissVariant('r1', 'a');
    await remove('r1', 'a');
    const run = S.getRun('r1');
    run.variants[0].checked = 5;
    S.saveRun(run);
    H.undo();
    assert.deepEqual(stored('r1').variants.map((v) => [v.id, v.checked ?? 0]), [['a', 0], ['b', 5], ['c', 0]]);
    assert.ok(exists('runs/r1/a/Chip.tsx'));
  });

  test('a dismiss that fails halfway leaves the round as it was', async () => {
    round('r1', { a: 'ready' }, { created: true });
    put('components/Chip/photo.png', 'x');
    const before = tree('runs/r1');
    await assert.rejects(dismiss('r1'), /Undo could not bring back/);
    S.forget();
    assert.deepEqual(tree('runs/r1'), before);
  });

  test('an approval made meanwhile is not taken back by undoing a dismissal in the same item', async () => {
    round('r1');
    round('r2');
    await dismiss('r1', 'a');
    S.approveVariant('r2', 'b');
    H.undo();
    assert.equal(S.getRun('r2').approved, 'b');
    assert.deepEqual(live('r1'), ['a', 'b', 'c']);
  });
});

describe('using an option of a decided round instead', () => {
  test('it becomes the approved one with a new version, the former pick stays unpicked, and Undo restores that pick', async () => {
    round('r1');
    G.dismissVariant('r1', 'c');
    await approve('r1', 'b');
    V.sync('component', 'Chip');
    const before = [tree('runs/r1'), tree('components')];
    await use('r1', 'c');
    assert.equal(S.getRun('r1').approved, 'c');
    assert.deepEqual(live('r1'), ['c']);
    assert.equal('dismissed' in stored('r1').variants[2], false);
    assert.deepEqual(S.pastOptions().rounds[0].variants.map((v) => [v.id, v.left]), [['a', 'unpicked'], ['b', 'unpicked']]);
    assert.match(S.readCode(S.artifactDir('component', 'Chip'))['Chip.tsx'], />c</);
    const { versions } = V.list('component', 'Chip');
    assert.equal(versions.length, 2);
    assert.deepEqual([versions[0].source.type, versions[0].source.variant], ['approved', 'c']);
    H.undo();
    assert.deepEqual([tree('runs/r1'), tree('components')], before);
  });

  test('its old checks are never reported as current', () => {
    round('r1');
    const run = S.getStoredRun('r1');
    Object.assign(run.variants[0], { checked: 5, checkedTokens: S.checkBasis() });
    S.saveStoredRun(run);
    S.approveVariant('r1', 'b');
    G.useOption('r1', 'a');
    assert.equal(S.checksState('component', 'Chip').current, false);
    assert.deepEqual(S.checksDue().map((d) => d.name), ['Chip']);
  });

  test('is refused for an open round, a dismissed one, the approved option, an unfinished one, a changed folder and tokens', () => {
    round('r1', { a: 'ready', b: 'ready', c: 'generating' });
    assert.throws(() => G.useOption('r1', 'a'), refusal(/still waiting for a decision/));
    S.approveVariant('r1', 'b');
    assert.throws(() => G.useOption('r1', 'b'), refusal(/already the approved one/));
    assert.throws(() => G.useOption('r1', 'c'), refusal(/never finished/));
    put('runs/r1/a/Chip.css', '.ds-chip { color: red; }\n');
    S.forget();
    assert.throws(() => G.useOption('r1', 'a'), refusal(/changed in its folder/));
    G.dismissRun('r1');
    assert.throws(() => G.useOption('r1', 'a'), refusal(/Bring it back first/));
    const tokens = G.startRun({ kind: 'tokens', brief: 'x', count: 2 });
    S.saveStoredRun({ ...S.getStoredRun(tokens.id), approved: 'a' });
    assert.throws(() => G.useOption(tokens.id, 'b'), refusal(/tokens round/));
  });

  test('is refused for a layout option and for a round of several questions', () => {
    round('r1', { '1a': 'ready', '1b': 'ready' }, { decisions: [{ ...DECISIONS[0], fidelity: 'layout' }], approved: '1a' });
    assert.throws(() => G.useOption('r1', '1b'), refusal(/is a layout/));
    round('r2', FOUR, { decisions: DECISIONS });
    G.dismissVariant('r2', '2a');
    G.dismissVariant('r2', '2b');
    S.approveVariant('r2', '1a');
    assert.throws(() => G.useOption('r2', '2a'), refusal(/asks several decisions/));
    G.useOption('r2', '1b');
    assert.equal(S.getRun('r2').approved, '1b');
  });
});

describe('the list of everything put aside', () => {
  test('has dismissed rounds and options with why each one left, slimmed, and nothing still shown', () => {
    round('r1');
    round('r2');
    round('r3');
    const run = S.getStoredRun('r1');
    run.variants[0].thinking = 'long';
    S.saveStoredRun(run);
    G.dismissVariant('r1', 'a');
    S.approveVariant('r1', 'b');
    G.dismissRun('r2');
    const { rounds } = S.pastOptions();
    assert.deepEqual(rounds.map((r) => [r.id, r.variants.map((v) => `${v.id} ${v.left}`)]), [['r2', ['a dismissed', 'b dismissed', 'c dismissed']], ['r1', ['a dismissed', 'c unpicked']]]);
    assert.ok(rounds[0].dismissed > 0);
    assert.equal(rounds[1].approved, 'b');
    assert.deepEqual(rounds[1].plan.map((p) => p.id), ['a', 'c']);
    assert.doesNotMatch(JSON.stringify(rounds), /thinking/);
  });
});

describe('a tokens round', () => {
  test('its variants and the round can be dismissed, brought back and deleted', async () => {
    const run = G.startRun({ kind: 'tokens', brief: 'Warmer', count: 3 });
    T.writeTokenVariant(run.id, 'a', { tokens: { set: { 'color.bg': { $value: '#fffaf0' } } } });
    await dismiss(run.id, 'a');
    assert.deepEqual(S.runsSince('').runs[0].variants.map((v) => v.id), ['b', 'c']);
    assert.ok(S.pastOptions().rounds[0].variants[0].changes.length);
    assert.throws(() => T.writeTokenVariant(run.id, 'a', { tokens: {} }), refusal(/was dismissed, so nothing was saved/));
    await restore(run.id, 'a');
    assert.deepEqual(live(run.id), ['a', 'b', 'c']);
    await T.approveTokenVariant(run.id, 'a');
    await remove(run.id, 'b');
    assert.deepEqual(live(run.id), ['a', 'c']);
    H.undo();
    assert.deepEqual(live(run.id), ['a', 'b', 'c']);
    await dismiss(run.id);
    await restore(run.id);
    assert.equal(S.getRun(run.id).approved, 'a');
    await remove(run.id);
    assert.equal(exists(`runs/${run.id}`), false);
  });
});

describe('Clean up', () => {
  test('keeps a dismissal recorded as files, and the round a rename step can still put back', async () => {
    round('r1');
    await H.track('Dismissed', () => G.dismissVariant('r1', 'a'), [], { runDirs: ['r1'] });
    assert.equal(cleanItem('dismissed').count, 0);
    H.undo();
    assert.deepEqual(live('r1'), ['a', 'b', 'c']);
    S.approveVariant('r1', 'b');
    await H.track('Renamed', () => renameArtifact('component', 'Chip', 'Pill'), [], { runDirs: ['r1'] });
    assert.equal(cleanItem('unpicked').count, 0);
    await St.cleanup();
    H.undo();
    assert.ok(exists('runs/r1/a/Chip.tsx'));
  });

  test('counts and removes options not picked, dismissed options and dismissed rounds apart', async () => {
    round('r1');
    round('r2', { a: 'ready' });
    G.dismissVariant('r1', 'a');
    S.approveVariant('r1', 'b');
    G.dismissRun('r2');
    assert.deepEqual(['unpicked', 'dismissed', 'dismissedRounds'].map((id) => cleanItem(id).label), ['1 option you did not pick', '1 dismissed option', '1 dismissed round']);
    assert.ok(['unpicked', 'dismissed', 'dismissedRounds'].every((id) => cleanItem(id).bytes > 0));
    await St.cleanup();
    assert.deepEqual(stored('r1').variants.map((v) => v.id), ['b']);
    assert.equal(exists('runs/r1/a') || exists('runs/r1/c') || exists('runs/r2'), false);
  });

  test('keeps what Undo needs and what a kept round was made from, and takes a chain of dismissed rounds together', async () => {
    round('r1');
    round('r2', { a: 'ready' }, { picks: [{ runId: 'r1', variant: 'a', note: '' }] });
    await dismiss('r2');
    await dismiss('r1');
    assert.equal(cleanItem('dismissedRounds').count, 0);
    await steps(39);
    assert.equal(cleanItem('dismissedRounds').count, 1, 'the later step still brings r1 back');
    await steps(1);
    assert.equal(cleanItem('dismissedRounds').count, 2);
    G.restoreDismissed('r2');
    assert.equal(cleanItem('dismissedRounds').count, 0, 'r2 was made from r1');
    G.dismissRun('r2');
    await St.cleanup();
    assert.equal(exists('runs/r1') || exists('runs/r2'), false);
  });
});

describe('what the agent did in between is never undone or erased', () => {
  const outside = refusal(/ changed (?:after it|since), so nothing was changed/);

  test('Undo of a restore, and of a dismissal, is refused once the round was decided', async () => {
    round('r1');
    G.dismissVariant('r1', 'a');
    await restore('r1', 'a');
    S.approveVariant('r1', 'a');
    assert.throws(() => H.undo(), outside);
    assert.deepEqual([S.getRun('r1').approved, live('r1')], ['a', ['a']]);
    round('r2', { a: 'ready', b: 'ready' }, { name: 'Tag' });
    await dismiss('r2', 'a');
    S.approveVariant('r2', 'b');
    assert.throws(() => H.undo(), outside);
    assert.deepEqual(live('r2'), ['b']);
  });

  test('Clean up never lists the approved one', () => {
    round('r1');
    S.approveVariant('r1', 'a');
    const run = stored('r1');
    run.variants[0].dropped = true;
    S.saveStoredRun(run);
    assert.equal(cleanItem('unpicked').count, 2);
  });

  test('Undo still reaches a rename after a dismissal that moved keys', async () => {
    round('r1', FOUR, { decisions: DECISIONS, chosen: { 1: '1b' }, recommend: { variant: '1b', why: 'w', at: 1 } });
    await H.track('Renamed', () => renameArtifact('component', 'Chip', 'Pill'), [], { runDirs: ['r1'] });
    await dismiss('r1', '1b');
    H.undo();
    H.undo();
    assert.equal(stored('r1').name, 'Chip');
  });

  test('Undo of a delete is refused after a rename', async () => {
    round('r1');
    round('r2');
    G.dismissVariant('r1', 'a');
    await remove('r1', 'a');
    renameArtifact('component', 'Chip', 'Pill');
    assert.throws(() => H.undo(), outside);
    await remove('r2');
    renameArtifact('component', 'Pill', 'Tag');
    assert.throws(() => H.undo(), outside);
    assert.equal(exists('runs/r2'), false);
  });

  test('Redo of a delete keeps a new file and a round made from it', async () => {
    round('r1');
    await remove('r1');
    H.undo();
    put('runs/r1/b/Extra.tsx', 'export const x = 1;');
    assert.throws(() => H.redo(), outside);
    fs.rmSync(path.join(ROOT, 'runs/r1/b/Extra.tsx'));
    round('r2', { a: 'ready' }, { picks: [{ runId: 'r1', variant: 'a', note: '' }] });
    assert.throws(() => H.redo(), refusal(/made from variant A/));
    assert.ok(exists('runs/r1/a/Chip.tsx'));
  });

  test('a round deleted while it was written comes back stopped, and Redo still works', async () => {
    round('r1', { a: 'ready', b: 'generating' });
    await remove('r1');
    H.undo();
    assert.equal(stored('r1').variants[1].status, 'stopped');
    H.redo();
    assert.equal(exists('runs/r1'), false);
  });

  test('a later round of an item made again can still be brought back', () => {
    round('r1', { a: 'ready' }, { created: true });
    G.dismissRun('r1');
    round('r3', { a: 'ready' }, { createdAt: new Date(Date.now() + 1000).toISOString() });
    G.dismissRun('r3');
    G.restoreDismissed('r3');
    assert.deepEqual(live('r3'), ['a']);
    assert.throws(() => G.restoreDismissed('r1'), refusal(/made again since/));
  });

  test('renaming a component reaches the approved option too, so it can be used again', () => {
    S.createArtifact('component', 'Icon');
    round('r1');
    put('runs/r1/b/Chip.tsx', "import { Icon } from '@ds/Icon/Icon';\nexport const Chip = () => <Icon />;\n");
    const run = stored('r1');
    run.variants[1].codeHash = S.codeHash(S.readCode(S.variantDir('r1', 'b')));
    S.saveStoredRun(run);
    S.approveVariant('r1', 'b');
    renameArtifact('component', 'Icon', 'Glyph');
    G.useOption('r1', 'a');
    G.useOption('r1', 'b');
    assert.match(S.readCode(S.artifactDir('component', 'Chip'))['Chip.tsx'], /@ds\/Glyph\/Glyph/);
  });

  test("an edited example survives in a round from before examples were marked", () => {
    round('r1');
    put('runs/r1/b/spec.json', { description: 'b', states: [{ id: 'default' }], transitions: [], examples: [{ id: 'long', label: 'Agent', props: {} }] });
    S.approveVariant('r1', 'a');
    S.savePersonSpec('component', 'Chip', { examples: [{ id: 'long', label: 'Mine', props: {} }] });
    assert.deepEqual(G.useOption('r1', 'b').carried, ['long']);
    assert.equal(S.getArtifact('component', 'Chip').spec.examples[0].label, 'Mine');
  });

  test('a choice of a hidden option is not shown, and comes back with it', async () => {
    round('r1', FOUR, { decisions: DECISIONS });
    G.dismissVariant('r1', '1b');
    await restore('r1', '1b');
    S.chooseOption('r1', 1, '1b');
    H.undo();
    assert.equal(S.getRun('r1').chosen, undefined);
    S.saveRun({ ...S.getRun('r1'), note: 'later' });
    H.redo();
    assert.deepEqual(S.getRun('r1').chosen, { 1: '1b' });
  });
});
