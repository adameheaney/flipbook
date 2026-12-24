import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { levelOf, failingNotes, newRule } from '../src/rulesSheet.ts';

const rule = (id, more = {}) => ({ id, title: id, rule: `${id} rule`, scope: 'all', ...more });

const rules = [
  rule('a'),
  rule('b', { scope: 'component' }),
  rule('c', { scope: 'page' }),
  rule('d', { scope: undefined }),
  rule('e', { items: ['Button'] }),
  rule('f', { scope: 'page', items: ['Dashboard'] }),
  rule('g', { scope: 'component', items: ['', 3] }),
  rule('h', { scope: 'component', items: ['Card'] }),
];

test('a rule is a must unless it says prefer', () => {
  assert.equal(levelOf(rule('x')), 'must');
  assert.equal(levelOf(rule('x', { level: 'must' })), 'must');
  assert.equal(levelOf(rule('x', { level: 'prefer' })), 'prefer');
  assert.equal(levelOf(rule('x', { level: 'other' })), 'must');
});

const effect = (results) => ({ inScope: 3, builtWith: [], checks: [], results });

describe('what the checks found', () => {
  const effects = {
    b: effect([
      { id: 'overflow', failing: [{ kind: 'component', name: 'Card', texts: ['Title overflows'] }], unknown: [{ kind: 'component', name: 'Chip' }] },
      { id: 'pattern', failing: [{ kind: 'component', name: 'Card', texts: ['Again'] }, { kind: 'component', name: 'Tag', texts: [] }], unknown: [{ kind: 'component', name: 'Chip' }] },
    ]),
    a: effect([{ id: 'pattern', failing: [{ kind: 'page', name: 'Home', texts: ['First', 'Second'] }], unknown: [{ kind: 'page', name: 'Home' }, { kind: 'component', name: 'Chip' }] }]),
    z: effect([{ id: 'pattern', failing: [{ kind: 'page', name: 'Other', texts: ['x'] }], unknown: [{ kind: 'page', name: 'Other' }] }]),
  };

  test('failing designs follow the rules order, then appearance, once per rule and design', () => {
    assert.deepEqual(failingNotes(rules, effects), [
      { ruleId: 'a', kind: 'page', name: 'Home', text: 'First' },
      { ruleId: 'b', kind: 'component', name: 'Card', text: 'Title overflows' },
      { ruleId: 'b', kind: 'component', name: 'Tag', text: '' },
    ]);
  });

  test('rules with no effect and effects with no rule are skipped', () => {
    assert.deepEqual(failingNotes([rule('c')], effects), []);
    assert.deepEqual(failingNotes([], effects), []);
  });
});

test('a new rule is blank, applies to everything and is a must', () => {
  const now = new Date('2026-12-17T10:00:00.000Z');
  assert.deepEqual(newRule(now), {
    id: `standard-${now.getTime().toString(36)}`,
    title: '',
    rule: '',
    scope: 'all',
    level: 'must',
    source: { by: 'person', at: '2026-12-17T10:00:00.000Z' },
  });
});

