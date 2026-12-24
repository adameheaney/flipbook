import { ROOT, put, resetRoot } from './setup.js';
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as S from '../server/store.js';
import * as V from '../server/versions.js';
import * as G from '../server/rounds/generate.js';
import { personSpec } from '../server/rounds/personExamples.js';

const PROPS = [{ name: 'tone', type: 'string' }, { name: 'label', type: 'string' }];
const NEUTRAL = { id: 'neutral', label: 'Neutral', kind: 'use', props: {}, when: 'Most of the time.' };
const OURS = { id: 'ours', label: 'Ours', kind: 'use', props: { tone: 'warm', label: 'Hi' }, when: 'On Mondays.' };

const specOf = () => S.getArtifact('component', 'Chip').spec;
const examples = () => specOf().examples;
const byId = (id) => examples().find((e) => e.id === id);
const add = (...list) => S.savePersonSpec('component', 'Chip', { examples: [...examples(), ...list] });

function start() {
  return G.startRun({ kind: 'component', name: 'Chip', brief: 'b', count: 2 }).id;
}

function write(runId, x, spec = {}) {
  put(`runs/${runId}/${x}/Chip.tsx`, `import './Chip.css';\nexport function Chip() { return <b className="ds-chip">${x}</b>; }\n`);
  put(`runs/${runId}/${x}/Chip.demo.tsx`, `import { Chip } from './Chip';\nexport default function Demo(props) { return <Chip {...props} />; }\n`);
  put(`runs/${runId}/${x}/Chip.css`, '.ds-chip { color: var(--color-text); }\n');
  put(`runs/${runId}/${x}/spec.json`, { description: 'A chip.', props: PROPS, examples: [NEUTRAL], states: [{ id: 'default', label: 'Default', via: {} }], transitions: [], ...spec });
  S.forget();
  G.finishAgentVariant(runId, x, { notes: 'Plain: a chip.' });
}

beforeEach(() => {
  resetRoot();
  for (const f of ['versions', 'decisions.jsonl']) fs.rmSync(path.join(ROOT, f), { recursive: true, force: true });
  S.forget();
  V.forgetSyncs();
  S.createArtifact('component', 'Chip', 'A chip.');
  const first = start();
  write(first, 'a');
  S.approveVariant(first, 'a');
});

describe('marking what the person adds or changes', () => {
  test('a new or changed example is marked, an untouched one is not, whatever order its fields come in', () => {
    const shuffled = Object.fromEntries(Object.entries(NEUTRAL).reverse());
    S.savePersonSpec('component', 'Chip', { examples: [{ ...shuffled, by: 'person' }, OURS] });
    assert.equal('by' in byId('neutral'), false);
    assert.equal(byId('ours').by, 'person');
    S.savePersonSpec('component', 'Chip', { examples: [{ ...NEUTRAL, when: 'Always.' }, OURS] });
    assert.equal(byId('neutral').by, 'person');
    assert.equal(byId('ours').by, 'person');
  });

  test('a change to something else leaves the examples as they are, and a null shell is taken out', () => {
    const before = { examples: [NEUTRAL], shell: { name: 'App' } };
    assert.deepEqual(personSpec(before, { description: 'x' }).examples, [NEUTRAL]);
    S.savePersonSpec('component', 'Chip', { shell: null });
    assert.equal('shell' in specOf(), false);
  });

  test('the mark alone is no change to the design', () => {
    const [, hash] = [V.sync('component', 'Chip'), V.list('component', 'Chip').versions.length];
    const spec = specOf();
    S.saveSpec('component', 'Chip', { ...spec, examples: spec.examples.map((e) => ({ ...e, by: 'person' })) });
    V.sync('component', 'Chip');
    assert.equal(V.list('component', 'Chip').versions.length, hash);
    assert.deepEqual(S.designOf(specOf()), S.designOf(spec));
    assert.equal(S.getArtifact('component', 'Chip').stale.length, 0);
    assert.equal(specOf().specDirty, false);
  });
});

describe('a redraw', () => {
  test("carries over the person's example the agent left out, marked, and does not count the checks as current", () => {
    add(OURS);
    const id = start();
    write(id, 'a');
    const run = S.getStoredRun(id);
    Object.assign(run.variants[0], { checked: 5, checkedTokens: S.checkBasis() });
    S.saveStoredRun(run);
    assert.deepEqual(S.approveVariant(id, 'a').carried, ['ours']);
    assert.deepEqual(examples(), [NEUTRAL, { ...OURS, by: 'person' }]);
    assert.equal(S.checksState('component', 'Chip').current, false);
  });

  test('leaves out props the new design no longer takes', () => {
    add(OURS);
    const id = start();
    write(id, 'a', { props: [PROPS[1]] });
    S.approveVariant(id, 'a');
    assert.deepEqual(byId('ours').props, { label: 'Hi' });
  });

  test('does not bring back one the person removed, even when the variant has it', () => {
    add(OURS);
    const id = start();
    write(id, 'a', { examples: [NEUTRAL, OURS] });
    write(id, 'b');
    S.savePersonSpec('component', 'Chip', { examples: [NEUTRAL] });
    S.approveVariant(id, 'a');
    assert.deepEqual(examples(), [NEUTRAL]);
    G.useOption(id, 'b');
    assert.deepEqual(examples(), [NEUTRAL]);
  });

  test('keeps one the agent reworked, still marked, and one the person changed after the round started as the person left it', () => {
    add(OURS);
    const id = start();
    write(id, 'a', { examples: [NEUTRAL, { ...OURS, when: 'On any day.' }] });
    write(id, 'b', { examples: [NEUTRAL, { ...OURS, when: 'On any day.' }] });
    S.approveVariant(id, 'a');
    assert.deepEqual(byId('ours'), { ...OURS, when: 'On any day.', by: 'person' });
    S.savePersonSpec('component', 'Chip', { examples: [NEUTRAL, { ...OURS, when: 'On Fridays.' }] });
    G.useOption(id, 'b');
    assert.equal(byId('ours').when, 'On Fridays.');
  });

  test('the agent can neither set the mark nor take it off', () => {
    add(OURS);
    const id = start();
    write(id, 'a', { examples: [{ ...NEUTRAL, by: 'person' }, OURS] });
    assert.deepEqual(S.readJson(path.join(S.variantDir(id, 'a'), 'spec.json'), null).examples, [NEUTRAL, { ...OURS, by: 'person' }]);
    S.approveVariant(id, 'a');
    assert.deepEqual(examples(), [NEUTRAL, { ...OURS, by: 'person' }]);
  });

  test('restoring a version keeps the marks', () => {
    add(OURS);
    V.sync('component', 'Chip');
    const id = start();
    write(id, 'a', { examples: [NEUTRAL, OURS, { ...NEUTRAL, id: 'other', label: 'Other' }] });
    S.approveVariant(id, 'a');
    V.sync('component', 'Chip');
    const { versions } = V.list('component', 'Chip');
    V.restore('component', 'Chip', versions[1].id);
    assert.deepEqual(examples(), [NEUTRAL, { ...OURS, by: 'person' }]);
  });
});
