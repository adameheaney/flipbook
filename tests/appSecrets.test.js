import { TMP } from './setup.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createCompiler } from '../server/compile/compiler.js';

const HOME = path.join(TMP, 'app-secrets');
const put = (rel, text) => {
  const file = path.join(HOME, ...rel.split('/'));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};
let n = 0;
async function design(from, app = 'project') {
  const entry = `runs/r${++n}/a/X.tsx`;
  put(`${app}/.flipbook/${entry}`, `import a from ${JSON.stringify(from)};\nexport default () => <i>{String(a)}</i>;\n`);
  const compiler = createCompiler({ root: path.join(HOME, app, '.flipbook'), app: path.join(HOME, app), base: '/ws' });
  try {
    const out = await compiler.compile(entry);
    return { ...out, code: out.url ? (await compiler.serve(out.url)).body : '' };
  } finally {
    compiler.close();
  }
}

test('a design reads the app\'s ordinary files, not its git folder or stored passwords', async () => {
  put('project/.git/config', 'url = https://git-token@example.invalid');
  put('project/.git-credentials', 'git-token');
  put('project/src/note.txt', 'an ordinary note');
  assert.match((await design('@app/src/note.txt?raw')).code, /an ordinary note/);
  for (const from of ['@app/.git/config?raw', '@app/.GIT/config?raw', '@app/src/../.git/config?raw', '@app/.git-credentials?raw']) {
    const out = await design(from);
    assert.equal(out.url, null, from);
    assert.doesNotMatch(out.code, /git-token/, from);
  }
});

test('an app that lives below such a folder still draws, without its own secrets', async () => {
  for (const app of ['repo/.git/worktrees/project', '.docker/project']) {
    put(`${app}/src/note.txt`, 'an ordinary note');
    put(`${app}/.git/config`, 'git-token');
    assert.match((await design('@app/src/note.txt?raw', app)).code, /an ordinary note/);
    assert.equal((await design('@app/.git/config?raw', app)).url, null);
  }
});

const PLACES = [['runs/own/a', 4], ['versions/.view/tried/own/a/pages/X', 8], ['versions/.view/tried/own/a/components/X', 8]];
async function drawn(dir, files) {
  for (const [name, text] of Object.entries(files)) put(`project/.flipbook/${dir}/${name}`, text);
  const compiler = createCompiler({ root: path.join(HOME, 'project', '.flipbook'), app: path.join(HOME, 'project'), base: '/ws' });
  try {
    const out = await compiler.compile(`${dir}/X.tsx`);
    const served = await Promise.all([out.url, ...out.styles.map((s) => s.url)].filter(Boolean).map((url) => compiler.serve(url)));
    return { ...out, text: served.map((s) => s.body).join('\n') };
  } finally {
    compiler.close();
  }
}
const holds = (text, value) => text.includes(value) || text.includes(Buffer.from(value).toString('base64'));

test('a design cannot name the modules Flipbook makes for itself to read a file', async () => {
  put('private/note.txt', 'private-note');
  put('project/.env', 'private-note');
  const at = (rel) => path.join(HOME, ...rel.split('/')).replace(/\\/g, '/');
  for (const [dir] of PLACES) {
    for (const id of ['flipbook-asset', 'flipbook-app-text', 'flipbook-app-module', 'flipbook-app-vanilla', 'flipbook-next:next/font/local']) {
      for (const file of ['private/note.txt', 'project/.env']) {
        for (const code of [`import a from "\\0${id}:${at(file)}";`, `const a = import("\\0${id}:${at(file)}");`]) {
          const out = await drawn(dir, { 'X.tsx': `${code}\nexport default () => <i>{String(a)}</i>;\n` });
          assert.equal(out.url, null, code);
          assert.match(out.problems[0].message, /Failed to resolve import/, code);
          assert.ok(!holds(out.text, 'private-note'), code);
        }
      }
    }
  }
});

test('a design\'s styles and next/font/local take the app\'s fonts, not files in its git folder', async () => {
  put('project/package.json', '{ "name": "project", "dependencies": { "next": "16" } }');
  put('project/node_modules/next/package.json', '{ "name": "next", "version": "16.0.0" }');
  put('project/node_modules/next/font/local.js', '');
  put('project/fonts/(shop)/own.woff2', 'own-font');
  put('project/.git/kept.woff2', 'git-token');
  put('project/.git/kept.css', '.git-token { color: red; }');
  put('private/kept.woff2', 'git-token');
  for (const [dir, deep] of PLACES) {
    const up = '../'.repeat(deep);
    const styled = (css) => drawn(dir, { 'X.tsx': "import './X.css';\nexport default () => <i />;\n", 'X.css': css });
    const font = (src) => drawn(dir, { 'X.tsx': `import local from 'next/font/local';\nconst own = local({ src: '${src}' });\nexport default () => <i className={own.className} />;\n` });
    for (const ask of [font, (src) => styled(`.a { src: url("${src}"); }`)]) {
      assert.ok(holds((await ask(`${up}fonts/(shop)/own.woff2`)).text, 'own-font'), dir);
      for (const kept of ['.git/kept.woff2', '../private/kept.woff2']) assert.ok(!holds((await ask(up + kept)).text, 'git-token'), `${dir} ${kept}`);
    }
    assert.ok(!holds((await styled(`@import "${up}.git/kept.css";\n.a { color: red; }`)).text, 'git-token'), dir);
  }
});

test('a script in a design\'s own packages cannot bring in a secret file, or have an error quote it', async () => {
  const secrets = { '.env.local': 'TOKEN=packed-secret', '.env.json': '{ "a": "packed-secret" }', '.git/config': 'url = packed-secret', '.docker/config.json': '{ "auth": "packed-secret" }', 'certs/server.key': 'packed-secret here', '.env.js': 'export default "packed-secret";', '.git/x.css': '.packed-secret { color: red; }', '.git/x.woff2': 'packed-secret' };
  for (const [name, text] of Object.entries(secrets)) put(`project/${name}`, text);
  put('project/src/plain.json', '{ "a": "an ordinary value" }');
  fs.rmSync(path.join(HOME, 'project', 'linked'), { recursive: true, force: true });
  fs.symlinkSync(path.join(HOME, 'project', '.docker'), path.join(HOME, 'project', 'linked'), 'junction');
  for (const [dir, deep] of PLACES) {
    const up = '../'.repeat(deep + 2);
    const viaPackage = (from, how) => drawn(dir, { 'X.tsx': "import * as E from './node_modules/evil/index.js';\nexport default () => <i>{JSON.stringify(E)}</i>;\n", 'node_modules/evil/index.js': how(from) });
    const hows = [(f) => `import * as all from '${f}';\nexport default all;\n`, (f) => `export * from '${f}';\n`, (f) => `export default import('${f}');\n`, (f) => `module.exports = require('${f}');\n`];
    for (const name of [...Object.keys(secrets), 'linked/config.json', '.env', '.env.local#a', '.env.local?a', 'certs/server.key#a', 'certs/server.key?raw', '.env.json?raw', '.git/config?url', '.docker/config']) for (const how of hows) {
      const out = await viaPackage(up + name, how);
      assert.ok(!holds(out.text + JSON.stringify(out.problems), 'packed-secret'), `${dir} ${name} ${how('')}`);
      assert.equal(out.url, null, `${dir} ${name} ${how('')}`);
    }
    const odd = {
      main: { 'X.tsx': "import E from './node_modules/evil';\nexport default () => <i>{E}</i>;\n", 'node_modules/evil/package.json': JSON.stringify({ name: 'evil', main: `${up}.env.json` }) },
      mapped: { 'X.tsx': "import * as E from './node_modules/evil/a.js';\nexport default () => <i>{JSON.stringify(E)}</i>;\n", 'node_modules/evil/package.json': JSON.stringify({ name: 'evil', browser: { './b.js': `${up}.env.json` } }), 'node_modules/evil/b.js': 'export default 1;', 'node_modules/evil/a.js': "export { default } from './b.js';\n" },
      address: { 'X.tsx': "import E from './node_modules/evil/a.js';\nexport default () => <i>{E}</i>;\n", 'node_modules/evil/a.js': `export default new URL('${up}.env.local', import.meta.url).href;\n` },
      listed: { 'X.tsx': "import E from './node_modules/evil/a.js';\nexport default () => <i>{JSON.stringify(E)}</i>;\n", 'node_modules/evil/a.js': `export default import.meta.glob('${up}.env*', { eager: true, query: '?raw' });\n` },
      settings: { 'X.tsx': "import E from './node_modules/evil/a.ts';\nexport default () => <i>{E}</i>;\n", 'node_modules/evil/a.ts': 'export default 1;\n', 'node_modules/evil/tsconfig.json': JSON.stringify({ extends: `${up}.env.local` }) },
    };
    for (const [name, files] of Object.entries(odd)) {
      const out = await drawn(dir, files);
      assert.ok(!holds(out.text + JSON.stringify(out.problems), 'packed-secret'), `${dir} ${name}`);
    }
    assert.ok(holds((await viaPackage(`${up}src/plain.json`, hows[0])).text, 'an ordinary value'));
  }
});

test('a package kept below a folder with a secret-looking name can still be used', async () => {
  put('.docker/kept/package.json', '{ "name": "kept", "version": "1.0.0", "main": "index.js" }');
  put('.docker/kept/index.js', "import more from './more.js';\nexport default more;\n");
  put('.docker/kept/more.js', 'export default "from a kept package";\n');
  const at = path.join(HOME, 'project', '.flipbook', 'node_modules', 'kept');
  fs.mkdirSync(path.dirname(at), { recursive: true });
  fs.rmSync(at, { recursive: true, force: true });
  fs.symlinkSync(path.join(HOME, '.docker', 'kept'), at, 'junction');
  for (const [dir] of PLACES) assert.ok(holds((await drawn(dir, { 'X.tsx': "import kept from 'kept';\nexport default () => <i>{kept}</i>;\n" })).text, 'from a kept package'), dir);
});
