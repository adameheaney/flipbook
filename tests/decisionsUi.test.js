import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { canApprove, codeOf, copyRequest, decisionOf, groupTiles, isDecisionRound, orderTiles } from '../src/decisions.ts';

const header = { n: 1, name: 'Page header', part: 'page-header', question: 'How loud should the header be?', fidelity: 'design', options: ['1a', '1b'] };
const filters = { n: 2, name: 'Filters', part: 'filters', fidelity: 'layout', options: ['2a', '2b', '2c'] };
const list = { n: 3, name: 'Item list', fidelity: 'design', options: ['3a', '3b', '3c'] };
const plain = { id: 'r1', variants: [{ id: 'a' }, { id: 'b' }] };

describe('decision rounds in the playground', () => {
  test('a round with no decisions is a plain round', () => {
    assert.equal(isDecisionRound(plain), false);
    assert.equal(isDecisionRound({ decisions: [] }), false);
    assert.equal(isDecisionRound({ decisions: [header] }), true);
  });

  test('decisionOf finds the decision an option belongs to', () => {
    const run = { decisions: [header, filters] };
    assert.equal(decisionOf(run, '2b'), filters);
    assert.equal(decisionOf(run, '1a'), header);
    assert.equal(decisionOf(run, 'a'), null);
    assert.equal(decisionOf(plain, 'a'), null);
  });

  test('codes are the uppercase id', () => {
    assert.equal(codeOf('1b'), '1B');
    assert.equal(codeOf('c'), 'C');
  });

  test('canApprove: plain rounds and a single design decision approve as today', () => {
    assert.equal(canApprove(plain, 'a'), true);
    assert.equal(canApprove({ decisions: [header] }, '1a'), true);
  });

  test('canApprove: a single layout decision cannot be approved', () => {
    assert.equal(canApprove({ decisions: [filters] }, '2a'), false);
  });

  test('canApprove: no option of a round with two or more decisions can be approved', () => {
    const run = { decisions: [header, list] };
    assert.equal(canApprove(run, '1a'), false);
    assert.equal(canApprove(run, '3c'), false);
  });

  test('the copy request names every pick with its decision, and what is still open', () => {
    const run = { decisions: [list, header, filters], chosen: { 1: '1b', 2: '2a', 3: '3c' } };
    assert.equal(copyRequest(run, 'ProductPage', 4), 'Combine my picks for ProductPage, round 4: 1B (Page header), 2A (Filters, a layout to design in full), 3C (Item list).');
    const some = { decisions: [header, filters], chosen: { 1: '1a' } };
    assert.equal(copyRequest(some, 'ProductPage', 2), 'Combine my picks for ProductPage, round 2: 1A (Page header). Still open: 2 (Filters).');
    assert.equal(copyRequest({ decisions: [filters], chosen: { 2: '2c' } }, 'Settings', 1), 'Design my pick in full for Settings, round 1: 2C (Filters, a layout to design in full).');
  });

  test('tiles group by decision in decision order, the current design first', () => {
    const run = { decisions: [filters, header] };
    const ids = ['current-design', '2a', '1a', '2b', '1b'];
    assert.deepEqual(
      groupTiles(run, ids).map((g) => [g.decision?.n ?? null, g.ids]),
      [
        [null, ['current-design']],
        [1, ['1a', '1b']],
        [2, ['2a', '2b']],
      ],
    );
    assert.deepEqual(orderTiles(run, ids), ['current-design', '1a', '1b', '2a', '2b']);
    assert.deepEqual(orderTiles(plain, ['current-design', 'b', 'a']), ['current-design', 'b', 'a']);
  });
});
