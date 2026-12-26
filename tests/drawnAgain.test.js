import { put, resetRoot } from './setup.js';
import { beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../server/store.js';
import * as A from '../server/artifacts.js';
import { recordChecks } from '../server/rounds/generate.js';
import { changedParts, nextDrawn, partsHash } from '../server/store/drawn.js';

const component = (name, body = 'one', imports = []) => {
  const uses = imports.map((n) => `import { ${n} } from '@ds/${n}/${n}';\n`).join('');
  put(`components/${name}/${name}.tsx`, `${uses}export const ${name} = () => <i>${body}</i>;\n`);
  if (!S.listArtifacts().some((a) => a.name === name)) put(`components/${name}/spec.json`, { name, kind: 'component', status: 'approved' });
};
const scene = (name, imports) => {
  put(`pages/${name}/${name}.tsx`, `${imports.map((n) => `import { ${n} } from '@ds/${n}/${n}';\n`).join('')}export const ${name} = () => <main />;\n`);
  put(`pages/${name}/spec.json`, { name, kind: 'page', status: 'approved', builtAgainst: S.stampFor('page', S.readCode(S.artifactDir('page', name)), {}, name) });
};
const marks = (name) => S.getArtifact('page', name).stale.map((r) => r.text);
const draw = (name, look) => recordChecks({ kind: 'page', name, findings: [], look, against: S.checkInputs('page', name) });
const due = () => S.checksDue().map((d) => d.name);
const CARD = 'Component Card changed, and this scene uses it';

describe('a component changed under an approved scene', () => {
  beforeEach(() => {
    resetRoot();
    S.setRedraws(() => true);
    component('Badge');
    component('Card', 'one', ['Badge']);
    component('Other');
    scene('Home', ['Card']);
    scene('Plain', ['Other']);
  });

  test('is said once the scene draws differently, and only on scenes that use it', () => {
    assert.ok(due().includes('Home'), 'drawn once, to know how it looks now');
    draw('Home', 'a');
    draw('Plain', 'a');
    assert.ok(!due().includes('Home'));
    component('Card', 'two', ['Badge']);
    assert.deepEqual(marks('Home'), [], 'not before it is drawn again');
    assert.ok(due().includes('Home'));
    assert.deepEqual(draw('Home', 'b'), { ok: true, findings: 0, marked: true });
    assert.deepEqual(marks('Home'), [CARD]);
    assert.deepEqual(marks('Plain'), []);
    S.markReviewed('page', 'Home');
    assert.deepEqual(marks('Home'), []);
  });

  test('says nothing when the scene draws the same', () => {
    draw('Home', 'a');
    component('Card', 'two', ['Badge']);
    assert.deepEqual(draw('Home', 'a'), { ok: true, findings: 0 });
    assert.deepEqual(marks('Home'), []);
    component('Badge', 'two');
    draw('Home', 'b');
    assert.deepEqual(marks('Home'), ['Component Badge changed, and this scene uses it'], 'the one that made the difference');
  });

  test('putting the component back takes the mark away', () => {
    draw('Home', 'a');
    component('Card', 'two', ['Badge']);
    draw('Home', 'b');
    component('Card', 'one', ['Badge']);
    assert.deepEqual(marks('Home'), []);
    draw('Home', 'a');
    assert.deepEqual(marks('Home'), []);
  });

  test('is said at once when nothing can draw the scene again', () => {
    S.setRedraws(null);
    component('Card', 'two', ['Badge']);
    assert.deepEqual(marks('Home'), [CARD]);
  });

  test('is said when the scene could not be drawn', () => {
    draw('Home', 'a');
    component('Card', 'two', ['Badge']);
    draw('Home', undefined);
    assert.deepEqual(marks('Home'), [CARD]);
  });

  test('a scene approved before Flipbook kept this starts from how it is first drawn', () => {
    const { builtAgainst, ...spec } = S.getArtifact('page', 'Home').spec;
    const { components: _none, ...older } = builtAgainst;
    S.saveSpec('page', 'Home', { ...spec, builtAgainst: older });
    assert.deepEqual(marks('Home'), []);
    draw('Home', 'a');
    component('Card', 'two', ['Badge']);
    draw('Home', 'b');
    assert.deepEqual(marks('Home'), [CARD]);
  });

  test('a new name marks nothing, and a mark that was there stays', () => {
    draw('Home', 'a');
    A.renameArtifact('component', 'Badge', 'Pill');
    assert.deepEqual(marks('Home'), []);
    assert.deepEqual(Object.keys(S.getArtifact('page', 'Home').spec.builtAgainst.components).sort(), ['Card', 'Pill']);
    component('Card', 'three', ['Pill']);
    draw('Home', 'c');
    A.renameArtifact('component', 'Card', 'Tile');
    assert.deepEqual(marks('Home'), []);
    draw('Home', 'c');
    assert.deepEqual(marks('Home'), ['Component Tile changed, and this scene uses it']);
  });
});

describe('what is remembered of a drawing', () => {
  const one = { Card: 'c1' };
  const two = { Card: 'c2' };
  const at = (parts) => (n) => parts[n];
  const no = () => false;

  test('a change around the components, such as a token, is not blamed on them', () => {
    let kept = nextDrawn(null, { parts: one, look: 'a', built: one });
    kept = nextDrawn(kept, { parts: two, look: 'a', built: one });
    kept = nextDrawn(kept, { parts: two, look: 'b', built: one });
    assert.deepEqual(changedParts(one, kept, at(two), no), []);
    assert.deepEqual(kept.uses, [partsHash(one), partsHash(two)]);
  });

  test('a component that is gone counts as changed', () => {
    assert.deepEqual(changedParts(one, null, () => null, no), ['Card']);
  });
});
