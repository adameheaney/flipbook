import { put, resetRoot } from './setup.js';
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../server/store.js';
import { callTool } from '../server/mcp/tools.js';

const RULES = [
  { id: 'focus', title: 'Visible focus', rule: 'Show a focus ring.', scope: 'all' },
  { id: 'calm', title: 'Calm', rule: 'Keep motion short.', scope: 'all' },
];
const INTER = { family: 'Inter', package: '@fontsource/inter' };
const TOKENS = {
  color: { $type: 'color', bg: { $value: '#ffffff' }, text: { $value: '#111111' } },
  space: { $type: 'dimension', s: { $value: '4px' } },
  $extensions: { fonts: [INTER] },
};
const call = async (name, args) => {
  const out = await callTool(name, args);
  return { refused: Boolean(out.isError), text: out.content[0].text };
};
const ids = () => S.getStandards().map((r) => r.id);
const paths = () => S.getTokens().flat.map((t) => t.path);
const families = () => S.getTokens().fonts.map((f) => f.family);

beforeEach(() => {
  resetRoot();
  put('standards.json', RULES);
  S.saveTokens(TOKENS);
});

describe('an agent cannot lose the person\'s work by leaving it out', () => {
  test('rules are read without writing', async () => {
    const out = await call('flipbook_rules', { action: 'list' });
    assert.deepEqual(JSON.parse(out.text).rules, RULES);
    assert.deepEqual(S.getStandards(), RULES);
  });

  test('an empty or shorter list of rules is refused, by name, and says how to read them', async () => {
    const empty = await call('flipbook_rules', { action: 'replace', rules: [] });
    assert.ok(empty.refused);
    assert.match(empty.text, /focus, calm/);
    assert.match(empty.text, /action "list"/);
    const one = await call('flipbook_rules', { action: 'replace', rules: [RULES[0]], leaveOut: ['other'] });
    assert.ok(one.refused);
    assert.match(one.text, /has: calm\./);
    assert.deepEqual(S.getStandards(), RULES);
  });

  test('named rules go, and a list that keeps them all needs no names', async () => {
    assert.ok(!(await call('flipbook_rules', { action: 'replace', rules: [...S.getStandards(), { id: 'n', title: 'New', rule: 'New.' }] })).refused);
    assert.deepEqual(ids(), ['focus', 'calm', 'n']);
    assert.ok(!(await call('flipbook_rules', { action: 'replace', rules: [], leaveOut: ['focus', 'calm', 'n'] })).refused);
    assert.deepEqual(ids(), []);
  });

  test('a whole tokens file that leaves tokens out is refused, unless they or their group are named', async () => {
    const empty = await call('flipbook_set_tokens', { tokens: {} });
    assert.ok(empty.refused);
    assert.match(empty.text, /color\.bg, color\.text, space\.s, Inter/);
    const some = { ...TOKENS, color: { $type: 'color', bg: { $value: '#eeeeee' } } };
    assert.ok((await call('flipbook_set_tokens', { tokens: some, leaveOut: ['col'] })).refused);
    assert.deepEqual(paths(), ['color.bg', 'color.text', 'space.s']);
    assert.ok(!(await call('flipbook_set_tokens', { tokens: some, leaveOut: ['color.text'] })).refused);
    assert.deepEqual(paths(), ['color.bg', 'space.s']);
    const { color: _color, ...rest } = some;
    assert.ok(!(await call('flipbook_set_tokens', { tokens: rest, leaveOut: ['color'] })).refused);
    assert.deepEqual(paths(), ['space.s']);
  });

  test('fonts are the whole list too', async () => {
    const other = { family: 'Lora', package: '@fontsource/lora' };
    const only = await call('flipbook_set_tokens', { patch: { fonts: [other] } });
    assert.ok(only.refused);
    assert.match(only.text, /has: Inter\./);
    assert.ok((await call('flipbook_set_tokens', { patch: { fonts: [] } })).refused);
    assert.ok(!(await call('flipbook_set_tokens', { patch: { fonts: [INTER, other] } })).refused);
    assert.deepEqual(families(), ['Inter', 'Lora']);
    assert.ok(!(await call('flipbook_set_tokens', { patch: { fonts: [other] }, leaveOut: ['Inter'] })).refused);
    assert.deepEqual(families(), ['Lora']);
  });

  test('a dark value, an app name or one of two font files is not lost either', async () => {
    const bold = { family: 'Inter', src: ['fonts/bold.woff2'], weight: '700' };
    S.saveTokens({ color: { bg: S.withFrom({ $type: 'color', $value: '#ffffff' }, ['--page']) }, $extensions: { fonts: [INTER, bold] } });
    assert.ok(!(await call('flipbook_set_tokens', { patch: { dark: { 'color.bg': '#000000' } } })).refused);
    const plain = { color: { bg: { $type: 'color', $value: '#eeeeee' } }, $extensions: { fonts: [INTER] } };
    const out = await call('flipbook_set_tokens', { tokens: plain });
    assert.match(out.text, /has: color\.bg \(dark\), color\.bg \(from\), Inter\./);
    assert.equal(S.getTokens().flat[0].dark, '#000000');
    const blank = { color: { bg: S.withFrom({ $type: 'color', $value: '' }, ['--page']) }, $extensions: { fonts: [INTER, bold] } };
    assert.match((await call('flipbook_set_tokens', { tokens: blank })).text, /has: color\.bg \(dark\), color\.bg\./);
    assert.ok(!(await call('flipbook_set_tokens', { tokens: plain, leaveOut: ['color.bg', 'Inter'] })).refused);
  });

  test('a rule keeps the fields a list leaves out, and rules without an id count too', async () => {
    const full = { ...RULES[0], level: 'must', items: ['Chip'], check: { pattern: 'outline' }, source: { by: 'person', said: 'show focus' } };
    put('standards.json', [full, { title: 'No id', rule: 'x', scope: 'all' }, { title: 'No id', rule: 'y', scope: 'all' }]);
    const none = await call('flipbook_rules', { action: 'replace', rules: [full] });
    assert.match(none.text, /has: No id, No id\./);
    assert.ok(!(await call('flipbook_rules', { action: 'replace', rules: [{ id: 'focus', title: 'Visible focus', rule: 'Show a focus ring.' }], leaveOut: ['No id'] })).refused);
    assert.deepEqual(S.getStandards(), [full]);
    await call('flipbook_rules', { action: 'replace', rules: [{ id: 'focus', title: 'Visible focus', rule: 'Always.', check: null, items: null }] });
    const [now] = S.getStandards();
    assert.deepEqual([now.level, now.check, now.items, now.source], ['must', undefined, undefined, undefined]);
    for (const id of [{}, { id: 'a' }]) {
      const odd = [{ ...id, title: 'A', rule: 'a' }, { ...id, title: 'B', rule: 'b', level: 'prefer', check: { pattern: 'x' } }];
      put('standards.json', odd);
      assert.ok(!(await call('flipbook_rules', { action: 'replace', rules: S.getStandards() })).refused, 'the same list back');
    }
  });

  test('a file that does not parse is said, not read as empty, and not replaced by nothing', async () => {
    put('standards.json', '[{"id":');
    assert.match((await call('flipbook_rules', { action: 'list' })).text, /does not parse/);
    put('tokens.json', '{"color":');
    assert.match((await call('flipbook_set_tokens', { tokens: {} })).text, /no tokens/);
    assert.equal(S.getTokens().broken, true);
  });

  test('a patch that names what it removes needs nothing more', async () => {
    assert.ok(!(await call('flipbook_set_tokens', { patch: { remove: ['space.s'] } })).refused);
    assert.deepEqual(paths(), ['color.bg', 'color.text']);
  });
});
