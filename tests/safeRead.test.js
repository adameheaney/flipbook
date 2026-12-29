import { TMP } from './setup.js';
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { safeRead } from '../server/scan/safeRead.js';
import { replacedFrom } from '../server/app/redesigns.js';
import { realPath } from '../server/paths.js';

const APP = path.join(TMP, 'safe-read');
const windows = process.platform === 'win32';
const SECRET = 'export const Secret = 1;\n';
const refused = (rel) => {
  for (const near of [{}, { reals: new Map() }]) {
    const got = safeRead(APP, rel, undefined, near);
    assert.equal(got.text, undefined, rel);
    assert.match(got.skipped, /may hold secrets|inside \.git/, rel);
  }
};

before(() => {
  for (const rel of ['.env', '.env.production', 'server.pem', '.git/config', '.aws/credentials', 'src/.ssh/known', 'src/Card.jsx', 'src/a~b.js', 'src/environment.js']) {
    fs.mkdirSync(path.dirname(path.join(APP, rel)), { recursive: true });
    fs.writeFileSync(path.join(APP, rel), SECRET);
  }
});

test('a file that usually holds secrets is not read, nor one in a folder that does', () => {
  for (const rel of ['.env', '.ENV', '.env.production', 'server.pem', '.git/config', '.aws/credentials', 'src/.ssh/known']) refused(rel);
});

test('files with ordinary names are read', () => {
  for (const rel of ['src/Card.jsx', 'src/a~b.js', 'src/environment.js']) assert.equal(safeRead(APP, rel).text, SECRET, rel);
});

test('an app inside a folder with a secret name is still read', () => {
  const app = path.join(TMP, '.docker', 'app');
  fs.mkdirSync(app, { recursive: true });
  fs.writeFileSync(path.join(app, 'Card.jsx'), SECRET);
  assert.equal(safeRead(app, 'Card.jsx').text, SECRET);
});

test('a link to a secret file is judged by where it leads', (t) => {
  fs.symlinkSync(path.join(APP, '.aws'), path.join(APP, 'src/cloud'), 'junction');
  refused('src/cloud/credentials');
  try {
    fs.symlinkSync(path.join(APP, '.env'), path.join(APP, 'src/notes.js'), 'file');
  } catch {
    return t.diagnostic('this computer lets no program make a link to a file');
  }
  refused('src/notes.js');
});

test('the other ways Windows spells a secret file do not get it read', { skip: !windows }, () => {
  for (const rel of ['.env::$DATA', '.env.production::$DATA', 'server.pem::$data', '.git::$INDEX_ALLOCATION/config', '.aws::$INDEX_ALLOCATION/credentials']) refused(rel);
  const short = [['ENV~1', '.env'], ['ENV~1.PRO', '.env.production'], ['GIT~1/config', '.git/config'], ['AWS~1/credentials', '.aws/credentials']];
  for (const [name, long] of short) if (realPath(path.join(APP, name)) === realPath(path.join(APP, long))) refused(name);
});

test('a secret file cannot be the component a round starts from, however it is spelled', { skip: !windows }, () => {
  for (const name of ['server.pem', 'server.pem::$DATA', '.aws::$INDEX_ALLOCATION/credentials']) assert.match(replacedFrom(`${name}#Secret`, 'Secret', { app: APP, root: path.join(TMP, 'safe-read-workspace') }).error, /is not a component file/, name);
});
