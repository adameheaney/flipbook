import './setup.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { FLIPBOOK_DIR } from './setup.js';
import { about, computerName, packageVersion } from '../server/about.js';
import { reportLink } from '../src/flipbook/help/report.ts';

test('the computer is named as people know it, with nothing about its owner', () => {
  assert.equal(computerName({ platform: 'win32', name: 'Windows 11 Home' }), 'Windows 11 Home');
  assert.equal(computerName({ platform: 'darwin', chip: 'Apple M4' }), 'Mac with Apple silicon');
  assert.equal(computerName({ platform: 'darwin', chip: 'Intel(R) Core(TM) i7' }), 'Mac with Intel');
  assert.equal(computerName({ platform: 'linux', name: '#1 SMP by adam' }), 'Linux');
  assert.deepEqual(Object.keys(about()), ['version', 'computer']);
  assert.equal(about().version, packageVersion());
});

test('Report a problem fills in fields the form really has', () => {
  const form = fs.readFileSync(path.join(FLIPBOOK_DIR, '.github/ISSUE_TEMPLATE/bug.yml'), 'utf8');
  const { searchParams: asked, origin, pathname } = new URL(reportLink({ version: '0.1.0', computer: 'Windows 11 Home' }, true));
  assert.equal(origin + pathname, 'https://github.com/adameheaney/flipbook/issues/new');
  assert.deepEqual(Object.fromEntries(asked), { template: 'bug.yml', version: '0.1.0, desktop app', computer: 'Windows 11 Home' });
  for (const id of ['version', 'computer']) assert.match(form, new RegExp(`id: ${id}\\n`), id);
  assert.equal(new URL(reportLink({ version: '0.1.0', computer: 'Linux' }, false)).searchParams.get('version'), '0.1.0, in a browser');
  assert.deepEqual([...new URL(reportLink(null, true)).searchParams.keys()], ['template']);
});
