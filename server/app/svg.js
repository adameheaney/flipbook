import fs from 'node:fs';
import path from 'node:path';
import { parseSync } from 'oxc-parser';
import { onceEach, readStamped, stampOf } from '../fileStamp.js';
import { samePath, slash } from '../paths.js';
import { bundlerConfigs, packageRoot } from './styles.js';

const named = (p) => p.key?.name ?? p.key?.value;
const literal = (v) => (v?.type === 'Literal' && ['string', 'number', 'boolean'].includes(typeof v.value) ? v.value : undefined);

const MOST = { quantifiers: 3, stars: 6 };
function byPattern({ pattern, flags }) {
  const plain = pattern.replace(/\\./g, '').replace(/\[[^\]]*\]/g, '');
  if (/\)[*+?{]|\(\?/.test(plain) || (plain.match(/[*+{]/g) ?? []).length > MOST.quantifiers) return null;
  try {
    const re = new RegExp(pattern, flags.replace(/[gy]/g, ''));
    return (file) => re.test(slash(file)) || re.test(slash(file).replaceAll('/', '\\'));
  } catch {
    return null;
  }
}

function byGlob(glob, dir) {
  if (/svg\?/i.test(glob)) return () => false;
  const absolute = slash(glob.startsWith('**') ? glob : path.resolve(dir, glob));
  if ((absolute.match(/\*/g) ?? []).length > MOST.stars) return null;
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
function scopeOf(node, from) {
  return node.properties.filter((p) => SCOPES.has(named(p))).map((p) => {
    const fits = condition(p.value, from);
    if (!fits) return NONE;
    return named(p) === 'exclude' ? (file) => !fits(file) : fits;
  });
}

export function svgSettings(name, text) {
  const rules = [];
  const out = { componentAt: (file) => rules.some((scope) => scope.every((fits) => fits(file))) };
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
  const plugin = (node, rsbuild) => {
    sizes(node);
    if (node?.type !== 'ObjectExpression') return;
    const given = (key, at = node) => at?.properties?.find((p) => named(p) === key)?.value;
    const asDefault = literal(given('exportAsDefault'));
    const type = literal(given('exportType', given('svgrOptions')));
    if (asDefault === false || type === 'named') return;
    if (rsbuild ? type === 'default' : given('include') || asDefault === true) rules.push(scopeOf(node, { dir, text, globs: true }));
  };
  const keepsAddress = (list) => list.some((e) => /^(?:url|file)-loader$/.test(literal(e) ?? literal(e?.properties?.find((p) => named(p) === 'loader')?.value) ?? ''));
  const walk = (node, scope = [], onlyAsked = false) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) return node.forEach((n) => walk(n, scope, onlyAsked || keepsAddress(node)));
    if (node.type === 'Literal' && node.value === '@svgr/webpack' && !onlyAsked) rules.push(scope);
    if (node.type === 'Property' && /\/[^/]*\.svg$/i.test(literal(node.key) ?? '')) scope = [...scope, byGlob(literal(node.key), dir) ?? NONE];
    if (node.type === 'ObjectExpression') {
      if (node.properties.some((p) => named(p) === 'resourceQuery' && p.value.regex)) onlyAsked = true;
      if (node.properties.some((p) => ['use', 'loader', 'loaders', 'rules', 'oneOf'].includes(named(p)))) scope = [...scope, ...scopeOf(node, { dir, text })];
      if (node.properties.some((p) => named(p) === 'loader' && literal(p.value) === '@svgr/webpack')) sizes(node.properties.find((p) => named(p) === 'options')?.value);
    }
    if (node.type === 'CallExpression' && /svgr/i.test(node.callee?.name ?? '')) plugin(node.arguments[0], /^plugin/i.test(node.callee.name));
    for (const [key, value] of Object.entries(node)) if (key !== 'type') walk(value, scope, onlyAsked);
  };
  walk(program.body);
  return out;
}

const PICTURES = { componentAt: NONE };
export function svgSetup(file, { app, home, inputs, once = onceEach() }) {
  const inDir = (dir) => {
    const configs = bundlerConfigs(dir);
    for (const at of configs) inputs?.set(at, stampOf(at));
    return once(`svgr ${dir}`, () => {
      const there = configs.filter((at) => fs.existsSync(at)).map((at) => ({ at, text: readStamped(at).value }));
      const asks = there.find(({ text }) => /svgr/i.test(text));
      return asks ? svgSettings(asks.at, asks.text) : there.length ? PICTURES : null;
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
