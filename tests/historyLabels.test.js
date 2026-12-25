import './setup.js';
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { rulesLabel, specLabel, tokensLabel } from '../server/history/labels.js';

const spec = {
  examples: [
    { id: 'teal', label: 'Teal', props: { tone: 'teal', children: 'New' } },
    { id: 'long', label: 'Long label', props: { children: 'A very long label' } },
  ],
  states: [
    { id: 'default', label: 'Default' },
    { id: 'hover', label: 'Hover', via: { pseudo: 'hover' } },
  ],
  transitions: [{ from: 'default', to: 'hover', trigger: 'Pointer enters' }],
  layout: { default: { x: 0, y: 0 } },
};

describe('a change to a component', () => {
  test('names the example and the props that changed', () => {
    const examples = [{ ...spec.examples[0], props: { tone: 'teal', children: 'Fresh' } }, spec.examples[1]];
    assert.equal(specLabel('Badge', spec, { examples }), "Changed Teal's children in Badge");
  });
  test('a label, an added and a removed example', () => {
    assert.equal(specLabel('Badge', spec, { examples: [{ ...spec.examples[0], label: 'Teal tone' }, spec.examples[1]] }), 'Renamed example "Teal" to "Teal tone" in Badge');
    assert.equal(specLabel('Badge', spec, { examples: [...spec.examples, { id: 'x', label: 'Empty' }] }), 'Added example "Empty" to Badge');
    assert.equal(specLabel('Badge', spec, { examples: [spec.examples[0]] }), 'Removed example "Long label" from Badge');
  });
  test('states, transitions, purpose and app shell', () => {
    assert.equal(specLabel('Badge', spec, { states: [spec.states[0], { ...spec.states[1], via: { pseudo: 'focus-visible' } }] }), 'Changed how Hover is reached in Badge');
    assert.equal(specLabel('Badge', spec, { transitions: [{ ...spec.transitions[0], trigger: 'Mouse over' }] }), 'Changed the transition Default to Hover in Badge');
    assert.equal(specLabel('Badge', spec, { description: 'A small status label' }), 'Changed what Badge is for');
    assert.equal(specLabel('Badge', spec, { shell: { name: 'AppFrame', props: {} } }), 'Changed the app shell of Badge');
    assert.equal(specLabel('Badge', spec, { states: spec.states, specDirty: true }), 'Changed Badge');
  });
  test('several changes: the first, and how many more', () => {
    const examples = [{ ...spec.examples[0], label: 'Teal tone', props: { tone: 'blue', children: 'New' } }, spec.examples[1]];
    assert.equal(specLabel('Badge', spec, { examples }), 'Renamed example "Teal" to "Teal tone" in Badge, and 1 more change');
  });
  test('nothing that can be named: the component', () => {
    assert.equal(specLabel('Badge', spec, {}), 'Changed Badge');
  });
});

describe('tokens and rules', () => {
  const tokens = [{ path: 'color.accent', value: '#06c' }, { path: 'color.bg', value: '#fff' }];
  test('the tokens that changed', () => {
    assert.equal(tokensLabel(tokens, [{ path: 'color.accent', value: '#0a7' }, tokens[1]]), 'Changed token color.accent');
    assert.equal(tokensLabel(tokens, [{ path: 'color.accent', value: '#0a7' }, { path: 'color.bg', value: '#000' }]), 'Changed tokens color.accent, color.bg');
    assert.equal(tokensLabel(tokens, [...tokens, { path: 'color.teal.700', value: '#075' }]), 'Added token color.teal.700');
    assert.equal(tokensLabel(tokens, [tokens[0]]), 'Removed token color.bg');
    assert.equal(tokensLabel(tokens, [{ ...tokens[0], dark: '#4af' }, tokens[1]]), 'Changed token color.accent');
  });
  test('the rule by its title', () => {
    const rules = [{ id: 'r1', title: 'Confirm destructive actions', rule: 'Ask first.', scope: 'all' }];
    assert.equal(rulesLabel(rules, [{ ...rules[0], rule: 'Always ask first.' }]), 'Changed the rule "Confirm destructive actions"');
    assert.equal(rulesLabel(rules, [...rules, { id: 'r2', title: 'Empty states', rule: 'Say what to do.', scope: 'component' }]), 'Added the rule "Empty states"');
    assert.equal(rulesLabel(rules, []), 'Removed the rule "Confirm destructive actions"');
  });
});
