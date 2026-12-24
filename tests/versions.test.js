import { ROOT, TMP, TOKENS, STANDARDS, put, read, resetRoot } from './setup.js';
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as S from '../server/store.js';
import * as H from '../server/history/history.js';
import * as V from '../server/versions.js';
import { changeLines, sourceText } from '../src/versions.ts';
import { knobWords } from '../server/rounds/knobs.js';

const SPEC = { status: 'draft', description: 'A pill', props: [], examples: [{ id: 'plain', label: 'Plain', props: {} }], states: [{ id: 'default', label: 'Default', via: {} }], transitions: [] };

function round(id, name, variants, at = new Date().toISOString()) {
  const letters = 'abcd';
  variants.forEach((css, i) => {
    const dir = `runs/${id}/${letters[i]}`;
    put(`${dir}/${name}.tsx`, `import './${name}.css';\nexport function ${name}() { return <span className="ds-${name.toLowerCase()}">x</span>; }\n`);
    put(`${dir}/${name}.css`, css);
    put(`${dir}/${name}.demo.tsx`, `import { ${name} } from './${name}';\nexport default ${name};\n`);
    put(`${dir}/spec.json`, { ...SPEC, name, kind: 'component' });
  });
  put(`runs/${id}/run.json`, { id, kind: 'component', name, brief: `Brief of ${id}`, picks: [], createdAt: at, chat: 'c1', variants: variants.map((_, i) => ({ id: letters[i], status: 'ready', notes: `Look ${letters[i]}: a note` })) });
}

const blobs = () => {
  try {
    return fs.readdirSync(path.join(ROOT, 'versions', 'blobs'));
  } catch {
    return [];
  }
};
const numbers = (kind, name) => V.list(kind, name).versions.map((v) => v.n);
const live = (kind, name) => V.list(kind, name).versions.find((v) => v.live);
function inApp(change) {
  V.syncAll();
  V.appRequest.begin();
  try {
    return change();
  } finally {
    V.syncAll();
    V.appRequest.end();
  }
}
const pause = () => new Promise((r) => setTimeout(r, 3));

beforeEach(() => {
  S.setWorkspace(null);
  resetRoot();
  for (const f of ['versions', 'decisions.jsonl']) fs.rmSync(path.join(ROOT, f), { recursive: true, force: true });
  fs.rmSync(path.join(ROOT, 'runs', '.history'), { recursive: true, force: true });
  S.forget();
  V.forgetSyncs();
});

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
    assert.equal(blobs().length - tokensBlob(), 4, 'the older set-aside history was replaced, and its files swept');
    V.removeItem('component', 'Pill', { forever: true });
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

describe('names, words and what a version can do', () => {
  test('two approvals of the same letter read differently: the variant\'s title, else what was asked', () => {
    S.createArtifact('component', 'Pill', '');
    round('r1', 'Pill', ['.a{color:red}']);
    round('r2', 'Pill', ['.a{color:blue}']);
    const r2 = S.getRun('r2');
    S.saveRun({ ...r2, picks: [{ runId: 'r1', variant: 'a', note: 'Fade the edge when the options do not fit' }], variants: [{ ...r2.variants[0], notes: 'no title here' }] });
    const r1 = S.getRun('r1');
    S.saveRun({ ...r1, variants: [{ ...r1.variants[0], notes: 'Bigger dot, brighter rings: the approved badge with a larger dot.\nCheck: the dot.' }] });
    S.approveVariant('r1', 'a');
    V.syncAll();
    assert.equal(live('component', 'Pill').label, 'Bigger dot, brighter rings (variant A)');
    S.saveRun({ ...S.getRun('r1'), variants: [{ ...r1.variants[0], notes: 'Look a: a note' }] });
    S.approveVariant('r2', 'a');
    const { versions } = V.list('component', 'Pill');
    assert.deepEqual(versions.map((v) => v.label), ['Variant A: Fade the edge when the options do not fit', 'Bigger dot, brighter rings (variant A)']);
    assert.equal(versions[0].request, 'Fade the edge when the options do not fit');
    round('r3', 'Pill', ['.a{color:green}']);
    round('r4', 'Pill', ['.a{color:pink}']);
    S.approveVariant('r3', 'a');
    V.syncAll();
    S.approveVariant('r4', 'a');
    assert.deepEqual(V.list('component', 'Pill').versions.slice(0, 2).map((v) => v.label), ['Look a (variant A): Brief of r4', 'Look a (variant A): Brief of r3']);
    put('runs/t9/run.json', { id: 't9', kind: 'tokens', name: 'Tokens', brief: 'Make the dots bigger', picks: [], createdAt: new Date().toISOString(), variants: [{ id: 'a', status: 'ready' }] });
    assert.equal(V.requestOf({ brief: 'A brief of the round made from it', parent: 't9', picks: [] }), 'Make the dots bigger');
  });

  test('a tuned knob is said in words, never as CSS; labels written before that are read in words too', () => {
    S.createArtifact('component', 'Pill', '');
    round('r1', 'Pill', ['.a{--knob-corner: var(--radius-md); --knob-speed: 300ms}']);
    const knobs = [
      { id: 'corner', label: 'Corners', type: 'select', default: 'var(--radius-md)', options: [{ label: 'Medium', value: 'var(--radius-md)' }, { label: 'Pill', value: 'var(--radius-full)' }] },
      { id: 'speed', label: 'Speed', type: 'range', min: 100, max: 900, unit: 'ms', default: 300 },
    ];
    put('runs/r1/a/spec.json', { ...SPEC, name: 'Pill', kind: 'component', knobs });
    S.forget();
    S.approveVariant('r1', 'a', { corner: 'var(--radius-full)', speed: 500 });
    const v = live('component', 'Pill');
    assert.equal(v.label, 'Look a (variant A), tuned Corners: Pill, Speed: 500ms');
    assert.match(read('components/Pill/Pill.css'), /--knob-corner: var\(--radius-full\)/);
    assert.equal(knobWords({ options: [] }, 'var(--radius-full)'), 'radius full');
    const file = path.join(ROOT, 'versions/components/Pill/index.json');
    const index = JSON.parse(fs.readFileSync(file, 'utf8'));
    index.versions[0].label = 'Approved variant A, tuned Corners: var(--radius-full)';
    index.versions[0].changes = ['Tuned Corners: var(--radius-full)'];
    fs.writeFileSync(file, JSON.stringify(index));
    S.forget();
    const old = live('component', 'Pill');
    assert.equal(old.label, 'Look a (variant A), tuned Corners: Pill');
    assert.deepEqual(old.changes, ['Tuned Corners: Pill']);
    const spec = S.getArtifact('component', 'Pill').spec;
    inApp(() => S.saveSpec('component', 'Pill', { ...spec, knobs: spec.knobs.map((k) => (k.id === 'corner' ? { ...k, default: 'var(--radius-md)' } : k)) }));
    assert.equal(live('component', 'Pill').changes[0], 'Tuned Corners: Medium');
  });

  test('only the look of a version can be restored, keeping the examples of today, when the props are the same', async () => {
    S.createArtifact('component', 'Pill', '');
    round('r1', 'Pill', ['.a{color:red}', '.a{color:blue}']);
    S.approveVariant('r1', 'a');
    V.syncAll();
    S.approveVariant('r1', 'b');
    V.syncAll();
    assert.equal(V.list('component', 'Pill').versions[1].lookOnly, false, 'nothing differs but the look: a plain restore does the same');
    const spec = S.getArtifact('component', 'Pill').spec;
    inApp(() => S.saveSpec('component', 'Pill', { ...spec, examples: [...spec.examples, { id: 'long', label: 'Long label', props: {} }] }));
    const list = V.list('component', 'Pill').versions;
    assert.deepEqual(list.map((v) => [v.n, v.lookOnly]), [[3, false], [2, false], [1, true]]);
    const done = await H.track('Restored the look', () => V.restore('component', 'Pill', 'v1', { part: 'look' }));
    assert.deepEqual([done.n, done.from, done.part], [4, 1, 'look']);
    assert.equal(read('components/Pill/Pill.css'), '.a{color:red}');
    const now = S.getArtifact('component', 'Pill').spec;
    assert.deepEqual(now.examples.map((e) => e.id), ['plain', 'long'], 'the example added since is kept');
    assert.deepEqual(now.approvedFrom, { run: 'r1', variant: 'a' });
    const v = live('component', 'Pill');
    assert.deepEqual([v.label, v.source.type, v.source.part, v.changes], ['Restored the look of version 1', 'restore', 'look', ['Styles changed']]);
    H.undo();
    assert.equal(live('component', 'Pill').n, 3);
    inApp(() => S.saveSpec('component', 'Pill', { ...S.getArtifact('component', 'Pill').spec, props: [{ name: 'tone', type: 'string' }] }));
    assert.equal(V.list('component', 'Pill').versions.find((x) => x.n === 1).lookOnly, false);
    assert.throws(() => V.restore('component', 'Pill', 'v1', { part: 'look' }), /other props/);
  });

  test('a version knows the tokens version it was made under, and those tokens can be had as CSS', () => {
    V.sync('tokens', 'tokens');
    S.createArtifact('component', 'Pill', '');
    round('r1', 'Pill', ['.a{color:red}', '.a{color:blue}']);
    S.approveVariant('r1', 'a');
    V.syncAll();
    const raw = structuredClone(TOKENS);
    raw.color.bg.$value = '#101010';
    inApp(() => {
      S.saveTokens(raw);
      S.logDecision({ action: 'tokens-changed', note: '' });
    });
    S.approveVariant('r1', 'b');
    const { versions } = V.list('component', 'Pill');
    assert.deepEqual(versions.map((v) => [v.n, v.tokensAt]), [[2, { id: 'v2', n: 2, live: true }], [1, { id: 'v1', n: 1, live: false }]]);
    assert.match(V.tokensCssAt('v1'), /--color-bg: #ffffff;/);
    assert.match(V.tokensCssAt('v2'), /--color-bg: #101010;/);
    assert.throws(() => V.tokensCssAt('v9'), /does not exist/);
  });
});

test('a connected folder keeps its versions inside its own .flipbook folder', () => {
  const repo = path.join(TMP, 'repo');
  fs.mkdirSync(repo, { recursive: true });
  S.setWorkspace(repo);
  try {
    S.prepareRoot(S.getRoot(), { connected: true });
    S.forget();
    S.createArtifact('component', 'Pill', '');
    const dir = path.join(repo, '.flipbook', 'runs', 'r1', 'a');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'Pill.tsx'), 'export const Pill = 1;\n');
    fs.writeFileSync(path.join(dir, 'spec.json'), JSON.stringify({ ...SPEC, name: 'Pill', kind: 'component' }));
    fs.writeFileSync(path.join(repo, '.flipbook', 'runs', 'r1', 'run.json'), JSON.stringify({ id: 'r1', kind: 'component', name: 'Pill', brief: '', picks: [], createdAt: new Date().toISOString(), variants: [{ id: 'a', status: 'ready' }] }));
    S.approveVariant('r1', 'a');
    V.syncAll();
    assert.deepEqual(numbers('component', 'Pill'), [1]);
    assert.ok(fs.existsSync(path.join(repo, '.flipbook', 'versions', 'components', 'Pill', 'index.json')));
    assert.ok(fs.existsSync(path.join(repo, '.flipbook', 'versions', 'tokens', 'index.json')));
    assert.ok(!fs.existsSync(path.join(ROOT, 'versions')), 'nothing is written to the sample workspace');
    V.filesAt('versions/.view/components/Pill/v1');
    assert.equal(fs.readFileSync(path.join(repo, '.flipbook', 'versions', '.gitignore'), 'utf8').includes('.view/'), true);
  } finally {
    S.setWorkspace(null);
  }
});

describe('the app side', () => {
  test('a long list of changes is counted, a short one is listed', () => {
    assert.deepEqual(changeLines(['Adds example "Loud" to Pill', 'Styles changed']), ['Adds example "Loud"', 'Styles changed']);
    const many = ['a', 'b', 'c', 'd', 'e'].map((x) => `Adds example "${x}" to Pill`).concat(['Removes example "z" from Pill', 'Changes state "Default" in Pill']);
    assert.deepEqual(changeLines(many), ['Examples: 5 added, 1 removed', 'Changes state "Default"']);
  });
});

describe('around the store', () => {
  test('the designer is given an earlier version as the design to refine', async () => {
    const { buildPrompt } = await import('../server/rounds/context.js');
    S.createArtifact('component', 'Pill', '');
    round('r1', 'Pill', ['.a{color:red}', '.a{color:blue}']);
    S.approveVariant('r1', 'a');
    V.sync('component', 'Pill');
    S.approveVariant('r1', 'b');
    V.sync('component', 'Pill');
    const prompt = buildPrompt({ kind: 'component', name: 'Pill', brief: 'Refine version 1', index: 0, count: 1, picks: [{ runId: V.VERSION_PICK, variant: 'v1', note: 'the red one' }] });
    const text = typeof prompt === 'string' ? prompt : JSON.stringify(prompt);
    assert.match(text, /Version 1, an earlier approved design of Pill/);
    assert.match(text, /the red one/);
    assert.ok(!text.includes('.a{color:red}'), 'the version\'s code is not pasted into the prompt');
    assert.match(text, /are already in each variant's folder/);
  });
});

describe('rename and delete from the canvas menu, and their undo (server/artifacts.js)', () => {
  const setUp = async () => {
    const A = await import('../server/artifacts.js');
    S.createArtifact('component', 'Pill', '');
    round('r1', 'Pill', ['.ds-pill{color:red}', '.ds-pill{color:blue}']);
    S.approveVariant('r1', 'a');
    V.sync('component', 'Pill');
    S.approveVariant('r1', 'b');
    V.sync('component', 'Pill');
    return A;
  };

  test('a rename takes the versions along; undoing it brings them back under the old name', async () => {
    const A = await setUp();
    await H.track('Renamed', () => A.renameArtifact('component', 'Pill', 'Tag'));
    V.syncAll();
    assert.deepEqual(V.list('component', 'Tag').versions.map((v) => [v.n, v.live]), [[2, true], [1, false]]);
    assert.ok(!fs.existsSync(path.join(ROOT, 'versions/components/Pill')));
    assert.match(V.filesAt('versions/.view/components/Tag/v1').files['Tag.css'], /^\.ds-tag\{color:red\}/);
    H.undo();
    V.syncAll();
    assert.deepEqual(V.list('component', 'Pill').versions.map((v) => [v.n, v.live]), [[2, true], [1, false]]);
    assert.ok(!fs.existsSync(path.join(ROOT, 'versions/components/Tag')));
    assert.equal(V.filesAt('versions/.view/components/Pill/v1').files['Pill.css'], '.ds-pill{color:red}');
    H.redo();
    V.syncAll();
    assert.deepEqual(V.list('component', 'Tag').versions.map((v) => [v.n, v.live]), [[2, true], [1, false]]);
  });

  test('a delete sets the versions aside; undoing it brings the component back with its history', async () => {
    const A = await setUp();
    await H.track('Deleted', () => A.deleteArtifact('component', 'Pill'));
    V.syncAll();
    assert.ok(!fs.existsSync(path.join(ROOT, 'versions/components/Pill')));
    assert.ok(blobs().length > 0, 'its files are kept while the delete can be undone');
    H.undo();
    V.syncAll();
    assert.deepEqual(V.list('component', 'Pill').versions.map((v) => [v.n, v.live]), [[2, true], [1, false]]);
    V.restore('component', 'Pill', 'v1');
    assert.equal(read('components/Pill/Pill.css'), '.ds-pill{color:red}');
  });
});

describe('the example that stands for a version in its thumbnail', () => {
  const ex = (id, text) => ({ id, label: id, props: { text } });
  const v1 = { examples: [ex('default', 'Draft'), ex('long', 'A long label')] };
  const v2 = { examples: [ex('default', 'Draft'), ex('long', 'A much longer label')] };
  test('a version shows the example it changed', () => {
    assert.equal(V.telling(v2, v1), 'long');
  });
  test('the version before it shows the same example, so the two pictures can be told apart', () => {
    assert.equal(V.telling(v1, null, v2), 'long');
    assert.equal(V.telling(v1, null), 'default');
  });
  test('its own change wins over the next version\'s, and an example it does not have is not shown', () => {
    const v0 = { examples: [ex('default', 'New')] };
    assert.equal(V.telling(v1, v0, v2), 'default');
    assert.equal(V.telling({ examples: [ex('default', 'Draft')] }, null, v2), 'default');
  });
});

describe('reading a version and its approval from far back', () => {
  test('versionFiles gives the files a version holds', () => {
    S.createArtifact('component', 'Pill', '');
    round('r1', 'Pill', ['.a{color:red}']);
    S.approveVariant('r1', 'a');
    V.sync('component', 'Pill');
    const files = V.versionFiles('component', 'Pill', 'v1');
    assert.equal(files['Pill.css'], '.a{color:red}');
    assert.ok(files['Pill.tsx'] && files['spec.json']);
    V.sync('tokens', 'tokens');
    assert.deepEqual(JSON.parse(V.versionFiles('tokens', 'tokens', 'v1')['tokens.json']), TOKENS);
    assert.throws(() => V.versionFiles('component', 'Pill', 'v9'), (e) => e.status === 404);
  });

  test('the first version of an item approved more than 200 decisions ago still names its approval and tuning', () => {
    S.createArtifact('component', 'Pill', '');
    round('r1', 'Pill', ['.a{--knob-speed: 300ms}']);
    put('runs/r1/a/spec.json', { ...SPEC, name: 'Pill', kind: 'component', knobs: [{ id: 'speed', label: 'Speed', type: 'range', min: 100, max: 900, unit: 'ms', default: 300 }] });
    S.forget();
    S.approveVariant('r1', 'a', { speed: 500 });
    const at = S.findDecisions((d) => d.action === 'approved')[0].at;
    for (let i = 0; i < 250; i++) S.logDecision({ action: 'tuned', kind: 'component', name: `F${i}` });
    fs.rmSync(path.join(ROOT, 'versions'), { recursive: true, force: true });
    S.forget();
    V.forgetSyncs();
    const v = live('component', 'Pill');
    assert.equal(v.label, 'Look a (variant A), tuned Speed: 500ms');
    assert.equal(v.at, at);
  });

  test('restoring tokens replaces a tokens.json that does not parse', () => {
    V.sync('tokens', 'tokens');
    const raw = structuredClone(TOKENS);
    raw.color.bg.$value = '#fafafa';
    S.saveTokens(raw);
    V.sync('tokens', 'tokens');
    put('tokens.json', '{ "color": ');
    S.forget();
    assert.throws(() => S.saveTokens(TOKENS), (e) => e.status === 409);
    V.restore('tokens', 'tokens', 'v1');
    assert.deepEqual(S.getTokens().raw, TOKENS);
  });
});
