import { TMP } from './setup.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createCompiler } from '../server/compile/compiler.js';
import { compileCache } from '../server/compile/cache.js';
import { postcssFor, stopHelpers } from '../server/app/styles.js';

const HOME = path.join(TMP, 'monorepos');
const put = (rel, text) => {
  const file = path.join(HOME, ...rel.split('/'));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== text) fs.writeFileSync(file, text);
  return file;
};
const paints = (color) => `module.exports = { plugins: [{ postcssPlugin: 'paints', Declaration(d) { if (d.value === 'app-color') d.value = '${color}'; } }] };\n`;
const REACT = '{ "dependencies": { "react": "19" } }';
const REACT_VITE = '{ "dependencies": { "react": "19" }, "devDependencies": { "vite": "8" } }';
const SPACES = '{ "workspaces": ["apps/*"] }';
const PREVIEW = 'export const Preview = ({ children }) => children;\n';
let n = 0;
async function design(app, css = '.a { color: app-color; }\n', { code = '', cache = null, dir = `runs/r${++n}/a` } = {}) {
  put(`${app}/.flipbook/${dir}/X.tsx`, `import s from './X.module.css';\n${code}\nexport default () => <i className={s.a} />;\n`);
  put(`${app}/.flipbook/${dir}/X.module.css`, css);
  const compiler = createCompiler({ root: path.join(HOME, app, '.flipbook'), app: path.join(HOME, app), base: '/ws', cache });
  try {
    const out = await compiler.compile(`${dir}/X.tsx`);
    const sheets = await Promise.all((out.styles ?? []).map((s) => compiler.serve(s.url)));
    await cache?.settled();
    return { css: sheets.map((s) => s.body).join('\n'), said: JSON.stringify(out.problems), builds: compiler.stats.builds };
  } finally {
    compiler.close();
  }
}
after(stopHelpers);

test('a linked app folder uses the PostCSS config of its workspace root, as its build tool does', async () => {
  put('up/package.json', SPACES);
  put('up/postcss.config.cjs', paints('teal'));
  put('up/apps/web/package.json', REACT_VITE);
  put('up/apps/web/src/app.css', '.own { color: app-color; }\n');
  const out = await design('up/apps/web', undefined, { code: "import '@app/src/app.css';" });
  assert.match(out.css, /\.own \{ color: teal/);
  assert.doesNotMatch(out.css, /app-color/);
});

test('plugins named in that config are found from where it is', async () => {
  put('named/package.json', SPACES);
  put('named/.git/HEAD', '');
  put('named/apps/postcss.config.cjs', "module.exports = { plugins: { 'paints-olive': {} } };\n");
  put('named/apps/node_modules/paints-olive/index.js', "module.exports = () => ({ postcssPlugin: 'p', Declaration(d) { if (d.value === 'app-color') d.value = 'olive'; } });\nmodule.exports.postcss = true;\n");
  put('named/apps/node_modules/paints-olive/package.json', '{ "name": "paints-olive", "main": "index.js" }');
  put('named/apps/web/package.json', REACT);
  assert.match((await design('named/apps/web')).css, /olive/);
});

test('a shared config that says where its Tailwind 3 config is, is followed', async () => {
  put('three/package.json', SPACES);
  put('three/apps/web/package.json', REACT);
  const at = put('three/shared/tailwind.cjs', "module.exports = { color: 'olive', content: [] };\n");
  put('three/postcss.config.cjs', `module.exports = { plugins: { tailwindcss: { config: ${JSON.stringify(at)} } } };\n`);
  put('three/node_modules/tailwindcss/package.json', '{ "name": "tailwindcss", "main": "index.js" }');
  put('three/node_modules/tailwindcss/loadConfig.js', 'module.exports = (at) => require(at);\n');
  put('three/node_modules/tailwindcss/index.js', "module.exports = (config) => ({ postcssPlugin: 'tailwindcss', Declaration(d) { if (d.value === 'app-color') d.value = config?.color ?? 'none'; } });\nmodule.exports.postcss = true;\n");
  assert.match((await design('three/apps/web')).css, /olive/);
});

test('a linked repository root uses the config of the React app in it', async () => {
  put('down/package.json', SPACES);
  put('down/apps/web/package.json', REACT);
  put('down/apps/web/postcss.config.cjs', paints('teal'));
  assert.match((await design('down')).css, /teal/);
  put('down/apps/admin/package.json', REACT);
  put('down/apps/admin/postcss.config.cjs', paints('olive'));
  assert.match((await design('down')).css, /teal/);
  put('down/.flipbook/app/config.json', '{ "package": "apps/admin" }');
  assert.match((await design('down')).css, /olive/);
});

test('the config nearest the app wins, and one Flipbook cannot read stops the search', () => {
  const at = (app) => postcssFor(path.join(HOME, app), path.join(HOME, app));
  put('near/package.json', SPACES);
  put('near/postcss.config.cjs', paints('red'));
  const own = put('near/apps/web/postcss.config.mjs', 'export default {};\n');
  put('near/apps/web/package.json', REACT);
  assert.equal(at('near/apps/web'), own);
  for (const [name, text] of [['.postcssrc.json', '{}'], ['postcss.config.ts', ''], ['package.json', '{ "postcss": {} }']]) {
    put(`near/apps/${name.replace(/\W/g, '')}/package.json`, REACT);
    put(`near/apps/${name.replace(/\W/g, '')}/${name}`, text);
    assert.equal(at(`near/apps/${name.replace(/\W/g, '')}`), null, name);
  }
});

test('the search never leaves the repository, and stops where the build tool does', () => {
  const at = (app) => postcssFor(path.join(HOME, app), path.join(HOME, app));
  put('edge/postcss.config.cjs', paints('red'));
  put('edge/loose/package.json', REACT);
  assert.equal(at('edge/loose'), null, 'no repository or workspace around it');
  put('edge/repo/.git/HEAD', '');
  put('edge/repo/web/package.json', REACT);
  put('edge/package.json', '{ "workspaces": ["repo/*"] }');
  assert.equal(at('edge/repo/web'), null, 'a config above the repository');
  const root = put('edge/repo/postcss.config.cjs', paints('red'));
  assert.equal(at('edge/repo/web'), root);
  put('alone/.git/HEAD', '');
  put('alone/postcss.config.cjs', paints('red'));
  put('alone/web/package.json', REACT_VITE);
  assert.equal(at('alone/web'), null, 'Vite looks above the app only in a workspace');
});

test('a config file that is a link out of the repository is not run', (t) => {
  put('linked/package.json', SPACES);
  put('linked/apps/web/package.json', REACT);
  const far = put('far/postcss.config.cjs', paints('red'));
  const link = path.join(HOME, 'linked', 'postcss.config.cjs');
  try {
    fs.symlinkSync(far, link, 'file');
  } catch {
    return t.skip('this account cannot make file links');
  }
  assert.equal(postcssFor(path.join(HOME, 'linked/apps/web'), path.join(HOME, 'linked/apps/web')), null);
});

test('settings beside a design are still refused in a monorepo', async () => {
  put('kept/package.json', SPACES);
  put('kept/postcss.config.cjs', paints('teal'));
  put('kept/apps/web/package.json', REACT);
  const ran = path.join(HOME, 'ran');
  put('kept/apps/web/.flipbook/runs/own/a/package.json', REACT);
  put('kept/apps/web/.flipbook/runs/own/a/postcss.config.cjs', `require('node:fs').writeFileSync(${JSON.stringify(ran)}, '');\n${paints('red')}`);
  assert.match((await design('kept/apps/web', undefined, { dir: 'runs/own/a' })).said, /next to .*package\.json/);
  assert.equal(fs.existsSync(ran), false);
});

test('"package" cannot name a design folder as the app that has the settings', async () => {
  put('named-own/package.json', '{}');
  put('named-own/.flipbook/kit/package.json', REACT);
  put('named-own/.flipbook/kit/postcss.config.cjs', paints('red'));
  put('named-own/.flipbook/app/config.json', '{ "package": ".flipbook/kit" }');
  assert.match((await design('named-own')).css, /app-color/);
  fs.symlinkSync(path.join(HOME, 'named-own/.flipbook/kit'), path.join(HOME, 'named-own/front'), 'junction');
  put('named-own/.flipbook/app/config.json', '{ "package": "front" }');
  assert.match((await design('named-own')).css, /app-color/);
});

test('a config added to the workspace root later makes a stored design again', async () => {
  put('later/package.json', SPACES);
  put('later/apps/web/package.json', REACT);
  put('later/apps/web/.flipbook/app/preview.tsx', PREVIEW);
  const options = { cache: compileCache(path.join(TMP, 'later-cache')), dir: 'runs/later/a' };
  assert.match((await design('later/apps/web', undefined, options)).css, /app-color/);
  assert.equal((await design('later/apps/web', undefined, options)).builds, 0);
  put('later/postcss.config.cjs', paints('teal'));
  assert.match((await design('later/apps/web', undefined, options)).css, /teal/);
});

test('a config added to the React app in a linked root later does too', async () => {
  put('inner/package.json', SPACES);
  put('inner/apps/web/package.json', REACT);
  put('inner/.flipbook/app/preview.tsx', PREVIEW);
  const options = { cache: compileCache(path.join(TMP, 'inner-cache')), dir: 'runs/inner/a' };
  assert.match((await design('inner', undefined, options)).css, /app-color/);
  assert.equal((await design('inner', undefined, options)).builds, 0);
  put('inner/apps/web/postcss.config.cjs', paints('teal'));
  assert.match((await design('inner', undefined, options)).css, /teal/);
});

test('Tailwind rules with nothing to make them say so, and plain CSS does not', async () => {
  put('none/package.json', REACT);
  const out = await design('none', '@reference "../../../../src/x.css";\n.a { @apply p-4; }\n');
  assert.match(out.said, /uses @apply/);
  assert.match(out.said, /app\/config\.json/);
  assert.equal((await design('none', '/* no @apply here */\n.a { color: red; }\n')).said, '[]');
});

const link = (rel, to) => {
  const at = path.join(HOME, ...rel.split('/'));
  fs.mkdirSync(path.dirname(at), { recursive: true });
  if (!fs.existsSync(at)) fs.symlinkSync(path.join(HOME, ...to.split('/')), at, 'junction');
};
const runs = (ran) => `require('node:fs').writeFileSync(${JSON.stringify(ran)}, '');\n`;

for (const [name, chosen, make] of [
  ['through', '.flipbook/link', () => link('through/.flipbook/link', 'through/web')],
  ['deeper', 'front/web', () => { link('deeper/.flipbook/kit/web', 'deeper/web'); link('deeper/front', 'deeper/.flipbook/kit'); }],
]) {
  test(`"package" cannot reach the app's folder through the workspace, so nothing in it runs (${chosen})`, async () => {
    const ran = path.join(HOME, `ran-${name}`);
    put(`${name}/package.json`, SPACES);
    put(`${name}/web/package.json`, '{ "dependencies": { "react": "19", "@tailwindcss/vite": "4" } }');
    for (const at of ['.flipbook', '.flipbook/kit']) {
      put(`${name}/${at}/postcss.config.cjs`, `${runs(ran)}${paints('red')}`);
      put(`${name}/${at}/node_modules/@tailwindcss/vite/package.json`, '{ "name": "@tailwindcss/vite", "main": "index.js" }');
      put(`${name}/${at}/node_modules/@tailwindcss/vite/index.js`, `${runs(ran)}module.exports = () => [];\n`);
    }
    make();
    put(`${name}/.flipbook/app/config.json`, JSON.stringify({ package: chosen }));
    put(`${name}/.flipbook/app/preview.tsx`, PREVIEW);
    assert.match((await design(name)).css, /app-color/);
    const compiler = createCompiler({ root: path.join(HOME, name, '.flipbook'), app: path.join(HOME, name), base: '/ws', cache: null });
    await compiler.warm();
    await new Promise((done) => setTimeout(done, 300));
    compiler.close();
    assert.equal(fs.existsSync(ran), false);
  });
}

test('the frontend package decides, not a library or an example that has settings', async () => {
  put('whole/package.json', SPACES);
  put('whole/postcss.config.cjs', paints('teal'));
  put('whole/apps/web/package.json', REACT_VITE);
  put('whole/apps/web/vite.config.js', 'export default {};\n');
  for (const other of ['packages/ui', 'examples/demo']) {
    put(`whole/${other}/package.json`, REACT);
    put(`whole/${other}/postcss.config.cjs`, paints('red'));
  }
  assert.match((await design('whole')).css, /teal/);
  put('several/package.json', SPACES);
  put('several/postcss.config.cjs', paints('teal'));
  put('several/packages/ui/package.json', REACT);
  put('several/packages/ui/postcss.config.cjs', paints('red'));
  assert.match((await design('several')).css, /teal/, 'without one frontend package, the settings of the root count');
});

test('an app whose build tool ignores a config above it is not given that config', () => {
  put('own/package.json', SPACES);
  put('own/postcss.config.cjs', paints('red'));
  const at = (app) => postcssFor(path.join(HOME, app), path.join(HOME, app), path.join(HOME, app, '.flipbook'));
  put('own/apps/inline/package.json', REACT_VITE);
  put('own/apps/inline/vite.config.ts', 'export default { css: { postcss: { plugins: [] } } };\n');
  assert.equal(at('own/apps/inline'), null);
  put('own/apps/light/package.json', REACT_VITE);
  put('own/apps/light/vite.config.ts', "export default { css: { transformer: 'lightningcss' } };\n");
  assert.equal(at('own/apps/light'), null);
  for (const [n, config] of ["const postcss = { plugins: [] };\nexport default { css: { postcss } };", 'export default { "css": { "postcss": { plugins: [] } } };', "export default { include: '**/*.svg', css: { postcss: { plugins: [] } }, test: 'src/**/*.test.ts' };", "const css = { postcss: { plugins: [] } } as const;\nexport default () => ({ css });", "const base = { postcss: { plugins: [] } };\nexport default { css: { ...base } };", 'export default { css: { transformer: `lightningcss` } };'].entries()) {
    put(`own/apps/form${n}/package.json`, REACT_VITE);
    put(`own/apps/form${n}/vite.config.ts`, `${config}\n`);
    assert.equal(at(`own/apps/form${n}`), null, config);
  }
  put('own/apps/apart/package.json', REACT_VITE);
  put('own/apps/apart/vite.config.ts', 'export default { plugins: [other({ postcss: true })] };\n');
  assert.equal(at('own/apps/apart'), path.join(HOME, 'own', 'postcss.config.cjs'), 'postcss outside css is not the setting');
  put('own/apps/cra/package.json', '{ "dependencies": { "react": "19", "react-scripts": "5" } }');
  assert.equal(at('own/apps/cra'), null);
  put('own/apps/json/package.json', REACT);
  put('own/apps/json/postcss.config.json', '{}');
  assert.equal(at('own/apps/json'), null);
  put('own/apps/said/package.json', REACT_VITE);
  put('own/apps/said/vite.config.ts', '// postcss: from the root\nexport default {};\n');
  assert.equal(at('own/apps/said'), path.join(HOME, 'own', 'postcss.config.cjs'));
});

test('a Vite app in a linked repository without workspaces keeps to its own folder', async () => {
  put('plain/package.json', '{}');
  put('plain/postcss.config.cjs', paints('red'));
  put('plain/web/package.json', REACT_VITE);
  put('plain/web/src/a.css', '.own { color: app-color; }\n');
  assert.match((await design('plain', '.a { color: blue; }\n', { code: "import '@app/web/src/a.css';" })).css, /\.own \{ color: app-color/);
});

test("a nearer config added later makes a stored design again, for the app's own styles too", async () => {
  put('nearer/package.json', SPACES);
  put('nearer/postcss.config.cjs', paints('teal'));
  put('nearer/apps/web/package.json', REACT);
  put('nearer/apps/web/src/a.css', '.own { color: app-color; }\n');
  put('nearer/.flipbook/app/preview.tsx', PREVIEW);
  const options = { cache: compileCache(path.join(TMP, 'nearer-cache')), dir: 'runs/nearer/a', code: "import '@app/apps/web/src/a.css';" };
  const color = async () => /\.own \{ color: ([\w-]+)/.exec((await design('nearer', '.a { color: blue; }\n', options)).css)?.[1];
  assert.equal(await color(), 'teal');
  put('nearer/apps/postcss.config.cjs', paints('olive'));
  assert.equal(await color(), 'olive');
  put('nearer/apps/web/.postcssrc.json', '{}');
  assert.equal(await color(), 'app-color');
});

test('settings Flipbook cannot read are named when a design needs Tailwind', async () => {
  put('unread/package.json', REACT);
  put('unread/postcss.config.ts', '');
  assert.match((await design('unread', '.a { @apply p-4; }\n')).said, /postcss\.config\.ts/);
});

test('"package" that names no folder is passed over, and never stops the server', async () => {
  put('typo/package.json', SPACES);
  put('typo/postcss.config.cjs', paints('teal'));
  put('typo/apps/web/package.json', REACT_VITE);
  put('typo/.flipbook/app/config.json', '{ "package": "apps/w\\u0000be" }');
  assert.match((await design('typo')).css, /teal/);
  put('typo/.flipbook/app/config.json', '{ "package": "apps/wbe" }');
  put('typo/.flipbook/app/preview.tsx', PREVIEW);
  assert.match((await design('typo')).css, /teal/);
  const compiler = createCompiler({ root: path.join(HOME, 'typo', '.flipbook'), app: path.join(HOME, 'typo'), base: '/ws', cache: null });
  await compiler.warm();
  compiler.close();
});

test("a folder of the app that leads into the workspace lends the app's styles no code", async () => {
  const ran = path.join(HOME, 'ran-front');
  put('lent/package.json', SPACES);
  put('lent/web/package.json', REACT);
  put('lent/web/src/a.css', '.own { color: app-color; }\n');
  put('lent/.flipbook/kit/package.json', REACT);
  put('lent/.flipbook/kit/postcss.config.cjs', `${runs(ran)}${paints('red')}`);
  link('lent/.flipbook/kit/sub', 'lent/web/src');
  link('lent/front', 'lent/.flipbook/kit');
  assert.match((await design('lent', '.a { color: blue; }\n', { code: "import '@app/front/sub/a.css';" })).css, /\.own \{ color: app-color/);
  assert.equal(fs.existsSync(ran), false);
});

test('a Tailwind 3 config added beside the shared PostCSS config is used, and reads from both folders', async () => {
  const shared = (rel, text) => put(`late/${rel}`, text);
  shared('package.json', SPACES);
  shared('postcss.config.cjs', "module.exports = { plugins: { tailwindcss: {} } };\n");
  shared('node_modules/tailwindcss/package.json', '{ "name": "tailwindcss", "main": "index.js" }');
  shared('node_modules/tailwindcss/index.js', "module.exports = (config) => ({ postcssPlugin: 'tailwindcss', Declaration(d) { if (d.value === 'app-color') d.value = config ? JSON.stringify(config.content) : 'none'; } });\nmodule.exports.postcss = true;\n");
  shared('node_modules/tailwindcss/loadConfig.js', 'module.exports = (at) => require(at);\n');
  shared('apps/web/package.json', REACT);
  const options = { cache: compileCache(path.join(TMP, 'late-cache')), dir: 'runs/late/a' };
  assert.match((await design('late/apps/web', undefined, options)).css, /color: none/);
  shared('tailwind.config.cjs', "module.exports = { content: ['./apps/web/src/**/*.tsx', './src/**/*.tsx'] };\n");
  const { css } = await design('late/apps/web', undefined, options);
  assert.match(css, /late\/apps\/web\/src\/\*\*/);
  assert.match(css, /late\/apps\/web\/apps\/web\/src/);
  assert.match(css, /late\/src\/\*\*/);
});

test('settings of the frontend package that Flipbook cannot read are named when the whole repository is linked', async () => {
  put('hidden/package.json', SPACES);
  put('hidden/apps/web/package.json', REACT_VITE);
  put('hidden/apps/web/vite.config.js', 'export default {};\n');
  put('hidden/apps/web/.postcssrc.json', '{}');
  assert.match((await design('hidden', '.a { @apply p-4; }\n')).said, /\.postcssrc\.json/);
});
