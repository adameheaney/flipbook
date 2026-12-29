import path from 'node:path';
import { rolldown } from 'rolldown';
import { minify } from 'rolldown/utils';
import * as S from '../store.js';
import { keptOf, sharedPages } from '../flows.js';
import { isWide } from '../kinds.js';
import { moduleBase } from '../workspace.js';
import { appEnv } from '../app/files.js';
import { activeCompiler } from '../compile/compiler.js';
import { clampWidth, KNOB_PREFIX, packVars } from '../viewAddress.js';
import { syncCompiledTokens } from '../watch.js';
import { inlineFiles, inlineFonts, lettersIn, neededFaces } from './inline.js';
import { onlyUsedEnv } from './env.js';
import { usesMotion } from './imports.js';
import { viewerCode } from './viewer.js';

const MOST_DESIGNS = 40;
const STYLE_NAME = /flipbook-style:[^"'`]+/g;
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

async function bundled(sources, inputs) {
  if (!Object.keys(inputs).length) return {};
  const bundle = await rolldown({
    input: inputs,
    logLevel: 'silent',
    platform: 'browser',
    treeshake: false,
    transform: { define: { 'import.meta.url': '"https://design.invalid/"' } },
    plugins: [{ name: 'flipbook-share', resolveId: (id) => (Object.hasOwn(sources, id) ? id : { id, external: true }), load: (id) => (Object.hasOwn(sources, id) ? { code: sources[id], moduleType: 'js' } : null) }],
  });
  try {
    const { output } = await bundle.generate({ format: 'cjs', exports: 'named', minify: true, entryFileNames: '[name].js', chunkFileNames: 'part-[hash].js' });
    return Object.fromEntries(output.map((chunk) => [`./${chunk.fileName}`, chunk.code]));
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
  S.refuseOutside(at);
  const dir = path.relative(S.getRoot(), at).replace(/\\/g, '/');
  const vars = Object.fromEntries(packVars(ask.vars).split(';').filter(Boolean).map((pair) => {
    const cut = pair.indexOf(':');
    return [`${KNOB_PREFIX}${pair.slice(0, cut)}`, pair.slice(cut + 1)];
  }));
  return { at, dir, name, tag: text(ask.tag, 20) || 'Design', label: text(ask.label, 200), wide: isWide(kind), vars };
}

const named = ({ id, label }) => ({ id, label });
const listOf = (value) => (Array.isArray(value) ? value.filter((one) => one && typeof one === 'object') : []);
const specFor = ({ kind, states, examples }) => ({
  kind,
  states: listOf(states).map((s) => ({ ...named(s), via: { pseudo: s.via?.pseudo, focus: s.via?.focus, props: s.via?.props, shell: s.via?.shell } })),
  examples: listOf(examples).map((e) => ({ ...named(e), props: e.props, via: { shell: e.via?.shell } })),
});

const IMPORTED = /(["'`])(\/__c\/[^"'`\\\s]+\.js)\1/g;
const CHANGED = 'A design changed while it was being packed. Try again.';
const reasonOf = (err) => (/top-level await|INVALID_TLA/i.test(String(err?.message)) ? 'it waits for something while it loads, which a file cannot do.' : 'its code could not be packed.');

async function packed(designs, compiler, app) {
  const env = app ? appEnv(app) : {};
  const sources = {};
  const styles = new Map();
  const styleName = (url) => {
    if (!styles.has(url)) styles.set(url, `style-${styles.size + 1}`);
    return styles.get(url);
  };
  const read = async (url) => {
    const hit = await compiler.serve(url);
    if (!hit) throw new S.HttpError(409, CHANGED);
    return String(hit.body);
  };
  const addSource = async (url) => {
    if (Object.hasOwn(sources, url)) return;
    sources[url] = '';
    sources[url] = onlyUsedEnv(await read(url), env);
    for (const [, , used] of sources[url].matchAll(IMPORTED)) await addSource(used);
  };
  const drawn = new Map();
  const drawEntry = async (dir, name) => {
    const entry = `/${dir}/${name}.demo.tsx`;
    if (drawn.has(entry)) return entry;
    const { url, styles: css, problems, framed } = await compiler.compile(entry.slice(1));
    if (!url) throw new Error(problems[0]?.message ?? 'it did not compile.');
    const made = { key: `design-${drawn.size + 1}`, url, framed: Boolean(framed), css };
    if (framed) made.code = await minified(onlyUsedEnv(await read(url), env).replace(STYLE_NAME, 'flipbook-style:'));
    else {
      await addSource(url);
      try {
        await bundled(sources, { [made.key]: url });
      } catch (err) {
        throw new Error(reasonOf(err));
      }
    }
    drawn.set(entry, made);
    return entry;
  };
  const specs = {};
  const kept = [];
  const left = [];
  for (const design of designs) {
    const spec = S.readJson(path.join(design.at, 'spec.json'), null) ?? {};
    const shell = S.previewShell(spec);
    try {
      const entries = [await drawEntry(design.dir, design.name), ...(shell ? [await drawEntry(`shells/${shell.name}`, shell.name)] : [])];
      specs[design.dir] = { spec: specFor(spec), shell };
      kept.push({ design, entries });
    } catch (err) {
      if (err instanceof S.HttpError) throw err;
      left.push({ tag: design.tag, name: design.name, why: err.message });
    }
  }
  if (!kept.length) throw new S.HttpError(409, `${left[0].name} cannot be drawn, so it cannot be shared: ${left[0].why}`);
  const used = [...new Set(kept.flatMap((k) => k.entries))].map((entry) => [entry, drawn.get(entry)]);
  const modules = await bundled(sources, Object.fromEntries(used.filter(([, made]) => !made.framed).map(([, made]) => [made.key, made.url])));
  const entries = {};
  for (const [entry, made] of used) {
    const url = `./${made.key}.js`;
    if (made.framed) modules[url] = made.code;
    entries[entry] = { url, framed: made.framed, styles: await Promise.all(made.css.map(async (s) => ({ id: styleName(s.url), text: await read(s.url) }))) };
  }
  return { designs: kept.map((k) => k.design), left: left.map((l) => l.tag), pack: { sources: specs, entries, modules } };
}

function selfContained(pack, missing) {
  const base = moduleBase();
  const plain = (part) => {
    const out = inlineFiles(part, missing);
    return base.startsWith('/@fs/') ? out.replaceAll(`${base}/`, '') : out;
  };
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

export async function shareDesigns(body, { compiler = activeCompiler(), app = S.repoRoot() } = {}) {
  const asked = Array.isArray(body.designs) ? body.designs : [];
  if (!asked.length || asked.length > MOST_DESIGNS) throw new S.HttpError(400, `Choose 1 to ${MOST_DESIGNS} designs to share.`);
  if (!compiler) throw new S.HttpError(503, 'Flipbook is not ready yet.');
  const pages = body.flow ? sharedPages(body.flow.pages) : null;
  const wanted = asked.map(chosen);
  const missing = new Set();
  const { pack, designs, left } = await packed(wanted, compiler, app);
  const viewer = await viewerCode({ motion: usesMotion(pack.modules) });
  const title = text(body.title, 120) || designs[0].name;
  const opens = wanted[Math.min(wanted.length - 1, Math.max(0, Math.round(Number(body.at)) || 0))];
  const flow = pages && { pages: pages.map((page) => ({ ...page, design: designs.indexOf(wanted[page.design]) })), remembers: keptOf(body.flow.remembers) };
  const file = { title, designs: designs.map(({ at: _at, ...design }) => design), at: Math.max(0, designs.indexOf(opens)), state: text(body.state, 100), theme: body.theme === 'dark' ? 'dark' : 'light', width: clampWidth(body.width) ?? 0, credit: body.credit !== false, ...(flow ? { flow } : {}), ...selfContained(pack, missing) };
  return { html: pageOf(file, viewer), missing: [...missing], left };
}
