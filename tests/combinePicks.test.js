import { test, describe, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, TMP, put, read, resetRoot, wait } from './setup.js';
import * as S from '../server/store.js';
import { configFile } from '../server/agents/config.js';
import { combinePicks, settleLostCombines, stopAllCombines, stopCombine, stopCombineInto } from '../server/agents/combine.js';
import { addComment } from '../server/agents/comment.js';
import { setSelection } from '../server/mcp/agentState.js';
import { dismissRun } from '../server/rounds/generate.js';
import { openWorkspace } from '../server/workspace.js';
import { noAgent, rowOf, whyAlone } from '../src/flipbook/agents/connect.ts';
import { canCombine, combinedInto, whyCopied } from '../src/flipbook/flip/picks.ts';
import { roundLine } from '../src/flipbook/shell/places.ts';

const home = path.join(TMP, 'home-combine');
const RUN = 'r-9';
let ran;

const connect = (on) => {
  const file = configFile('claude-code', { home, env: {} });
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ mcpServers: on ? { flipbook: { type: 'http', url: 'http://127.0.0.1:5199/mcp' } } : {} }));
};
const place = () => ({
  platform: 'linux',
  env: { PATH: '/bin' },
  home,
  origin: 'http://127.0.0.1:5199',
  disk: { isFile: (f) => f === '/bin/claude', folders: () => [] },
  start: (file, args, options) => {
    const run = { args, options };
    run.done = new Promise((resolve) => (run.end = resolve));
    ran.push(run);
    return { done: run.done, stop: () => run.end({ ok: false, timedOut: false }) };
  },
});
const OPTIONS = ['1a', '1b', '2a', '2b'];
const code = (v) => `import './Card.css';\nexport function Card() {\n  return <p className="card">${v}</p>;\n}\n`;
const makeRound = (more = {}) => {
  put('components/Card/spec.json', { name: 'Card', kind: 'component', status: 'draft' });
  put(`runs/${RUN}/run.json`, {
    id: RUN, kind: 'component', name: 'Card', brief: 'A card', createdAt: '2026-01-01', planned: 4,
    decisions: [{ n: 1, name: 'Header', part: 'header', fidelity: 'design', options: ['1a', '1b'] }, { n: 2, name: 'List', question: 'Which list?', fidelity: 'design', options: ['2a', '2b'] }],
    chosen: { 1: '1b', 2: '2a' },
    yourNotes: { '2a': 'Keep the prices' },
    variants: OPTIONS.map((id) => ({ id, status: 'ready', finishedAt: 1, warnings: [] })),
    ...more,
  });
  for (const v of OPTIONS) {
    put(`runs/${RUN}/${v}/Card.tsx`, code(v));
    put(`runs/${RUN}/${v}/Card.demo.tsx`, "import { Card } from './Card';\nexport default function Demo() {\n  return <Card />;\n}\n");
    put(`runs/${RUN}/${v}/Card.css`, '.card { color: var(--color-accent); }\n');
    put(`runs/${RUN}/${v}/spec.json`, { name: 'Card', kind: 'component', status: 'draft', description: v });
  }
};
const source = () => S.getRun(RUN);
const start = () => combinePicks({ runId: RUN }, place()).into;
const says = async (at, said, ok = true) => {
  ran[at].options.onText(`${JSON.stringify({ type: 'result', subtype: ok ? 'success' : 'error', is_error: !ok, result: said, session_id: 's-1' })}\n`);
  ran[at].end({ ok, timedOut: false });
  await wait(80);
};
const flag = (args, name) => args[args.indexOf(name) + 1];

beforeEach(async () => {
  stopAllCombines();
  await wait(40);
  openWorkspace(null);
  resetRoot();
  S.changed(ROOT, null);
  makeRound();
  ran = [];
  connect(true);
});
after(stopAllCombines);

describe('combining picks', () => {
  test('starts a round from the first pick, and one run may write only there', async () => {
    const into = start();
    const [{ args, options }] = ran;
    assert.match(read(`runs/${into}/a/Card.tsx`), /1b/);
    assert.deepEqual(flag(args, '--allowedTools').split(',').slice(3), [`Edit(runs/${into}/a/**)`, `Write(runs/${into}/a/**)`]);
    assert.match(options.input, /1B, for "Header"/);
    assert.match(options.input, /2A, for "List" \(Which list\?\)/);
    assert.match(options.input, new RegExp(`runs/${RUN}/2a`));
    assert.match(options.input, /Keep the prices/);
    assert.equal(source().combine.into, into);
    assert.equal(roundLine(source()), 'Combining your picks');
    assert.equal(combinedInto(S.listAllRuns(), into).id, RUN);
    assert.throws(start, /being combined already/);
    assert.throws(() => S.approveVariant(into, 'a'), /./);

    put(`runs/${into}/a/Card.tsx`, code('both'));
    await says(0, 'It has the header of 1B and the list of 2A.');
    const made = S.getRun(into);
    assert.equal(made.variants[0].status, 'ready');
    assert.match(made.variants[0].notes, /^Your picks together: It has the header/);
    assert.deepEqual(made.picks.map((p) => [p.runId, p.variant]), [[RUN, '1b'], [RUN, '2a']]);
    assert.equal(source().combine, undefined);
    assert.equal(S.isChanging(into), false);
  });

  test('a run that fails, or says it cannot, leaves the picks and no round', async () => {
    for (const [said, ok, why] of [['You are out of usage.', false, /out of usage/], ['CANNOT: the two headers clash.', true, /^the two headers clash/]]) {
      const into = start();
      await says(ran.length - 1, said, ok);
      assert.throws(() => S.getStoredRun(into), /not found/);
      assert.equal(source().combine.state, 'failed');
      assert.match(source().combine.said, why);
      assert.deepEqual(source().chosen, { 1: '1b', 2: '2a' });
    }
    S.chooseOption(RUN, 1, '1a');
    assert.equal(source().combine, undefined);
  });

  test('a design that cannot be saved gets one try to fix itself', async () => {
    const into = start();
    put(`runs/${into}/a/spec.json`, '{ not json');
    await says(0, 'Both parts are in.');
    assert.equal(flag(ran[1].args, '--resume'), 's-1');
    assert.match(ran[1].options.input, /cannot be drawn/);
    put(`runs/${into}/a/spec.json`, { name: 'Card', kind: 'component', status: 'draft' });
    await says(1, 'Fixed the file.');
    assert.match(S.getRun(into).variants[0].notes, /Both parts are in/);

    const again = start();
    put(`runs/${again}/a/spec.json`, '{ not json');
    await says(2, 'Done.');
    await says(3, 'Done.');
    assert.throws(() => S.getStoredRun(again), /not found/);
    assert.match(source().combine.said, /could not be drawn/);
  });

  test('picks that are the same design need no agent', async () => {
    makeRound({ yourNotes: undefined });
    put(`runs/${RUN}/2a/Card.tsx`, code('1b'));
    put(`runs/${RUN}/2a/spec.json`, read(`runs/${RUN}/1b/spec.json`));
    connect(false);
    const into = start();
    await wait(80);
    assert.equal(ran.length, 0);
    assert.equal(S.getRun(into).variants[0].status, 'ready');
    assert.equal(source().combine, undefined);
  });

  test('the picks hold still while it runs, and the new round is approved like any other', async () => {
    const into = start();
    assert.throws(() => S.chooseOption(RUN, 1, '1a'), /being combined/);
    for (const [runId, variant] of [[RUN, '2a'], [into, 'a']]) assert.throws(() => addComment({ runId, variant, text: 'Bigger', spot: {}, view: {} }, place()), /being combined/);
    put(`runs/${into}/a/Card.tsx`, code('both'));
    await says(0, 'Both parts are in.');
    S.approveVariant(into, 'a');
    assert.equal(S.getArtifact('component', 'Card').spec.status, 'approved');
    assert.match(read('components/Card/Card.tsx'), /both/);
  });

  test('stopping during the try to fix it leaves no round', async () => {
    const into = start();
    put(`runs/${into}/a/spec.json`, '{ not json');
    await says(0, 'Both parts are in.');
    assert.equal(ran.length, 2);
    await stopCombine({ runId: RUN });
    assert.throws(() => S.getStoredRun(into), /not found/);
    assert.equal(source().combine, undefined);
  });

  test('says how a pick was tuned, and then never skips the agent', async () => {
    makeRound({ yourNotes: undefined });
    const spec = { name: 'Card', kind: 'component', status: 'draft', knobs: [{ id: 'gap', label: 'Gap', type: 'range', min: 0, max: 20, default: 4, unit: 'px' }] };
    put(`runs/${RUN}/2a/Card.tsx`, code('1b'));
    for (const v of ['1b', '2a']) put(`runs/${RUN}/${v}/spec.json`, spec);
    setSelection({ tuned: [{ runId: RUN, variant: '2a', knobs: { gap: 12 } }] });
    start();
    setSelection({});
    assert.equal(ran.length, 1);
    assert.match(ran[0].options.input, /Gap \(--knob-gap\) to 12/);
    await stopCombine({ runId: RUN });
  });

  test('another Flipbook that is combining them is left alone', () => {
    S.saveStoredRun({ ...S.getStoredRun(RUN), combine: { state: 'working', into: 'r-11', agent: 'Claude Code', pid: process.ppid, at: Date.now() } });
    settleLostCombines();
    assert.equal(source().combine.state, 'working');
    assert.throws(start, /being combined already/);
  });

  test('an agent connected through another copy of Flipbook will do, one that is turned off or another program will not', async () => {
    const entry = (flipbook) => fs.writeFileSync(configFile('claude-code', { home, env: {} }), JSON.stringify({ mcpServers: { flipbook } }));
    const other = { command: '/old/Flipbook', args: ['/old/resources/flipbook-connector.mjs'], env: {} };
    entry(other);
    start();
    assert.equal(ran.length, 1);
    await stopCombine({ runId: RUN });
    entry({ ...other, disabled: true });
    assert.throws(start, /No connected agent/);
    entry({ command: 'npx', args: ['something-else'] });
    assert.throws(start, /No connected agent/);
  });

  test('a missing agent is said, and only then', () => {
    const row = { id: 'claude-code', name: 'Claude Code', installed: true, connected: false, heard: 0 };
    const now = (agent, ...reached) => ({ agents: [{ ...row, ...agent }], status: { client: null, heard: reached.length, connected: false, reached } });
    assert.equal(noAgent(null), false);
    assert.equal(noAgent(now({})), true);
    assert.equal(noAgent(now({}, 'claude-code')), false);
    assert.equal(noAgent(now({}, 'other')), false);
    assert.equal(noAgent(now({ connected: true })), false);
    assert.equal(noAgent(now({ connected: true, comments: true })), false);
    assert.equal(noAgent(now({ comments: true })), true);
    assert.equal(noAgent(now({ comments: true }, 'claude-code')), true);
    assert.equal(noAgent(now({ comments: true }, 'claude-code', 'other')), false);
    assert.match(whyAlone(now({ comments: true })), /^Claude Code is connected to another copy of Flipbook/);
    assert.match(whyAlone(now({})), /^No agent is connected/);
    assert.match(rowOf({ ...row, comments: true }, undefined, false).line, /another copy of Flipbook/);
    assert.equal(whyCopied(source(), true), '');
    assert.equal(whyCopied(source(), false), 'agent');
    makeRound({ chosen: { 1: '1a' } });
    assert.equal(whyCopied(source(), false), '');
    makeRound({ decisions: [{ n: 1, name: 'Header', fidelity: 'layout', options: ['1a', '1b'] }, { n: 2, name: 'List', fidelity: 'design', options: ['2a', '2b'] }] });
    assert.equal(whyCopied(source(), true), 'layout');
  });

  test('stopping it leaves the picks as they were', async () => {
    const into = start();
    await stopCombine({ runId: RUN });
    assert.throws(() => S.getStoredRun(into), /not found/);
    assert.equal(source().combine, undefined);
  });

  test('dismissing the new round stops the run and keeps the round to bring back', async () => {
    const into = start();
    await stopCombineInto(into);
    dismissRun(into);
    assert.ok(S.isDismissed(S.getStoredRun(into)));
    assert.equal(source().combine, undefined);
  });

  test('one left behind by a closed Flipbook is cleared', () => {
    put('runs/r-10/run.json', { id: 'r-10', kind: 'component', name: 'Card', brief: '', createdAt: '2026-01-02', picks: [{ runId: RUN, variant: '1b' }], variants: [{ id: 'a', status: 'generating' }] });
    S.saveStoredRun({ ...S.getStoredRun(RUN), combine: { state: 'working', into: 'r-10', agent: 'Claude Code', pid: 2 ** 30, at: Date.now() } });
    settleLostCombines();
    assert.throws(() => S.getStoredRun('r-10'), /not found/);
    assert.match(source().combine.said, /was cut off/);
  });

  test('is refused without every pick, with a layout, or with no agent, and leaves nothing behind', () => {
    const rounds = () => S.listStoredRuns().length;
    connect(false);
    assert.throws(start, /No connected agent/);
    connect(true);
    makeRound({ chosen: { 1: '1a' } });
    assert.equal(canCombine(source()), false);
    assert.throws(start, /every question/);
    makeRound({ decisions: [{ n: 1, name: 'Header', fidelity: 'layout', options: ['1a', '1b'] }, { n: 2, name: 'List', fidelity: 'design', options: ['2a', '2b'] }] });
    assert.equal(canCombine(source()), false);
    assert.throws(start, /layout/);
    assert.equal(rounds(), 1);
    makeRound();
    assert.equal(canCombine(source()), true);
  });
});
