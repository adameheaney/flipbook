import fs from 'node:fs';
import path from 'node:path';
import { parseSync } from 'oxc-parser';
import { onceEach, readStamped, stampOf } from '../fileStamp.js';
import { bundlerConfigs, packageRoot } from './styles.js';

const named = (p) => p.key?.name ?? p.key?.value;
const literal = (v) => (v?.type === 'Literal' && ['string', 'number', 'boolean'].includes(typeof v.value) ? v.value : undefined);

const plainSvg = (v) => (v?.regex ? /\\\.svg\$$/i.test(v.regex.pattern) : /\.svg$/i.test(String(literal(v) ?? '')));

export function svgSettings(name, text) {
  const out = { asComponent: false };
  if (!/svgr/i.test(text)) return out;
  let program;
  try {
    program = parseSync(name, text).program;
  } catch {
    return out;
  }
  const options = (node, rsbuild) => {
    for (const p of node?.type === 'ObjectExpression' ? node.properties : []) {
      const value = literal(p.value);
      if (named(p) === 'icon' && value !== undefined) out.icon = value;
      if (named(p) === 'dimensions' && value !== undefined) out.dimensions = value;
      if (named(p) === 'svgrOptions') options(p.value, rsbuild);
      if (rsbuild && named(p) === 'exportType' && value === 'default') out.asComponent = true;
      if (named(p) === 'exportAsDefault' && value === true) out.asComponent = true;
      if (named(p) === 'include') out.asComponent = (p.value.type === 'ArrayExpression' ? p.value.elements : [p.value]).some(plainSvg);
    }
  };
  const keepsAddress = (list) => list.some((e) => /^(?:url|file)-loader$/.test(literal(e) ?? literal(e?.properties?.find((p) => named(p) === 'loader')?.value) ?? ''));
  const walk = (node, onlyAsked = false) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) return node.forEach((n) => walk(n, onlyAsked || keepsAddress(node)));
    if (node.type === 'Literal' && node.value === '@svgr/webpack' && !onlyAsked) out.asComponent = true;
    if (node.type === 'ObjectExpression' && node.properties.some((p) => named(p) === 'resourceQuery' && p.value.regex)) onlyAsked = true;
    if (node.type === 'CallExpression' && /svgr/i.test(node.callee?.name ?? '')) options(node.arguments[0], /^plugin/i.test(node.callee.name));
    if (node.type === 'ObjectExpression' && node.properties.some((p) => named(p) === 'loader' && literal(p.value) === '@svgr/webpack')) options(node.properties.find((p) => named(p) === 'options')?.value);
    for (const [key, value] of Object.entries(node)) if (key !== 'type') walk(value, onlyAsked);
  };
  walk(program.body);
  return out;
}

const PICTURES = { asComponent: false };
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
  return inDir(own) ?? (home ? inDir(home) : null) ?? inDir(app) ?? PICTURES;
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
