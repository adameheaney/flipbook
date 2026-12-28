import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { transform } from 'lightningcss';
import { parseSync } from 'oxc-parser';
import { ASSET } from '../compile/css.js';
import { onceEach, stampOf } from '../fileStamp.js';
import { APP_PREFIX, appFile, appPreview } from './files.js';
import { SWAP_ID, SELF_ID, selfCode, swapCode } from './redesigns.js';
import { STYLE, MODULE_STYLE, compiled, appStyleText } from './styles.js';
import { svgComponent, svgSetup } from './svg.js';
import { jsonIn, slash } from '../paths.js';

const REACT_ID = '\0flipbook-app-react:';
const MODULE_ID = '\0flipbook-app-module:';
const TEXT_ID = '\0flipbook-app-text:';
const ICON_ID = '\0flipbook-app-svg:';
const VANILLA_ID = '\0flipbook-app-vanilla:';
const ENTRY_ID = '\0flipbook-app-entry:';

const LOADED = [MODULE_ID, TEXT_ID, ICON_ID, VANILLA_ID];

const VANILLA = /\.css\.[jt]s$/i;

export function appImporter(importer) {
  if (!importer?.startsWith('\0flipbook-app-') || importer.startsWith(REACT_ID)) return null;
  return importer.slice(importer.indexOf(':') + 1);
}

const reactMajor = (app) => {
  for (let dir = app; ; dir = path.dirname(dir)) {
    const { version } = jsonIn(path.join(dir, 'node_modules/react/package.json'));
    if (version) return Number(String(version).split('.')[0]);
    if (path.dirname(dir) === dir) return 19;
  }
};
export const legacyReact = (source, app, once = onceEach()) => ((source === 'react' || source === 'react/jsx-runtime') && once('react', () => reactMajor(app)) < 19 ? REACT_ID + source : null);

function legacyReactCode(source) {
  const fill = `const fill = (type, props) => {
  if (typeof type !== 'function' || !type.defaultProps || type.prototype?.isReactComponent) return props;
  const out = { ...props };
  for (const k in type.defaultProps) if (out[k] === undefined) out[k] = type.defaultProps[k];
  return out;
};
`;
  if (source === 'react') return `import * as R from 'react';\nexport * from 'react';\n${fill}export const createElement = (type, props, ...rest) => R.createElement(type, fill(type, props), ...rest);\nexport default { ...R, createElement };\n`;
  return `import * as J from 'react/jsx-runtime';\n${fill}export const Fragment = J.Fragment;\nexport const jsx = (type, props, key) => J.jsx(type, fill(type, props), key);\nexport const jsxs = (type, props, key) => J.jsxs(type, fill(type, props), key);\n`;
}

function tokenNames(node, trail = [], out = []) {
  if (!node || typeof node !== 'object') return out;
  if ('$value' in node) {
    for (const name of Array.isArray(node.$extensions?.from) ? node.$extensions.from : []) if (/^--[\w-]+$/.test(name) && name !== `--${trail.join('-')}`) out.push(`  ${name}: var(--${trail.join('-')});`);
    return out;
  }
  for (const [k, v] of Object.entries(node)) if (!k.startsWith('$')) tokenNames(v, [...trail, k], out);
  return out;
}

export function appEntry(file, root) {
  return /\.demo\.[jt]sx$/i.test(file) && appPreview(root) ? ENTRY_ID + file : null;
}

function entryCode(file, { root, inputs, addStyle }) {
  const preview = appPreview(root);
  const answers = ['answers.ts', 'answers.json'].map((n) => appFile(root, n)).find((f) => fs.existsSync(f));
  const tokens = path.join(root, 'tokens.json');
  for (const f of [preview, appFile(root, 'answers.ts'), appFile(root, 'answers.json'), tokens]) inputs.set(f, stampOf(f));
  const names = tokenNames(jsonIn(tokens));
  const lines = [
    ...(answers ? [`import ${JSON.stringify(`${slash(answers)}?flipbook-answers`)};`] : []),
    `import * as P from ${JSON.stringify(slash(preview))};`,
    `import * as D from ${JSON.stringify(slash(file))};`,
    `import { Fragment, jsx } from 'react/jsx-runtime';`,
    ...(names.length ? [`import ${JSON.stringify(addStyle(appFile(root, 'tokens-in-the-app.css'), `:root:root {\n${names.join('\n')}\n}\n`))};`] : []),
    `const Preview = P.Preview ?? P.default;`,
    `const Demo = D.default;`,
    `export const flipbookPage = P.page;`,
    `export const flipbookWrapped = true;`,
    `const own = (props) => Object.fromEntries(Object.keys(props).filter((k) => k !== 'key' && k !== 'flipbookTheme' && k !== 'flipbookGuard').map((k) => [k, props[k]]));`,
    `export default Demo && ((props) => jsx(Preview, { theme: props.flipbookTheme, ...D.preview, children: jsx(props.flipbookGuard ?? Fragment, { children: jsx(Demo, own(props)) }) }));`,
  ];
  return `${lines.join('\n')}\n`;
}

const answersCode = (file) => `import answers from ${JSON.stringify(slash(file))};
globalThis.__flipbookAnswers = (request) => {
  if (typeof answers === 'function') return answers(request);
  if (request.method !== 'GET') return answers[\`\${request.method} \${request.path}\`];
  return answers[request.path] ?? answers[request.path.split('?')[0]];
};
`;

const SVG = /\.svg$/i;
export const svgPart = (file, from) => (SVG.test(file) ? `import { jsx } from 'react/jsx-runtime';\nexport const ReactComponent = ${svgComponent(file, svgSetup(file, from))};\n` : '');

export function appId(file, query) {
  if (query === 'flipbook-answers') return `\0flipbook-app-answers:${file}`;
  if (VANILLA.test(file)) return VANILLA_ID + file;
  if (query === 'react' || query === 'component') return ICON_ID + file;
  if (query === 'raw' || query === 'inline') return TEXT_ID + file;
  return MODULE_STYLE.test(file) ? MODULE_ID + file : null;
}

function moduleCode(file, css, addStyle, app) {
  const { code, exports } = transform({ filename: `${createHash('sha256').update(slash(file)).digest('hex').slice(0, 6)}/${path.basename(file)}`, code: Buffer.from(css), cssModules: { pattern: '[name]_[local]_[hash]' } });
  const imports = [`import ${JSON.stringify(addStyle(code.toString()))};`];
  const from = new Map();
  const nameOf = (spec) => {
    if (!from.has(spec)) {
      from.set(spec, `c${from.size}`);
      const at = spec.startsWith(APP_PREFIX) ? path.join(app, spec.slice(APP_PREFIX.length)) : path.resolve(path.dirname(file), spec);
      imports.push(`import ${from.get(spec)} from ${JSON.stringify(slash(at))};`);
    }
    return from.get(spec);
  };
  const entries = Object.entries(exports ?? {}).map(([name, e]) => {
    const parts = [JSON.stringify(e.name), ...e.composes.map((c) => (c.type === 'dependency' ? `${nameOf(c.specifier)}[${JSON.stringify(c.name)}]` : JSON.stringify(c.name)))];
    return `${JSON.stringify(name)}: [${parts.join(', ')}].join(' ')`;
  });
  return `${imports.join('\n')}\nexport default { ${entries.join(', ')} };\n`;
}

const ASSET_URL = /\bnew\s+URL\(\s*(['"`])(\.{1,2}\/[^'"`$?#]+)\1\s*,\s*import\.meta\.url\s*\)/g;
export function assetUrls(code, file, { inputs, inApp }) {
  if (!code.includes('import.meta.url')) return code;
  const imports = [];
  const out = code.replace(ASSET_URL, (whole, _quote, spec) => {
    if (!ASSET.test(spec)) return whole;
    const at = path.resolve(path.dirname(file), spec);
    if (!inApp(at)) return whole;
    inputs.set(at, stampOf(at));
    if (!fs.existsSync(at)) return whole;
    imports.push(`import flipbookAsset${imports.length} from ${JSON.stringify(`${spec}?url`)};`);
    return `new URL(flipbookAsset${imports.length - 1}, location.href)`;
  });
  return imports.length ? `${out}\n${imports.join('\n')}\n` : code;
}

const SERVER_FILE = /^(?:\s|\/\/[^\n]*\n|\/\*[\s\S]*?\*\/)*(['"])use server\1/;
export function serverActions(file, code) {
  if (!SERVER_FILE.test(code)) return null;
  const names = parseSync(file, code).module.staticExports.flatMap((e) => e.entries).filter((e) => !e.isType).map((e) => (e.exportName.kind === 'Default' ? 'default' : e.exportName.name)).filter(Boolean);
  return ["const act = () => new Promise(() => {});", ...names.map((n) => (n === 'default' ? 'export default act;' : `export { act as ${n} };`))].join('\n') + '\n';
}

export async function loadApp(id, { app, root, home, inputs, addStyle, inline, changes, once }) {
  const js = (code) => ({ code, moduleType: 'js' });
  if (id.startsWith(REACT_ID)) return js(legacyReactCode(id.slice(REACT_ID.length)));
  if (id.startsWith(ENTRY_ID)) return js(entryCode(id.slice(ENTRY_ID.length), { root, inputs, addStyle }));
  if (id.startsWith(SELF_ID)) {
    const file = id.slice(SELF_ID.length);
    inputs.set(file, stampOf(file));
    return js(selfCode(file, { app, root, changes }));
  }
  if (id.startsWith(SWAP_ID)) {
    const file = id.slice(SWAP_ID.length);
    inputs.set(file, stampOf(file));
    return swapCode(file, { app, root, changes });
  }
  if (id.startsWith('\0flipbook-app-answers:')) return js(answersCode(id.slice(id.indexOf(':') + 1)));
  const at = LOADED.find((p) => id.startsWith(p));
  if (!at) return null;
  const file = id.slice(at.length);
  inputs.set(file, stampOf(file));
  if (at === ICON_ID) return js(`import { jsx } from 'react/jsx-runtime';\nexport const ReactComponent = ${svgComponent(file, svgSetup(file, { app, home, inputs, once }))};\nexport default ReactComponent;\n`);
  if (at === VANILLA_ID) {
    const got = await compiled('vanilla', file, { app, root });
    for (const [f, at] of got.stamps) inputs.set(f, at);
    const imports = got.sheets.map((s) => `import ${JSON.stringify(addStyle(path.join(app, s.name), s.css))};`);
    return js(`${imports.join('\n')}\n${got.code}`);
  }
  if (at === TEXT_ID) return js(`export default ${JSON.stringify(STYLE.test(file) ? (await appStyleText(file, { app, root, once })).css : fs.readFileSync(file, 'utf8'))};\n`);
  const { css, stamps } = await appStyleText(file, { app, root, once });
  const text = inline(file, css);
  for (const [f, at] of stamps) inputs.set(f, at);
  return js(moduleCode(file, text, (text) => addStyle(file, text), app));
}
