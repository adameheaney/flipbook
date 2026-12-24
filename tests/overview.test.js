import { ROOT, put, resetRoot } from './setup.js';
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as S from '../server/store.js';
import { overview, ruleStatus, unusedTokens, health, liveRawLeft, HEALTH_TOP } from '../server/overview.js';
import * as V from '../server/versions.js';
const { recentDecisions } = S;

beforeEach(() => {
  resetRoot();
  fs.rmSync(path.join(ROOT, 'decisions.jsonl'), { force: true });
  fs.rmSync(path.join(ROOT, 'versions'), { recursive: true, force: true });
  V.forgetSyncs();
});

test('no log yet is an empty list', async () => {
  assert.deepEqual((await overview()).recent, []);
});

test('the newest decisions come first, and the limit holds', async () => {
  for (const name of ['A', 'B', 'C']) S.logDecision({ action: 'created', kind: 'component', name });
  assert.deepEqual(recentDecisions().map((d) => d.name), ['C', 'B', 'A']);
  assert.deepEqual(recentDecisions(2).map((d) => d.name), ['C', 'B']);
  assert.deepEqual((await overview({ limit: '1' })).recent.map((d) => d.name), ['C']);
});

test('a line that does not parse, or is not a decision, is skipped', () => {
  put('decisions.jsonl', ['{"at":"2026-01-01T00:00:00Z","action":"created","kind":"component","name":"A"}', '{"at":"2026-01-01T00:00:01Z","action":"appro', '"just a string"', '{"action":"no date"}', '', '{"at":"2026-01-01T00:00:02Z","action":"reviewed","kind":"component","name":"A"}'].join('\n'));
  assert.deepEqual(recentDecisions().map((d) => d.action), ['reviewed', 'created']);
});

test('the limit is clamped', () => {
  for (let i = 0; i < 5; i += 1) S.logDecision({ action: 'standards-changed' });
  assert.equal(recentDecisions(0).length, 5, 'zero falls back to the default');
  assert.equal(recentDecisions(-3).length, 1);
  assert.equal(recentDecisions(100000).length, 5);
});

describe('the system at a glance', () => {
  const chip = (css) => {
    S.createArtifact('component', 'Chip');
    put('components/Chip/Chip.css', css);
    put('components/Chip/Chip.tsx', 'export const Chip = () => null;\n');
    S.markReviewed('component', 'Chip');
  };

  test('an empty workspace: its name and folder, the rules as guidance, and nothing to report', async () => {
    const o = await overview();
    assert.deepEqual(o.workspace, { name: 'Sample workspace', folder: ROOT, connected: false });
    assert.deepEqual(o.versions, {});
    assert.deepEqual(o.findings, []);
    assert.deepEqual(o.unusedTokens, [], 'with nothing designed, every token would be listed: none is');
    assert.deepEqual(o.rules.map((r) => [r.id, r.title, r.scope, r.status, r.inScope, r.failing]), [
      ['focus-visible', 'Visible keyboard focus', 'all', 'guidance', 0, []],
      ['page-only', 'Pages have one heading', 'page', 'guidance', 0, []],
    ]);
  });

  test('how a rule is held to: checked, partly, or guidance only', () => {
    assert.equal(ruleStatus([]), 'guidance');
    assert.equal(ruleStatus([{ id: 'motion-tokens', partly: false }]), 'checked');
    assert.equal(ruleStatus([{ id: 'motion-tokens', partly: false }, { id: 'target-size', partly: true }]), 'partly');
  });

  test('a rule with an automatic check names the approved designs that fail it now', async () => {
    put('standards.json', [{ id: 'motion', title: 'Motion uses tokens', rule: 'Every duration and easing comes from a motion token.', scope: 'all', check: { pattern: '\\d+ms', message: 'Raw duration' } }]);
    chip('.ds-chip { color: var(--color-accent); transition: color 200ms; }\n');
    const o = await overview();
    assert.deepEqual(o.rules.map((r) => [r.id, r.status, r.inScope]), [['motion', 'checked', 1]]);
    assert.deepEqual(o.rules[0].failing, [{ kind: 'component', name: 'Chip', text: 'Raw duration: 200ms' }]);
  });

  test('the answer follows the code: fixing the design clears the failure', async () => {
    put('standards.json', [{ id: 'motion', title: 'Motion uses tokens', rule: 'Every duration and easing comes from a motion token.', scope: 'all', check: { pattern: '\\d+ms', message: 'Raw duration' } }]);
    chip('.ds-chip { transition: color 200ms; }\n');
    assert.equal((await overview()).rules[0].failing.length, 1);
    S.writeText(path.join(ROOT, 'components/Chip/Chip.css'), '.ds-chip { transition: color var(--motion-duration-fast); }\n');
    assert.equal((await overview()).rules[0].failing.length, 0);
    const again = await overview();
    assert.equal(again.rules, (await overview()).rules);
  });

  test('what rendering found in an approved design, while its code is the code that was rendered', async () => {
    chip('.ds-chip { color: var(--color-accent); }\n');
    S.saveChecks('component', 'Chip', [{ rule: 'clipped', text: 'Text is clipped' }, { rule: 'contrast', text: 'Contrast is 2.1:1' }, { rule: 'overflow', text: 'It runs past its frame' }, { rule: 'x', text: 'c' }, { rule: 'y', text: 'd' }], true);
    assert.deepEqual((await overview()).findings, [{ kind: 'component', name: 'Chip', count: 4, texts: ['Text is clipped', 'It runs past its frame', 'c'] }], 'a finding of a retired check is left out');
    S.writeText(path.join(ROOT, 'components/Chip/Chip.css'), '.ds-chip { color: var(--color-bg); }\n');
    assert.deepEqual((await overview()).findings, [], 'other code than what was rendered');
  });

  test('the current version of each design that has code', async () => {
    chip('.ds-chip { color: var(--color-accent); }\n');
    S.createArtifact('component', 'Draft');
    const o = await overview();
    assert.deepEqual(Object.keys(o.versions), ['component/Chip']);
    const head = o.versions['component/Chip'];
    assert.equal(head.n, 1);
    assert.equal(head.id, 'v1');
    assert.equal(typeof head.source, 'string');
    assert.ok(!Number.isNaN(Date.parse(head.at)));
  });

  describe('tokens nothing uses', () => {
    const flat = () => S.getTokens().flat;
    test('a token named in code is used, and so is what it points at', () => {
      const unused = unusedTokens(flat(), { 'component/Chip': { 'Chip.css': '.ds-chip { color: var(--color-accent); padding: var( --space-2 ); }' } });
      assert.deepEqual(unused, ['color.blue.700', 'color.bg', 'motion.duration.fast', 'motion.duration.slow', 'motion.easing.standard']);
    });
    test('motion tokens used from TypeScript count', () => {
      const unused = unusedTokens(flat(), { 'component/Chip': { 'Chip.tsx': 'animate(el, { duration: motionTokens.duration.fast, ease: motionTokens.easing.standard })' } });
      assert.ok(!unused.includes('motion.duration.fast') && !unused.includes('motion.easing.standard'));
      assert.ok(unused.includes('motion.duration.slow'));
    });
    test('a private custom property and an unknown name are not tokens', () => {
      const unused = unusedTokens(flat(), { 'component/Chip': { 'Chip.css': '.ds-chip { --_gap: 4px; gap: var(--_gap); color: var(--not-a-token); }' } });
      assert.equal(unused.length, flat().length);
    });
    test('nothing has code yet: nothing is reported', () => {
      assert.deepEqual(unusedTokens(flat(), {}), []);
    });
    test('through the overview, for the designs on disk', async () => {
      chip('.ds-chip { color: var(--color-accent); background: var(--color-bg); gap: var(--space-2); transition: color var(--motion-duration-fast) var(--motion-easing-standard); }\n');
      assert.deepEqual((await overview()).unusedTokens, ['color.blue.700', 'motion.duration.slow']);
    });
  });
});

describe('health', () => {
  const item = (name, css) => {
    S.createArtifact('component', name);
    put(`components/${name}/${name}.tsx`, `import './${name}.css';\nexport const ${name} = () => null;\n`);
    put(`components/${name}/${name}.css`, css);
    S.saveSpec('component', name, { ...S.getArtifact('component', name).spec, status: 'approved' });
    S.markReviewed('component', name);
  };
  const ALL_USED = '.x { color: var(--color-accent); background: var(--color-bg); gap: var(--space-2); border-color: var(--color-blue-700); transition: color var(--motion-duration-fast) var(--motion-easing-standard), opacity var(--motion-duration-slow); }\n';

  test('a clean workspace is one sentence', () => {
    item('Chip', ALL_USED);
    S.saveChecks('component', 'Chip', [], true);
    const h = health();
    assert.equal(typeof h, 'string');
    assert.match(h, /^Everything is in order/);
  });

  test('each list keeps the first three and counts the rest; must rules come first; empty kinds are left out', () => {
    put('standards.json', [
      { id: 'motion', title: 'Motion uses tokens', rule: 'Every duration and easing comes from a motion token.', scope: 'all', level: 'prefer', check: { pattern: '\\d+ms' } },
      { id: 'colors', title: 'Colors use tokens', rule: 'Every color comes from a color token, never a raw hex value.', scope: 'all', level: 'must', check: { pattern: '#[0-9a-f]{6}' } },
    ]);
    for (const n of ['A', 'B', 'C', 'D', 'E']) item(n, `.x { color: var(--color-accent); border-color: #ff0000; transition: color 200ms; } ${ALL_USED}`);
    for (const n of ['A', 'B', 'C', 'D']) S.saveChecks('component', n, [{ rule: 'overflow', text: `Overflow ${n}` }], true);
    S.saveChecks('component', 'E', [], true);
    const h = health();
    assert.equal(HEALTH_TOP, 3);
    assert.deepEqual(h.failingRules.map((r) => [r.id, r.level, r.items.length, r.more]), [['colors', 'must', 3, 2], ['motion', 'prefer', 3, 2]]);
    assert.equal(h.failingRules[0].items[0], 'component A');
    assert.equal(h.rendered.length, 3);
    assert.equal(h.moreRendered, 1);
    assert.deepEqual(h.rendered[0], { item: 'component A', count: 1, first: 'Overflow A' });
    for (const key of ['tokens', 'needsReview', 'moreNeedsReview', 'moreFailingRules', 'unusedTokens', 'noDesignYet', 'staleChecks']) assert.equal(h[key], undefined, key);
    assert.match(h.summary, /^2 rules fail; 4 designs have rendered findings\.$/);
    assert.match(h.next, /flipbook_mark_reviewed/);
    assert.deepEqual(health(undefined, { top: 1 }).failingRules.map((r) => r.id), ['colors']);
    assert.equal(health(undefined, { top: 1 }).moreFailingRules, 1);
  });

  test('needs review by item, checks out of date, items with no design yet, and token problems', () => {
    item('Chip', ALL_USED);
    S.saveChecks('component', 'Chip', [{ rule: 'overflow', text: 'It runs past its frame' }], true);
    S.createArtifact('component', 'Idea');
    S.saveTokens({ ...S.getTokens().raw, color: { ...S.getTokens().raw.color, bg: { $value: '#fefefe', $type: 'color' } } });
    const h = health();
    assert.deepEqual(h.needsReview, [{ item: 'component Chip', why: 'Token --color-bg changed from #ffffff to #fefefe' }]);
    assert.equal(h.staleChecks, 1);
    assert.equal(h.rendered, undefined, 'out-of-date findings are not shown as current');
    assert.deepEqual(h.noDesignYet, { count: 1, some: ['component Idea'] });
    assert.match(h.summary, /1 approved design has no current checks/);
    put('tokens.json', '{ nope');
    assert.ok(health().tokens.broken);
    put('tokens.json', { color: { bg: { $value: '{color.missing}', $type: 'color' } } });
    assert.ok(health().tokens.problems.length >= 1);
    put('tokens.json', { color: Object.fromEntries(Array.from({ length: 25 }, (_, i) => [`c${i}`, { $value: `{color.missing${i}}`, $type: 'color' }])) });
    assert.match(health().summary, /^20 or more token problems/);
    assert.equal(health().tokens.more, '15 or more');
  });

  test('the raw values an imported design still has are counted from its code now', () => {
    item('Badge', '.x { color: #123456; padding: 3px; }\n');
    const art = () => S.getArtifact('component', 'Badge');
    S.saveSpec('component', 'Badge', { ...art().spec, imported: { from: 'src/Badge.tsx', id: 'badge', at: '2026-01-01T00:00:00Z', rawLeft: 9 } });
    assert.equal(liveRawLeft(art()), 2);
    put('components/Badge/Badge.css', '.x { color: var(--color-accent); padding: 3px; }\n');
    assert.equal(liveRawLeft(art()), 1);
    assert.equal(art().spec.imported.rawLeft, 9, 'the import record keeps its number');
    assert.equal(liveRawLeft({ ...art(), spec: { ...art().spec, imported: undefined } }), 0);
  });

});
