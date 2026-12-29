import './setup.js';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { test } from 'node:test';
import { bundled, keepPlace } from '../desktop/bundleServer.mjs';
import { codeFolder, dropOldCode } from '../desktop/place.js';
import { PROJECT } from '../server/packagePaths.js';

const DESKTOP = path.join(PROJECT, 'desktop');

test('a packed module still finds its own files where they are', () => {
  const file = path.join(PROJECT, 'server/checks/lint.js');
  const code = keepPlace("const said = 'import.meta.url'; export default [import.meta.url, import.meta.filename, import.meta['dirname'], said];", file, DESKTOP);
  const at = pathToFileURL(path.join(DESKTOP, 'server.js')).href;
  const read = new Function(`return ${code.replaceAll('import.meta.url', JSON.stringify(at)).replace(/^const said = .*?; export default /, '')}`.replace(', said]', ']'));
  assert.deepEqual(read(), [pathToFileURL(file).href, file, path.dirname(file)]);
  assert.match(code, /^const said = 'import\.meta\.url';/);
});

test('a module that asks for something else of its place is refused', () => {
  assert.throws(() => keepPlace('import.meta.main;', path.join(PROJECT, 'server/api.js'), DESKTOP), /server\/api\.js reads import\.meta\.main/);
  assert.equal(keepPlace('export const a = 1;', path.join(PROJECT, 'server/api.js'), DESKTOP), null);
});

test("the packed server holds all of Flipbook's modules, leaves packages out, and names only files that exist", async () => {
  const files = await bundled(PROJECT);
  assert.equal(files.filter((f) => f.isEntry).map((f) => f.fileName).join(), 'server.js');
  for (const { fileName, name, isEntry } of files) assert.match(fileName, isEntry ? /^server\.js$/ : new RegExp(`^server-${name}\\d*\\.js$`));
  const names = new Set(files.map((f) => f.fileName));
  for (const file of files) {
    assert.ok(!file.fileName.includes('/'), file.fileName);
    for (const id of [...file.imports, ...file.dynamicImports]) assert.ok(names.has(id) || !/^[./]|^\w:/.test(id), `${file.fileName} loads ${id}`);
    for (const id of file.moduleIds) assert.ok(!id.includes('node_modules'), id);
    for (const [, rel] of file.code.matchAll(/new URL\("(\.[^"]+)", import\.meta\.url\)/g)) assert.ok(fs.existsSync(fileURLToPath(new URL(rel, pathToFileURL(path.join(DESKTOP, file.fileName))))), rel);
  }
  assert.ok(files.flatMap((f) => f.moduleIds).some((id) => id.replaceAll('\\', '/').endsWith('server/packagePaths.js')));
});

test('packing through a linked folder, as the temporary folder is on a Mac, gives the same server', async () => {
  const link = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'linked-')), 'flipbook');
  fs.symlinkSync(PROJECT, link, 'junction');
  try {
    const code = async (root) => (await bundled(root)).map((f) => [f.fileName, f.code]);
    assert.deepEqual(await code(link), await code(PROJECT));
  } finally {
    fs.unlinkSync(link);
  }
});

test('code kept from an earlier start is never used for a file that changed since, and keeps one place per file', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kept-code-'));
  const folder = codeFolder({ FLIPBOOK_CONFIG_DIR: dir });
  const file = path.join(dir, 'server-one.mjs');
  const start = path.join(dir, 'start.mjs');
  fs.writeFileSync(start, "import module from 'node:module'; module.enableCompileCache(process.argv[2]); const { said } = await import('./server-one.mjs'); module.flushCompileCache(); console.log(said()); console.log(module.getCompileCacheDir());");
  const run = () => execFileSync(process.execPath, [start, folder], { encoding: 'utf8' }).trim().split(/\r?\n/);
  const kept = () => fs.readdirSync(folder, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).length;
  fs.writeFileSync(file, 'export const said = () => 1;');
  assert.equal(run()[0], '1');
  assert.equal(kept(), 1);
  assert.equal(run()[0], '1');
  fs.writeFileSync(file, 'export const said = () => 2;');
  const [said, now] = run();
  assert.equal(said, '2');
  assert.equal(kept(), 1);
  fs.mkdirSync(path.join(folder, 'v1-other'));
  dropOldCode(undefined, folder);
  dropOldCode(dir, folder);
  assert.equal(fs.readdirSync(folder).length, 2);
  dropOldCode(now, folder);
  assert.deepEqual(fs.readdirSync(folder), [path.basename(now)]);
});
