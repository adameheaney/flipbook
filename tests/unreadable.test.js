import './setup.js';
import { test, describe, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as S from '../server/store.js';
import * as H from '../server/history/history.js';
import { health } from '../server/overview.js';
import { checkTokens } from '../server/checks/tokenCheck.js';
import { saidOf } from '../server/diskErrors.js';
import { overview } from '../server/mcp/overview.js';
import { fixAsk, unreadSays } from '../src/flipbook/shell/unread.ts';

const at = (rel) => path.join(S.getRoot(), ...rel.split('/'));
const put = (rel, text) => {
  fs.mkdirSync(path.dirname(at(rel)), { recursive: true });
  fs.writeFileSync(at(rel), text);
  S.forget();
};
const run = '20260101000000-abcd';
const real = { writeFileSync: fs.writeFileSync, readFileSync: fs.readFileSync };
const full = (file) => Object.assign(new Error(`ENOSPC: no space left on device, write '${file}'`), { code: 'ENOSPC', syscall: 'write', path: file });

afterEach(() => {
  Object.assign(fs, real);
  for (const rel of ['components', 'runs', 'standards.json']) fs.rmSync(at(rel), { recursive: true, force: true });
  S.forget();
});

describe('a file with a mistake in it', () => {
  test('one broken item does not hide the others, and is named', () => {
    S.createArtifact('component', 'Good', '');
    const bad = '{\n  "status": "approved"\n  "props": []\n}';
    put('components/Bad/spec.json', bad);
    assert.deepEqual(S.listArtifacts().filter((a) => a.kind === 'component').map((a) => a.name), ['Good']);
    const [file] = S.unreadableFiles();
    assert.equal(file.file, 'components/Bad/spec.json');
    assert.equal(file.what, 'the component Bad');
    assert.match(file.error, /line 3/);
    assert.match(health().summary, /1 file cannot be read/);
    assert.match(health().unreadable.files[0], /^components\/Bad\/spec\.json: .*line 3/);
    assert.throws(() => S.getArtifact('component', 'Bad'), (e) => e.status === 409 && /components\/Bad\/spec\.json cannot be read/.test(e.message));
    assert.throws(() => S.getArtifact('component', 'Gone'), { status: 404 });
    assert.equal(fs.readFileSync(at('components/Bad/spec.json'), 'utf8'), bad);
  });

  test('a round whose file broke is named instead of not found', () => {
    put(`runs/${run}/run.json`, '');
    assert.deepEqual(S.listAllRuns().filter((r) => r.id === run), []);
    assert.deepEqual(S.unreadableFiles(), [{ file: `runs/${run}/run.json`, error: 'it is empty', what: 'a round' }]);
    assert.throws(() => S.getRun(run), (e) => e.status === 409 && /run\.json cannot be read: it is empty/.test(e.message));
  });

  test('rules that are not a list are named', () => {
    put('standards.json', '[');
    assert.equal(S.unreadableFiles()[0].what, 'the rules');
  });

  test('rules of another shape are named, not used, and not written over', () => {
    for (const text of ['{}', 'null', '"x"']) {
      put('standards.json', text);
      assert.deepEqual(S.getStandards(), []);
      assert.equal(overview().health.unreadable.files.length, 1);
      assert.throws(() => S.saveStandards([]), { status: 409 });
      assert.equal(fs.readFileSync(at('standards.json'), 'utf8'), text);
    }
  });

  test('a round or a board of another shape is named, an empty board is not', () => {
    put(`runs/${run}/run.json`, '{"variants":[null]}');
    put('board.json', '{"pins":{}}');
    assert.deepEqual(S.unreadableFiles().map((f) => f.file), ['board.json', `runs/${run}/run.json`]);
    put('board.json', '');
    assert.equal(S.unreadableFiles().length, 1);
    fs.rmSync(at('board.json'));
  });

  test('a file that was locked for a moment is not called broken', () => {
    put('components/Good/spec.json', '{"name":"Good"}');
    S.watching(S.getRoot(), true);
    fs.readFileSync = (file, ...rest) => {
      fs.readFileSync = real.readFileSync;
      throw Object.assign(new Error('EBUSY'), { code: 'EBUSY' });
    };
    try {
      assert.deepEqual(S.unreadableFiles(), []);
      assert.equal(S.getArtifact('component', 'Good').name, 'Good');
    } finally {
      S.watching(S.getRoot(), false);
    }
  });

  test('no writer goes over a design file that cannot be read', () => {
    put('components/Bad/spec.json', '{');
    assert.throws(() => S.saveSpec('component', 'Bad', {}), { status: 409 });
    assert.equal(fs.readFileSync(at('components/Bad/spec.json'), 'utf8'), '{');
  });

  test('the line is found even when the error gives none', () => {
    put('components/Bad/spec.json', '{\n  "a": "x, }",\n  "status": approved\n}');
    assert.match(S.unreadableFiles()[0].error, /line 3/);
    put('components/Bad/spec.json', '{\n  "a":\n}');
    assert.match(S.unreadableFiles()[0].error, /line 3/);
  });

  test('nothing is said when every file reads', () => {
    S.createArtifact('component', 'Good', '');
    assert.deepEqual(S.unreadableFiles(), []);
  });

  test('approving never writes over a design file it could not read', () => {
    put('components/Bad/spec.json', '{');
    put(`runs/${run}/a/Bad.tsx`, 'export function Bad() { return null; }');
    put(`runs/${run}/a/spec.json`, '{}');
    put(`runs/${run}/run.json`, JSON.stringify({ id: run, kind: 'component', name: 'Bad', createdAt: '2026-01-01', variants: [{ id: 'a', status: 'ready' }] }));
    assert.throws(() => S.approveVariant(run, 'a'), /components\/Bad\/spec\.json cannot be read/);
    assert.equal(fs.readFileSync(at('components/Bad/spec.json'), 'utf8'), '{');
  });

  test('the words for the person and their agent', () => {
    const one = [{ file: 'components/Bad/spec.json', what: 'the component Bad', error: 'Expected , at line 3 column 2' }];
    assert.equal(unreadSays(one).title, 'The component Bad can’t be read.');
    assert.match(unreadSays(one).line, /components\/Bad\/spec\.json, line 3/);
    assert.match(unreadSays([...one, ...one, ...one, ...one]).line, /and 1 more/);
    assert.match(fixAsk(one), /- components\/Bad\/spec\.json: Expected/);
  });
});

describe('typing mistakes in tokens', () => {
  test('a token whose $value is misspelled is named', () => {
    const [p] = checkTokens({ color: { text: { $type: 'color', $vaule: '#111111' } } });
    assert.equal(p.severity, 'error');
    assert.match(p.text, /color\.text has no "\$value".*"\$vaule"/);
  });
  test('an ordinary group, empty or with a description, is fine', () => {
    assert.deepEqual(checkTokens({ color: { $type: 'color', $description: 'x', text: { $value: '#111' } }, space: { $description: 'later' }, note: { $comment: 'x' }, same: { $ref: '#/color/text' }, size: { $custom: 1, a: { $value: '1px' } } }), []);
  });
  test('a color that is not a color is named, in dark too', () => {
    const said = checkTokens({ a: { $value: '#12g' }, b: { $value: '#fff', $extensions: { mode: { dark: '#12345' } } }, c: { $value: '#ffffff80' }, d: { $value: '{a}' }, e: { $value: '#0000001a 0 1px 2px' }, f: { $value: '#fff, #000' }, g: { $type: 'other', $value: '#icon' }, h: { $type: 'string', $value: '#icon' } }).map((p) => p.text);
    assert.equal(said.length, 2);
    assert.match(said[0], /^a is #12g, which is not a color/);
    assert.match(said[1], /^b is #12345 in dark/);
  });
});

describe('a disk that refuses a write', () => {
  test('says it in plain words', () => {
    assert.equal(saidOf(full('C:/x/tokens.json')), 'The disk is full, so Flipbook could not save tokens.json. Free some space, then try again.');
    assert.match(saidOf(Object.assign(new Error('EBUSY'), { code: 'EBUSY', syscall: 'open', path: '/x/a.css' })), /^Flipbook may not change a\.css right now/);
    assert.equal(saidOf(new Error('Plain words.')), 'Plain words.');
  });

  const deleting = async (refuse) => {
    put('components/Good/spec.json', '{"name":"Good"}');
    put('components/Good/Good.tsx', 'export function Good() { return null; }');
    put('components/Good/Good.css', '.good {}');
    try {
      await H.track('Deleted Good', () => {
        fs.rmSync(at('components/Good'), { recursive: true });
        S.forget();
        fs.writeFileSync = (file, ...rest) => (refuse(String(file)) ? (() => { throw full(file); })() : real.writeFileSync(file, ...rest));
        throw full(at('decisions.jsonl'));
      });
    } catch (e) {
      return e;
    }
  };

  test('a change that fails puts every file back', async () => {
    const e = await deleting(() => false);
    assert.equal(e.notPutBack, undefined);
    assert.equal(fs.existsSync(at('components/Good/Good.tsx')), true);
  });

  test('one file that cannot be put back does not stop the rest, and is named', async () => {
    const e = await deleting((file) => file.endsWith('Good.tsx'));
    assert.deepEqual(e.notPutBack, ['components/Good/Good.tsx']);
    assert.equal(fs.readFileSync(at('components/Good/Good.css'), 'utf8'), '.good {}');
    assert.equal(fs.existsSync(at('components/Good/spec.json')), true);
    assert.match(saidOf(e), /disk is full.*could not be put back either: components\/Good\/Good\.tsx\.$/);
  });

  test('a change whose Undo step cannot be saved is taken back too', async () => {
    put('product.md', 'Before');
    fs.writeFileSync = (file, ...rest) => (/\.history/.test(String(file)) ? (() => { throw full(file); })() : real.writeFileSync(file, ...rest));
    await assert.rejects(H.track('Changed it', () => fs.promises.writeFile(at('product.md'), 'After').then(() => S.forget())), { code: 'ENOSPC' });
    assert.equal(fs.readFileSync(at('product.md'), 'utf8'), 'Before');
  });
});
