import { put, resetRoot } from './setup.js';
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import * as S from '../server/store.js';
import { buildPrompt } from '../server/rounds/context.js';
import { lintFiles } from '../server/checks/lint.js';
import { callTool } from '../server/mcp/tools.js';
import { ruleEffects } from '../server/checks/ruleEffect.js';
import { renameArtifact } from '../server/artifacts.js';
import * as H from '../server/history/history.js';

const OLD = { id: 'focus', title: 'Visible focus', rule: 'Show a focus ring.', scope: 'all' };
const jsonOf = (result) => JSON.parse(result.content[0].text);

beforeEach(() => {
  resetRoot();
  put('standards.json', [OLD]);
});

describe('the rule shape', () => {
  test('saving normalizes and an old file reads as must', () => {
    assert.equal(S.ruleLevel(S.getStandards()[0]), 'must');
    S.saveStandards([{ ...OLD, extra: 1, title: '  Visible focus ', items: ['Avatar', ' Avatar', ''], source: { by: 'person', said: 'x'.repeat(400), at: '2026-12-15', who: 'me' }, check: { pattern: 'outline:\\s*none' } }]);
    const [r] = S.getStandards();
    assert.deepEqual(Object.keys(r), ['id', 'title', 'rule', 'scope', 'items', 'source', 'check']);
    assert.equal(r.title, '  Visible focus ');
    assert.deepEqual(r.items, ['Avatar']);
    assert.equal(r.source.said.length, 300);
    assert.equal(r.source.who, undefined);
    assert.throws(() => S.saveStandards([{ ...OLD, check: { pattern: '(' } }]), (e) => e.status === 400 && /not a valid regular expression/.test(e.message));
  });

  test('the brief lists only the rules for this item, with their strength', () => {
    S.saveStandards([OLD, { id: 'avatar', title: 'Avatar cursor', rule: 'Keep the default cursor.', scope: 'component', level: 'prefer', items: ['Avatar'] }]);
    const forAvatar = buildPrompt({ kind: 'component', name: 'Avatar', brief: 'x', index: 0, count: 1 });
    assert.match(forAvatar, /- \[focus\] \(must\) Visible focus: Show a focus ring\./);
    assert.match(forAvatar, /- \[avatar\] \(prefer\) Avatar cursor/);
    assert.match(forAvatar, /A \(must\) is a hard constraint/);
    assert.doesNotMatch(buildPrompt({ kind: 'component', name: 'Button', brief: 'x', index: 0, count: 1 }), /\[avatar\]/);
  });

  test('a check pattern is a lint finding for the designs it applies to, and the rule counts as checked', () => {
    S.saveStandards([{ id: 'no-pointer', title: 'No pointer', rule: 'Keep the default cursor.', scope: 'component', items: ['Avatar'], check: { pattern: 'cursor:\\s*pointer' } }]);
    const files = { 'Avatar.css': '.ds-avatar { cursor: pointer; }\n' };
    const found = lintFiles(files, { kind: 'component', name: 'Avatar' }).filter((w) => w.rule === 'rule:no-pointer');
    assert.deepEqual(found, [{ file: 'Avatar.css', rule: 'rule:no-pointer', text: 'Breaks the rule "No pointer": cursor: pointer' }]);
    assert.equal(lintFiles(files, { kind: 'component', name: 'Button' }).filter((w) => w.rule === 'rule:no-pointer').length, 0);
    S.createArtifact('component', 'Avatar');
    put('components/Avatar/Avatar.css', files['Avatar.css']);
    put('components/Avatar/Avatar.tsx', 'export const Avatar = () => null;\n');
    S.markReviewed('component', 'Avatar');
    const fx = ruleEffects()['no-pointer'];
    assert.equal(fx.checks[0].by, 'linter');
    assert.deepEqual(fx.results[0].failing.map((f) => f.name), ['Avatar']);
  });
});

describe('the rules tool', () => {
  test('flipbook_rules add saves a prefer with its source', async () => {
    const added = jsonOf(await callTool('flipbook_rules', { action: 'add', title: 'Avatar cursor', rule: 'Never use a pointer cursor on Avatar.', items: ['Avatar'], said: 'the hand cursor on the avatar is odd' })).added;
    assert.equal(added.id, 'avatar-cursor');
    assert.equal(added.level, 'prefer');
    assert.equal(added.source.by, 'agent');
    assert.match(added.source.at, /^\d{4}-\d{2}-\d{2}$/);
    assert.deepEqual(S.getStandards().map((r) => r.id), ['focus', 'avatar-cursor']);
  });

  test('flipbook_rules add saves a must whatever words said quotes', async () => {
    const added = jsonOf(await callTool('flipbook_rules', { action: 'add', title: 'No em dashes', rule: 'No em dashes in any text.', level: 'must', said: 'No em dashes anywhere' })).added;
    assert.equal(added.level, 'must');
  });

  test('flipbook_rules change and remove leave the other rules exactly as they were', async () => {
    S.saveStandards([OLD, { id: 'calm', title: 'Calm motion', rule: 'Keep motion short.', scope: 'all', level: 'prefer' }]);
    const before = S.getStandards()[0];
    const changed = jsonOf(await callTool('flipbook_rules', { action: 'change', id: 'calm', level: 'must', said: 'motion must stay short' }));
    assert.equal(changed.rule.level, 'must');
    assert.equal(changed.changed, 'Made "Calm motion" a must');
    assert.deepEqual(S.getStandards()[0], before);
    jsonOf(await callTool('flipbook_rules', { action: 'remove', id: 'calm' }));
    assert.deepEqual(S.getStandards(), [before]);
  });

  test('a rule the agent changes is saved as the agent\'s, keeping the words it was asked with', async () => {
    S.saveStandards([{ id: 'calm', title: 'Calm motion', rule: 'Keep motion short.', scope: 'all', level: 'prefer', source: { by: 'person', said: 'keep it calm', at: '2026-12-15' } }]);
    const same = jsonOf(await callTool('flipbook_rules', { action: 'change', id: 'calm', title: 'Calm motion' }));
    assert.deepEqual(same.changed, []);
    assert.equal(S.getStandards()[0].source.by, 'person');
    jsonOf(await callTool('flipbook_rules', { action: 'change', id: 'calm', rule: 'Keep motion short and soft.' }));
    assert.deepEqual({ ...S.getStandards()[0].source, at: undefined }, { by: 'agent', said: 'keep it calm', at: undefined });
    jsonOf(await callTool('flipbook_rules', { action: 'change', id: 'calm', title: 'Soft motion', said: 'call it soft' }));
    assert.equal(S.getStandards()[0].source.said, 'call it soft');
  });
});

describe('the review fixes', () => {
  test('a catastrophic pattern is refused on save, and one already in the file returns quickly with a finding', () => {
    assert.throws(() => S.saveStandards([OLD, { id: 'slow', title: 'Slow', rule: 'x', check: { pattern: '(\\s*)*;$' } }]), (e) => e.status === 400 && /repeats a group/.test(e.message));
    put('standards.json', [{ id: 'slow', title: 'Slow', rule: 'x', scope: 'all', check: { pattern: '(\\s*)*;$' } }]);
    const started = Date.now();
    const found = lintFiles({ 'A.css': `.a { color: red${' '.repeat(26)}x` }, { kind: 'component', name: 'A' });
    assert.ok(Date.now() - started < 2000);
    assert.match(found.find((w) => w.rule === 'rule-pattern-slow').text, /rule "Slow" took too long/);
  });

  test('a person origin is kept only for a rule left as it was', async () => {
    put('standards.json', [{ ...OLD, source: { by: 'person', said: 'show focus' } }]);
    await callTool('flipbook_rules', { action: 'replace', rules: [...S.getStandards(), { id: 'n', title: 'Calm', rule: 'Keep motion short.', source: { by: 'person' } }] });
    const [kept, added] = S.getStandards();
    assert.equal(kept.source.by, 'person');
    assert.deepEqual([added.source.by, added.level], ['agent', 'prefer']);
  });

  test('saving keeps the text as written and lets an unrelated edit past a legacy duplicate', () => {
    const spaced = { id: 'a', title: 'Focus ', rule: 'Show a ring. ', scope: 'all' };
    const other = { id: 'b', title: 'B', rule: 'x', scope: 'all' };
    put('standards.json', [spaced, other, other]);
    const hash = S.standardHash(S.getStandards()[0]);
    S.saveStandards(S.getStandards().map((r, i) => (i === 0 ? r : { ...r, rule: 'x' })).concat({ id: 'c', title: 'C', rule: 'y' }));
    assert.equal(S.standardHash(S.getStandards()[0]), hash);
    assert.equal(S.getStandards().length, 4);
    assert.throws(() => S.saveStandards([...S.getStandards(), { id: 'c', title: 'C2', rule: 'z' }]), (e) => e.status === 400);
  });

  test('renaming an item renames it in the rules, in the same undo step', async () => {
    S.createArtifact('component', 'Avatar');
    put('standards.json', [{ ...OLD, items: ['Avatar', 'Button'] }]);
    await H.track('Renamed Avatar to Portrait', () => renameArtifact('component', 'Avatar', 'Portrait'));
    assert.deepEqual(S.getStandards()[0].items, ['Portrait', 'Button']);
    H.undo();
    assert.deepEqual(S.getStandards()[0].items, ['Avatar', 'Button']);
  });

});

describe('what a design was built with', () => {
  const chip = () => {
    S.createArtifact('component', 'Chip');
    put('components/Chip/Chip.tsx', 'export const Chip = () => null;\n');
    S.markReviewed('component', 'Chip');
  };
  const reasons = () => S.getArtifact('component', 'Chip').stale.map((r) => r.text);

  test('a new rule, or a change of text, level or check pattern, marks nothing for review', () => {
    chip();
    S.saveStandards([{ ...OLD, level: 'prefer' }]);
    assert.deepEqual(reasons(), []);
    S.saveStandards([{ ...OLD, rule: 'Show a 2px ring.', level: 'prefer', check: { pattern: 'outline:\\s*none' } }, { id: 'new', title: 'New', rule: 'Do it.', scope: 'all' }]);
    assert.deepEqual(reasons(), []);
  });

  test('a hash from before levels counted still matches, and reviewing again writes the new one', () => {
    chip();
    const spec = S.getArtifact('component', 'Chip').spec;
    S.saveSpec('component', 'Chip', { ...spec, builtAgainst: { ...spec.builtAgainst, standards: { focus: S.legacyStandardHash(OLD) } } });
    assert.deepEqual(reasons(), []);
    assert.equal(S.builtWithRule(S.legacyStandardHash(OLD), OLD), true);
    assert.equal(S.builtWithRule('r2:' + S.legacyStandardHash(OLD), OLD), false);
    S.markReviewed('component', 'Chip');
    assert.match(S.getArtifact('component', 'Chip').spec.builtAgainst.standards.focus, /^r2:/);
  });
});

test('a standards.json that does not parse is never written over', async () => {
  const broken = '[{ "id": "focus", "title": "Visible focus", "rule": "Show a focus ring.", }]';
  put('standards.json', broken);
  const result = await callTool('flipbook_rules', { action: 'add', title: 'Avatar cursor', rule: 'Keep the default cursor.', said: 'keep the cursor' });
  assert.equal(result.isError, true);
  assert.match(result.content[0].text, /standards\.json does not parse/);
  assert.throws(() => S.saveStandards([OLD]), (e) => e.status === 409);
  assert.equal(S.readText(path.join(S.getRoot(), 'standards.json')), broken);
});
