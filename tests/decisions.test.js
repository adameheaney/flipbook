import { resetRoot, put } from './setup.js';
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { Readable } from 'node:stream';
import * as S from '../server/store.js';
import * as H from '../server/history/history.js';
import { apiHandlers } from '../server/api.js';
import { startRun, dismissVariant } from '../server/rounds/generate.js';
import { readPlan, cleanPlan } from '../server/rounds/roundPlan.js';
import { variantFlavors } from '../server/directions/flavors.js';
import { droppedVariants } from '../server/rounds/dropped.js';
import { roundSummary } from '../server/mcp/overview.js';
import { withNote } from '../server/mcp/selection.js';
import { cleanDecisions, decisionOf, isDecisionRound, letterOf, codeOf, approveRefusal, decisionsSummary, choiceProblem, withChoice } from '../server/rounds/decisions.js';

describe('cleanDecisions', () => {
  test('keeps the stored shape with numbered option ids, and fills the defaults', () => {
    const { decisions, error } = cleanDecisions([{ name: '  Header ', part: 'header', question: ' Which header? ', fidelity: 'design', options: 3 }, { name: 'Whole' }]);
    assert.equal(error, undefined);
    assert.deepEqual(decisions, [
      { n: 1, name: 'Header', part: 'header', question: 'Which header?', fidelity: 'design', options: ['1a', '1b', '1c'] },
      { n: 2, name: 'Whole', fidelity: 'design', options: ['2a', '2b'] },
    ]);
  });

  test('refuses what is out of bounds with a plain sentence', () => {
    assert.match(cleanDecisions('x').error, /list of 1 to 6/);
    assert.match(cleanDecisions([]).error, /1 to 6 decisions/);
    assert.match(cleanDecisions(Array.from({ length: 7 }, () => ({ name: 'X' }))).error, /1 to 6 decisions; this gave 7/);
    assert.match(cleanDecisions([{ name: 'x'.repeat(41) }]).error, /keep it to 40/);
    assert.match(cleanDecisions([{ name: 'X', part: '1header' }]).error, /data-part value/);
    assert.match(cleanDecisions([{ name: 'X', part: 'Header' }]).error, /data-part value/);
    assert.match(cleanDecisions([{ name: 'X', question: 'q'.repeat(201) }]).error, /keep it to 200/);
    assert.match(cleanDecisions([{ name: 'X', fidelity: 'wire' }]).error, /"design" or "layout"/);
    assert.match(cleanDecisions([{ name: 'X', options: 1 }]).error, /2 to 4/);
    assert.match(cleanDecisions([{ name: 'X', options: 2.5 }]).error, /2 to 4/);
    assert.match(cleanDecisions([null]).error, /Decision 1 is not an object/);
  });

  test('the helpers read a decision round', () => {
    const run = { id: 'r1', decisions: cleanDecisions([{ name: 'A' }, { name: 'B', fidelity: 'layout', options: 3 }]).decisions, variants: [] };
    assert.equal(isDecisionRound(run), true);
    assert.equal(isDecisionRound({ variants: [] }), false);
    assert.equal(decisionOf(run, '2C').n, 2);
    assert.equal(decisionOf(run, 'a'), null);
    assert.equal(letterOf('2c'), 'c');
    assert.equal(codeOf('2c'), '2C');
    assert.match(approveRefusal(run, '2b'), /^2B is a layout/);
    assert.match(approveRefusal(run, '1a'), /^Round r1 asks several decisions/);
    assert.equal(approveRefusal({ id: 'r2', decisions: cleanDecisions([{ name: 'A' }]).decisions }, '1a'), null);
    assert.equal(approveRefusal({ id: 'r3', variants: [] }, 'a'), null);
  });

  test('choices: the summary, what is refused, and clearing', () => {
    const run = { id: 'r1', decisions: cleanDecisions([{ name: 'A' }, { name: 'B' }]).decisions, variants: [{ id: '1a', status: 'ready' }, { id: '1b', status: 'generating' }, { id: '2a', status: 'ready' }, { id: '2b', status: 'ready' }], chosen: { 2: '2b', 9: 'x' } };
    assert.deepEqual(decisionsSummary(run).chosen, ['2B']);
    assert.deepEqual(decisionsSummary(run).open, [1]);
    assert.equal(choiceProblem(run, 1, '1a'), null);
    assert.equal(choiceProblem(run, 1, '1b').status, 409);
    assert.equal(choiceProblem(run, 1, '2a').status, 400);
    assert.equal(choiceProblem(run, 3, '1a').status, 400);
    assert.equal(choiceProblem({ ...run, approved: '1a' }, 1, '1a').status, 409);
    assert.equal(choiceProblem({ id: 'p', variants: [] }, 1, 'a').status, 400);
    assert.deepEqual(withChoice(run, 1, '1A'), { 1: '1a', 2: '2b' });
    assert.deepEqual(withChoice(run, 2, ''), {});
  });
});

describe('the plan and the flavors of numbered options', () => {
  const ids = ['1a', '1b', '2a', '2b'];

  test('readPlan takes "1A: Name: idea." lines in any order and keeps the round order', () => {
    const plan = readPlan('2A: Links: a row.\n1A: Quiet: thin.\n- **1B**: Bold: tall.\n3A: Not here: no.', ids);
    assert.deepEqual(plan.map((p) => [p.id, p.name]), [['1a', 'Quiet'], ['1b', 'Bold'], ['2a', 'Links']]);
    assert.deepEqual(cleanPlan([{ name: 'One' }, { name: 'Two' }], ids).map((p) => p.id), ['1a', '1b']);
  });

  test('a plain plan reads as before', () => {
    assert.deepEqual(readPlan('A: One: x.\nC: Three: z.\nB: Two: y.').map((p) => p.id), ['a', 'b']);
    assert.deepEqual(cleanPlan('A: One: x.\nB: Two: y.\nC: Three: z.', 2).map((p) => p.id), ['a', 'b']);
  });

  test('flavors go by the option letter within its decision', () => {
    const run = { decisions: cleanDecisions([{ name: 'A' }, { name: 'B' }]).decisions, flavors: [{ id: 'calm', name: 'Calm' }, { id: 'loud', name: 'Loud' }], variants: [] };
    assert.deepEqual(variantFlavors(run, '1a').map((f) => f.id), ['calm']);
    assert.deepEqual(variantFlavors(run, '2a').map((f) => f.id), ['calm']);
    assert.deepEqual(variantFlavors(run, '2b').map((f) => f.id), ['loud']);
  });
});

describe('a decision round in the workspace', () => {
  let flipbook;
  before(() => {
    resetRoot();
    flipbook = apiHandlers();
  });
  after(() => flipbook.close());

  function api(method, url, body) {
    const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]);
    Object.assign(req, { method, url, headers: { host: 'localhost' } });
    return new Promise((resolve) => {
      const res = {
        statusCode: 200,
        setHeader: () => {},
        end: (text) => resolve({ status: res.statusCode, body: text ? JSON.parse(text) : null }),
      };
      flipbook.handle(req, res, () => resolve({ status: 404, body: null }));
    });
  }

  function makeRound(decisions) {
    if (!S.listArtifacts().some((a) => a.name === 'Masthead')) S.createArtifact('component', 'Masthead', 'The top.');
    const run = startRun({ kind: 'component', name: 'Masthead', brief: 'x', decisions });
    for (const v of run.variants) put(path.relative(S.getRoot(), path.join(S.variantDir(run.id, v.id), 'Masthead.tsx')), 'export function Masthead() { return null; }\n');
    return run;
  }

  const ready = (runId, ids) => {
    const run = S.getRun(runId);
    for (const v of run.variants) if (ids.includes(v.id)) v.status = 'ready';
    S.saveRun(run);
  };

  test('startRun makes the options, and refuses decisions on a tokens round', () => {
    const run = makeRound([{ name: 'Header', part: 'header', options: 3 }, { name: 'Footer' }]);
    assert.deepEqual(run.variants.map((v) => v.id), ['1a', '1b', '1c', '2a', '2b']);
    assert.equal(run.planned, 5);
    assert.throws(() => startRun({ kind: 'tokens', brief: 'x', decisions: [{ name: 'A' }] }), /asks no decisions/);
    assert.throws(() => startRun({ kind: 'component', name: 'Masthead', brief: 'x', decisions: [] }), /1 to 6 decisions/);
  });

  test('POST /api/round-choice sets and clears a choice, adds no undo step, and refuses what is not an option', async () => {
    const run = makeRound([{ name: 'Header' }, { name: 'Footer' }]);
    ready(run.id, ['1a', '1b', '2a']);
    const steps = H.history();
    const set = await api('POST', '/api/round-choice', { runId: run.id, decision: 1, variant: '1b' });
    assert.equal(set.status, 200, JSON.stringify(set.body));
    assert.deepEqual(S.getRun(run.id).chosen, { 1: '1b' });
    await api('POST', '/api/round-choice', { runId: run.id, decision: 2, variant: '2a' });
    assert.deepEqual(S.getRun(run.id).chosen, { 1: '1b', 2: '2a' });
    assert.deepEqual(H.history(), steps);
    assert.equal((await api('POST', '/api/round-choice', { runId: run.id, decision: 1, variant: '' })).status, 200);
    assert.deepEqual(S.getRun(run.id).chosen, { 2: '2a' });
    await api('POST', '/api/round-choice', { runId: run.id, decision: 2, variant: '' });
    assert.equal('chosen' in S.getStoredRun(run.id), false);
    const notOption = await api('POST', '/api/round-choice', { runId: run.id, decision: 1, variant: '2a' });
    assert.equal(notOption.status, 400);
    assert.match(notOption.body.error, /2A is not an option of decision 1\. Its options are 1A, 1B\./);
    assert.equal((await api('POST', '/api/round-choice', { runId: run.id, decision: 2, variant: '2b' })).status, 409);
    assert.equal((await api('POST', '/api/round-choice', { runId: run.id, decision: 5, variant: '1a' })).status, 400);
    assert.equal((await api('POST', '/api/round-choice', { runId: 'nothing-here', decision: 1, variant: '1a' })).status, 400);
  });

  test('POST /api/round-note keeps a note on an option, adds no undo step, and reaches the agent', async () => {
    const run = makeRound([{ name: 'Header' }, { name: 'Footer' }]);
    ready(run.id, ['1a', '1b']);
    const steps = H.history();
    const note = (variant, text) => api('POST', '/api/round-note', { runId: run.id, variant, note: text });
    assert.equal((await note('1a', '  Keep the logo \r\n small ')).status, 200);
    assert.deepEqual(S.getRun(run.id).yourNotes, { '1a': 'Keep the logo \n small' });
    assert.deepEqual(H.history(), steps);
    assert.equal(S.noteOn(S.getRun(run.id), '1a'), '', 'an option of a question counts once it is picked');
    await api('POST', '/api/round-choice', { runId: run.id, decision: 1, variant: '1a' });
    assert.equal(S.noteOn(S.getRun(run.id), '1A'), 'Keep the logo \n small');
    assert.equal(roundSummary(S.getRun(run.id)).variants[0].personNote, 'Keep the logo \n small');
    assert.equal(withNote({ runId: run.id, variant: '1a', note: '' }).note, 'Keep the logo \n small');
    assert.equal(withNote({ runId: run.id, variant: '1a', note: 'Mine' }).note, 'Mine');
    assert.equal((await note('2a', 'x')).status, 409);
    assert.equal((await note('9z', 'x')).status, 409);
    assert.equal((await note('1a', 'x'.repeat(2001))).status, 400);
    assert.equal((await note('1a', '')).status, 200);
    assert.equal('yourNotes' in S.getStoredRun(run.id), false);
  });

  test('a plain round and a decided round refuse a choice', async () => {
    S.createArtifact('component', 'Plain', 'Plain.');
    const plain = startRun({ kind: 'component', name: 'Plain', brief: 'x', count: 2 });
    assert.deepEqual(plain.variants.map((v) => v.id), ['a', 'b']);
    assert.equal('decisions' in plain, false);
    const refused = await api('POST', '/api/round-choice', { runId: plain.id, decision: 1, variant: 'a' });
    assert.equal(refused.status, 400);
    assert.match(refused.body.error, /asks no decisions/);
    const run = makeRound([{ name: 'Header' }]);
    ready(run.id, ['1a']);
    S.saveRun({ ...S.getRun(run.id), approved: '1a' });
    assert.equal((await api('POST', '/api/round-choice', { runId: run.id, decision: 1, variant: '1a' })).status, 409);
  });

  test('POST /api/approve refuses an option of a round of several decisions', async () => {
    const run = makeRound([{ name: 'Header' }, { name: 'Footer' }]);
    ready(run.id, ['1a']);
    const out = await api('POST', '/api/approve', { runId: run.id, variant: '1a' });
    assert.equal(out.status, 409);
    assert.match(out.body.error, /asks several decisions/);
  });

  test('dismissing an option takes it out of its decision and of the choices', () => {
    const run = makeRound([{ name: 'Header', options: 3 }, { name: 'Footer' }]);
    ready(run.id, ['1a', '1b', '1c', '2a', '2b']);
    S.chooseOption(run.id, 1, '1b');
    dismissVariant(run.id, '1b');
    const after = S.getRun(run.id);
    assert.deepEqual(after.decisions[0].options, ['1a', '1c']);
    assert.equal('chosen' in after, false);
  });

  test('a dropped numbered option is listed like a lettered one', () => {
    const run = makeRound([{ name: 'Header' }]);
    const stored = S.getStoredRun(run.id);
    stored.variants[1].dropped = true;
    S.saveStoredRun(stored);
    assert.ok(droppedVariants().some((d) => d.runId === run.id && d.variant === '1b'));
  });
});
