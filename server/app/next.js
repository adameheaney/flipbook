import path from 'node:path';
import { createHash } from 'node:crypto';
import { parseSync } from 'oxc-parser';
import { readStamped } from '../fileStamp.js';
import { installedPackage, packageRootOf } from '../compile/packages.js';
import { nodeModulesDirs } from '../packagePaths.js';
import { jsonIn } from '../paths.js';

export const NEXT_ID = '\0flipbook-next:';
const FIRST_MAJOR = 13;
const FONT = /^next\/font\/(google|local)$/;
const PARTS = ['next/link', 'next/image', 'next/navigation', 'next/font/google', 'next/font/local'];

export function nextPart(source) {
  const name = source.replace(/\.js$/, '');
  return PARTS.includes(name) ? name : null;
}

const nextIsKnown = (dir) => parseInt(jsonIn(path.join(dir, 'package.json')).version, 10) >= FIRST_MAJOR;

const nextId = (name, from) => NEXT_ID + name + (FONT.test(name) ? `:${from}` : '');

export async function readyMade(source, from, { resolve, designs }) {
  const name = nextPart(source);
  if (!name) return null;
  const at = designs === null ? packageRootOf((await resolve())?.id ?? '') : installedPackage(name, designs)?.dir;
  return at && path.basename(at) === 'next' && nextIsKnown(at) ? { id: nextId(name, from), dir: at } : null;
}

const LINK = `import { Children, cloneElement, createElement } from 'react';
const addressOf = (href) => {
  if (href === null || typeof href !== 'object' || href instanceof URL) return href === undefined ? undefined : String(href);
  const query = typeof href.query === 'string' ? href.query : new URLSearchParams(Object.entries(href.query ?? {}).flatMap(([k, v]) => (Array.isArray(v) ? v : [v]).map((one) => [k, String(one ?? '')]))).toString();
  const search = href.search || (query ? '?' + query : '');
  const hash = href.hash ? '#' + String(href.hash).replace(/^#/, '') : '';
  return (href.pathname ?? '') + search + hash;
};
const stays = (...run) => (event) => {
  for (const one of run) one?.(event);
  if (!event.defaultPrevented) event.preventDefault();
};
export default function Link({ href, as, replace, scroll, shallow, passHref, prefetch, locale, legacyBehavior, onNavigate, transitionTypes, unstable_dynamicOnHover, onClick, children, ...rest }) {
  const address = addressOf(as ?? href);
  if (!legacyBehavior) return createElement('a', { ...rest, href: address, onClick: stays(onClick) }, children);
  const child = typeof children === 'string' || typeof children === 'number' ? createElement('a', null, children) : Children.only(children);
  return cloneElement(child, { onClick: stays(child.props.onClick), ...(passHref || (child.type === 'a' && !('href' in child.props)) ? { href: address } : {}) });
}
export const useLinkStatus = () => ({ pending: false });
`;

const IMAGE = `import { createElement } from 'react';
const FILL = { position: 'absolute', height: '100%', width: '100%', left: 0, top: 0, right: 0, bottom: 0 };
const svgSize = (address) => {
  if (typeof address !== 'string' || !address.startsWith('data:image/svg+xml;base64,')) return {};
  const open = atob(address.slice(address.indexOf(',') + 1)).match(/<svg\\b[^>]*>/i)?.[0] ?? '';
  const [, , width, height] = (open.match(/\\bviewBox\\s*=\\s*["']([^"']+)/i)?.[1] ?? '').trim().split(/[\\s,]+/).map(Number);
  return /\\s(?:width|height)\\s*=/i.test(open) || !(width > 0 && height > 0) ? {} : { width, height };
};
const imgProps = ({ src, fill, width, height, style, alt, loader, quality, unoptimized, loading, priority, preload, placeholder, blurDataURL, onLoadingComplete, overrideSrc, layout, objectFit, objectPosition, lazyBoundary, lazyRoot, ...rest }) => {
  const file = src?.default ?? src;
  const known = file && typeof file === 'object' ? file : null;
  const address = known ? known.src : file;
  const [w, h] = [Number(width) || undefined, Number(height) || undefined];
  const filled = fill || layout === 'fill';
  const size = filled ? {} : known && !w && !h ? { width: known.width, height: known.height } : known && w && !h ? { width: w, height: Math.round((known.height * w) / known.width) || undefined } : known && h && !w ? { width: Math.round((known.width * h) / known.height) || undefined, height: h } : w || h ? { width: w, height: h } : svgSize(address);
  return {
    ...rest,
    alt,
    ...size,
    src: overrideSrc || (loader && !unoptimized && address ? loader({ src: address, width: w ?? 1200, quality: Number(quality) || 75 }) : address),
    style: { ...(filled ? { ...FILL, objectFit, objectPosition } : {}), ...(layout === 'responsive' ? { width: '100%', height: 'auto' } : layout === 'intrinsic' ? { maxWidth: '100%', height: 'auto' } : {}), ...style },
  };
};
export default function Image(props) {
  return createElement('img', imgProps(props));
}
export const getImageProps = (props) => ({ props: imgProps(props) });
`;

const NAVIGATION = `import { createContext, createElement, useContext, useMemo } from 'react';
import { useGo } from '@flow';
const Place = createContext({ path: '/', params: {} });
export function NextPath({ path, params, children }) {
  const around = useContext(Place);
  const value = useMemo(() => ({ path: path ?? around.path, params: params ?? around.params }), [path, params, around]);
  return createElement(Place.Provider, { value }, children);
}
const nothing = () => {};
export class ReadonlyURLSearchParams extends URLSearchParams {
  append() { throw new Error('useSearchParams gives values that cannot be changed.'); }
  delete() { throw new Error('useSearchParams gives values that cannot be changed.'); }
  set() { throw new Error('useSearchParams gives values that cannot be changed.'); }
  sort() { throw new Error('useSearchParams gives values that cannot be changed.'); }
}
const pathOf = (address) => address.split(/[?#]/)[0] || '/';
export function useRouter() {
  const go = useGo();
  return useMemo(() => ({ push: go, replace: go, prefetch: nothing, refresh: nothing, back: nothing, forward: nothing }), [go]);
}
export const usePathname = () => pathOf(useContext(Place).path);
export const useParams = () => useContext(Place).params;
export function useSearchParams() {
  const { path } = useContext(Place);
  return useMemo(() => new ReadonlyURLSearchParams(path.split('#')[0].split('?')[1] ?? ''), [path]);
}
export function useSelectedLayoutSegments() {
  const { path } = useContext(Place);
  return useMemo(() => pathOf(path).split('/').filter(Boolean), [path]);
}
export const useSelectedLayoutSegment = () => useSelectedLayoutSegments()[0] ?? null;
const instead = (what) => {
  throw new Error('This part draws nothing of its own here: it ' + what + '.');
};
export const redirect = (url) => instead('sends the person to ' + url);
export const permanentRedirect = redirect;
export const notFound = () => instead("shows the app's page for what is not found");
export const forbidden = () => instead("shows the app's page for what is forbidden");
export const unauthorized = () => instead("shows the app's page for who is not signed in");
export const RedirectType = { push: 'push', replace: 'replace' };
export const ServerInsertedHTMLContext = createContext(null);
export const useServerInsertedHTML = nothing;
export const unstable_rethrow = nothing;
export const unstable_isUnrecognizedActionError = () => false;
`;

const CODE = { 'next/link': LINK, 'next/image': IMAGE, 'next/navigation': NAVIGATION };

function literal(node) {
  if (node.type === 'Literal') return node.value;
  if (node.type === 'TemplateLiteral' && !node.expressions.length) return node.quasis[0].value.cooked;
  if (node.type === 'TSAsExpression' || node.type === 'TSSatisfiesExpression' || node.type === 'ParenthesizedExpression') return literal(node.expression);
  if (node.type === 'ArrayExpression') return node.elements.map(literal);
  if (node.type === 'ObjectExpression') return Object.fromEntries(node.properties.map((p) => [p.computed ? literal(p.key) : (p.key.name ?? String(p.key.value)), literal(p.value)]));
  throw new Error('not a literal');
}

function fontCalls(file, code, name) {
  const { module, program } = parseSync(file, code, /\.[cm]?js$/i.test(file) ? { lang: 'jsx' } : {});
  const imported = new Map();
  for (const i of module.staticImports) {
    if (nextPart(i.moduleRequest.value) !== name) continue;
    for (const e of i.entries) if (!e.isType) imported.set(e.localName.value, e.importName.kind === 'Default' ? 'default' : e.importName.name);
  }
  const calls = [];
  for (const statement of program.body) {
    const declared = statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement;
    for (const { init } of declared?.type === 'VariableDeclaration' ? declared.declarations : []) {
      if (init?.type !== 'CallExpression' || !imported.has(init.callee.name)) continue;
      try {
        calls.push({ font: imported.get(init.callee.name), options: init.arguments[0] ? literal(init.arguments[0]) : {} });
      } catch {
        continue;
      }
    }
  }
  return { names: [...new Set(imported.values())].filter(Boolean), calls };
}

export const familyOf = (font) => font.replace(/_/g, ' ');
const quoted = (text) => `'${String(text).replace(/[\\'\n]/g, '')}'`;
const plain = (text) => String(text).replace(/[;{}<>]/g, '');
const generic = (family) => (/\bmono\b|\bcode\b/i.test(family) ? 'monospace' : /\bserif\b/i.test(family) ? 'serif' : 'sans-serif');
const only = (value) => {
  const all = [value ?? []].flat();
  return all.length === 1 && !/\s|variable/.test(String(all[0])) ? all[0] : null;
};

function madeFont(font, options, file) {
  const local = font === 'default';
  const id = createHash('sha256').update(`${local ? file : font}\n${JSON.stringify(options)}`).digest('hex').slice(0, 8);
  const named = (options.declarations ?? []).find((d) => d.prop === 'font-family')?.value;
  const own = local ? (named ?? `next_font_${id}`).replace(/^["']|["']$/g, '') : familyOf(font);
  const family = [quoted(own), ...(options.fallback?.length ? options.fallback.map((f) => (/^[\w-]+$/.test(f) ? f : quoted(f))) : [generic(own)])].join(', ');
  const files = [options.src ?? []].flat().map((one) => (typeof one === 'string' ? { path: one } : one));
  const weight = files.length > 1 ? null : only(files[0]?.weight ?? options.weight);
  const style = files.length > 1 ? null : only(files[0]?.style ?? options.style ?? (local ? null : 'normal'));
  const css = [];
  if (local) {
    for (const one of files) {
      const says = [['font-weight', one.weight ?? options.weight], ['font-style', one.style ?? options.style], ['font-display', 'block'], ...(options.declarations ?? []).filter((d) => d.prop !== 'font-family').map((d) => [d.prop, d.value])];
      css.push(`@font-face { font-family: ${quoted(own)}; src: url(${JSON.stringify(one.path)}); ${says.filter(([, v]) => v).map(([k, v]) => `${plain(k)}: ${plain(v)};`).join(' ')} }`);
    }
  }
  css.push(`.next_font_${id} { font-family: ${family};${weight ? ` font-weight: ${plain(weight)};` : ''}${style ? ` font-style: ${plain(style)};` : ''} }`);
  if (options.variable) css.push(`.next_font_variable_${id} { ${plain(options.variable)}: ${family}; }`);
  return {
    css: css.join('\n'),
    gives: { className: `next_font_${id}`, style: { fontFamily: family, ...(weight ? { fontWeight: Number(weight) || weight } : {}), ...(style ? { fontStyle: style } : {}) }, ...(options.variable ? { variable: `next_font_variable_${id}` } : {}) },
  };
}

function fontCode(name, file, { inputs, addStyle, inline }) {
  const { value: code, stamp } = readStamped(file);
  inputs.set(file, stamp);
  const { names, calls } = fontCalls(file, code, name);
  const made = calls.map(({ font, options }) => ({ key: font + JSON.stringify(options), ...madeFont(font, options, file) }));
  const css = made.map((m) => m.css).join('\n');
  return [
    ...(css ? [`import ${JSON.stringify(addStyle(`${file}.${name.slice(10)}-font.css`, inline(file, css)))};`] : []),
    `const made = ${JSON.stringify(Object.fromEntries(made.map((m) => [m.key, m.gives])))};`,
    'const font = (name) => (options = {}) => made[name + JSON.stringify(options)] ?? { className: \'\', variable: \'\', style: {} };',
    ...names.map((n) => (n === 'default' ? "export default font('default');" : `export const ${n} = font(${JSON.stringify(n)});`)),
  ].join('\n');
}

export function nextCode(id, tools) {
  const rest = id.slice(NEXT_ID.length);
  if (CODE[rest]) return CODE[rest];
  const at = rest.indexOf(':');
  return fontCode(rest.slice(0, at), rest.slice(at + 1), tools);
}

export function nextIsReady(root) {
  const at = installedPackage('next', root)?.dir;
  return Boolean(at) && nextIsKnown(at);
}

const nextFor = (file) => nodeModulesDirs(path.dirname(file)).map((dir) => path.join(dir, 'next')).some(nextIsKnown);

export function nextInUse(scan, { standIns = {}, aliases = {} }) {
  const own = (name) => name in standIns || Object.keys(aliases).some((a) => name === a || name.startsWith(`${a}/`));
  const used = (scan?.next ?? []).filter((n) => !own(n.name) && nextFor(path.join(scan.root, n.file)));
  if (!used.length) return null;
  return { parts: used.map((n) => n.name), webFonts: used.filter((n) => n.name === 'next/font/google').flatMap((n) => n.names.map(familyOf)) };
}

export function nextImports(mods) {
  const found = new Map();
  for (const mod of mods.values()) {
    const taken = [
      ...mod.imports.map(({ spec, entries }) => ({ spec, names: entries.filter((e) => !e.isType).map((e) => e.imported) })),
      ...mod.reexports.map((r) => ({ spec: r.spec, names: [r.imported] })),
    ];
    for (const { spec, names } of taken) {
      const name = nextPart(spec);
      if (!name || !names.length || mod.resolved.get(spec)?.kind === 'file') continue;
      if (!found.has(name)) found.set(name, { file: mod.rel, names: new Set() });
      for (const one of names) if (one) found.get(name).names.add(one);
    }
  }
  return PARTS.filter((name) => found.has(name)).map((name) => ({ name, file: found.get(name).file, names: [...found.get(name).names].sort() }));
}
