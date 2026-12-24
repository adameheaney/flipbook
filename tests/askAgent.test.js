import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { buildPrompt, openText, pickText, screenName } from '../src/askAgent.ts';

const names = {
  flavor: (id) => ({ editorial: 'Editorial', brutalist: 'Brutalist' })[id] || id,
  library: (id) => ({ 'base-ui': 'Base UI', shadcn: 'shadcn/ui' })[id] || id,
  reference: (id) => ({ spotify: 'Spotify', linear: 'Linear' })[id] || id,
  pattern: (id) => ({ 'page-drop': 'Page drop', 'toast-stack': 'Stacked toasts' })[id] || id,
};
const base = { request: '', open: null, picks: [], attached: [], names };

describe('the prompt for the person to paste', () => {
  test('a request alone: the opening line and the request, nothing else', () => {
    assert.equal(buildPrompt({ ...base, request: '  Make the header calmer.  ' }), 'Use the Flipbook MCP tools for this.\n\nMake the header calmer.');
  });

  test('every line that applies, in order', () => {
    const text = buildPrompt({
      ...base,
      request: 'Try a few directions for the card.',
      open: { kind: 'component', name: 'Button', round: 'r12' },
      picks: [
        { runId: 'r12', variant: 'b', note: 'Keep the border' },
        { runId: 'r12', variant: 'c', note: '  ' },
      ],
      attached: [
        { kind: 'flavor', name: 'editorial' },
        { kind: 'flavor', name: 'brutalist' },
        { kind: 'count', name: '3' },
        { kind: 'component', name: 'Card' },
        { kind: 'page', name: 'Checkout' },
        { kind: 'shell', name: 'AppFrame' },
      ],
    });
    assert.equal(
      text,
      [
        'Use the Flipbook MCP tools for this.',
        '',
        'Try a few directions for the card.',
        '',
        'Open in Flipbook: component Button (round r12).',
        'My picks on the canvas, with my notes (refine them with usePicks: true):',
        '- B of round r12: Keep the border',
        '- C of round r12: (no note)',
        'Flavors: Editorial (editorial), Brutalist (brutalist). Pass these ids as flavors.',
        'Directions: 3.',
        'Built from: component Card, scene Checkout, app shell AppFrame.',
      ].join('\n'),
    );
  });

  test('one flavor reads as one', () => {
    const text = buildPrompt({ ...base, request: 'x', attached: [{ kind: 'flavor', name: 'editorial' }] });
    assert.match(text, /^Flavor: Editorial \(editorial\)\. Pass this id as flavors\.$/m);
  });

  test('libraries and references get their own lines, after flavors', () => {
    const text = buildPrompt({ ...base, request: 'x', attached: [{ kind: 'reference', name: 'spotify' }, { kind: 'library', name: 'base-ui' }, { kind: 'reference', name: 'linear' }] });
    assert.equal(
      text,
      ['Use the Flipbook MCP tools for this.', '', 'x', '', 'Library: Base UI (base-ui). Pass this id as libraries.', 'References: Spotify (spotify), Linear (linear). Pass these ids as references.'].join('\n'),
    );
    const mixed = buildPrompt({ ...base, attached: [{ kind: 'library', name: 'base-ui' }, { kind: 'flavor', name: 'editorial' }, { kind: 'library', name: 'shadcn' }] });
    assert.match(mixed, /^Flavor: Editorial \(editorial\)\. Pass this id as flavors\.\nLibraries: Base UI \(base-ui\), shadcn\/ui \(shadcn\)\. Pass these ids as libraries\.$/m);
    assert.match(buildPrompt({ ...base, attached: [{ kind: 'reference', name: 'spotify' }] }), /^Reference: Spotify \(spotify\)\. Pass this id as references\.$/m);
  });

  test('patterns get their own line, after references', () => {
    const text = buildPrompt({ ...base, request: 'x', attached: [{ kind: 'pattern', name: 'page-drop' }, { kind: 'reference', name: 'spotify' }] });
    assert.equal(text, ['Use the Flipbook MCP tools for this.', '', 'x', '', 'Reference: Spotify (spotify). Pass this id as references.', 'Pattern: Page drop (page-drop). Pass this id as patterns.'].join('\n'));
    const two = buildPrompt({ ...base, attached: [{ kind: 'pattern', name: 'page-drop' }, { kind: 'pattern', name: 'toast-stack' }] });
    assert.match(two, /^Patterns: Page drop \(page-drop\), Stacked toasts \(toast-stack\)\. Pass these ids as patterns\.$/m);
    assert.match(buildPrompt({ ...base, attached: [{ kind: 'pattern', name: 'mine-1' }] }), /^Pattern: mine-1 \(mine-1\)\./m);
  });

  test('a flavor the catalog does not know is named by its id', () => {
    const text = buildPrompt({ ...base, attached: [{ kind: 'flavor', name: 'mine-1' }] });
    assert.match(text, /Flavor: mine-1 \(mine-1\)\./);
  });

  test('no request: the context still goes, without an empty paragraph', () => {
    assert.equal(buildPrompt({ ...base, open: { screen: 'tokens' } }), 'Use the Flipbook MCP tools for this.\n\nOpen in Flipbook: the Tokens screen.');
  });

  test('"Let your agent decide" (0 directions) adds no line', () => {
    assert.doesNotMatch(buildPrompt({ ...base, request: 'x', attached: [{ kind: 'count', name: '0' }] }), /Directions/);
  });
});

describe('the words for what is open and picked', () => {
  test('an item with and without a round, and the stored kinds in the words people use', () => {
    assert.equal(openText({ kind: 'page', name: 'Checkout' }), 'scene Checkout');
    assert.equal(openText({ kind: 'shell', name: 'AppFrame', round: 'r3', variant: 'a' }), 'app shell AppFrame (round r3, variant A)');
  });

  test('screens', () => {
    assert.equal(openText({ screen: 'home' }), 'the Activity screen');
    assert.equal(openText({ screen: 'shells' }), 'the App shells screen');
    assert.equal(screenName('colors'), 'Colors');
  });

  test('a pick of an earlier version', () => {
    assert.equal(pickText({ runId: 'version', variant: 'v3', note: '' }), 'version 3');
    assert.equal(pickText({ runId: 'r9', variant: 'a', note: '' }), 'A of round r9');
  });
});
