import { put, resetRoot } from './setup.js';
import { test, describe, before } from 'node:test';
import assert from 'node:assert/strict';

const S = await import('../server/store.js');
const G = await import('../server/rounds/generate.js');
const R = await import('../server/rounds/recommend.js');
const { iconsReady } = await import('../server/checks/lint.js');
const { answer } = await import('../server/mcp/server.js');
import { putSample } from './fixtures/folder.js';

const round = (over = {}) => ({ id: 'r1', kind: 'component', name: 'Ticket', engine: 'agent', variants: [{ id: 'a', status: 'ready' }, { id: 'b', status: 'ready' }], ...over });

describe('the why of a recommendation', () => {
  test('strips markdown only around the why, never inside it', () => {
    assert.equal(R.capWhy('#1 pick for dense lists.'), '#1 pick for dense lists.');
    assert.equal(R.capWhy('**Keeps `gap_size` and the 2*2 grid.**'), 'Keeps `gap_size` and the 2*2 grid.');
    assert.equal(R.capWhy('> _Calmest._'), 'Calmest.');
    assert.equal(R.capWhy('## Clearest'), 'Clearest');
  });
  test('caps a long why at a word', () => {
    const why = R.capWhy('word '.repeat(60));
    assert.ok(why.length <= R.WHY_LIMIT + 1);
    assert.match(why, /word\.$/);
  });
});

describe('when a round wants a recommendation', () => {
  test('a settled design round with two ready variants and none yet', () => {
    assert.equal(R.wantsRecommend(round()), true);
    assert.equal(R.wantsRecommend(round({ variants: [{ id: 'a', status: 'ready' }, { id: 'b', status: 'error' }, { id: 'c', status: 'ready' }] })), true);
  });
  test('not while a variant is being written', () => {
    assert.equal(R.wantsRecommend(round({ variants: [{ id: 'a', status: 'ready' }, { id: 'b', status: 'generating' }] })), false);
  });
  test('not with fewer than two ready, nor once one is given', () => {
    assert.equal(R.wantsRecommend(round({ variants: [{ id: 'a', status: 'ready' }, { id: 'b', status: 'error' }] })), false);
    assert.equal(R.wantsRecommend(round({ recommend: { variant: 'a', why: 'x', at: 1 } })), false);
  });
  test('never for tokens rounds, imports or decided rounds', () => {
    for (const over of [{ kind: 'tokens' }, { import: { from: 'x' } }, { approved: { variant: 'a' } }]) {
      assert.equal(R.wantsRecommend(round(over)), false, JSON.stringify(over));
    }
  });
});

describe('cleaning a recommendation an agent gives', () => {
  test('an object, for a ready variant', () => {
    assert.deepEqual(R.cleanRecommend(round(), { variant: 'B', why: '  The  clearest. ' }, 5), { recommend: { variant: 'b', why: 'The clearest.', at: 5 } });
    assert.match(R.cleanRecommend(round(), 'A: Fits best.', 5).error, /^recommend is an object: \{ "variant": "b", "why": "one short sentence" \}\./);
  });
  test('refuses an unknown variant, one that is not ready, no why, one variant and a tokens round', () => {
    assert.match(R.cleanRecommend(round(), { variant: 'c', why: 'x' }).error, /one of the round's variants: a, b/);
    assert.match(R.cleanRecommend(round({ variants: [{ id: 'a', status: 'ready' }, { id: 'b', status: 'error' }] }), { variant: 'b', why: 'x' }).error, /is error/);
    assert.match(R.cleanRecommend(round(), { variant: 'a', why: ' ' }).error, /says why/);
    assert.match(R.cleanRecommend(round({ variants: [{ id: 'a', status: 'ready' }] }), { variant: 'a', why: 'x' }).error, /two or more/);
    assert.match(R.cleanRecommend(round({ kind: 'tokens' }), { variant: 'a', why: 'x' }).error, /not a tokens round/);
  });
});

let nextId = 1;
async function call(name, args) {
  const out = await answer({ jsonrpc: '2.0', id: nextId++, method: 'tools/call', params: { name, arguments: args } });
  return out.result;
}
const jsonOf = (result) => JSON.parse(result.content[0].text);
const NOTE = 'Plain: a test card.';
const write = (runId, variant, index, extra = {}) => {
  putSample(runId, variant, 'Ticket', index);
  return call('flipbook_write_variant', { runId, variant, notes: NOTE, ...extra });
};

describe('an agent recommends over MCP', () => {
  let runId = '';
  before(async () => {
    resetRoot();
    S.init();
    await iconsReady;
    const out = jsonOf(await call('flipbook_start_round', { kind: 'component', name: 'Ticket', brief: 'A ticket card.', count: 2, haveManual: true }));
    runId = out.runId;
  });

  test('a recommendation for a variant still to be written is refused, and the write still lands', async () => {
    const out = jsonOf(await write(runId, 'a', 0, { recommend: { variant: 'b', why: 'Clearer.' } }));
    assert.equal(out.status, 'ready');
    assert.match(out.recommendError, /Variant B is generating/);
    assert.equal(S.getRun(runId).recommend, undefined);
  });

  test('a recommend on a variant whose folder is still empty saves nothing and sets no recommendation', async () => {
    const result = await call('flipbook_write_variant', { runId, variant: 'b', recommend: { variant: 'b', why: 'Clearer.' } });
    assert.equal(result.isError, true);
    assert.match(result.content[0].text, /is empty/);
    assert.equal(S.getRun(runId).variants.find((v) => v.id === 'b').status, 'generating');
    assert.equal(S.getRun(runId).recommend, undefined);
  });

  test('the write that finishes the round asks for one when it is missing', async () => {
    const out = jsonOf(await write(runId, 'b', 1));
    assert.match(out.recommendNext, /say which one you would pick/);
    assert.match(jsonOf(await call('flipbook_checks', { runId, waitSeconds: 5 })).recommendNext, /recommend/);
  });

  test('a call again with recommend sets the recommendation, keeps the notes, and the round reports it', async () => {
    const out = jsonOf(await call('flipbook_write_variant', { runId, variant: 'a', recommend: { variant: 'a', why: 'It reads first in a long list.' } }));
    assert.equal(S.getRun(runId).variants.find((v) => v.id === 'a').notes, NOTE);
    assert.deepEqual(out.recommend, { variant: 'a', why: 'It reads first in a long list.' });
    const run = S.getRun(runId);
    assert.equal(run.recommend.variant, 'a');
    assert.equal(typeof run.recommend.at, 'number');
    assert.deepEqual(jsonOf(await call('flipbook_read', { runId })).round.recommend, { variant: 'a', why: 'It reads first in a long list.' });
    assert.deepEqual(jsonOf(await call('flipbook_checks', { runId, waitSeconds: 5 })).recommend, { variant: 'a', why: 'It reads first in a long list.' });
    assert.ok(jsonOf(await call('flipbook_overview', {})).recentRounds.find((r) => r.id === runId).recommend);
  });
});

describe('dismissing a variant', () => {
  const ROUND = '20261214000003-rec';
  const seed = (recommend) => {
    resetRoot();
    S.init();
    S.createArtifact('component', 'Panel', 'A panel.');
    put(`runs/${ROUND}/run.json`, { id: ROUND, kind: 'component', name: 'Panel', engine: 'agent', brief: 'x', picks: [], createdAt: '2026-12-14T00:00:03Z', recommend, variants: ['a', 'b', 'c'].map((id) => ({ id, status: 'ready' })) });
    for (const id of ['a', 'b', 'c']) put(`runs/${ROUND}/${id}/Panel.tsx`, 'export function Panel() { return null; }');
  };
  test('clears the recommendation only when it was the recommended one', () => {
    seed({ variant: 'b', why: 'x', at: 1 });
    G.dismissVariant(ROUND, 'a', { removeDraft: () => {} });
    assert.equal(S.getRun(ROUND).recommend.variant, 'b');
    G.dismissVariant(ROUND, 'b', { removeDraft: () => {} });
    assert.equal(S.getRun(ROUND).recommend, undefined);
  });
});

test('a recommend given as a plain letter is told the shape it takes', () => {
  const run = { kind: 'component', variants: [{ id: 'a', status: 'ready' }, { id: 'b', status: 'ready' }] };
  assert.match(R.cleanRecommend(run, 'b').error, /^recommend is an object: \{ "variant": "b", "why": "one short sentence" \}\.$/);
});

describe('a round of several questions', () => {
  const decisions = [{ n: 1, name: 'Header', fidelity: 'design', options: ['1a', '1b'] }, { n: 2, name: 'Footer', fidelity: 'design', options: ['2a', '2b'] }];
  const asked = (over = {}) => round({ decisions, variants: ['1a', '1b', '2a', '2b'].map((id) => ({ id, status: 'ready' })), ...over });

  test('takes a list, at most one per question, and refuses the whole list when one is wrong', () => {
    assert.deepEqual(R.cleanRecommends(asked(), [{ variant: '2B', why: 'Calm.' }, { variant: '1a', why: 'Clear.' }], 5).recommends, { 1: { variant: '1a', why: 'Clear.', at: 5 }, 2: { variant: '2b', why: 'Calm.', at: 5 } });
    assert.match(R.cleanRecommends(asked(), [{ variant: '1a', why: 'x' }, { variant: '1b', why: 'y' }]).error, /1A and 1B both answer decision 1/);
    assert.match(R.cleanRecommends(asked(), [{ variant: '1a', why: 'x' }, { variant: '3a', why: 'y' }]).error, /one of the round's variants/);
    assert.match(R.cleanRecommends(asked(), '1a').error, /is a list/);
    assert.match(R.cleanRecommends(asked(), []).error, /is empty/);
    assert.match(R.cleanRecommend(round(), [{ variant: 'a', why: 'x' }]).error, /is an object/);
  });

  test('wants one for each question with two ready options, and one stored the old way counts for its question', () => {
    assert.match(R.recommendAsk(asked()), /decisions 1, 2\./);
    assert.match(R.recommendAsk(asked({ recommend: { variant: '1b', why: 'x', at: 1 } })), /decision 2\./);
    assert.equal(R.wantsRecommend(asked({ recommends: { 1: { variant: '1a', why: 'x', at: 1 }, 2: { variant: '2a', why: 'x', at: 1 } } })), false);
    assert.equal(R.wantsRecommend(asked({ recommends: { 1: { variant: '1a', why: 'x', at: 1 } }, variants: [{ id: '1a', status: 'ready' }, { id: '1b', status: 'ready' }, { id: '2a', status: 'ready' }, { id: '2b', status: 'error' }] })), false);
  });

  test('over MCP a partial list is kept, a later one updates by question, and a dismissed option takes its own away until it is back', async () => {
    resetRoot();
    S.init();
    const { runId } = jsonOf(await call('flipbook_start_round', { kind: 'component', name: 'Ticket', brief: 'A ticket card.', haveManual: true, decisions: decisions.map(({ name }) => ({ name, options: 2 })) }));
    for (const [i, id] of ['1a', '1b', '2a'].entries()) assert.equal(jsonOf(await write(runId, id, i)).recommendNext, undefined);
    const partial = jsonOf(await write(runId, '2b', 3, { recommend: [{ variant: '1a', why: 'Clear.' }] }));
    assert.deepEqual(partial.recommends, { 1: { variant: '1a', why: 'Clear.' } });
    assert.match(partial.recommendNext, /in decision 2\./);
    const whole = jsonOf(await call('flipbook_write_variant', { runId, variant: '2b', recommend: { variant: '2b', why: 'Calm.' } }));
    assert.deepEqual(whole.recommends, { 1: { variant: '1a', why: 'Clear.' }, 2: { variant: '2b', why: 'Calm.' } });
    assert.equal(whole.recommendNext, undefined);
    assert.deepEqual(jsonOf(await call('flipbook_read', { runId })).round.recommends, whole.recommends);
    assert.deepEqual(jsonOf(await call('flipbook_checks', { runId, waitSeconds: 5 })).recommends, whole.recommends);
    G.dismissVariant(runId, '1a');
    assert.deepEqual(Object.keys(S.getRun(runId).recommends), ['2']);
    G.setRecommend(runId, [{ variant: '2a', why: 'Bolder.' }]);
    G.restoreDismissed(runId, '1a');
    assert.deepEqual(Object.values(S.getRun(runId).recommends).map((r) => r.variant), ['1a', '2a']);
  });
});
