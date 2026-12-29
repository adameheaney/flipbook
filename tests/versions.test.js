import { ROOT, TOKENS, STANDARDS, put, read } from './setup.js';
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as S from '../server/store.js';
import * as H from '../server/history/history.js';
import * as V from '../server/versions.js';
import { sourceText } from '../src/versions.ts';
import { freshVersions, SPEC, round, blobs, numbers, live, inApp, pause } from './fixtures/versions.js';

beforeEach(freshVersions);

describe('components', () => {
  test('a draft has no version; an approval is version 1, with where it came from', () => {
    S.createArtifact('component', 'Pill', '');
    assert.deepEqual(V.list('component', 'Pill').versions, []);
    round('r1', 'Pill', ['.a{color:red}']);
    S.approveVariant('r1', 'a');
    const { versions, head } = V.list('component', 'Pill');
    assert.equal(versions.length, 1);
    assert.equal(head, 'v1');
    assert.equal(versions[0].live, true);
    assert.equal(versions[0].label, 'Look a (variant A)');
    assert.equal(versions[0].request, 'Brief of r1');
    assert.deepEqual(versions[0].source, { type: 'approved', run: 'r1', variant: 'a' });
    assert.equal(versions[0].note, 'Look a: a note');
    assert.equal(versions[0].view, 'plain');
  });

  test('each new approval is a new version whose parent is the one it replaced; nothing new means nothing recorded', () => {
    S.createArtifact('component', 'Pill', '');
    round('r1', 'Pill', ['.a{color:red}', '.a{color:blue}']);
    S.approveVariant('r1', 'a');
    V.sync('component', 'Pill');
    V.sync('component', 'Pill');
    assert.deepEqual(numbers('component', 'Pill'), [1]);
    S.approveVariant('r1', 'b');
    const { versions } = V.list('component', 'Pill');
    assert.deepEqual(versions.map((v) => [v.n, v.parent, v.live]), [[2, 'v1', true], [1, null, false]]);
    assert.deepEqual(versions[0].changes, ['Styles changed']);
    S.markReviewed('component', 'Pill');
    assert.deepEqual(numbers('component', 'Pill'), [2, 1]);
  });

  test('approving the design an earlier version already holds makes that version current again', () => {
    S.createArtifact('component', 'Pill', '');
    round('r1', 'Pill', ['.a{color:red}', '.a{color:blue}']);
    S.approveVariant('r1', 'a');
    V.sync('component', 'Pill');
    S.approveVariant('r1', 'b');
    V.sync('component', 'Pill');
    S.approveVariant('r1', 'a');
    assert.equal(live('component', 'Pill').n, 1);
    assert.deepEqual(numbers('component', 'Pill'), [2, 1]);
  });

  test('editing examples is a version, and edits in a row stay one version', () => {
    S.createArtifact('component', 'Pill', '');
    round('r1', 'Pill', ['.a{color:red}']);
    S.approveVariant('r1', 'a');
    V.sync('component', 'Pill');
    const spec = () => S.getArtifact('component', 'Pill').spec;
    inApp(() => S.saveSpec('component', 'Pill', { ...spec(), examples: [...spec().examples, { id: 'loud', label: 'Loud', props: { tone: 'loud' } }] }));
    inApp(() => S.saveSpec('component', 'Pill', { ...spec(), examples: [...spec().examples, { id: 'quiet', label: 'Quiet', props: {} }] }));
    const { versions } = V.list('component', 'Pill');
    assert.deepEqual(versions.map((v) => v.n), [2, 1]);
    assert.equal(versions[0].source.type, 'edit');
    assert.deepEqual(versions[0].changes, ['Adds example "Loud" to Pill', 'Adds example "Quiet" to Pill']);
    assert.equal(versions[0].label, 'Added example "Loud", and 1 more');
    V.label('component', 'Pill', 'v2', { title: 'With tones', star: true });
    inApp(() => S.saveSpec('component', 'Pill', { ...spec(), description: 'Another purpose' }));
    assert.deepEqual(numbers('component', 'Pill'), [3, 2, 1]);
    assert.equal(V.list('component', 'Pill').versions[1].view, 'loud');
    assert.deepEqual(V.named().map((v) => [v.name, v.n, v.title, v.star]), [['Pill', 2, 'With tones', true]]);
  });

  test('code changed with nothing logged is a version marked as changed outside Flipbook', () => {
    S.createArtifact('component', 'Pill', '');
    round('r1', 'Pill', ['.a{color:red}']);
    S.approveVariant('r1', 'a');
    V.sync('component', 'Pill');
    S.writeText(path.join(ROOT, 'components/Pill/Pill.css'), '.a{color:green}');
    const v = live('component', 'Pill');
    assert.equal(v.n, 2);
    assert.equal(v.source.type, 'external');
    assert.equal(v.label, 'Edited outside Flipbook');
  });

  test('restore brings the files back, is a new version on top, and undo makes the replaced version current again', async () => {
    S.createArtifact('component', 'Pill', '');
    round('r1', 'Pill', ['.a{color:red}', '.a{color:blue}']);
    S.approveVariant('r1', 'a');
    V.sync('component', 'Pill');
    S.approveVariant('r1', 'b');
    V.syncAll();
    const before = blobs().length;
    const done = await H.track('Restored', () => V.restore('component', 'Pill', 'v1'));
    assert.deepEqual([done.n, done.from], [3, 1]);
    assert.equal(read('components/Pill/Pill.css'), '.a{color:red}');
    const spec = S.getArtifact('component', 'Pill').spec;
    assert.deepEqual(spec.approvedFrom, { run: 'r1', variant: 'a' });
    const { versions } = V.list('component', 'Pill');
    assert.deepEqual(versions.map((v) => [v.n, v.live, v.parent, v.source.type]), [[3, true, 'v2', 'restore'], [2, false, 'v1', 'approved'], [1, false, null, 'approved']]);
    assert.equal(versions[0].source.version, 'v1');
    assert.equal(blobs().length, before, 'a restore stores no file again');
    assert.match(read('decisions.jsonl'), /"action":"version-restored","kind":"component","name":"Pill","version":1,"as":3/);
    assert.throws(() => V.restore('component', 'Pill', 'v3'), /already the current one/);
    H.undo();
    assert.equal(read('components/Pill/Pill.css'), '.a{color:blue}');
    assert.equal(live('component', 'Pill').n, 2);
    assert.deepEqual(numbers('component', 'Pill'), [2, 1]);
    H.redo();
    assert.equal(live('component', 'Pill').n, 1);
    S.writeText(path.join(ROOT, 'components/Pill/Pill.css'), '.a{color:pink}');
    assert.equal(live('component', 'Pill').n, 4);
  });

  test('a version can be laid out as a folder, and a round can continue from it', () => {
    S.createArtifact('component', 'Pill', '');
    round('r1', 'Pill', ['.a{color:red}', '.a{color:blue}']);
    S.approveVariant('r1', 'a');
    V.sync('component', 'Pill');
    S.approveVariant('r1', 'b');
    V.sync('component', 'Pill');
    const dir = V.pickDir({ runId: V.VERSION_PICK, variant: 'v1' }, 'component', 'Pill');
    assert.equal(S.readCode(dir)['Pill.css'], '.a{color:red}');
    assert.equal(V.pickDir({ runId: 'r1', variant: 'b' }, 'component', 'Pill'), S.variantDir('r1', 'b'));
    const served = V.filesAt('versions/.view/components/Pill/v1');
    assert.equal(served.files['Pill.css'], '.a{color:red}');
    assert.equal(served.spec.examples[0].id, 'plain');
    assert.throws(() => V.filesAt('versions/.view/components/Pill/v9'), /does not exist/);
    assert.throws(() => V.filesAt('../components/Pill'), /Bad version path/);
    assert.equal(read('versions/.gitignore').includes('.view/'), true);
  });
});

describe('storage', () => {
  test('a file is stored once however many versions and components have it', () => {
    S.createArtifact('component', 'Pill', '');
    round('r1', 'Pill', ['.a{color:red}', '.a{color:blue}']);
    S.approveVariant('r1', 'a');
    V.sync('component', 'Pill');
    assert.equal(blobs().length, 4);
    S.approveVariant('r1', 'b');
    V.sync('component', 'Pill');
    assert.equal(blobs().length, 5, 'only the stylesheet differs: one more file');
    V.sync('tokens', 'tokens');
    assert.deepEqual(V.list('component', 'Pill').versions[0].kept.approvedFrom, { run: 'r1', variant: 'b' });
    assert.ok(!fs.existsSync(path.join(ROOT, 'versions/components/Pill/v1')), 'no folder of copies per version');
    const sha = V.list('component', 'Pill').versions[0].files['Pill.css'];
    assert.equal(read(`versions/blobs/${sha}.css`), '.a{color:blue}');
  });

  test('deleting a version or an item removes the files nothing else refers to', () => {
    S.createArtifact('component', 'Pill', '');
    round('r1', 'Pill', ['.a{color:red}', '.a{color:blue}', '.a{color:green}']);
    for (const letter of ['a', 'b', 'c']) {
      S.approveVariant('r1', letter);
      V.sync('component', 'Pill');
    }
    assert.equal(blobs().length, 6);
    const tokensBlob = () => blobs().filter((f) => f.endsWith('.json') && read(`versions/blobs/${f}`).includes('"color"')).length;
    assert.throws(() => V.removeVersion('component', 'Pill', 'v3'), /current one/);
    const freed = V.removeVersion('component', 'Pill', 'v2');
    assert.equal(freed.removed, 1);
    assert.equal(freed.bytes, '.a{color:blue}'.length);
    const { versions } = V.list('component', 'Pill');
    assert.deepEqual(versions.map((v) => [v.n, v.parent]), [[3, 'v1'], [1, null]]);
    V.removeItem('component', 'Pill');
    assert.equal(blobs().length - tokensBlob(), 5);
    assert.deepEqual(V.sweep(), { removed: 0, bytes: 0 });
    fs.rmSync(path.join(ROOT, 'components/Pill'), { recursive: true });
    S.forget();
    S.createArtifact('component', 'Pill', '');
    round('r2', 'Pill', ['.b{}']);
    S.approveVariant('r2', 'a');
    V.sync('component', 'Pill');
    V.removeItem('component', 'Pill');
    assert.equal(blobs().length - tokensBlob(), 6, 'the older set-aside history keeps its files');
    assert.equal(V.sweep().removed, 0);
  });

  test('an index from before blobs, with a folder of copies per version, is moved over when read', () => {
    put('components/Pill/spec.json', { ...SPEC, name: 'Pill', kind: 'component', status: 'approved' });
    put('components/Pill/Pill.tsx', 'export const Pill = 1;\n');
    put('versions/components/Pill/v1/Pill.tsx', 'export const Pill = 0;\n');
    put('versions/components/Pill/v1/spec.json', { ...SPEC, name: 'Pill', kind: 'component' });
    put('versions/components/Pill/index.json', { names: ['Pill'], head: 'v1', versions: [{ id: 'v1', n: 1, at: '2026-01-01T00:00:00.000Z', hash: 'x', label: 'Old', source: { type: 'seed' }, parent: null, changes: [] }] });
    const { versions } = V.list('component', 'Pill');
    assert.deepEqual(versions.map((v) => v.n), [2, 1]);
    assert.ok(!fs.existsSync(path.join(ROOT, 'versions/components/Pill/v1')));
    assert.equal(V.diff('component', 'Pill', 'v1', 'current').changes.join(), 'Structure or behavior changed');
  });
});

describe('rename and delete', () => {
  const two = () => {
    S.createArtifact('component', 'Pill', '');
    round('r1', 'Pill', ['.ds-pill{color:red}', '.ds-pill{color:blue}']);
    S.approveVariant('r1', 'a');
    V.sync('component', 'Pill');
    S.approveVariant('r1', 'b');
    V.sync('component', 'Pill');
  };
  const renameFolder = (from, to, cls = ['ds-pill', 'ds-tag']) => {
    const src = path.join(ROOT, 'components', from);
    const dest = path.join(ROOT, 'components', to);
    fs.mkdirSync(dest);
    for (const f of fs.readdirSync(src)) {
      const text = fs.readFileSync(path.join(src, f), 'utf8');
      fs.writeFileSync(path.join(dest, f.replace(from, to)), f === 'spec.json' ? JSON.stringify({ ...JSON.parse(text), name: to }) : text.replaceAll(from, to).replaceAll(cls[0], cls[1]));
    }
    fs.rmSync(src, { recursive: true });
    S.forget();
  };

  test('versions follow a rename, renamed inside, and still match the renamed files', () => {
    two();
    renameFolder('Pill', 'Tag');
    assert.equal(V.renameItem('component', 'Pill', 'Tag'), true);
    const { versions } = V.list('component', 'Tag');
    assert.deepEqual(versions.map((v) => [v.n, v.live]), [[2, true], [1, false]]);
    const old = V.filesAt('versions/.view/components/Tag/v1');
    assert.equal(old.files['Tag.css'], '.ds-tag{color:red}');
    assert.match(old.files['Tag.tsx'], /export function Tag\(\)/);
    assert.equal(old.spec.name, 'Tag');
    assert.ok(!fs.existsSync(path.join(ROOT, 'versions/components/Pill')));
    V.restore('component', 'Tag', 'v1');
    assert.equal(read('components/Tag/Tag.css'), '.ds-tag{color:red}');
    assert.equal(V.sweep().removed, 0, 'the old name\'s files were swept by the rename');
  });

  test('a rename that is undone needs no call: the versions go back to the name that exists', () => {
    two();
    renameFolder('Pill', 'Tag');
    V.renameItem('component', 'Pill', 'Tag');
    renameFolder('Tag', 'Pill', ['ds-tag', 'ds-pill']);
    const { versions } = V.list('component', 'Pill');
    assert.deepEqual(versions.map((v) => [v.n, v.live]), [[2, true], [1, false]]);
    assert.equal(V.filesAt('versions/.view/components/Pill/v1').files['Pill.css'], '.ds-pill{color:red}');
  });

  test('a delete sets the versions aside; undoing it brings them back, a new component of that name starts clean', () => {
    two();
    const kept = fs.readdirSync(path.join(ROOT, 'components/Pill')).map((f) => [f, read(`components/Pill/${f}`)]);
    fs.rmSync(path.join(ROOT, 'components/Pill'), { recursive: true });
    S.forget();
    assert.equal(V.removeItem('component', 'Pill'), true);
    assert.ok(!fs.existsSync(path.join(ROOT, 'versions/components/Pill')));
    assert.deepEqual(V.named(), []);
    S.createArtifact('component', 'Pill', '');
    round('r9', 'Pill', ['.other{}']);
    S.approveVariant('r9', 'a');
    assert.deepEqual(numbers('component', 'Pill'), [1]);
    V.removeItem('component', 'Pill', { forever: true });
    fs.rmSync(path.join(ROOT, 'components/Pill'), { recursive: true });
    S.forget();
    fs.rmSync(path.join(ROOT, 'versions'), { recursive: true, force: true });
    S.forget();
    for (const [f, text] of kept) put(`components/Pill/${f}`, text);
    V.sync('component', 'Pill');
    const n = numbers('component', 'Pill').length;
    fs.rmSync(path.join(ROOT, 'components/Pill'), { recursive: true });
    S.forget();
    V.removeItem('component', 'Pill');
    for (const [f, text] of kept) put(`components/Pill/${f}`, text);
    assert.equal(numbers('component', 'Pill').length, n);
    assert.ok(!fs.existsSync(path.join(ROOT, 'versions/.trash/components/Pill')));
  });
});

describe('tokens and rules', () => {
  test('a token change is a version with what changed; restoring an earlier one writes tokens.json and tokens.css', () => {
    V.sync('tokens', 'tokens');
    const raw = structuredClone(TOKENS);
    raw.color.bg.$value = '#fafafa';
    raw.color.ink = { $value: '#111111', $type: 'color' };
    S.saveTokens(raw);
    S.logDecision({ action: 'tokens-changed', note: '' });
    const { versions } = V.list('tokens', 'tokens');
    assert.deepEqual(versions.map((v) => [v.n, v.live, v.source.type]), [[2, true, 'edit'], [1, false, 'seed']]);
    assert.deepEqual(versions[0].changes, ['Changes token color-bg: #ffffff to #fafafa', 'Adds token color-ink: #111111']);
    assert.equal(versions[0].label, 'Changed color-bg, and 1 more');
    assert.deepEqual(V.diff('tokens', 'tokens', 'v1', 'current').changes, versions[0].changes);
    assert.deepEqual(V.diff('tokens', 'tokens', 'v2', 'v1').changes, ['Changes token color-bg: #fafafa to #ffffff', 'Removes token color-ink']);
    V.restore('tokens', 'tokens', 'v1');
    assert.equal(S.getTokens().flat.find((t) => t.name === 'color-bg').value, '#ffffff');
    assert.match(read('tokens.css'), /--color-bg: #ffffff;/);
    assert.equal(live('tokens', 'tokens').n, 3);
  });

  test('rules: an edit in the app is an edit, and reformatting the file is not a change', () => {
    V.sync('rules', 'rules');
    fs.writeFileSync(path.join(ROOT, 'standards.json'), JSON.stringify(STANDARDS));
    S.forget();
    assert.deepEqual(numbers('rules', 'rules'), [1]);
    S.saveStandards([...STANDARDS, { id: 'no-shadows', title: 'No shadows', rule: 'Flat surfaces only.', scope: 'all' }]);
    S.logDecision({ action: 'standards-changed' });
    const v = live('rules', 'rules');
    assert.deepEqual([v.n, v.label, v.source.type], [2, 'Added rule "No shadows"', 'edit']);
  });
});

describe('where a version came from is never borrowed from another change', () => {
  const teal = () => {
    const raw = structuredClone(S.getTokens().raw);
    raw.color.accent.$value = '#0f766e';
    raw.color.teal = { $value: '#115e59', $type: 'color' };
    return raw;
  };
  const tokensEdited = (raw) => {
    S.saveTokens(raw);
    S.logDecision({ action: 'tokens-changed', note: '' });
  };
  const pill = () => {
    S.createArtifact('component', 'Pill', '');
    round('r1', 'Pill', ['.a{color:red}', '.a{color:blue}']);
    S.approveVariant('r1', 'a');
    V.syncAll();
    S.approveVariant('r1', 'b');
    V.syncAll();
  };

  test('restore a component, undo it, then the tokens are edited: the tokens version is the edit', async () => {
    pill();
    await inApp(() => H.track('Restored an earlier version of Pill', () => V.restore('component', 'Pill', 'v1')));
    inApp(() => H.undo());
    assert.match(read('decisions.jsonl'), /"action":"undo","what":"Restored an earlier version of Pill","touched":\[\{"kind":"component","name":"Pill"\}\]/);
    assert.equal(live('component', 'Pill').n, 2);
    await pause();
    tokensEdited(teal());
    const v = live('tokens', 'tokens');
    assert.deepEqual([v.label, v.source.type], ['Changed color-accent, and 1 more', 'edit']);
    assert.equal(sourceText(v), 'Edited in Flipbook');
  });

  test('an undo that names another item says nothing about this one, with or without the memory of this process', () => {
    V.syncAll();
    for (const restarted of [false, true]) {
      S.logDecision({ action: 'undo', what: 'Restored an earlier version of Badge', touched: [{ kind: 'component', name: 'Badge' }] });
      if (restarted) V.forgetSyncs();
      const raw = structuredClone(S.getTokens().raw);
      raw.color.bg.$value = restarted ? '#eeeeee' : '#dddddd';
      S.saveTokens(raw);
      const v = live('tokens', 'tokens');
      assert.deepEqual([v.label, v.source.type], ['Changed color-bg', 'external'], restarted ? 'after a restart' : 'same process');
      assert.equal(sourceText(v), 'Edited outside Flipbook');
    }
  });

  test('undo of a token edit, then an edit made by hand in another editor: the second is not "after undo"', async () => {
    V.syncAll();
    const raw = structuredClone(TOKENS);
    raw.color.bg.$value = '#fafafa';
    await inApp(() => H.track('Token change', () => {
      S.saveTokens(raw);
      S.logDecision({ action: 'tokens-changed', note: '' });
    }));
    assert.deepEqual([live('tokens', 'tokens').n, live('tokens', 'tokens').source.type], [2, 'edit']);
    inApp(() => H.undo());
    assert.equal(live('tokens', 'tokens').n, 1);
    assert.deepEqual(numbers('tokens', 'tokens'), [2, 1]);
    const byHand = structuredClone(TOKENS);
    byHand.space['2'].$value = '10px';
    put('tokens.json', byHand);
    S.forget();
    const v = live('tokens', 'tokens');
    assert.deepEqual([v.n, v.label, v.source.type, v.parent], [3, 'Changed space-2', 'external', 'v1']);
  });

  test('an undo that lands on a state no version holds is said to be after that undo, for the item it names only', async () => {
    pill();
    const spec = () => S.getArtifact('component', 'Pill').spec;
    await inApp(() => H.track('Added an example to Pill', () => S.saveSpec('component', 'Pill', { ...spec(), examples: [...spec().examples, { id: 'loud', label: 'Loud', props: {} }] })));
    await inApp(() => H.track('Added an example to Pill', () => S.saveSpec('component', 'Pill', { ...spec(), examples: [...spec().examples, { id: 'quiet', label: 'Quiet', props: {} }] })));
    assert.deepEqual(numbers('component', 'Pill'), [3, 2, 1]);
    inApp(() => H.undo());
    const v = live('component', 'Pill');
    assert.deepEqual([v.n, v.label, v.source.type], [4, 'After undo: Added an example to Pill', 'undo']);
    assert.deepEqual(numbers('tokens', 'tokens'), [1], 'the tokens were not touched and have no new version');
  });

  test('a line of the log explains one change: the next change to the same item starts clean', () => {
    V.syncAll();
    tokensEdited(teal());
    assert.equal(live('tokens', 'tokens').source.type, 'edit');
    const raw = structuredClone(S.getTokens().raw);
    raw.color.bg.$value = '#f0f0f0';
    put('tokens.json', raw);
    S.forget();
    const v = live('tokens', 'tokens');
    assert.deepEqual([v.n, v.label, v.source.type], [3, 'Changed color-bg', 'external']);
  });

  test('an approval is named only when the log and the spec agree on the variant; a change made in the app with no line of its own is an edit', () => {
    pill();
    S.logDecision({ action: 'approved', kind: 'component', name: 'Pill', run: 'r9', variant: 'c' });
    S.writeText(path.join(ROOT, 'components/Pill/Pill.css'), '.a{color:black}');
    assert.deepEqual([live('component', 'Pill').label, live('component', 'Pill').source.type], ['Edited outside Flipbook', 'external']);
    inApp(() => S.saveSpec('component', 'Pill', { ...S.getArtifact('component', 'Pill').spec, description: 'A calmer pill' }));
    assert.deepEqual([live('component', 'Pill').label, live('component', 'Pill').source.type], ['Purpose rewritten', 'edit']);
  });
});
