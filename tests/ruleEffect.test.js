import { put, resetRoot } from './setup.js';
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as S from '../server/store.js';
import { checksFor, missingPageStates, ruleEffects } from '../server/checks/ruleEffect.js';
import { effectSummary } from '../src/ruleEffect.ts';

const ids = (rule) => checksFor(rule).map((c) => c.id);

describe('which checks a rule is connected to', () => {
  test('only overflow, scene states and a rule\'s own pattern are checked; the rest is guidance only', () => {
    assert.deepEqual(ids({ title: 'Long text', rule: 'Long labels wrap and never overflow their frame.' }), ['overflow']);
    assert.deepEqual(ids({ title: 'Pages cover loading, empty and error', rule: 'Every page that shows data defines loading, empty, error and ready states.' }), ['page-states']);
    assert.deepEqual(ids({ id: 'no-hex', title: 'No hex', rule: 'No raw hex colors.', check: { pattern: '#[0-9a-f]{6}' } }), ['pattern']);
    assert.deepEqual(ids({ title: 'Motion uses tokens', rule: 'Every timing and easing comes from a motion token.' }), []);
    assert.deepEqual(ids({ title: 'Minimum target size', rule: 'Interactive targets are at least 24px in both dimensions.' }), []);
    assert.deepEqual(ids({ title: 'Respect reduced motion', rule: 'Under prefers-reduced-motion: reduce, remove movement and scaling.' }), []);
    assert.deepEqual(ids({ title: 'Colors', rule: 'No raw hex colors: every color comes from a token.' }), []);
    assert.deepEqual(ids({ title: 'Readable', rule: 'Text contrast meets AA.' }), []);
    assert.deepEqual(ids({ title: 'Named', rule: 'Every icon button has an accessible name.' }), []);
    assert.deepEqual(ids({ title: 'Words', rule: 'Write American English.' }), []);
  });
  test('a check that covers less than the rule asks is said to be partial', () => {
    assert.equal(checksFor({ title: 'Pages cover loading, empty and error', rule: 'Every page defines loading, empty and error states.' })[0].partly, true);
    assert.equal(checksFor({ title: 'Long text', rule: 'Long labels never overflow.' })[0].partly, false);
  });
  test('a scene spec without loading, empty or error states is missing them', () => {
    assert.deepEqual(missingPageStates({ states: [{ id: 'default' }, { id: 'loading', label: 'Loading' }, { id: 'no-results', label: 'Empty list' }] }), ['error']);
    assert.deepEqual(missingPageStates({}), ['loading', 'empty', 'error']);
  });
});

describe('what each rule did', () => {
  beforeEach(() => {
    resetRoot();
    put('standards.json', [
      { id: 'motion', title: 'Motion uses tokens', rule: 'Every duration and easing comes from a motion token.', scope: 'all', check: { pattern: '\\d+ms' } },
      { id: 'focus', title: 'Visible keyboard focus', rule: 'Show a focus ring.', scope: 'component' },
    ]);
    S.createArtifact('component', 'Chip');
    put('components/Chip/Chip.css', '.ds-chip { color: var(--color-accent); transition: color 200ms; }\n');
    put('components/Chip/Chip.tsx', 'export const Chip = () => null;\n');
    S.markReviewed('component', 'Chip');
    S.createArtifact('component', 'Tag');
    put('components/Tag/Tag.css', '.ds-tag { color: var(--color-accent); transition: color var(--motion-duration-fast); }\n');
    put('components/Tag/Tag.tsx', 'export const Tag = () => null;\n');
    S.markReviewed('component', 'Tag');
  });

  test('designs made with a rule, the ones failing its check now, and guidance only for the rest', () => {
    const fx = ruleEffects();
    assert.equal(fx.motion.inScope, 2);
    assert.deepEqual(fx.motion.builtWith.map((d) => d.name), ['Chip', 'Tag']);
    assert.deepEqual(fx.motion.results[0].failing.map((f) => [f.name, f.texts[0]]), [['Chip', 'Breaks the rule "Motion uses tokens": 200ms']]);
    assert.deepEqual(fx.focus.checks, []);
    const words = effectSummary(fx.motion);
    assert.equal(words.built, 'All 2 approved designs in its scope were made or reviewed with it in force');
    assert.match(words.checks[0].line, /^Checked automatically by the linter, on every variant: matches of its own pattern/);
  });

  test('a rule changed after a design was made marks nothing for review, and the design no longer counts as made with it', () => {
    put('standards.json', [
      { id: 'motion', title: 'Motion uses tokens', rule: 'Every duration and easing comes from a motion token. No springs.', scope: 'all' },
      { id: 'focus', title: 'Visible keyboard focus', rule: 'Show a focus ring.', scope: 'component' },
    ]);
    const fx = ruleEffects();
    assert.deepEqual(fx.motion.builtWith, []);
    assert.deepEqual(S.listArtifacts().flatMap((a) => a.stale), []);
    assert.equal(effectSummary(fx.motion).built, 'None of the 2 approved designs in its scope were made with it in force');
  });

  test('a rendered check says which designs it could not judge, and passes the ones rendered clean', () => {
    put('standards.json', [{ id: 'long', title: 'Long text', rule: 'Long labels never overflow their frame.', scope: 'component' }]);
    S.markReviewed('component', 'Chip');
    S.markReviewed('component', 'Tag');
    S.saveChecks('component', 'Tag', [], true);
    S.saveChecks('component', 'Chip', [{ rule: 'overflow', text: 'The label runs out of its frame' }], true);
    const fx = ruleEffects();
    assert.deepEqual(fx.long.results[0].failing.map((f) => f.name), ['Chip']);
    assert.deepEqual(fx.long.results[0].unknown, []);
    put('components/Tag/Tag.css', '.ds-tag { color: var(--color-bg); }\n');
    const later = ruleEffects();
    assert.deepEqual(later.long.results[0].unknown.map((d) => d.name), ['Tag']);
  });

  test('checks drawn with other tokens count as unknown', () => {
    put('standards.json', [{ id: 'long', title: 'Long text', rule: 'Long labels never overflow their frame.', scope: 'component' }]);
    S.saveChecks('component', 'Chip', [{ rule: 'overflow', text: 'The label runs out of its frame' }], true);
    assert.deepEqual(ruleEffects().long.results[0].failing.map((f) => f.name), ['Chip']);
    const raw = S.getTokens().raw;
    raw.color.blue[600].$value = '#000000';
    put('tokens.json', raw);
    const fx = ruleEffects();
    assert.deepEqual(fx.long.results[0].failing, []);
    assert.deepEqual(fx.long.results[0].unknown.map((d) => d.name).sort(), ['Chip', 'Tag']);
  });

  test('a design stamped with a hash from before levels counted is still made with the rule', () => {
    const spec = S.getArtifact('component', 'Chip').spec;
    const motion = S.getStandards().find((r) => r.id === 'motion');
    S.saveSpec('component', 'Chip', { ...spec, builtAgainst: { ...spec.builtAgainst, standards: { ...spec.builtAgainst.standards, motion: S.legacyStandardHash(motion) } } });
    assert.deepEqual(ruleEffects().motion.builtWith.map((d) => d.name), ['Chip', 'Tag']);
  });

  test('every approved component is read once for the whole answer, not once per design it lints', () => {
    for (let i = 0; i < 6; i++) {
      S.createArtifact('component', `Pill${i}`);
      put(`components/Pill${i}/Pill${i}.css`, `.ds-pill${i} { color: var(--color-accent); }\n`);
      put(`components/Pill${i}/Pill${i}.tsx`, `export const Pill${i} = () => null;\n`);
      S.markReviewed('component', `Pill${i}`);
    }
    for (const a of S.listArtifacts()) S.saveSpec(a.kind, a.name, { ...a.spec, status: 'approved' });
    const reads = new Map();
    const real = fs.readFileSync;
    fs.readFileSync = (file, ...rest) => {
      const key = String(file);
      if (key.endsWith('Chip.css')) reads.set(key, (reads.get(key) || 0) + 1);
      return real(file, ...rest);
    };
    try {
      ruleEffects();
    } finally {
      fs.readFileSync = real;
    }
    assert.ok([...reads.values()].every((n) => n <= 2), `Chip.css was read ${[...reads.values()].join(', ')} times`);
  });
});
