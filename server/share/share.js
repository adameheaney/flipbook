import path from 'node:path';
import { rolldown } from 'rolldown';
import { minify } from 'rolldown/utils';
import * as S from '../store.js';
import { isWide } from '../kinds.js';
import { moduleBase } from '../workspace.js';
import { activeCompiler, COMPILED_PREFIX } from '../compile/compiler.js';
import { clampWidth, KNOB_PREFIX, packVars } from '../viewAddress.js';
import { syncCompiledTokens } from '../watch.js';
import { inlineFiles, inlineFonts, lettersIn, neededFaces } from './inline.js';
import { viewerCode } from './viewer.js';

const MOST_DESIGNS = 40;
const POLICY = [
  "default-src 'none'",
  "script-src 'unsafe-inline' 'unsafe-eval'",
  "style-src 'unsafe-inline' https:",
  'font-src data: https:',
  'img-src data: blob: https:',
  'media-src data: blob: https:',
  "connect-src 'none'",
  "form-action 'none'",
  "base-uri 'none'",
].join('; ');

const text = (value, most) => String(value ?? '').trim().slice(0, most);
const escaped = (value) => value.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

async function asScript(code) {
  const bundle = await rolldown({
    input: 'design',
    logLevel: 'silent',
    treeshake: false,
    external: (id) => id !== 'design',
    plugins: [{ name: 'flipbook-share', resolveId: (id) => (id === 'design' ? id : { id, external: true }), load: (id) => (id === 'design' ? { code, moduleType: 'js' } : null) }],
  });
  try {
    const { output } = await bundle.generate({ format: 'cjs', exports: 'named', minify: true });
    return { code: output[0].code, uses: [...output[0].imports, ...output[0].dynamicImports].filter((id) => id.startsWith(COMPILED_PREFIX)) };
  } finally {
    await bundle.close();
  }
}

async function minified(code) {
  const made = await minify('design.cjs', code, { module: false, sourcemap: false });
  if (made.errors?.length) throw new Error(made.errors[0].message);
  return made.code;
}

function chosen(ask) {
  const kind = S.checkKind(ask?.kind);
  const name = S.checkName(ask?.name);
  const variant = ask.runId ? text(ask.variant, 40).toLowerCase() : '';
  const at = ask.runId ? S.variantDir(ask.runId, variant) : S.artifactDir(kind, name);
  const dir = path.relative(S.getRoot(), at).replace(/\\/g, '/');
  const vars = Object.fromEntries(packVars(ask.vars).split(';').filter(Boolean).map((pair) => {
    const cut = pair.indexOf(':');
    return [`${KNOB_PREFIX}${pair.slice(0, cut)}`, pair.slice(cut + 1)];
  }));
  return { at, dir, name, tag: text(ask.tag, 20) || 'Design', label: text(ask.label, 200), idea: text(ask.idea, 600), wide: isWide(kind), vars };
}

const specFor = ({ kind, states, examples }) => ({ kind, states, examples });

async function packed(designs, compiler) {
  const sources = {};
  const entries = {};
  const modules = {};
  const names = new Map();
  const nameOf = (url) => {
    if (!names.has(url)) names.set(url, `${COMPILED_PREFIX}m${names.size + 1}.js`);
    return names.get(url);
  };
  const read = async (url) => {
    const hit = await compiler.serve(url);
    if (!hit) throw new S.HttpError(409, 'A design changed while it was being packed. Try again.');
    return hit.body;
  };
  const addModule = async (url, framed) => {
    const to = nameOf(url);
    if (Object.hasOwn(modules, to)) return;
    modules[to] = '';
    if (framed) return void (modules[to] = await minified(await read(url)));
    const { code, uses } = await asScript(await read(url));
    modules[to] = uses.reduce((out, used) => out.replaceAll(used, nameOf(used)), code);
    for (const used of uses) await addModule(used, false);
  };
  const addEntry = async (dir, name) => {
    const entry = `${dir}/${name}.demo.tsx`;
    if (entries[`/${entry}`]) return;
    const { url, styles, problems, framed } = await compiler.compile(entry);
    if (!url) throw new S.HttpError(409, `${name} cannot be drawn, so it cannot be shared: ${problems[0]?.message ?? 'it did not compile.'}`);
    await addModule(url, Boolean(framed));
    entries[`/${entry}`] = { url: nameOf(url), framed: Boolean(framed), styles: await Promise.all(styles.map(async (s) => ({ id: nameOf(s.url), text: await read(s.url) }))) };
  };
  for (const { at, dir, name } of designs) {
    const spec = S.readJson(path.join(at, 'spec.json'), null) ?? {};
    const shell = S.previewShell(spec);
    sources[dir] = { spec: specFor(spec), shell };
    await addEntry(dir, name);
    if (shell) await addEntry(`shells/${shell.name}`, shell.name);
  }
  return { sources, entries, modules };
}

function selfContained(pack, missing) {
  const base = moduleBase();
  const plain = (part) => inlineFiles(part, missing).replaceAll(`${base}/`, '');
  const letters = lettersIn([JSON.stringify(pack.sources), ...Object.values(pack.modules)]);
  syncCompiledTokens();
  const tokens = inlineFonts(S.readText(path.join(S.getRoot(), 'tokens.css')) ?? '', { fonts: S.getTokens().fonts, repo: S.repoRoot() }, letters);
  return {
    tokens: plain(tokens),
    sources: JSON.parse(plain(JSON.stringify(pack.sources))),
    modules: Object.fromEntries(Object.entries(pack.modules).map(([name, code]) => [name, plain(code)])),
    entries: Object.fromEntries(Object.entries(pack.entries).map(([entry, made]) => [entry, { ...made, styles: made.styles.map((s) => ({ ...s, text: plain(neededFaces(s.text, letters)) })) }])),
  };
}

export function pageOf(file, viewer) {
  const data = JSON.stringify(file).replaceAll('<', '\\u003c');
  const code = viewer.replace(/<\/(script)/gi, '<\\/$1').replaceAll('<!--', '<\\!--');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${POLICY}">
<title>${escaped(file.title)}</title>
</head>
<body>
<noscript>Open this file in a web browser, such as Chrome, Edge, Safari or Firefox, to see the design.</noscript>
<script type="application/json" id="designs">${data}</script>
<script>${code}</script>
</body>
</html>
`;
}

export async function shareDesigns(body, { compiler = activeCompiler() } = {}) {
  const asked = Array.isArray(body.designs) ? body.designs : [];
  if (!asked.length || asked.length > MOST_DESIGNS) throw new S.HttpError(400, `Choose 1 to ${MOST_DESIGNS} designs to share.`);
  if (!compiler) throw new S.HttpError(503, 'Flipbook is not ready yet.');
  const designs = asked.map(chosen);
  const missing = new Set();
  const [pack, viewer] = await Promise.all([packed(designs, compiler), viewerCode()]);
  const title = text(body.title, 120) || designs[0].name;
  const at = Math.min(designs.length - 1, Math.max(0, Math.round(Number(body.at)) || 0));
  const file = { title, designs: designs.map(({ at: _at, ...design }) => design), at, state: text(body.state, 100), theme: body.theme === 'dark' ? 'dark' : 'light', width: clampWidth(body.width) ?? 0, ...selfContained(pack, missing) };
  return { html: pageOf(file, viewer), missing: [...missing] };
}
