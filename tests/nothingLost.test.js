import './setup.js';
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as S from '../server/store.js';
import * as H from '../server/history/history.js';
import * as V from '../server/versions.js';
import { deleteArtifact, renameArtifact } from '../server/artifacts.js';
import { cleanup } from '../server/storage.js';
import { saidOf } from '../server/diskErrors.js';
import { versionsMiddleware } from '../server/versionsApi.js';

const at = (rel) => path.join(S.getRoot(), ...rel.split('/'));
const put = (rel, text) => {
  fs.mkdirSync(path.dirname(at(rel)), { recursive: true });
  fs.writeFileSync(at(rel), text);
  S.forget();
};
const text = (rel) => fs.readFileSync(at(rel), 'utf8');
const real = { ...fs };
const broken = (code, file, syscall = 'open') => Object.assign(new Error(`${code}: ${file}`), { code, syscall, path: String(file) });
const matches = (match, file) => match.test(String(file).replaceAll('\\', '/'));
const holdRead = (match) => {
  S.forget();
  fs.readFileSync = (file, ...rest) => {
    if (matches(match, file)) throw broken('EBUSY', file);
    return real.readFileSync(file, ...rest);
  };
};
const letGo = () => {
  for (const name of ['readFileSync', 'writeFileSync', 'appendFileSync', 'rmSync']) fs[name] = real[name];
  S.forget();
};
const component = (name, code = `export function ${name}() { return null; }`, spec = {}) => {
  put(`components/${name}/${name}.tsx`, code);
  put(`components/${name}/spec.json`, JSON.stringify({ name, kind: 'component', status: 'approved', ...spec }));
};

afterEach(() => {
  letGo();
  V.forgetSyncs();
  for (const rel of ['components', 'runs', 'versions', 'product.md', 'decisions.jsonl']) fs.rmSync(at(rel), { recursive: true, force: true });
  S.forget();
});

test('a file held right after a change takes the change back, and says so', async () => {
  put('product.md', 'Before');
  put('components/Good/Good.tsx', 'export const Good = 1;');
  await assert.rejects(
    H.track('Changed it', async () => {
      S.writeText(at('product.md'), 'After');
      holdRead(/Good\.tsx$/);
    }),
    (e) => {
      letGo();
      assert.equal(e.status, 409);
      assert.match(e.message, /took the change back/);
      return true;
    },
  );
  assert.equal(text('product.md'), 'Before');
});

test('a round held right after a change takes the change back', async () => {
  const run = '20260101000000-abcd';
  put('product.md', 'Before');
  put(`runs/${run}/run.json`, JSON.stringify({ id: run, kind: 'component', name: 'Good', createdAt: '2026-01-01', variants: [] }));
  await assert.rejects(
    H.track('Changed it', async () => {
      S.writeText(at('product.md'), 'After');
      holdRead(/run\.json$/);
    }, [run]),
    { status: 409 },
  );
  letGo();
  assert.equal(text('product.md'), 'Before');
});

test('a new file that is held while a change is taken back is named', async () => {
  put('components/Good/Good.tsx', 'export const Good = 1;');
  let said = '';
  try {
    await H.track('Added a file', async () => {
      S.writeText(at('components/Good/Extra.tsx'), 'export const Extra = 1;');
      holdRead(/Extra\.tsx$/);
      throw new S.HttpError(409, 'Refused.');
    });
  } catch (e) {
    said = saidOf(e);
  }
  assert.ok(fs.existsSync(at('components/Good/Extra.tsx')));
  assert.match(said, /components\/Good\/Extra\.tsx/);
});

const twoVersions = () => {
  component('Good');
  V.sync('component', 'Good');
  put('components/Good/Good.tsx', 'export function Good() { return <b />; }');
  V.forgetSyncs();
  put('versions/components/Good/index.json', text('versions/components/Good/index.json').replace(/"at": "[^"]+"/g, '"at": "2020-01-01T00:00:00.000Z"'));
  V.sync('component', 'Good');
  assert.equal(V.list('component', 'Good').versions.length, 2);
};
const blobs = () => fs.readdirSync(at('versions/blobs')).sort();
const rel = 'versions/components/Good/index.json';

test('a damaged list of versions is named for the tokens, the rules, the product and the design brief', () => {
  assert.ok(V.FOUNDATIONS.includes('design-brief'));
  for (const kind of V.FOUNDATIONS) {
    const rel = `versions/${kind}/index.json`;
    const was = fs.existsSync(at(rel)) ? text(rel) : null;
    put(rel, '<<<<<<< HEAD\n{');
    assert.equal(S.unreadableFiles().find((f) => f.file === rel)?.what, `the list of versions of the ${kind.replace('-', ' ')}`);
    if (was === null) fs.rmSync(at(`versions/${kind}`), { recursive: true, force: true });
    else put(rel, was);
    S.forget();
  }
});

test('a damaged list of versions is never written over, and its files are kept', async () => {
  twoVersions();
  const sound = text(rel);
  const kept = blobs();
  for (const bad of [`<<<<<<< HEAD\n${sound}\n=======\n${sound}\n>>>>>>> theirs\n`, '', '{"versions":3}']) {
    put(rel, bad);
    V.forgetSyncs();
    V.syncAll();
    put('components/Good/Good.tsx', `export function Good() { return <i title="${bad.length}" />; }`);
    V.syncAll();
    V.keepBooks('component', 'Good');
    component('Other');
    V.sync('component', 'Other');
    V.removeItem('component', 'Other');
    await cleanup();
    assert.equal(text(rel), bad);
    for (const blob of kept) assert.ok(blobs().includes(blob), 'an older version lost a file');
    assert.match(S.unreadableFiles().find((f) => f.file === rel)?.what ?? '', /list of versions of the component Good/);
    for (const ask of [() => V.list('component', 'Good'), () => V.restore('component', 'Good', 'v1'), () => deleteArtifact('component', 'Good'), () => renameArtifact('component', 'Good', 'Better')]) assert.throws(ask, { status: 409, message: /versions\/components\/Good\/index\.json/ });
    assert.equal(V.headOf('component', 'Good'), null);
  }
  put(rel, sound);
  V.forgetSyncs();
  assert.equal(V.list('component', 'Good').versions.length >= 2, true);
});

test('a held list of versions is not started again', () => {
  twoVersions();
  const sound = text(rel);
  holdRead(/Good\/index\.json$/);
  V.forgetSyncs();
  V.syncAll();
  letGo();
  assert.equal(text(rel), sound);
});

test('a damaged Undo history is put aside, not written over, and a held one stops the change first', async () => {
  put('product.md', 'One');
  await H.track('First', async () => S.writeText(at('product.md'), 'Two'));
  const sound = text('runs/.history/index.json');
  holdRead(/\.history\/index\.json$/);
  let ran = false;
  await assert.rejects(H.track('Second', async () => (ran = true)), { status: 409 });
  letGo();
  assert.equal(ran, false);
  const bad = `<<<<<<< HEAD\n${sound}`;
  put('runs/.history/index.json', bad);
  await assert.rejects(cleanup(), { status: 409, message: /\.history\/index\.json/ });
  await H.track('Second', async () => S.writeText(at('product.md'), 'Three'));
  assert.equal(text('runs/.history/index.json.broken'), bad);
  assert.equal(H.history().undoLabel, 'Second');
});

test('a component is not deleted or renamed while a design that may use it cannot be read', () => {
  component('Button');
  put('components/Card/Card.tsx', "import { Button } from '@ds/Button/Button';\nexport const Card = () => <Button />;");
  put('components/Card/spec.json', '{ "name": "Card", ');
  assert.throws(() => deleteArtifact('component', 'Button'), { status: 409, message: /components\/Card\/spec\.json/ });
  assert.throws(() => renameArtifact('component', 'Button', 'Press'), { status: 409, message: /components\/Card\/spec\.json/ });
  assert.ok(fs.existsSync(at('components/Button/Button.tsx')));
  put('components/Card/spec.json', '{ "name": "Card", "kind": "component" }');
  assert.throws(() => deleteArtifact('component', 'Button'), /Card is built from Button/);
  put('runs/20260101000000-abcd/run.json', '{');
  assert.throws(() => renameArtifact('component', 'Button', 'Press'), { status: 409, message: /run\.json/ });
});

test('an Undo that worked says so, also when the log of decisions cannot be written', async () => {
  put('product.md', 'One');
  for (const next of ['Two', 'Three']) await H.track(next, async () => S.writeText(at('product.md'), next));
  fs.appendFileSync = (file) => {
    throw broken('EPERM', file);
  };
  assert.equal(H.undo().did, 'Three');
  assert.equal(text('product.md'), 'Two');
  assert.equal(H.redo().did, 'Three');
  assert.equal(text('product.md'), 'Three');
});

test('a restore that fails tells the person in plain words which files were left', async () => {
  const handler = versionsMiddleware();
  let body = '';
  const req = Object.assign((async function* () {})(), { url: '/api/versions/restore', method: 'POST', headers: { host: '127.0.0.1', 'content-type': 'application/json' }, on() { return this; }, once() { return this; } });
  const res = { setHeader() {}, writeHead() {}, once() {}, end: (sent) => (body = String(sent)) };
  const e = Object.assign(broken('ENOSPC', 'C:/x/Good.tsx', 'write'), { notPutBack: ['components/Good/Good.tsx'] });
  Object.defineProperty(req, 'on', { value: () => { throw e; } });
  req[Symbol.asyncIterator] = () => { throw e; };
  await handler(req, res, () => {});
  assert.match(JSON.parse(body).error, /The disk is full.*components\/Good\/Good\.tsx/);
});

const history = 'runs/.history/index.json';
const holdOnce = (match, times) => {
  let left = times;
  S.forget();
  fs.readFileSync = (file, ...rest) => {
    if (left > 0 && matches(match, file)) {
      left -= 1;
      throw broken('EBUSY', file);
    }
    return real.readFileSync(file, ...rest);
  };
};
const steps = async (...names) => {
  for (const name of names) await H.track(name, async () => S.writeText(at('product.md'), name));
};

test('a hold on the Undo history during a change never empties it', async () => {
  put('product.md', 'Zero');
  await steps('One', 'Two');
  const sound = JSON.parse(text(history)).entries.length;
  for (const times of [1, 2, 3, 4, 5, 6]) {
    const was = JSON.parse(text(history)).entries.length;
    const out = await H.track(`Held ${times}`, async () => {
      S.writeText(at('product.md'), `Held ${times}`);
      holdOnce(/\.history\/index\.json$/, times);
    }).then(() => 1, () => 0);
    letGo();
    assert.equal(JSON.parse(text(history)).entries.length, was + out);
  }
  assert.ok(JSON.parse(text(history)).entries.length >= sound);
  holdRead(/\.history\/index\.json$/);
  assert.throws(() => H.undo(), { status: 409, message: /could not open the Undo history/ });
  assert.throws(() => H.redo(), { status: 409, message: /could not open the Undo history/ });
});

test('a held file nobody changed is not named as left behind', async () => {
  put('product.md', 'Before');
  put('components/Good/Good.tsx', 'export const Good = 1;');
  await new Promise((r) => setTimeout(r, 40));
  const e = await H.track('Changed it', async () => {
    S.writeText(at('product.md'), 'After');
    holdRead(/Good\.tsx$/);
  }).catch((x) => x);
  assert.match(saidOf(e), /took the change back/);
  assert.doesNotMatch(saidOf(e), /left behind/);
});

test('taking a change back brings the comments of its round and the log back', async () => {
  const run = '20260101000000-abcd';
  put('product.md', 'Before');
  put(`runs/${run}/run.json`, JSON.stringify({ id: run, kind: 'component', name: 'Good', createdAt: '2026-01-01', variants: [] }));
  S.saveComments(run, [{ id: 'c1', messages: [{ text: 'Bigger' }] }]);
  S.logDecision({ action: 'earlier' });
  const log = text('decisions.jsonl');
  await assert.rejects(
    H.track('Approved', async () => {
      S.saveComments(run, []);
      S.logDecision({ action: 'approved', run });
      holdRead(/product\.md$/);
    }, [run]),
  );
  letGo();
  assert.equal(S.readComments(run).length, 1);
  assert.equal(text('decisions.jsonl'), log);
});

test('no version file is removed while a folder of versions cannot be listed', () => {
  twoVersions();
  const kept = blobs();
  const list = fs.readdirSync;
  for (const match of [/versions\/components$/, /versions\/\.trash\/components$/]) {
    fs.readdirSync = (dir, ...rest) => {
      if (matches(match, dir)) throw broken('EPERM', dir, 'scandir');
      return list(dir, ...rest);
    };
    try {
      assert.equal(V.sweep().removed, 0);
    } finally {
      fs.readdirSync = list;
    }
    assert.deepEqual(blobs(), kept);
  }
});

test('an item whose earlier list cannot be read gets no new one until it can', () => {
  twoVersions();
  V.removeItem('component', 'Good');
  holdRead(/\.trash\/components\/Good\/index\.json$/);
  V.forgetSyncs();
  V.syncAll();
  letGo();
  assert.equal(fs.existsSync(at(rel)), false);
  V.syncAll();
  assert.equal(V.list('component', 'Good').versions.length, 2);

  V.renameItem('component', 'Good', 'Best');
  const best = 'versions/components/Best/index.json';
  const sound = text(best);
  put(best, `<<<<<<< HEAD\n${sound}`);
  V.syncAll();
  assert.equal(fs.existsSync(at(rel)), false);
  component('Fresh');
  V.syncAll();
  assert.equal(V.list('component', 'Fresh').versions.length, 1);
  put(best, sound);
  V.syncAll();
  assert.equal(V.list('component', 'Good').versions.length, 2);
});

test('a list that was read half written is read again before anything is written', () => {
  twoVersions();
  const sound = text(rel);
  S.watching(S.getRoot(), true);
  try {
    fs.writeFileSync(at(rel), sound.slice(0, 40));
    S.forget();
    V.sweep();
    fs.writeFileSync(at(rel), sound);
    V.forgetSyncs();
    V.syncAll();
    assert.equal(JSON.parse(text(rel)).versions.length, 2);
  } finally {
    S.watching(S.getRoot(), false);
  }
});

test('a list with one broken entry is broken, also for a deleted item', () => {
  twoVersions();
  const sound = JSON.parse(text(rel));
  for (const entry of [null, { ...sound.versions[0], id: 'one' }, { ...sound.versions[0], files: { 'Good.tsx': 'x' } }]) {
    put(rel, JSON.stringify({ ...sound, versions: [...sound.versions, entry] }));
    assert.equal(V.sweep().removed, 0);
    assert.ok(S.unreadableFiles().some((f) => f.file === rel));
  }
  put(rel, JSON.stringify(sound));
  V.removeItem('component', 'Good');
  put('versions/.trash/components/Good/index.json', '{');
  assert.match(S.unreadableFiles()[0].what, /deleted component Good/);
});

test('a change made while the list was broken keeps its own name', () => {
  twoVersions();
  const sound = text(rel);
  put(rel, '{');
  V.syncAll();
  put('components/Good/Good.tsx', 'export function Good() { return <u />; }');
  S.logDecision({ action: 'tuned', kind: 'component', name: 'Good', tuned: ['Size: Large'] });
  V.syncAll();
  put(rel, sound);
  V.syncAll();
  assert.equal(V.list('component', 'Good').versions[0].label, 'Tuned Size: Large');
});

test('a held file that did change is named, however close the clock is', async () => {
  put('components/Good/Good.tsx', 'export const Good = 1;');
  for (let i = 0; i < 40; i += 1) {
    const e = await H.track('Changed it', async () => {
      S.writeText(at('components/Good/Good.tsx'), `export const Good = ${i + 2};`);
      holdRead(/Good\.tsx$/);
    }).catch((x) => x);
    letGo();
    assert.match(saidOf(e), /left behind.*Good\.tsx/);
  }
});

test('only the lines of the change that failed leave the log', async () => {
  let inner;
  S.logDecision({ action: 'before' });
  await assert.rejects(
    H.atomically(async () => {
      S.logDecision({ action: 'mine' });
      await H.atomically(async () => S.logDecision({ action: 'nested' }));
      await inner;
      throw new Error('no');
    }),
    /no/,
    (inner = Promise.resolve().then(() => S.logDecision({ action: 'someone else' }))),
  );
  assert.deepEqual(text('decisions.jsonl').trim().split('\n').map((l) => JSON.parse(l).action), ['before', 'someone else']);
  assert.equal(fs.existsSync(at('decisions.jsonl.tmp')), false);
});

test('Clean up stops while a step of the Undo history is held, and passes over a broken list', async () => {
  put('product.md', 'Zero');
  await steps('One');
  const { id } = JSON.parse(text(history)).entries[0];
  holdRead(new RegExp(`${id}\\.json$`));
  await assert.rejects(cleanup(), { status: 409 });
  letGo();
  await cleanup();
  assert.equal(H.undo().did, 'One');
  twoVersions();
  put('versions/.view/components/Good/v1/Good.tsx', 'x');
  put(rel, JSON.stringify({ ...JSON.parse(text(rel)), versions: [null] }));
  await cleanup();
  assert.ok(fs.existsSync(at('versions/.view/components/Good/v1/Good.tsx')));
});

test('a list cut short before its names still holds a new one back, and says which', () => {
  twoVersions();
  V.renameItem('component', 'Good', 'Best');
  const best = 'versions/components/Best/index.json';
  const sound = text(best);
  for (const bad of ['', '{', '{"names": ["Go']) {
    put(best, bad);
    V.syncAll();
    assert.equal(fs.existsSync(at(rel)), false);
    assert.throws(() => V.list('component', 'Good'), { status: 409, message: /components\/Best\/index\.json/ });
  }
  put(best, sound);
  assert.equal(V.list('component', 'Good').versions.length, 2);
});

test('versions kept in the old way are only moved once all of them can be read', () => {
  component('Good');
  const version = (n) => ({ id: `v${n}`, n, at: '2020-01-01T00:00:00.000Z', hash: `x${n}` });
  put(rel, JSON.stringify({ names: ['Good'], head: 'v2', versions: [version(1), version(2)] }));
  for (const n of [1, 2]) put(`versions/components/Good/v${n}/Good.tsx`, `old ${n}`);
  put('versions/components/Good/v1/more/note.txt', 'x');
  for (const held of [1, 2]) {
    holdRead(new RegExp(`v${held}/Good\\.tsx$`));
    assert.equal(V.readIndex('component', 'Good'), null);
    assert.throws(() => V.list('component', 'Good'), { status: 409, message: /earlier version/ });
    letGo();
    for (const n of [1, 2]) assert.equal(text(`versions/components/Good/v${n}/Good.tsx`), `old ${n}`);
  }
  fs.rmSync = (file, ...rest) => {
    if (matches(/v1$/, file)) throw broken('EBUSY', file);
    return real.rmSync(file, ...rest);
  };
  assert.deepEqual(V.readIndex('component', 'Good').versions.map((v) => V.filesOf(v)['Good.tsx']), ['old 1', 'old 2']);
  letGo();
  assert.equal(fs.existsSync(at('versions/components/Good/v2')), false);
  assert.deepEqual(V.readIndex('component', 'Good').versions.map((v) => V.filesOf(v)['Good.tsx']), ['old 1', 'old 2']);
});

test('the log is put right byte for byte, whatever else is in it', async () => {
  fs.writeFileSync(at('decisions.jsonl'), Buffer.concat([Buffer.from([0xff, 0xfe, 10]), Buffer.from('{"action":"é"}\n')]));
  const was = fs.readFileSync(at('decisions.jsonl'));
  await assert.rejects(H.atomically(async () => {
    S.logDecision({ action: 'größer' });
    throw new Error('no');
  }), /no/);
  assert.deepEqual(fs.readFileSync(at('decisions.jsonl')), was);
});

test('a rename stops while a version file is held, and changes nothing', () => {
  twoVersions();
  const index = text(rel);
  const kept = blobs();
  const code = text('components/Good/Good.tsx');
  const [held] = Object.values(JSON.parse(index).versions[0].files);
  for (const rename of [() => V.renameItem('component', 'Good', 'Best'), () => renameArtifact('component', 'Good', 'Best')]) {
    holdRead(new RegExp(`${held}\\.`));
    assert.throws(rename, (e) => e.status === 409 && /versions\/blobs\/.*cannot be opened.*nothing was renamed/i.test(e.message));
    letGo();
    assert.equal(text(rel), index);
    assert.deepEqual(blobs(), kept);
    assert.equal(text('components/Good/Good.tsx'), code);
    assert.ok(!fs.existsSync(at('versions/components/Best')) && !fs.existsSync(at('components/Best')));
  }
  renameArtifact('component', 'Good', 'Best');
  const { versions } = JSON.parse(text('versions/components/Best/index.json'));
  assert.equal(versions.length, 2);
  for (const v of versions) assert.ok(v.files['Best.tsx'] && v.files['spec.json']);
});

test('a folder renamed outside Flipbook keeps its versions for when a held file is free again', () => {
  twoVersions();
  const [held] = Object.values(JSON.parse(text(rel)).versions[0].files);
  V.renameItem('component', 'Good', 'Best');
  const best = JSON.parse(text('versions/components/Best/index.json'));
  holdRead(new RegExp(`${Object.values(best.versions[0].files)[0]}\\.`));
  V.forgetSyncs();
  V.syncAll();
  letGo();
  assert.ok(held);
  assert.equal(fs.existsSync(at(rel)), false);
  V.forgetSyncs();
  V.syncAll();
  assert.equal(V.list('component', 'Good').versions.length, 2);
});

test('a rename keeps the place of a version file that is already gone', () => {
  twoVersions();
  const { versions } = JSON.parse(text(rel));
  const hash = versions[0].files['Good.tsx'];
  fs.rmSync(at(`versions/blobs/${hash}.tsx`));
  S.forget();
  V.renameItem('component', 'Good', 'Best');
  const after = JSON.parse(text('versions/components/Best/index.json')).versions;
  assert.equal(after[0].files['Best.tsx'], hash);
  assert.equal(after.length, 2);
});
