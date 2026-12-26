import fs from 'node:fs';
import path from 'node:path';
import { parseSync } from 'oxc-parser';
import { onceEach, readStamped, stampOf } from '../fileStamp.js';
import { samePath, slash } from '../paths.js';
import { bundlerConfigs, packageRoot } from './styles.js';

const named = (p) => p.key?.name ?? p.key?.value;
const literal = (v) => (v?.type === 'Literal' && ['string', 'number', 'boolean'].includes(typeof v.value) ? v.value : undefined);

const MOST = { repeats: 2, quantifiers: 3, groups: 3, choices: 20, mixed: 6, deep: 3, steps: 100_000 };
const tooMany = (groups, choices) => groups > MOST.groups || choices > (groups > 1 ? MOST.mixed : MOST.choices);
function byPattern({ pattern, flags }) {
  const plain = pattern.replace(/\\./g, '').replace(/\[[^\]]*\]/g, '');
  const count = (re) => (plain.match(re) ?? []).length;
  if (/\)[*+?{]|\(\?/.test(plain) || count(/[*+{]/g) > MOST.repeats || count(/[*+{?]/g) > MOST.quantifiers || tooMany(count(/\(/g), count(/\|/g))) return null;
  try {
    const re = new RegExp(pattern, flags.replace(/[gy]/g, ''));
    return (file) => re.test(slash(file)) || re.test(slash(file).replaceAll('/', '\\'));
  } catch {
    return null;
  }
}

function byGlob(glob, dir) {
  if (/svg\?/i.test(glob)) return () => false;
  const own = slash(glob).replace(slash(dir), '');
  const plain = own.replace(/\{[^{}*]*\}/g, '');
  if (/[?[\](){}]|^!/.test(plain) || /\{[^{}]*\.\./.test(own)) return null;
  if (tooMany(own.split('{').length - 1, own.split(',').length - 1) || (own.match(/\*\*/g) ?? []).length > MOST.deep || own.split('/').some((part) => part !== '**' && (part.match(/\*/g) ?? []).length > MOST.repeats)) return null;
  const absolute = slash(glob.startsWith('**') ? glob : path.resolve(dir, glob));
  const source = absolute
    .split(/(\*\*\/|\*\*|\*|\{[^{}]*\})/)
    .map((part) => (part === '**/' ? '(?:.*/)?' : part === '**' ? '.*' : part === '*' ? '[^/]*' : /^\{.*\}$/.test(part) ? `(?:${part.slice(1, -1).split(',').map(escaped).join('|')})` : escaped(part)))
    .join('');
  const re = new RegExp(`^${source}$`, process.platform === 'win32' ? 'i' : '');
  return (file) => re.test(slash(file));
}
const escaped = (text) => text.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');

const HERE = /^(?:__dirname|(?:import\.meta\.dirname|process\.cwd\(\)))$/;
function pathOf(node, dir, text) {
  if (typeof literal(node) === 'string') return literal(node);
  if (HERE.test(text.slice(node?.start, node?.end))) return dir;
  if (node?.type !== 'CallExpression' || !/^(?:path\.)?(?:resolve|join)$/.test(text.slice(node.callee.start, node.callee.end))) return null;
  const parts = node.arguments.map((a) => pathOf(a, dir, text));
  return parts.length && !parts.includes(null) ? path.resolve(dir, ...parts) : null;
}

function condition(node, { dir, text, globs }) {
  if (node?.type === 'ArrayExpression') {
    const all = node.elements.map((e) => condition(e, { dir, text, globs }));
    return all.length && !all.includes(null) ? (file) => all.some((fits) => fits(file)) : null;
  }
  if (node?.regex) return byPattern(node.regex);
  const at = pathOf(node, dir, text);
  if (at === null) return null;
  if (globs) return byGlob(at, dir);
  const folder = slash(path.resolve(dir, at));
  return (file) => samePath(slash(file), folder) || (samePath(slash(file).slice(0, folder.length), folder) && slash(file)[folder.length] === '/');
}

const NONE = () => false;
const SCOPES = new Set(['test', 'include', 'exclude', 'resource']);
const given = (node, key) => node?.properties?.find((p) => named(p) === key)?.value;
function scopeOf(node, from) {
  return node.properties.filter((p) => SCOPES.has(named(p))).map((p) => {
    const fits = condition(p.value, from);
    if (!fits) return null;
    return named(p) === 'exclude' ? (file) => !fits(file) : fits;
  });
}
const FROM = ['/a.tsx', '/a.jsx', '/a.ts', '/a.js'];
const fromStyles = (issuer) => {
  const fits = issuer?.regex && byPattern(issuer.regex);
  return Boolean(fits) && !FROM.some(fits);
};
const everywhere = (when) => !when || literal(given(when, 'not')) === 'foreign';

export function svgSettings(name, text, major = 4) {
  const rules = [];
  const out = { componentAt: (file) => rules.some((scope) => scope.every((fits) => fits?.(file))) };
  if (!/svgr/i.test(text)) return out;
  let program;
  try {
    program = parseSync(name, text).program;
  } catch {
    return out;
  }
  const dir = path.dirname(name);
  const sizes = (node) => {
    for (const p of node?.type === 'ObjectExpression' ? node.properties : []) {
      const value = literal(p.value);
      if (named(p) === 'icon' && value !== undefined) out.icon = value;
      if (named(p) === 'dimensions' && value !== undefined) out.dimensions = value;
      if (named(p) === 'svgrOptions') sizes(p.value);
    }
  };
  const vars = new Map();
  let steps = 0;
  const step = () => {
    if (++steps > MOST.steps) throw new Error('too much to read');
  };
  const parts = (node) => Object.entries(node).filter(([key]) => !(key === 'type' || (!node.computed && ((node.type === 'Property' && key === 'key') || (node.type === 'MemberExpression' && key === 'property'))) || (node.type === 'VariableDeclarator' && key === 'id'))).map(([, value]) => value);
  const used = new Set();
  const twice = new Set();
  const collect = (node) => {
    if (!node || typeof node !== 'object') return;
    step();
    if (node.type === 'Identifier') used.add(node.name);
    if (node.type === 'VariableDeclarator' && node.id.type === 'Identifier' && node.init) {
      if (vars.has(node.id.name)) twice.add(node.id.name);
      vars.set(node.id.name, node.init);
    }
    for (const value of parts(node)) collect(value);
  };
  const real = (node) => {
    for (let i = 0; i < 5 && node?.type === 'Identifier' && vars.has(node.name); i++) node = vars.get(node.name);
    return node;
  };
  const loaderOf = (node) => {
    const at = real(node);
    if (at?.type === 'ObjectExpression') return given(at, 'loader') ? loaderOf(given(at, 'loader')) : '';
    return literal(at?.type === 'CallExpression' && at.callee.property?.name === 'resolve' ? real(at.arguments[0]) : at) ?? '';
  };
  const plugin = (node, rsbuild) => {
    sizes(node);
    if (node?.type !== 'ObjectExpression') return;
    const asDefault = literal(given(node, 'exportAsDefault'));
    const type = literal(given(real(given(node, 'svgrOptions')), 'exportType'));
    if (asDefault === false || type === 'named') return;
    if (rsbuild ? type === 'default' : asDefault === true || (major >= 4 && given(node, 'include'))) rules.push(scopeOf(node, { dir, text, globs: !rsbuild }));
  };
  const keepsAddress = (list) => list.some((e) => /^(?:url|file)-loader$/.test(loaderOf(e)));
  const oneOf = (list, scope, onlyAsked) => {
    let taken = [];
    for (const each of list.map(real)) {
      walk(each, [...scope, ...taken], onlyAsked);
      if (each?.type !== 'ObjectExpression') taken = [...taken, null];
      else if (!given(each, 'resourceQuery')?.regex && !fromStyles(given(each, 'issuer'))) {
        const own = scopeOf(each, { dir, text });
        taken = [...taken, (file) => !own.every((fits) => !fits || fits(file))];
      }
    }
  };
  const byKeys = (node, scope, onlyAsked) => {
    for (const p of node.properties) {
      const key = literal(p.key);
      walk(p.value, [...scope, key === undefined ? null : byGlob(key.includes('/') ? key : `**/${key}`, dir)], onlyAsked);
    }
  };
  const inside = new Set();
  const walk = (node, scope = [], onlyAsked = false) => {
    if (!node || typeof node !== 'object') return;
    step();
    if (Array.isArray(node)) return node.forEach((n) => walk(n, scope, onlyAsked || keepsAddress(node)));
    if (node.type === 'Identifier') {
      if (!vars.has(node.name) || inside.has(node.name)) return;
      inside.add(node.name);
      walk(vars.get(node.name), scope, onlyAsked);
      return void inside.delete(node.name);
    }
    if (node.type === 'VariableDeclarator' && node.id.type === 'Identifier' && vars.has(node.id.name) && used.has(node.id.name)) return;
    if (node.type === 'Literal' && node.value === '@svgr/webpack' && !onlyAsked && scope.length) rules.push(scope);
    if (node.type === 'Property' && !node.computed) {
      const value = real(node.value);
      if (named(node) === 'rules' && value?.type === 'ObjectExpression') return byKeys(value, scope, onlyAsked);
      if (named(node) === 'oneOf' && value?.type === 'ArrayExpression') return oneOf(value.elements, scope, onlyAsked);
    }
    if (node.type === 'ObjectExpression') {
      if (loaderOf(node) === '@svgr/webpack') {
        const options = real(given(node, 'options'));
        sizes(options);
        if (literal(given(options, 'exportType')) === 'named') return;
      }
      if (given(node, 'resourceQuery')?.regex) onlyAsked = true;
      if (node.properties.some((p) => ['use', 'loader', 'loaders', 'rules', 'oneOf'].includes(named(p)))) scope = [...scope, ...scopeOf(node, { dir, text }), ...(fromStyles(given(node, 'issuer')) || !everywhere(given(node, 'condition')) ? [null] : [])];
    }
    if (node.type === 'CallExpression' && /svgr/i.test(node.callee?.name ?? '')) plugin(real(node.arguments[0]), /^plugin/i.test(node.callee.name));
    for (const value of parts(node)) walk(value, scope, onlyAsked);
  };
  try {
    collect(program.body);
    for (const name of twice) vars.delete(name);
    walk(program.body);
  } catch {
    rules.length = 0;
  }
  return out;
}

const pluginMajor = (dir) => {
  try {
    const { dependencies, devDependencies } = JSON.parse(readStamped(path.join(dir, 'package.json')).value);
    return Number(/\d+/.exec({ ...dependencies, ...devDependencies }['vite-plugin-svgr'] ?? '')?.[0] ?? 4);
  } catch {
    return 4;
  }
};
const PICTURES = { componentAt: NONE };
export function svgSetup(file, { app, home, inputs, once = onceEach() }) {
  const inDir = (dir) => {
    const configs = bundlerConfigs(dir);
    for (const at of [...configs, path.join(dir, 'package.json')]) inputs?.set(at, stampOf(at));
    return once(`svgr ${dir}`, () => {
      const there = configs.filter((at) => fs.existsSync(at)).map((at) => ({ at, text: readStamped(at).value }));
      const asks = there.find(({ text }) => /svgr/i.test(text));
      return asks ? svgSettings(asks.at, asks.text, pluginMajor(dir)) : there.length ? PICTURES : null;
    });
  };
  const own = once(`root ${path.dirname(file)}`, () => packageRoot(file, app));
  const { componentAt, ...sizes } = inDir(own) ?? (home ? inDir(home) : null) ?? inDir(app) ?? PICTURES;
  return { ...sizes, asComponent: componentAt(file) };
}

export const svgIsComponent = (file, from) => /\.svg$/i.test(file) && svgSetup(file, from).asComponent;

const styleObject = (text) => Object.fromEntries(text.split(';').flatMap((part) => {
  const at = part.indexOf(':');
  const name = part.slice(0, at).trim();
  return at > 0 && name ? [[name.startsWith('--') ? name : name.replace(/-(\w)/g, (_, c) => c.toUpperCase()), part.slice(at + 1).trim()]] : [];
}));

export function svgComponent(file, { icon, dimensions } = {}) {
  const svg = fs.readFileSync(file, 'utf8').replace(/<!--[\s\S]*?-->/g, '');
  const open = svg.match(/<svg\b((?:"[^"]*"|'[^']*'|[^>"'])*)>/i);
  const props = {};
  for (const m of (open?.[1] ?? '').matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
    const value = m[2] ?? m[3];
    if (m[1].startsWith('xmlns')) continue;
    if (m[1] === 'style') props.style = styleObject(value);
    else props[m[1] === 'class' ? 'className' : /^(?:aria|data)-/.test(m[1]) ? m[1] : m[1].replace(/[-:](\w)/g, (_, c) => c.toUpperCase())] = value;
  }
  if (icon) props.width = props.height = icon === true ? '1em' : icon;
  else if (dimensions === false) {
    delete props.width;
    delete props.height;
  }
  const empty = open?.[1].trimEnd().endsWith('/');
  const inner = open && !empty ? svg.slice(open.index + open[0].length, svg.lastIndexOf('</svg>')) : '';
  return `(props) => jsx('svg', { ...${JSON.stringify(props)}, ...props, dangerouslySetInnerHTML: { __html: ${JSON.stringify(inner)} } })`;
}
