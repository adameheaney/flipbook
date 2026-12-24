import { TMP } from './setup.js';
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import { closeCommand } from '../desktop/installer.mjs';

const SCRIPT = fs.readFileSync(new URL('../desktop/closeFlipbook.ps1', import.meta.url), 'utf8');
const written = closeCommand(SCRIPT);
const asWindowsRunsIt = written.replaceAll('$$', '$');
const started = [];
after(() => started.forEach((child) => child.kill()));

test('the command that closes Flipbook fits in the installer script', () => {
  assert.ok(!/["`\n]/.test(written), 'a quote or a line break would end the command early');
  assert.ok(!/(?<!\$)\$(?:\$\$)*(?!\$)/.test(written), 'NSIS reads a single $ as one of its own');
  assert.ok(written.length < 8000);
});

test('an update closes an agent’s connector when it is all that runs, and leaves other copies alone', { skip: process.platform !== 'win32' }, async () => {
  const copy = async (name) => {
    const dir = path.join(TMP, name);
    const exe = path.join(dir, 'Flipbook.exe');
    const connector = path.join(dir, 'flipbook-connector.mjs');
    fs.mkdirSync(dir);
    fs.copyFileSync(process.execPath, exe);
    fs.writeFileSync(connector, 'console.log("up"); setInterval(() => {}, 1000);');
    const child = spawn(exe, [connector], { stdio: ['ignore', 'pipe', 'inherit'] });
    started.push(child);
    await once(child.stdout, 'data');
    return { exe, child };
  };
  const [installed, other] = await Promise.all([copy('installed'), copy('other')]);
  const gone = once(installed.child, 'exit');
  const { status } = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', asWindowsRunsIt], { env: { ...process.env, FLIPBOOK_EXE: installed.exe } });
  assert.equal(status, 0);
  await gone;
  assert.equal(other.child.exitCode, null);
});
