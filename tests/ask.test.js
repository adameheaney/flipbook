import { test, describe, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, TMP, put, read, resetRoot, wait } from './setup.js';
import * as S from '../server/store.js';
import { configFile } from '../server/agents/config.js';
import { askFor, settleLostCombines, stopAllCombines, stopCombine, stopCombineInto } from '../server/agents/combine.js';
import { addComment } from '../server/agents/comment.js';
import { openWorkspace } from '../server/workspace.js';
import { roundLine } from '../src/flipbook/shell/places.ts';

const home = path.join(TMP, 'home-ask');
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
const code = (v) => `import './Card.css';\nexport function Card() {\n  return <p className="card">${v}</p>;\n}\n`;
const makeRound = (more = {}) => {
  put('components/Card/spec.json', { name: 'Card', kind: 'component', status: 'draft' });
  put(`runs/${RUN}/run.json`, { id: RUN, kind: 'component', name: 'Card', brief: 'A card for a shop', createdAt: '2026-01-01', planned: 2, variants: ['a', 'b'].map((id) => ({ id, status: 'ready', finishedAt: 1, warnings: [], notes: id === 'b' ? 'Wide list: Rows fill the page.' : '' })), ...more });
  for (const v of more.variants?.map((x) => x.id) ?? ['a', 'b']) {
    put(`runs/${RUN}/${v}/Card.tsx`, code(v));
    put(`runs/${RUN}/${v}/Card.demo.tsx`, "import { Card } from './Card';\nexport default function Demo() {\n  return <Card />;\n}\n");
    put(`runs/${RUN}/${v}/Card.css`, '.card { color: var(--color-accent); }\n');
    put(`runs/${RUN}/${v}/spec.json`, { name: 'Card', kind: 'component', status: 'draft', description: v });
  }
};
const source = () => S.getRun(RUN);
const ask = (more = {}) => askFor({ runId: RUN, variant: 'a', text: ' Make it calmer ', ...more }, place()).into;
const says = async (at, said, ok = true) => {
  ran[at].options.onText(`${JSON.stringify({ type: 'result', subtype: ok ? 'success' : 'error', is_error: !ok, result: said, session_id: 's-1' })}\n`);
  ran[at].end({ ok, timedOut: false });
  await wait(80);
};
const flag = (args, name) => args[args.indexOf(name) + 1];
const states = (id) => S.getRun(id).variants.map((v) => `${v.id} ${v.status}`);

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

describe('asking for a change', () => {
  test('draws a new round from the option in view, and one run may write only there', async () => {
    const into = ask();
    const [{ args, options }] = ran;
    assert.match(read(`runs/${into}/a/Card.tsx`), />a</);
    assert.deepEqual(flag(args, '--allowedTools').split(',').slice(3), [`Edit(runs/${into}/a/**)`, `Write(runs/${into}/a/**)`]);
    assert.match(options.input, /What they asked for:\nMake it calmer\n/);
    assert.match(options.input, new RegExp(`- B, Wide list: \\S*runs/${RUN}/b`));
    assert.match(options.input, /A card for a shop/);
    assert.equal(source().combine.ask, 'a');
    assert.equal(source().yourNotes.a, 'Make it calmer');
    assert.equal(roundLine(source()), 'Drawing your change');
    assert.throws(() => ask(), /being drawn already/);
    assert.throws(() => addComment({ runId: RUN, variant: 'a', text: 'Bigger', spot: {}, view: {} }, place()), /being drawn/);

    put(`runs/${into}/a/Card.tsx`, code('calm'));
    await says(0, 'Calm card: The border is gone.');
    const made = S.getRun(into);
    assert.deepEqual(states(into), ['a ready']);
    assert.equal(made.variants[0].notes, 'Calm card: The border is gone.');
    assert.equal(made.instruction, 'Make it calmer');
    assert.deepEqual(made.picks.map((p) => [p.runId, p.variant, p.note]), [[RUN, 'a', 'Make it calmer']]);
    assert.equal(source().combine, undefined);
    assert.equal(source().yourNotes, undefined);
    assert.equal(S.isChanging(into), false);
    S.approveVariant(into, 'a');
    assert.match(read('components/Card/Card.tsx'), /calm/);
  });

  test('draws several one after the other, each told what is drawn already', async () => {
    const into = ask({ count: 9 });
    assert.deepEqual(states(into), ['a generating', 'b generating', 'c generating']);
    assert.match(ran[0].options.input, /This is the first/);
    await says(0, 'It is calmer.');
    assert.match(S.getRun(into).variants[0].notes, /^What you asked: It is calmer/);
    assert.deepEqual(source().combine.done, ['a']);
    assert.throws(() => S.approveVariant(into, 'a'), /being changed/);
    assert.match(ran[1].options.input, new RegExp(`clearly different way: \\S*runs/${into}/a\\.`));
    assert.match(flag(ran[1].args, '--allowedTools'), new RegExp(`Edit\\(runs/${into}/b/`));
    assert.throws(() => S.approveVariant(RUN, 'b'), /being changed/);
    await assert.rejects(stopCombineInto(into, 'a'), /being drawn/);
    await says(1, 'You are out of usage.', false);
    assert.equal(source().combine.tried, 2);
    await says(2, 'Third way: Another way.');
    assert.deepEqual(states(into), ['a ready', 'b error', 'c ready']);
    assert.match(S.getRun(into).variants[1].error, /out of usage/);
    assert.equal(source().combine, undefined);
  });

  test('stopping keeps what is drawn, and with nothing drawn leaves no round', async () => {
    const some = ask({ count: 3 });
    await says(0, 'It is calmer.');
    await stopCombine({ runId: RUN });
    assert.deepEqual(states(some), ['a ready']);
    assert.equal(source().combine, undefined);
    const broken = ask({ count: 2 });
    await says(ran.length - 1, 'It is calmer.');
    put(`runs/${broken}/b/Card.tsx`, "import 'not-a-package';\n" + code('b'));
    await says(ran.length - 1, 'It is wider.');
    assert.match(ran.at(-1).options.input, /cannot be drawn/);
    await stopCombine({ runId: RUN });
    assert.deepEqual(states(broken), ['a ready']);
    const none = ask({ count: 2 });
    await stopCombine({ runId: RUN });
    assert.throws(() => S.getStoredRun(none), /not found/);
    assert.equal(source().yourNotes.a, 'Make it calmer');
  });

  test('one that fails says why, keeps the words, and new words clear it', async () => {
    const into = ask();
    await says(0, 'CANNOT: say which header you mean.');
    assert.throws(() => S.getStoredRun(into), /not found/);
    assert.deepEqual(source().combine, { state: 'failed', said: 'say which header you mean.', ask: 'a' });
    assert.equal(source().yourNotes.a, 'Make it calmer');
    S.noteOption(RUN, 'b', 'Nice');
    assert.equal(source().combine.state, 'failed');
    S.noteOption(RUN, 'a', 'Make the top one calmer');
    assert.equal(source().combine, undefined);
  });

  test('one cut off by closing Flipbook keeps what was drawn', async () => {
    const into = ask({ count: 2 });
    await says(0, 'It is calmer.');
    const was = S.getStoredRun(into);
    stopAllCombines();
    await wait(80);
    S.saveStoredRun({ ...was, id: 'r-10' });
    S.saveStoredRun({ ...S.getStoredRun(RUN), combine: { state: 'working', ask: 'a', done: ['a'], into: 'r-10', agent: 'Claude Code', pid: 2 ** 30, at: Date.now() } });
    for (const v of ['a', 'b']) put(`runs/r-10/${v}/Card.tsx`, code(v));
    S.init();
    settleLostCombines();
    assert.deepEqual(states('r-10'), ['a ready']);
    assert.equal(source().combine, undefined);
  });

  test('is refused with no words, no agent, a decided round or a round of questions, and leaves nothing behind', () => {
    assert.throws(() => ask({ text: ' ' }), /Say what to change/);
    assert.throws(() => ask({ variant: 'z' }), /not ready/);
    connect(false);
    assert.throws(() => ask(), /No connected agent/);
    connect(true);
    makeRound({ approved: 'a' });
    assert.throws(() => ask(), /decided/);
    makeRound({ decisions: [{ n: 1, name: 'Header', fidelity: 'design', options: ['1a', '1b'] }, { n: 2, name: 'List', fidelity: 'design', options: ['2a', '2b'] }], variants: ['1a', '1b', '2a', '2b'].map((id) => ({ id, status: 'ready', finishedAt: 1, warnings: [] })) });
    assert.throws(() => ask({ variant: '1a' }), /asks questions/);
    assert.equal(S.listStoredRuns().length, 1);
    assert.equal(ran.length, 0);
  });
});
