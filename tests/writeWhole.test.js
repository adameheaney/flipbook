import { TMP, ROOT, TOKENS, put, read, resetRoot } from './setup.js';
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as S from '../server/store.js';
import * as V from '../server/versions.js';
import * as H from '../server/history/history.js';
import { saveImage } from '../server/board.js';
import { cleanup } from '../server/storage.js';
import { clearParts, partsFolder, writeWhole } from '../server/writeWhole.js';

const PARTS = partsFolder(ROOT);
const parts = () => (fs.existsSync(PARTS) ? fs.readdirSync(PARTS) : []);
const failed = (code) => Object.assign(new Error(code), { code });
const colored = (value) => ({ ...TOKENS, color: { ...TOKENS.color, bg: { $value: value, $type: 'color' } } });

function stopsHalfway(t, name) {
  const real = fs.writeFileSync;
  t.mock.method(fs, 'writeFileSync', (file, data, ...rest) => {
    if (!String(data).includes(name)) return real(file, data, ...rest);
    real(file, String(data).slice(0, String(data).length >> 1));
    throw failed('ENOSPC');
  });
}

beforeEach(() => {
  resetRoot();
  V.forgetSyncs();
  S.forget();
  fs.rmSync(path.join(ROOT, 'versions'), { recursive: true, force: true });
  S.init();
  S.createArtifact('component', 'Card');
  put('components/Card/Card.tsx', 'export const Card = () => null;\n');
});

describe('a write that stops halfway leaves the file as it was', () => {
  const cases = {
    'tokens.json': ['tokens.json', () => S.saveTokens(colored('#abcabc')), '#abcabc'],
    'spec.json': ['components/Card/spec.json', () => S.saveSpec('component', 'Card', { ...S.getArtifact('component', 'Card').spec, description: 'marked-text' }), 'marked-text'],
    'a design file': ['components/Card/Card.tsx', () => S.replaceCode(path.join(ROOT, 'components/Card'), { 'Card.tsx': 'export const Card = () => "marked-text";\n' }), 'marked-text'],
    'a round': ['runs/r1/run.json', () => S.saveStoredRun({ id: 'r1', brief: 'marked-text', variants: [] }), 'marked-text'],
    'a version list': ['versions/tokens/index.json', () => {
      S.saveTokens(colored('#222222'));
      S.logDecision({ action: 'tokens-changed' });
      V.sync('tokens', 'tokens');
    }, '"versions"'],
  };
  for (const [what, [rel, change, mark]] of Object.entries(cases)) {
    test(what, (t) => {
      S.writeJson(path.join(ROOT, 'runs/r1/run.json'), { id: 'r1', brief: 'before', variants: [] });
      V.syncAll();
      const before = read(rel);
      const beside = fs.readdirSync(path.dirname(path.join(ROOT, rel)));
      stopsHalfway(t, mark);
      assert.throws(change, { code: 'ENOSPC' });
      t.mock.restoreAll();
      assert.equal(read(rel), before);
      assert.deepEqual(fs.readdirSync(path.dirname(path.join(ROOT, rel))), beside);
      assert.deepEqual(parts(), []);
    });
  }

  test('the undo history', async (t) => {
    await H.track('One', () => S.saveTokens(colored('#111111')));
    const before = read('runs/.history/index.json');
    stopsHalfway(t, 'marked-label');
    await assert.rejects(H.track('marked-label', () => S.saveTokens(colored('#222222'))), { code: 'ENOSPC' });
    t.mock.restoreAll();
    assert.equal(read('runs/.history/index.json'), before);
  });

  test('an Undo', async (t) => {
    await H.track('One', () => S.saveTokens(colored('#abcabc')));
    const before = read('tokens.json');
    stopsHalfway(t, '#ffffff');
    assert.throws(() => H.undo(), { code: 'ENOSPC' });
    t.mock.restoreAll();
    assert.equal(read('tokens.json'), before);
    H.undo();
    assert.equal(JSON.parse(read('tokens.json')).color.bg.$value, '#ffffff');
  });

  test('the settings', (t) => {
    S.saveConfig({ current: null, recent: ['one'] });
    stopsHalfway(t, 'marked-text');
    assert.throws(() => S.saveConfig({ current: null, recent: ['marked-text'] }), { code: 'ENOSPC' });
    t.mock.restoreAll();
    assert.deepEqual(S.readConfig().recent, ['one']);
    S.saveConfig({ current: null, recent: [] });
  });

  test('a mood board picture is not kept as half of one', (t) => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><title>marked-text</title></svg>');
    stopsHalfway(t, 'marked-text');
    assert.throws(() => saveImage('a.svg', svg), { code: 'ENOSPC' });
    t.mock.restoreAll();
    const { image } = saveImage('a.svg', svg);
    assert.equal(read(`board/${image}`), svg.toString());
  });
});

describe('replacing a file', () => {
  const file = path.join(ROOT, 'components/Card/Card.tsx');

  test('Undo and Redo put the exact text back and leave nothing behind', async () => {
    const was = read('tokens.json');
    await H.track('Changed tokens', () => S.saveTokens(colored('#abcabc')));
    const now = read('tokens.json');
    assert.notEqual(now, was);
    for (const [step, text] of [[H.undo, was], [H.redo, now], [H.undo, was]]) {
      step();
      assert.equal(read('tokens.json'), text);
      assert.match(read('tokens.css'), new RegExp(`--color-bg: ${JSON.parse(text).color.bg.$value};`));
    }
    assert.deepEqual(parts(), []);
  });

  for (const code of ['EBUSY', 'EPERM', 'EXDEV']) {
    test(`a file that cannot be moved over (${code}) is written in place`, (t) => {
      t.mock.method(fs, 'renameSync', () => {
        throw failed(code);
      });
      S.writeText(file, 'after');
      t.mock.restoreAll();
      assert.equal(read('components/Card/Card.tsx'), 'after');
      assert.deepEqual(parts(), []);
    });
  }

  test('the text is flushed to disk before the file is put in place', (t) => {
    const order = [];
    for (const name of ['fsyncSync', 'renameSync']) {
      const real = fs[name].bind(fs);
      t.mock.method(fs, name, (...args) => {
        order.push(name);
        return real(...args);
      });
    }
    S.writeText(file, 'after');
    t.mock.restoreAll();
    assert.deepEqual(order, ['fsyncSync', 'renameSync']);
  });

  test('a file held for a moment is waited for', (t) => {
    const real = fs.renameSync;
    let held = 3;
    t.mock.method(fs, 'renameSync', (...args) => {
      if (held-- > 0) throw failed('EBUSY');
      return real(...args);
    });
    S.writeText(file, 'after');
    assert.equal(held, -1);
    assert.equal(read('components/Card/Card.tsx'), 'after');
  });

  test('a save does not fail because its leftover could not be removed', (t) => {
    t.mock.method(fs, 'renameSync', () => {
      throw failed('EBUSY');
    });
    t.mock.method(fs, 'rmSync', () => {
      throw failed('EBUSY');
    });
    S.writeText(file, 'after');
    t.mock.restoreAll();
    assert.equal(read('components/Card/Card.tsx'), 'after');
  });

  test('where no new file can be made, the file itself is still saved', (t) => {
    const real = fs.writeFileSync;
    t.mock.method(fs, 'writeFileSync', (at, ...rest) => {
      if (String(at).endsWith('.part')) throw failed('EACCES');
      return real(at, ...rest);
    });
    S.writeText(file, 'after');
    t.mock.restoreAll();
    assert.equal(read('components/Card/Card.tsx'), 'after');
  });

  test('a read-only file stays as it is', { skip: process.getuid?.() === 0 }, () => {
    const was = read('components/Card/Card.tsx');
    fs.chmodSync(file, 0o444);
    try {
      assert.throws(() => S.writeText(file, 'after'), (e) => ['EPERM', 'EACCES'].includes(e.code));
      assert.equal(read('components/Card/Card.tsx'), was);
    } finally {
      fs.chmodSync(file, 0o644);
    }
  });

  test('a file keeps its permissions', { skip: process.platform === 'win32' }, () => {
    fs.chmodSync(file, 0o600);
    S.writeText(file, 'after');
    assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  });

  test('a file with a second name keeps both', () => {
    const other = path.join(TMP, 'second-name.tsx');
    fs.linkSync(file, other);
    S.writeText(file, 'after');
    assert.equal(fs.readFileSync(other, 'utf8'), 'after');
    fs.rmSync(other);
  });

  test('a folder that is a link to one in the workspace is written through, and stays a link', () => {
    const far = path.join(ROOT, 'far-away');
    fs.mkdirSync(far, { recursive: true });
    fs.writeFileSync(path.join(far, 'Far.tsx'), 'before');
    const link = path.join(ROOT, 'components', 'Far');
    fs.symlinkSync(far, link, 'junction');
    S.writeText(path.join(link, 'Far.tsx'), 'after');
    assert.deepEqual(fs.readdirSync(far), ['Far.tsx']);
    assert.equal(fs.readFileSync(path.join(far, 'Far.tsx'), 'utf8'), 'after');
    assert.equal(fs.lstatSync(link).isSymbolicLink(), true);
    fs.unlinkSync(link);
    fs.rmSync(far, { recursive: true });
  });

  test('a folder that is gone is not made again by a write into it', () => {
    fs.rmSync(path.dirname(file), { recursive: true });
    assert.throws(() => S.writeText(file, 'after'), { code: 'ENOENT' });
    assert.equal(fs.existsSync(path.dirname(file)), false);
  });
});

describe('parts a crash left behind', () => {
  const leave = (name, age, dir = PARTS) => {
    const at = path.join(dir, name);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(at, 'half');
    fs.utimesSync(at, new Date(Date.now() - age), new Date(Date.now() - age));
  };

  test('are removed when the workspace opens and by Clean up, but not one being written now', async () => {
    leave('1.old.part', 3600000);
    leave('2.new.part', 0);
    leave('mine.txt', 3600000);
    S.init();
    assert.deepEqual(parts(), ['2.new.part', 'mine.txt']);
    leave('1.old.part', 3600000);
    await cleanup();
    assert.deepEqual(parts(), ['2.new.part', 'mine.txt']);
  });

  test('a link in their place is neither written nor cleaned through', () => {
    const far = path.join(TMP, 'not-parts');
    leave('1.old.part', 3600000, far);
    fs.rmSync(PARTS, { recursive: true, force: true });
    fs.symlinkSync(far, PARTS, 'junction');
    clearParts(ROOT);
    S.writeText(path.join(ROOT, 'components/Card/Card.tsx'), 'after');
    assert.deepEqual(fs.readdirSync(far), ['1.old.part']);
    assert.deepEqual(fs.readdirSync(path.join(ROOT, 'components/Card')).sort(), ['Card.tsx', 'spec.json']);
    fs.unlinkSync(PARTS);
  });
});

test('a file outside a workspace is replaced whole, through a link, and leaves nothing behind', () => {
  const dir = path.join(TMP, 'whole');
  writeWhole(path.join(dir, 'a.json'), 'one');
  writeWhole(path.join(dir, 'a.json'), 'two');
  assert.deepEqual(fs.readdirSync(dir), ['a.json']);
  assert.equal(fs.readFileSync(path.join(dir, 'a.json'), 'utf8'), 'two');
  fs.symlinkSync(dir, path.join(TMP, 'whole-link'), 'junction');
  writeWhole(path.join(TMP, 'whole-link', 'a.json'), 'three');
  assert.equal(fs.readFileSync(path.join(dir, 'a.json'), 'utf8'), 'three');
});
