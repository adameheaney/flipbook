import { TMP } from './setup.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as S from '../server/store.js';
import * as W from '../server/workspace.js';
import { openFor } from '../server/mcp/agentWorkspace.js';

function project(name) {
  const dir = path.join(TMP, name);
  const put = (rel, text) => {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), text);
  };
  put('.studio/tokens.json', '{"color":{"red":{"$value":"#f00","$type":"color"}}}\n');
  put('.studio/product.md', '# Night Market\n');
  put('.studio/runs/.history/index.json', '{"at":-1,"entries":[]}');
  put('.studio/versions/.view/x.txt', 'scratch');
  return { dir, put };
}

test('a project with only the earlier folder is copied once, and that folder stays as it was', () => {
  const { dir, put } = project('earlier');
  const seen = W.checkFolder(dir);
  assert.deepEqual([seen.isFlipbook, seen.name], [true, 'Night Market']);
  assert.equal(fs.existsSync(path.join(dir, '.flipbook')), false);
  assert.equal(W.openWorkspace(dir).current.name, 'Night Market');
  assert.match(JSON.stringify(S.getTokens().raw), /#f00/);
  assert.ok(fs.existsSync(path.join(dir, '.flipbook/runs/.history/index.json')));
  assert.equal(fs.existsSync(path.join(dir, '.flipbook/versions/.view/x.txt')), false);
  S.saveProduct('# Day Market\n');
  assert.equal(fs.readFileSync(path.join(dir, '.studio/product.md'), 'utf8'), '# Night Market\n');
  W.openWorkspace(null);
  put('.studio/product.md', '# Changed later\n');
  assert.equal(W.openWorkspace(dir).current.name, 'Day Market');
  W.openWorkspace(null);
});

test('an agent can open it, and a copy that stopped halfway is made again', () => {
  const { dir, put } = project('agents');
  put('.flipbook.copying/half.txt', 'x');
  assert.equal('new' in openFor('one', { folder: dir }), false);
  assert.ok(fs.existsSync(path.join(dir, '.flipbook/tokens.json')));
  assert.equal(fs.existsSync(path.join(dir, '.flipbook.copying')), false);
  assert.equal(fs.existsSync(path.join(dir, '.flipbook/half.txt')), false);
  W.openWorkspace(null);
});

test('leftovers in the new folder do not hide the earlier design system, and are kept', () => {
  const { dir, put } = project('leftovers');
  put('.studio/runs/old/run.json', '{}');
  put('.flipbook/runs/new/run.json', '{}');
  put('.flipbook/runs/.history/index.json', '{"at":-1,"entries":[],"mine":true}');
  assert.equal(W.checkFolder(dir).name, 'Night Market');
  W.openWorkspace(dir);
  assert.match(fs.readFileSync(path.join(dir, '.flipbook/tokens.json'), 'utf8'), /#f00/);
  assert.deepEqual(fs.readdirSync(path.join(dir, '.flipbook/runs')).filter((f) => !f.startsWith('.')).sort(), ['new', 'old']);
  assert.match(fs.readFileSync(path.join(dir, '.flipbook/runs/.history/index.json'), 'utf8'), /mine/);
  assert.equal(fs.existsSync(path.join(dir, '.flipbook.copying')), false);
  W.openWorkspace(null);
});
