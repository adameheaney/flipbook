import { CONFIG_DIR, put, read, resetRoot } from './setup.js';
import { beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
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
const MAYBE = 'Component Card changed, and this scene may look different';
const checksOf = (name) => read(`pages/${name}/checks.json`);
const onMachine = (name) => {
  process.env.FLIPBOOK_CONFIG_DIR = path.join(CONFIG_DIR, name);
};

describe('a component changed under an approved scene', () => {
  beforeEach(() => {
    resetRoot();
    fs.rmSync(CONFIG_DIR, { recursive: true, force: true });
    onMachine('here');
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
    assert.deepEqual(marks('Home'), [MAYBE], 'still marked until it is drawn again');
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
    assert.deepEqual(marks('Home'), ['Component Card is gone, and this scene uses it'], 'also once it was drawn without them');
  });

  test('is said at once when nothing can draw the scene again', () => {
    S.setRedraws(null);
    component('Card', 'two', ['Badge']);
    assert.deepEqual(marks('Home'), [MAYBE]);
  });

  test('is said when the scene could not be drawn', () => {
    draw('Home', 'a');
    component('Card', 'two', ['Badge']);
    draw('Home', undefined);
    assert.deepEqual(marks('Home'), [MAYBE]);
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

  const swap = (imports) => put('pages/Home/Home.tsx', `${imports.map((n) => `import { ${n} } from '@ds/${n}/${n}';\n`).join('')}export const Home = () => <main id="now" />;\n`);

  test('a scene whose own code changed is compared with what it uses now', () => {
    draw('Home', 'a');
    swap(['Card', 'Other']);
    draw('Home', 'b');
    assert.deepEqual(marks('Home'), []);
    component('Card', 'two', ['Badge']);
    draw('Home', 'b');
    assert.deepEqual(marks('Home'), [], 'a shared one that made no difference');
    component('Other', 'two');
    draw('Home', 'c');
    assert.deepEqual(marks('Home'), ['Component Other changed, and this scene uses it'], 'one the approval did not know');
    swap(['Badge']);
    assert.deepEqual(marks('Home'), [], 'one it no longer uses');
    draw('Home', 'd');
    component('Card', 'three', ['Badge']);
    assert.deepEqual(marks('Home'), []);
    assert.ok(!due().includes('Home'));
  });

  test('a mark stays when the scene is edited and the component is still another', () => {
    draw('Home', 'a');
    component('Card', 'two', ['Badge']);
    draw('Home', 'b');
    swap(['Card', 'Other']);
    draw('Home', 'c');
    assert.deepEqual(marks('Home'), [CARD]);
  });

  test('another machine keeps the verdicts, learns its own looks and writes nothing', () => {
    draw('Home', 'a');
    component('Card', 'two', ['Badge']);
    draw('Home', 'a');
    const committed = checksOf('Home');
    assert.doesNotMatch(committed, /look/);
    onMachine('there');
    assert.deepEqual(marks('Home'), []);
    assert.ok(due().includes('Home'), 'drawn once there');
    draw('Home', 'c');
    assert.ok(!due().includes('Home'));
    assert.deepEqual(marks('Home'), []);
    assert.equal(checksOf('Home'), committed, 'not a byte changed in the workspace');
    component('Card', 'three', ['Badge']);
    draw('Home', 'c');
    assert.deepEqual(marks('Home'), []);
    component('Card', 'four', ['Badge']);
    draw('Home', 'd');
    assert.deepEqual(marks('Home'), [CARD]);
    const marked = checksOf('Home');
    onMachine('here');
    assert.deepEqual(marks('Home'), [CARD]);
    draw('Home', 'e');
    assert.deepEqual(marks('Home'), [CARD]);
    assert.equal(checksOf('Home'), marked);
  });

  test('the first drawing after an update writes the same on two machines that find the same', () => {
    const found = [{ rule: 'overflow', text: 'The total runs out of its frame' }];
    S.saveChecks('page', 'Home', found, true);
    const before = JSON.parse(checksOf('Home'));
    assert.equal(before.drawn, undefined);
    const learned = ['here', 'there'].map((machine) => {
      put('pages/Home/checks.json', JSON.stringify({ ...before, at: '2026-01-01T00:00:00.000Z' }, null, 2) + '\n');
      onMachine(machine);
      assert.ok(due().includes('Home'));
      recordChecks({ kind: 'page', name: 'Home', findings: found, look: machine, against: S.checkInputs('page', 'Home') });
      assert.ok(!due().includes('Home'));
      return checksOf('Home');
    });
    assert.equal(learned[0], learned[1], 'two machines that update on their own write the same');
    const { drawn, ...rest } = JSON.parse(learned[0]);
    assert.ok(drawn);
    assert.deepEqual(rest, { ...before, at: '2026-01-01T00:00:00.000Z' });
  });

  test('the first drawing on a machine writes what it finds, and clears what is no longer so', () => {
    S.saveChecks('page', 'Home', [{ rule: 'render-error', text: 'It took too long' }], true);
    recordChecks({ kind: 'page', name: 'Home', findings: [{ rule: 'overflow', text: 'Too wide' }], look: 'a', against: S.checkInputs('page', 'Home') });
    assert.deepEqual(JSON.parse(checksOf('Home')).findings, [{ rule: 'overflow', text: 'Too wide' }]);
    onMachine('there');
    draw('Home', 'c');
    assert.deepEqual(JSON.parse(checksOf('Home')).findings, []);
  });

  test('a file with Windows line endings is not written again for nothing', () => {
    draw('Home', 'a');
    const committed = checksOf('Home').replaceAll('\n', '\r\n');
    put('pages/Home/checks.json', committed);
    onMachine('there');
    draw('Home', 'c');
    assert.equal(checksOf('Home'), committed);
  });

  test('other line endings are not a change', () => {
    draw('Home', 'a');
    const committed = checksOf('Home');
    onMachine('there');
    for (const f of ['components/Card/Card.tsx', 'components/Badge/Badge.tsx', 'pages/Home/Home.tsx']) put(f, read(f).replaceAll('\n', '\r\n'));
    assert.deepEqual(marks('Home'), []);
    draw('Home', 'c');
    assert.deepEqual(marks('Home'), []);
    assert.equal(checksOf('Home'), committed);
  });

  test('going back with one of two changed components is still compared', () => {
    draw('Home', 'a');
    component('Card', 'two', ['Badge']);
    component('Badge', 'two');
    draw('Home', 'a');
    component('Card', 'one', ['Badge']);
    draw('Home', 'b');
    assert.deepEqual(marks('Home'), [CARD]);
  });

  test('the look that was fine is never forgotten, also not when a drawing fails', () => {
    draw('Home', 'a');
    draw('Home', undefined);
    for (let i = 0; i < 12; i++) {
      component('Card', `v${i}`, ['Badge']);
      draw('Home', `look${i}`);
    }
    component('Card', 'fixed', ['Badge']);
    draw('Home', 'a');
    assert.deepEqual(marks('Home'), []);
  });

  test('a new name right after a review keeps the look that was reviewed', () => {
    draw('Home', 'a');
    component('Card', 'two', ['Badge']);
    draw('Home', 'b');
    S.markReviewed('page', 'Home');
    A.renameArtifact('component', 'Badge', 'Pill');
    component('Card', 'three', ['Pill']);
    draw('Home', 'b');
    assert.deepEqual(marks('Home'), []);
    component('Card', 'four', ['Pill']);
    draw('Home', 'a');
    assert.deepEqual(marks('Home'), [CARD]);
  });

  test('a component that changed before the approved scene was first drawn is said as unknown', () => {
    component('Card', 'two', ['Badge']);
    assert.deepEqual(marks('Home'), [], 'waiting to be drawn');
    draw('Home', 'a');
    assert.deepEqual(marks('Home'), [MAYBE]);
    S.markReviewed('page', 'Home');
    component('Card', 'three', ['Badge']);
    draw('Home', 'a');
    assert.deepEqual(marks('Home'), []);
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
  const looks = new Map();
  const step = (prev, parts, look, built) => {
    const next = nextDrawn(prev, { code: 'x', parts, missing: [] }, { look, built, lookOf: (id) => looks.get(id) });
    looks.set(next.last.id, look);
    return next;
  };
  const changed = (built, drawn, parts) => changedParts(built, drawn, { hashOf: (n) => parts[n] ?? null, now: () => ({ parts, missing: [] }), willRedraw: () => false }).names;
  beforeEach(() => looks.clear());

  test('a change around the components, such as a token, is not blamed on them', () => {
    let kept = step(null, one, 'a', one);
    kept = step(kept, two, 'a', one);
    kept = step(kept, two, 'b', one);
    assert.deepEqual(changed(one, kept, two), []);
    assert.deepEqual([kept.base, looks.get(kept.id)], [two, 'b']);
  });

  test('after a review, what was reviewed is what later drawings are compared with', () => {
    let kept = step(null, one, 'a', one);
    kept = step(kept, two, 'b', one);
    assert.deepEqual(changed(one, kept, two), ['Card']);
    assert.deepEqual(changed(two, kept, two), []);
    const three = { Card: 'c3' };
    assert.deepEqual(changed(two, step(kept, three, 'b', two), three), []);
    assert.deepEqual(changed(two, step(kept, three, 'a', two), three), ['Card']);
  });
});
