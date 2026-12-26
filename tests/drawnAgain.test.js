import { put, resetRoot } from './setup.js';
import { beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as S from '../server/store.js';
import * as A from '../server/artifacts.js';
import * as H from '../server/history/history.js';
import { recordChecks } from '../server/rounds/generate.js';
import { changedParts, nextDrawn } from '../server/store/drawn.js';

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

  test('a later version that draws it as approved takes the mark away', () => {
    draw('Home', 'a');
    component('Card', 'two', ['Badge']);
    draw('Home', 'b');
    component('Card', 'three', ['Badge']);
    assert.deepEqual(marks('Home'), [CARD], 'still marked until it is drawn again');
    draw('Home', 'a');
    assert.deepEqual(marks('Home'), []);
  });

  test('a component saved again while the scene is drawn loses nothing', () => {
    draw('Home', 'a');
    component('Card', 'two', ['Badge']);
    const against = S.checkInputs('page', 'Home');
    component('Card', 'three', ['Badge']);
    recordChecks({ kind: 'page', name: 'Home', findings: [], look: 'b', against });
    assert.deepEqual(marks('Home'), []);
    assert.ok(due().includes('Home'));
    draw('Home', 'a');
    assert.deepEqual(marks('Home'), []);
  });

  test('a change that made no difference is not brought back by a failed drawing, a new name or an edit of the scene', () => {
    draw('Home', 'a');
    component('Card', 'two', ['Badge']);
    draw('Home', 'a');
    draw('Home', undefined);
    assert.deepEqual(marks('Home'), []);
    A.renameArtifact('component', 'Badge', 'Pill');
    assert.deepEqual(marks('Home'), []);
    put('pages/Home/Home.css', 'main { color: red }');
    assert.deepEqual(marks('Home'), []);
    draw('Home', 'c');
    assert.deepEqual(marks('Home'), []);
  });

  test('is drawn again when only its look in dark or its examples changed, so that is not blamed on a component', () => {
    draw('Home', 'a');
    assert.ok(!due().includes('Home'));
    S.saveSpec('page', 'Home', { ...S.getArtifact('page', 'Home').spec, examples: [{ id: 'full', label: 'Full', props: {} }] });
    assert.ok(due().includes('Home'));
    draw('Home', 'b');
    component('Card', 'two', ['Badge']);
    draw('Home', 'b');
    assert.deepEqual(marks('Home'), []);
  });

  test('a new name in the middle of it keeps what is known', () => {
    draw('Home', 'a');
    component('Card', 'two', ['Badge']);
    A.renameArtifact('component', 'Badge', 'Pill');
    draw('Home', 'a');
    assert.deepEqual(marks('Home'), [], 'a change that made no difference');
    component('Card', 'three', ['Pill']);
    draw('Home', 'b');
    A.renameArtifact('component', 'Card', 'Tile');
    component('Tile', 'four', ['Pill']);
    draw('Home', 'a');
    assert.deepEqual(marks('Home'), [], 'a fix after the new name');
  });

  test('a new name also reaches the list of what the scene uses', () => {
    S.saveSpec('page', 'Home', { ...S.getArtifact('page', 'Home').spec, uses: { components: ['Card', 'Badge'] } });
    draw('Home', 'a');
    A.renameArtifact('component', 'Card', 'Tile');
    const { spec } = S.getArtifact('page', 'Home');
    assert.deepEqual(spec.uses.components, ['Tile', 'Badge']);
    assert.deepEqual(Object.keys(spec.builtAgainst.components).sort(), ['Badge', 'Tile']);
  });

  test('Undo of a new name keeps what is known, and so does a review right after one', async () => {
    draw('Home', 'a');
    component('Card', 'two', ['Badge']);
    draw('Home', 'a');
    await H.track('Renamed', () => A.renameArtifact('component', 'Card', 'Tile'));
    draw('Home', 'a');
    const undone = await H.undo();
    assert.ok(undone);
    draw('Home', 'a');
    assert.deepEqual(marks('Home'), [], 'after Undo');
    A.renameArtifact('component', 'Card', 'Tile');
    S.markReviewed('page', 'Home');
    component('Tile', 'three', ['Badge']);
    draw('Home', 'a');
    assert.deepEqual(marks('Home'), [], 'after a review');
  });

  test('going back to the exact approved code is never a change', () => {
    draw('Home', 'a');
    component('Card', 'two', ['Badge']);
    draw('Home', 'a');
    component('Card', 'one', ['Badge']);
    S.setRedraws(null);
    assert.deepEqual(marks('Home'), []);
    draw('Home', 'c');
    assert.deepEqual(marks('Home'), []);
  });

  test('a mark put back after a review names what it named before', () => {
    const { components: _none, ...older } = S.getArtifact('page', 'Home').spec.builtAgainst;
    S.saveSpec('page', 'Home', { ...S.getArtifact('page', 'Home').spec, builtAgainst: older });
    draw('Home', 'a');
    component('Card', 'two', ['Badge']);
    draw('Home', 'b');
    S.markReviewed('page', 'Home');
    draw('Home', 'b');
    assert.deepEqual(marks('Home'), []);
    S.reopenReview('page', 'Home');
    assert.deepEqual(marks('Home'), [CARD]);
  });

  test('a component that is gone is said at once', () => {
    draw('Home', 'a');
    fs.rmSync(S.artifactDir('component', 'Badge'), { recursive: true });
    S.forget(S.artifactDir('component', 'Badge'));
    assert.deepEqual(marks('Home'), ['Component Badge is gone, and this scene uses it']);
    fs.rmSync(S.artifactDir('component', 'Card'), { recursive: true });
    S.forget(S.artifactDir('component', 'Card'));
    draw('Home', undefined);
    assert.equal(marks('Home').length, 2, 'also once it was drawn without them');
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
    put('pages/Home/Home.css', 'main { color: red }');
    draw('Home', 'c');
    assert.deepEqual(marks('Home'), [CARD], 'an edit of the scene does not take it away');
  });

  test('a new name marks nothing, and a mark that was there stays', () => {
    draw('Home', 'a');
    A.renameArtifact('component', 'Badge', 'Pill');
    assert.deepEqual(marks('Home'), []);
    assert.deepEqual(Object.keys(S.getArtifact('page', 'Home').spec.builtAgainst.components).sort(), ['Card', 'Pill']);
    component('Card', 'three', ['Pill']);
    draw('Home', 'c');
    A.renameArtifact('component', 'Card', 'Tile');
    assert.deepEqual(marks('Home'), ['Component Tile changed, and this scene uses it']);
    draw('Home', 'c');
    assert.deepEqual(marks('Home'), ['Component Tile changed, and this scene uses it']);
  });
});

describe('what is remembered of a drawing', () => {
  const one = { Card: 'c1' };
  const two = { Card: 'c2' };
  const at = (parts) => (n) => parts[n] ?? null;
  const no = () => false;

  test('a change around the components, such as a token, is not blamed on them', () => {
    let kept = nextDrawn(null, { parts: one, look: 'a', built: one });
    kept = nextDrawn(kept, { parts: two, look: 'a', built: one });
    kept = nextDrawn(kept, { parts: two, look: 'b', built: one });
    assert.deepEqual(changedParts(one, kept, at(two), no), []);
    assert.deepEqual([kept.base, kept.look], [two, 'b']);
  });

  test('after a review, what was reviewed is what later drawings are compared with', () => {
    let kept = nextDrawn(null, { parts: one, look: 'a', built: one });
    kept = nextDrawn(kept, { parts: two, look: 'b', built: one });
    assert.deepEqual(changedParts(one, kept, at(two), no), ['Card']);
    assert.deepEqual(changedParts(two, kept, at(two), no), []);
    const three = { Card: 'c3' };
    assert.deepEqual(changedParts(two, nextDrawn(kept, { parts: three, look: 'b', built: two }), at(three), no), []);
    assert.deepEqual(changedParts(two, nextDrawn(kept, { parts: three, look: 'a', built: two }), at(three), no), ['Card']);
  });
});
