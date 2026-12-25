import './setup.js';
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createHidden, hasBegun, nextSteps } from '../src/flipbook/activity/missing.ts';

const item = (kind, more = {}) => ({ kind, name: 'Home', hasCode: true, stale: [], dir: '', spec: {}, ...more });
const space = (more = {}) => ({ tokens: { flat: [] }, standards: [], designBrief: '', artifacts: [], ...more });
const look = { tokens: { flat: [{ path: 'color.bg' }] } };
const full = space({ ...look, standards: [{ id: 'a' }], designBrief: 'Calm and warm.', artifacts: [item('component'), item('page')] });
const empty = { pins: [], problems: [] };
const pinned = { pins: [{ id: 'p' }], problems: [] };
const at = (steps) => steps.rows.map((r) => r.at);
const hrefs = (steps) => steps.rows.map((r) => r.href);

describe('what a design system still needs', () => {
  test('nothing is listed before there is a look or a design', () => {
    assert.equal(nextSteps(space({ designBrief: 'Calm.' }), empty), null);
    assert.equal(hasBegun(space({ artifacts: [item('page', { hasCode: false })] })), false);
    assert.equal(hasBegun(space({ artifacts: [item('shell')] })), true);
  });

  test('after the first look, the ideas come next', () => {
    const steps = nextSteps(space(look), empty);
    assert.deepEqual(at(steps), ['done', 'now', 'next', 'next', 'next', 'next']);
    assert.equal(steps.count, '1 of 6');
    assert.deepEqual(hrefs(steps), ['#/system/tokens', '#/direction/mood/explore', '#/direction/brief', '#/direction/rules', '#/system', '#/scenes']);
  });

  test('each part ticks itself, and the first one left is next', () => {
    const steps = nextSteps(space({ ...look, standards: [{ id: 'a' }], artifacts: [item('page')] }), pinned);
    assert.deepEqual(at(steps), ['done', 'done', 'now', 'done', 'next', 'done']);
    assert.equal(steps.count, '4 of 6');
    assert.equal(hrefs(steps)[1], '#/direction/mood', 'a board with a pin opens the board');
  });

  test('a design without code, or a brief with only a title, is not done', () => {
    const steps = nextSteps({ ...full, designBrief: '# Design brief\n', artifacts: [item('component', { hasCode: false }), item('page')] }, pinned);
    assert.deepEqual(at(steps), ['done', 'done', 'now', 'done', 'next', 'done']);
  });

  test('designs without tokens still need a look, and a token file that broke does not', () => {
    assert.equal(at(nextSteps({ ...full, tokens: { flat: [] } }, pinned))[0], 'now');
    assert.equal(nextSteps({ ...full, tokens: { flat: [], broken: true } }, pinned), null);
  });

  test('a board that is not read yet is neither done nor missing', () => {
    for (const board of [null, { ...empty, broken: true }]) {
      const steps = nextSteps(space(look), board);
      assert.deepEqual(at(steps), ['done', 'next', 'next', 'next', 'next', 'next']);
      assert.equal(steps.count, '');
      assert.equal(hrefs(steps)[1], '#/direction/mood');
      assert.equal(nextSteps(full, board), null, 'nothing flashes up when only the board is unknown');
    }
    assert.equal(at(nextSteps({ ...full, tokens: { flat: [] } }, null))[0], 'now');
  });

  test('it is gone once everything is there', () => {
    assert.equal(nextSteps(full, pinned), null);
    assert.equal(nextSteps(full, empty).count, '5 of 6');
  });
});

describe('hiding the list', () => {
  const browser = () => {
    const kept = new Map();
    return { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v), removeItem: (k) => void kept.delete(k) };
  };

  test('it lasts for one workspace, and Undo brings the list back', () => {
    const keep = browser();
    const hidden = createHidden(keep);
    let told = 0;
    const off = hidden.subscribe(() => told++);
    hidden.set('/a', true);
    assert.equal(hidden.has('/a'), true);
    assert.equal(hidden.has('/b'), false);
    assert.equal(createHidden(keep).has('/a'), true);
    hidden.set('/a', false);
    assert.equal(createHidden(keep).has('/a'), false);
    assert.equal(told, 2);
    off();
    hidden.set('/a', true);
    assert.equal(told, 2);
  });

  test('a browser that keeps nothing still hides it until the page closes', () => {
    const no = () => {
      throw new Error('blocked');
    };
    const hidden = createHidden({ getItem: no, setItem: no, removeItem: no });
    assert.equal(hidden.has('/a'), false);
    hidden.set('/a', true);
    assert.equal(hidden.has('/a'), true);
    hidden.set('/a', false);
    assert.equal(hidden.has('/a'), false);
  });
});
