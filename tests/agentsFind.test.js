import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { TMP } from './setup.js';
import { diskFor, findAgent } from '../server/agents/find.js';
import { commandFor, runAgent } from '../server/agents/run.js';

const disk = (files, folders = {}) => ({ isFile: (f) => files.includes(f), folders: (d) => folders[d] ?? [] });
const win = (files, { env = {}, folders } = {}) => ({ platform: 'win32', home: 'C:\\Users\\me', env: { LOCALAPPDATA: 'C:\\Users\\me\\AppData\\Local', APPDATA: 'C:\\Users\\me\\AppData\\Roaming', ...env }, disk: disk(files, folders) });
const nix = (platform, files, PATH = '') => ({ platform, home: '/home/me', env: { PATH }, disk: disk(files) });

test('Windows: PATH in any case, then the usual folders', () => {
  const onPath = 'D:\\tools\\claude.cmd';
  assert.deepEqual(findAgent('claude-code', win([onPath], { env: { Path: 'C:\\x;"D:\\tools"' } })), { file: onPath, onPath: true });
  const local = 'C:\\Users\\me\\.local\\bin\\claude.exe';
  assert.deepEqual(findAgent('claude-code', win([local])), { file: local, onPath: false });
  const npm = 'C:\\Users\\me\\AppData\\Roaming\\npm\\claude.cmd';
  assert.equal(findAgent('claude-code', win([npm])).file, npm);
  assert.equal(findAgent('antigravity', win([])), null);
});

test('Windows: a store alias and a relative PATH folder are never used', () => {
  const alias = 'C:\\Users\\me\\AppData\\Local\\Microsoft\\WindowsApps';
  assert.equal(findAgent('claude-code', win([`${alias}\\claude.exe`, 'bin\\claude.exe', 'claude.exe'], { env: { PATH: `${alias};bin;.;` } })), null);
});

test('Windows: the newest Codex build that has the program', () => {
  const bin = 'C:\\Users\\me\\AppData\\Local\\OpenAI\\Codex\\bin';
  const folders = { [bin]: [{ name: 'old', at: 1 }, { name: 'new', at: 2 }, { name: 'rg-only', at: 3 }] };
  assert.deepEqual(findAgent('codex', win([`${bin}\\old\\codex.exe`, `${bin}\\new\\codex.exe`], { folders })), { file: `${bin}\\new\\codex.exe`, onPath: false });
});

test('macOS and Linux: PATH, then the usual folders', () => {
  assert.deepEqual(findAgent('codex', nix('linux', ['/opt/x/codex'], '/bin:/opt/x')), { file: '/opt/x/codex', onPath: true });
  assert.equal(findAgent('claude-code', nix('linux', ['/home/me/.local/bin/claude'])).file, '/home/me/.local/bin/claude');
  assert.equal(findAgent('antigravity', nix('darwin', ['/opt/homebrew/bin/agy'])).file, '/opt/homebrew/bin/agy');
  const app = '/Applications/Codex.app/Contents/Resources/codex';
  assert.equal(findAgent('codex', nix('darwin', [app])).file, app);
  assert.equal(findAgent('codex', nix('linux', [app])), null);
});

test('the real disk: a folder is not a program, a missing folder is empty', () => {
  const d = diskFor(process.platform);
  assert.equal(d.isFile(TMP), false);
  assert.equal(d.isFile(path.join(TMP, 'nope')), false);
  assert.deepEqual(d.folders(path.join(TMP, 'nope')), []);
});

test('a .cmd goes through cmd.exe with its path out of the command line', () => {
  const made = commandFor('C:\\a & b\\claude.cmd', ['mcp', 'remove', 'flipbook'], { platform: 'win32', env: { SystemRoot: 'C:\\Windows' } });
  assert.equal(made.file, 'C:\\Windows\\System32\\cmd.exe');
  assert.equal(made.args.at(-1), '""%FLIPBOOK_AGENT_PROGRAM%" mcp remove flipbook"');
  assert.equal(made.options.env.FLIPBOOK_AGENT_PROGRAM, 'C:\\a & b\\claude.cmd');
  assert.deepEqual(commandFor('/bin/claude', ['mcp'], { platform: 'linux', env: {} }).args, ['mcp']);
  assert.equal(commandFor('/home/me/.nvm/bin/codex', ['mcp'], { platform: 'darwin', env: { PATH: '/usr/bin:/bin' } }).options.env.PATH, '/usr/bin:/bin:/home/me/.nvm/bin:/opt/homebrew/bin:/usr/local/bin');
  for (const bad of ['a b', 'a&b', '%PATH%', 'a"b', '']) assert.throws(() => commandFor('x.cmd', [bad], { platform: 'win32', env: {} }));
});

test('a real .cmd in an awkward folder gets its arguments', { skip: process.platform !== 'win32' }, async () => {
  const dir = path.join(TMP, 'a & b %PATH% (c)!');
  fs.mkdirSync(dir, { recursive: true });
  const shim = path.join(dir, 'fake.cmd');
  fs.writeFileSync(shim, '@echo off\r\necho %* > "%~dp0out.txt"\r\nexit /b %2\r\n');
  assert.deepEqual(await runAgent(shim, ['add', '0', 'http://127.0.0.1:5199/mcp']), { ok: true, timedOut: false });
  assert.equal(fs.readFileSync(path.join(dir, 'out.txt'), 'utf8').trim(), 'add 0 http://127.0.0.1:5199/mcp');
  assert.deepEqual(await runAgent(shim, ['add', '3']), { ok: false, timedOut: false });
});

test('a program that hangs is stopped, one that cannot start is a failure', async () => {
  const hang = path.join(TMP, 'hang.mjs');
  fs.writeFileSync(hang, 'setInterval(() => {}, 1000);\n');
  assert.deepEqual(await runAgent(process.execPath, ['hang.mjs'], { cwd: TMP, limit: 300 }), { ok: false, timedOut: true });
  assert.deepEqual(await runAgent(path.join(TMP, 'nope.exe'), ['mcp']), { ok: false, timedOut: false });
});
