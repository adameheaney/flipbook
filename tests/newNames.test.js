import { put, resetRoot } from './setup.js';
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import * as S from '../server/store.js';
import * as H from '../server/history/history.js';
import { renameArtifact } from '../server/artifacts.js';
import { startRun } from '../server/rounds/generate.js';
import { callTool } from '../server/mcp/tools.js';
import { readBody } from '../server/http.js';

before(() => resetRoot());

test('a new item cannot take a name a folder cannot have everywhere', async () => {
  for (const name of ['Con', 'NUL', 'Aux', 'Com1', 'LPT9']) assert.throws(() => S.checkNewName(name), /Windows keeps the name/, name);
  assert.throws(() => S.checkNewName('A'.repeat(61)), /60 letters or fewer/);
  for (const name of ['Console', 'Auxiliary', 'Com', 'A'.repeat(60)]) assert.equal(S.checkNewName(name), name);
  const said = JSON.stringify(await callTool('flipbook_start_round', { kind: 'component', name: 'Aux', brief: 'x', count: 1 }).catch((e) => e.message));
  assert.match(said, /Windows keeps the name Aux/);
});

test('an item cannot be renamed to such a name', () => {
  S.createArtifact('component', 'Plain');
  for (const name of ['Aux', 'A'.repeat(61)]) assert.throws(() => renameArtifact('component', 'Plain', name), { status: 400 }, name);
  assert.equal(S.getArtifact('component', 'Plain').spec.name, 'Plain');
});

test('an item that already has a long name keeps working, and Undo brings the name back', async () => {
  const long = 'Long'.repeat(20);
  put(`components/${long}/spec.json`, { name: long, kind: 'component', status: 'draft' });
  put(`components/${long}/${long}.tsx`, `export const ${long} = () => null;\n`);
  S.forget();
  S.saveSpec('component', long, { ...S.getArtifact('component', long).spec, description: 'Changed' });
  const run = startRun({ kind: 'component', name: long, brief: 'x', count: 1 });
  assert.equal(S.getRun(run.id).name, long);
  S.saveStoredRun({ ...S.getStoredRun(run.id), variants: [{ id: 'a', status: 'stopped' }] });
  await H.track('Renamed', () => renameArtifact('component', long, 'Short'), [run.id]);
  assert.equal(S.getArtifact('component', 'Short').hasCode, true);
  H.undo();
  assert.equal(S.getArtifact('component', long).spec.description, 'Changed');
});

test('a request body that is not an object is refused as a bad request', async () => {
  for (const text of ['null', '"x"', '1', 'true']) await assert.rejects(readBody(Readable.from([Buffer.from(text)])), { status: 400 }, text);
  assert.deepEqual(await readBody(Readable.from([])), {});
  assert.deepEqual(await readBody(Readable.from([Buffer.from('{"a":1}')])), { a: 1 });
});
