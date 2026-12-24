import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { findingsByEntry, varsFor } from '../src/tokenRound.ts';

const vars = { light: { '--color-success': '#15803d' }, dark: { '--color-success': 'var(--color-green-500)' } };
const variant = (id, status, over = {}) => ({ id, status, ...over });

describe('varsFor', () => {
  test('passes the variant\'s values for the theme', () => {
    assert.deepEqual(varsFor({ vars }, 'light', false), { '--color-success': '#15803d' });
    assert.deepEqual(varsFor({ vars }, 'dark', false), { '--color-success': 'var(--color-green-500)' });
  });
  test('passes nothing for today, a flipped view, or a variant not yet worked out', () => {
    assert.deepEqual(varsFor(null, 'light', false), {});
    assert.deepEqual(varsFor({ vars }, 'dark', true), {});
    assert.deepEqual(varsFor({}, 'light', false), {});
    assert.equal(varsFor(null, 'light', false), varsFor({}, 'dark', false), 'the same empty object, so a mockup is not told twice');
  });
});

describe('findings', () => {
  const checks = {
    at: 1,
    unchanged: [2],
    findings: [
      { entry: 1, theme: 'dark', rule: 'text-overflow', text: 'The label is cut off' },
      { entry: 0, theme: 'dark', rule: 'contrast', text: '3.1:1 on the tint' },
      { entry: 1, theme: 'dark', rule: 'contrast', text: '2.8:1 as text' },
      { entry: 0, theme: 'light', rule: 'contrast', text: '4.1:1 on the tint' },
      { entry: 7, theme: 'light', rule: 'contrast', text: 'an entry the showcase no longer has' },
    ],
  };
  test('are grouped by showcase entry, contrast first, light before dark', () => {
    const groups = findingsByEntry(checks, 3);
    assert.deepEqual(groups.map((g) => g.entry), [0, 1, 2]);
    assert.deepEqual(groups[0].findings.map((f) => f.text), ['4.1:1 on the tint', '3.1:1 on the tint']);
    assert.deepEqual(groups[1].findings.map((f) => f.rule), ['contrast', 'text-overflow']);
    assert.deepEqual(groups[2], { entry: 2, unchanged: true, findings: [] });
  });
});

