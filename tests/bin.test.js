import { FLIPBOOK_DIR } from './setup.js';
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { parseSync } from 'oxc-parser';
import { PACKAGE, DEFAULT_PORT, parseArgs, startPort, flipbookEnv, folderPath, helpText, packageVersion, shouldOpen, openCommand } from '../bin/cli.mjs';
import { DEFAULT_PORT as START_PORT } from '../scripts/start.mjs';
import { PROJECT, nodeModulesDirs, packageDir, packageNameOf, runtimePackages } from '../server/packagePaths.js';
import { SHARED } from '../server/compile/compiler.js';

const MANIFEST = JSON.parse(fs.readFileSync(path.join(FLIPBOOK_DIR, 'package.json'), 'utf8'));
const ENTRIES = ['bin/flipbook.mjs', 'scripts/start.mjs', 'server/handlers.js'];
const READ_AT_RUNTIME = ['scripts/flipbook-mcp.mjs', 'docs/file-formats.md', 'src/lucideCore.ts', 'src/designFlow.ts', 'server/starter/standards.json', 'dist/index.html', 'dist/preview/view.html', 'dist/share-viewer.js', 'dist/share-viewer-still.js'];
const slash = (p) => p.replace(/\\/g, '/');
const packageOf = (spec) => spec.split('/').slice(0, spec.startsWith('@') ? 2 : 1).join('/');
const covered = (rel) => MANIFEST.files.some((f) => (f.endsWith('/') ? rel.startsWith(f) : rel === f));

function importGraph(entries) {
  const files = new Set();
  const bare = new Set();
  const visit = (file) => {
    const rel = slash(path.relative(FLIPBOOK_DIR, file));
    if (files.has(rel)) return;
    files.add(rel);
    const code = fs.readFileSync(file, 'utf8');
    const { module } = parseSync(file, code);
    const specs = [
      ...module.staticImports.map((i) => i.moduleRequest.value),
      ...module.staticExports.flatMap((e) => e.entries.map((x) => x.moduleRequest?.value).filter(Boolean)),
      ...module.dynamicImports.map((d) => /^(['"])([^'"]+)\1$/.exec(code.slice(d.moduleRequest.start, d.moduleRequest.end))?.[2]).filter(Boolean),
    ];
    for (const spec of specs) {
      if (spec.startsWith('.')) visit(path.resolve(path.dirname(file), spec));
      else if (!spec.startsWith('node:')) bare.add(spec);
    }
  };
  for (const entry of entries) visit(path.join(FLIPBOOK_DIR, entry));
  return { files: [...files].sort(), bare: [...bare].sort() };
}

describe('the flipbook command line', () => {
  test('reads a folder, --port, --strict-port, --help and --version', () => {
    assert.deepEqual(parseArgs([]), { help: false, version: false, port: null, strictPort: false, open: true, folder: null });
    assert.deepEqual(parseArgs(['../app', '--port', '5300', '--strict-port']), { help: false, version: false, port: 5300, strictPort: true, open: true, folder: '../app' });
    assert.equal(parseArgs(['--port=5201']).port, 5201);
    assert.equal(parseArgs(['-p', '5202']).port, 5202);
    assert.equal(parseArgs(['-h']).help, true);
    assert.equal(parseArgs(['--version']).version, true);
    assert.equal(parseArgs(['--', '--odd-folder']).folder, '--odd-folder');
  });

  test('refuses a bad port, an unknown option and a second folder, saying which', () => {
    assert.match(parseArgs(['--port']).error, /needs a port number/);
    assert.match(parseArgs(['--port', 'abc']).error, /not "abc"/);
    assert.match(parseArgs(['--port', '70000']).error, /1 to 65535/);
    assert.match(parseArgs(['--port', '0']).error, /1 to 65535/);
    assert.match(parseArgs(['--strictPort']).error, /Unknown option --strictPort/);
    assert.match(parseArgs(['a', 'b']).error, /one folder/);
  });

  test('takes the port from --port, then PORT, then 5199, the same default as npm start', () => {
    assert.equal(DEFAULT_PORT, START_PORT);
    assert.deepEqual(startPort({ port: 5300 }, { PORT: '5400' }), { port: 5300 });
    assert.deepEqual(startPort({ port: null }, { PORT: '5400' }), { port: 5400 });
    assert.deepEqual(startPort({ port: null }, {}), { port: 5199 });
    assert.match(startPort({ port: null }, { PORT: 'x' }).error, /PORT must be/);
  });

  test('keeps settings and the sample workspace in the config folder, never in the package', () => {
    const home = path.resolve('/home/someone');
    const cwd = path.resolve('/work');
    assert.deepEqual(flipbookEnv({ env: {}, cwd, home }), { FLIPBOOK_CONFIG_DIR: path.join(home, '.flipbook'), FLIPBOOK_WORKSPACE: path.join(home, '.flipbook', 'workspace') });
    assert.deepEqual(flipbookEnv({ env: { FLIPBOOK_CONFIG_DIR: 'cfg' }, cwd, home }), { FLIPBOOK_CONFIG_DIR: path.join(cwd, 'cfg'), FLIPBOOK_WORKSPACE: path.join(cwd, 'cfg', 'workspace') });
    assert.equal(flipbookEnv({ env: { FLIPBOOK_WORKSPACE: 'ws' }, cwd, home }).FLIPBOOK_WORKSPACE, path.join(cwd, 'ws'));
  });

  test('resolves a folder from where the command runs, and the package from its own files', () => {
    const cwd = path.resolve('/work/here');
    assert.equal(folderPath('../app', cwd), path.resolve('/work/app'));
    assert.equal(folderPath('"/abs/app"', cwd), path.resolve('/abs/app'));
    assert.equal(PACKAGE, FLIPBOOK_DIR);
    assert.equal(PROJECT, FLIPBOOK_DIR);
    assert.equal(packageVersion(), MANIFEST.version);
    assert.match(helpText('1.2.3'), /^Flipbook 1\.2\.3/);
  });

  test('finds packages in every node_modules above the package, as Node does', () => {
    const from = path.resolve('/a/node_modules/flipbook');
    assert.deepEqual(nodeModulesDirs(from), [path.resolve('/a/node_modules/flipbook/node_modules'), path.resolve('/a/node_modules'), path.resolve('/node_modules')]);
    assert.equal(packageDir('lucide-react'), path.join(FLIPBOOK_DIR, 'node_modules', 'lucide-react'));
    assert.equal(packageDir('no-such-package-here'), null);
  });

  test('knows the packages Flipbook depends on, with theirs, and which package a file is in', () => {
    const own = runtimePackages();
    for (const name of [...Object.keys(MANIFEST.dependencies), 'scheduler', 'framer-motion']) assert.ok(own.has(name), name);
    assert.ok(!own.has('vite') && !own.has('typescript') && !own.has('@xyflow/react'));
    assert.equal(packageNameOf(path.join('/x', 'node_modules', 'react', 'index.js')), 'react');
    assert.equal(packageNameOf(path.join('/x', 'node_modules', 'a', 'node_modules', '@scope', 'b', 'c.js')), '@scope/b');
    assert.equal(packageNameOf(path.join('/x', 'src', 'a.js')), null);
  });
});

describe('the package', () => {
  const graph = importGraph(ENTRIES);

  test('runs the flipbook command from a file it ships, and builds before it is packed', () => {
    assert.equal(MANIFEST.bin.flipbook, 'bin/flipbook.mjs');
    assert.ok(covered(MANIFEST.bin.flipbook));
    assert.equal(MANIFEST.scripts.prepack, 'npm run build');
    assert.ok(fs.readFileSync(path.join(FLIPBOOK_DIR, MANIFEST.bin.flipbook), 'utf8').startsWith('#!/usr/bin/env node\n'));
  });

  test('"files" holds every file the server imports or reads', () => {
    assert.ok(graph.files.includes('server/compile/compiler.js'));
    const missing = [...graph.files, ...READ_AT_RUNTIME].filter((rel) => !covered(rel));
    assert.deepEqual(missing, []);
  });

  test('"dependencies" holds every package the server loads, and never Vite', () => {
    const loaded = new Set([...graph.bare, ...SHARED.filter((s) => !s.startsWith('@flipbook/') && s !== '@flow'), 'lucide-react'].map(packageOf));
    const missing = [...loaded].filter((name) => !MANIFEST.dependencies[name]);
    assert.deepEqual(missing, []);
    assert.deepEqual([...loaded].filter((name) => name === 'vite' || name.startsWith('@vitejs/')), []);
  });
});

describe('opening the browser', () => {
  test('--no-open turns it off', () => {
    assert.equal(parseArgs(['--no-open']).open, false);
    assert.equal(parseArgs(['../app', '--no-open']).folder, '../app');
  });

  test('it opens only in a terminal, outside CI, and not when turned off', () => {
    const on = parseArgs([]);
    assert.equal(shouldOpen(on, { env: {}, tty: true }), true);
    assert.equal(shouldOpen(on, { env: { CI: 'true' }, tty: true }), false);
    assert.equal(shouldOpen(on, { env: {}, tty: false }), false);
    assert.equal(shouldOpen(parseArgs(['--no-open']), { env: {}, tty: true }), false);
  });

  test('each system uses its own opener', () => {
    const url = 'http://127.0.0.1:5199/';
    assert.deepEqual(openCommand(url, 'win32'), { cmd: 'cmd', args: ['/c', 'start', '""', '"http://127.0.0.1:5199/"'], verbatim: true });
    assert.deepEqual(openCommand(url, 'darwin'), { cmd: 'open', args: [url], verbatim: false });
    assert.deepEqual(openCommand(url, 'linux'), { cmd: 'xdg-open', args: [url], verbatim: false });
  });

  test('the help names --no-open', () => {
    assert.match(helpText('1.0.0'), /--no-open/);
  });
});
