import { resetRoot, put, read, TOKENS } from './setup.js';
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../server/store.js';
import { applyTokensPatch, buildPrompt } from '../server/rounds/context.js';
import { tokenChanges } from '../server/versions.js';
import { withDark } from '../src/tokenValue.ts';

const dark = (value) => ({ mode: { dark: value } });
const DARK_TOKENS = {
  ...TOKENS,
  color: {
    ...TOKENS.color,
    neutral: { 900: { $value: '#17171a', $type: 'color' } },
    bg: { $value: '#ffffff', $type: 'color', $extensions: dark('{color.neutral.900}') },
    accent: { ...TOKENS.color.accent, $extensions: dark('#60a5fa') },
    link: { $value: '{color.accent}', $type: 'color' },
  },
};

beforeEach(() => resetRoot());

describe('the model', () => {
  test('a dark value sits in $extensions.mode.dark and is flattened as "dark", only on tokens that have one', () => {
    const flat = S.flattenTokens(DARK_TOKENS);
    assert.equal(flat.find((t) => t.name === 'color-bg').dark, '{color.neutral.900}');
    assert.equal('dark' in flat.find((t) => t.name === 'color-link'), false);
    assert.deepEqual(S.flattenTokens(TOKENS).filter((t) => 'dark' in t), []);
  });
  test('withDark sets, replaces and removes it, and keeps whatever else is in $extensions (server and app alike)', () => {
    for (const fn of [S.withDark, withDark]) {
      const token = { $value: '#fff', $type: 'color' };
      assert.deepEqual(fn(token, '#111'), { $value: '#fff', $type: 'color', $extensions: { mode: { dark: '#111' } } });
      assert.deepEqual(fn(fn(token, '#111'), ' #222 '), { $value: '#fff', $type: 'color', $extensions: { mode: { dark: '#222' } } });
      assert.deepEqual(fn(fn(token, '#111'), ''), token);
      assert.deepEqual(fn({ ...token, $extensions: { 'com.figma': { id: 1 }, mode: { dark: '#111', dim: '#333' } } }, ''), { ...token, $extensions: { 'com.figma': { id: 1 }, mode: { dim: '#333' } } });
      assert.deepEqual(token, { $value: '#fff', $type: 'color' });
    }
  });
});

describe('tokens.css', () => {
  test('a workspace without dark values compiles exactly as before: one :root block and nothing else', () => {
    S.compileTokens();
    const css = read('tokens.css');
    assert.doesNotMatch(css, /data-theme|color-scheme/);
    assert.match(css, /^\/\* Generated from tokens\.json\. Do not edit by hand\. \*\/\n:root \{\n[^}]+\}\n$/);
  });
  test('dark values go in a [data-theme="dark"] block after :root, as aliases where they point at a token', () => {
    put('tokens.json', DARK_TOKENS);
    S.compileTokens();
    const css = read('tokens.css');
    const block = css.slice(css.indexOf('[data-theme="dark"]'));
    assert.ok(css.indexOf(':root') < css.indexOf('[data-theme="dark"]'));
    assert.equal(block, '[data-theme="dark"] {\n  color-scheme: dark;\n  --color-accent: #60a5fa;\n  --color-bg: var(--color-neutral-900);\n}\n');
    assert.match(css, /:root \{[^}]*--color-bg: #ffffff;/);
    assert.doesNotMatch(read('tokens.ts'), /dark/);
  });
});

describe('stale detection covers both modes', () => {
  const chip = () => {
    S.createArtifact('component', 'Chip', 'A chip.');
    put('components/Chip/Chip.tsx', 'export function Chip() { return null; }');
    put('components/Chip/Chip.css', '.ds-chip { background: var(--color-bg); color: var(--color-accent); padding: var(--space-2); }');
    S.markReviewed('component', 'Chip');
  };
  const stale = () => S.getArtifact('component', 'Chip').stale;
  test('the stamp records the dark side only where it differs from light', () => {
    put('tokens.json', DARK_TOKENS);
    chip();
    const built = JSON.parse(read('components/Chip/spec.json')).builtAgainst;
    assert.deepEqual(built.tokens, { 'color-accent': '#2563eb', 'color-bg': '#ffffff', 'space-2': '8px' });
    assert.deepEqual(built.dark, { 'color-accent': '#60a5fa', 'color-bg': '#17171a' });
    assert.deepEqual(stale(), []);
  });
  test('without dark values the stamp has no dark part, as before', () => {
    chip();
    assert.equal('dark' in JSON.parse(read('components/Chip/spec.json')).builtAgainst, false);
    assert.deepEqual(stale(), []);
  });
  test('a change to a dark value alone makes a design stale, through an alias too', () => {
    put('tokens.json', DARK_TOKENS);
    chip();
    put('tokens.json', { ...DARK_TOKENS, color: { ...DARK_TOKENS.color, neutral: { 900: { $value: '#000000', $type: 'color' } }, accent: { ...DARK_TOKENS.color.accent, $extensions: dark('#93c5fd') } } });
    assert.deepEqual(stale(), [
      { type: 'token', id: 'color-accent', text: 'Token --color-accent changed in dark from #60a5fa to #93c5fd', dark: true, was: '#60a5fa', now: '#93c5fd' },
      { type: 'token', id: 'color-bg', text: 'Token --color-bg changed in dark from #17171a to #000000', dark: true, was: '#17171a', now: '#000000' },
    ]);
  });
  test('giving dark values to a workspace that had none says so, once per token used', () => {
    chip();
    put('tokens.json', DARK_TOKENS);
    assert.deepEqual(stale().map((r) => r.text), ['Token --color-accent has a dark value now: #60a5fa', 'Token --color-bg has a dark value now: #17171a']);
    S.markReviewed('component', 'Chip');
    assert.deepEqual(stale(), []);
  });
  test('what follows a token in dark names that token', () => {
    put('tokens.json', { ...DARK_TOKENS, color: { ...DARK_TOKENS.color, focus: { $value: '{color.accent}', $type: 'color' } } });
    chip();
    put('components/Chip/Chip.css', '.ds-chip { color: var(--color-accent); outline-color: var(--color-focus); }\n');
    S.markReviewed('component', 'Chip');
    put('tokens.json', { ...DARK_TOKENS, color: { ...DARK_TOKENS.color, focus: { $value: '{color.accent}', $type: 'color' }, accent: { ...DARK_TOKENS.color.accent, $extensions: dark('#93c5fd') } } });
    assert.deepEqual(stale().map((r) => [r.id, r.of, r.dark]), [['color-accent', undefined, true], ['color-focus', 'color-accent', true]]);
  });
  test('a light change is reported once, not again for dark', () => {
    chip();
    put('tokens.json', { ...TOKENS, color: { ...TOKENS.color, bg: { $value: '#fafafa', $type: 'color' } } });
    assert.deepEqual(stale().map((r) => r.text), ['Token --color-bg changed from #ffffff to #fafafa']);
  });
});

describe('what changed, in sentences', () => {
  const lines = (before, after) => tokenChanges(JSON.stringify(before), JSON.stringify(after));
  test('light changes first and worded as before, then dark values added, changed and removed', () => {
    assert.deepEqual(lines(TOKENS, DARK_TOKENS), ['Adds token color-neutral-900: #17171a', 'Adds token color-link: {color.accent}', 'Adds dark value of token color-accent: #60a5fa', 'Adds dark value of token color-bg: {color.neutral.900}']);
    const moved = { ...DARK_TOKENS, color: { ...DARK_TOKENS.color, bg: { ...DARK_TOKENS.color.bg, $extensions: dark('#000000') }, accent: TOKENS.color.accent } };
    assert.deepEqual(lines(DARK_TOKENS, moved), ['Removes dark value of token color-accent', 'Changes dark value of token color-bg: {color.neutral.900} to #000000']);
    assert.deepEqual(lines(TOKENS, TOKENS), []);
  });
});

describe('the agent sets dark values with its patch', () => {
  test('"dark" is keyed by path: a string sets, null removes, and a token added in the same patch can have one', () => {
    const next = applyTokensPatch(TOKENS, { $patch: true, set: { 'color.ink': { $value: '#111111', $type: 'color' } }, dark: { 'color.bg': '#101012', 'color.ink': '#f5f5f5' } });
    assert.deepEqual(next.color.bg, { $value: '#ffffff', $type: 'color', $extensions: { mode: { dark: '#101012' } } });
    assert.equal(S.darkOf(next.color.ink), '#f5f5f5');
    assert.equal(S.darkOf(applyTokensPatch(next, { $patch: true, dark: { 'color.bg': null } }).color.bg), undefined);
    assert.equal(TOKENS.color.bg.$extensions, undefined);
  });
  test('a dark value for something that is not a token, or that is not text, is refused', () => {
    assert.throws(() => applyTokensPatch(TOKENS, { $patch: true, dark: { 'color.nope': '#000' } }), /not a token/);
    assert.throws(() => applyTokensPatch(TOKENS, { $patch: true, dark: { 'color.blue': '#000' } }), /not a token/);
    assert.throws(() => applyTokensPatch(TOKENS, { $patch: true, dark: { 'color.bg': 3 } }), /not text/);
  });
});

describe('what the prompts say', () => {
  test('the designer is told where the light and dark values are, and never to write a dark value', () => {
    put('tokens.json', DARK_TOKENS);
    const text = buildPrompt({ kind: 'component', name: 'Chip', brief: 'x', index: 0, count: 1 });
    assert.match(text, /tokens\.css in the workspace lists every one with its light and dark value and what it is for, one per line\.[^]*Flipbook switches themes itself, so never write a dark value\./);
    assert.doesNotMatch(text, /\| dark:/, 'values are read from tokens.css, not pasted');
  });
  test('without dark values the prompt does not mention dark in its token list', () => {
    for (const text of [buildPrompt({ kind: 'component', name: 'Chip', brief: 'x', index: 0, count: 1 })]) assert.doesNotMatch(text, /\| dark:/);
  });
});
