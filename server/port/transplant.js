import path from 'node:path';
import { parseSync } from 'oxc-parser';
import { buildSpec, buildDemo } from './spec.js';
import { isInstalled, linkedPackageRoot, packageNameOfSpec } from '../compile/packages.js';
import { kebab } from '../text.js';

const ALLOWED = /^(?:react(?:\/jsx-(?:dev-)?runtime)?|motion\/react|lucide-react(?:\/[\w./-]+)?|@tokens|@ds\/.+)$/;
const EXTS = ['', '.tsx', '.ts', '.jsx', '.js', '/index.tsx', '/index.ts', '/index.jsx', '/index.js'];
const TYPE_DECL = new Set(['TSInterfaceDeclaration', 'TSTypeAliasDeclaration', 'TSDeclareFunction']);


function parse(file, text) {
  try {
    const result = parseSync(file, text, /\.m?jsx?$/.test(file) ? { lang: 'jsx' } : undefined);
    return { program: result.program, comments: result.comments || [], errors: result.errors.filter((e) => e.severity === 'Error') };
  } catch (e) {
    return { program: null, comments: [], errors: [{ message: e.message }] };
  }
}

function walk(node, fn, parent = null, key = null) {
  if (!node || typeof node.type !== 'string') return;
  if (fn(node, parent, key) === false) return;
  for (const k of Object.keys(node)) {
    if (k === 'start' || k === 'end' || k === 'type') continue;
    const v = node[k];
    if (Array.isArray(v)) {
      for (const c of v) if (c && typeof c.type === 'string') walk(c, fn, node, k);
    } else if (v && typeof v.type === 'string') walk(v, fn, node, k);
  }
}

function applyEdits(text, edits) {
  const removals = edits.filter((e) => e.remove);
  const kept = edits.filter((e) => e.remove || !removals.some((r) => e.start >= r.start && e.end <= r.end && !(e.start === e.end && e.start === r.end) && !(e.start === r.start && e.end === r.end && e === r)));
  kept.sort((a, b) => b.start - a.start || b.end - a.end);
  let out = text;
  let floor = Infinity;
  for (const e of kept) {
    if (e.end > floor) continue;
    out = out.slice(0, e.start) + e.text + out.slice(e.end);
    floor = e.start;
  }
  return out;
}

function lineSpan(text, start, end) {
  let s = start;
  while (s > 0 && (text[s - 1] === ' ' || text[s - 1] === '\t')) s--;
  let e = end;
  while (e < text.length && (text[e] === ' ' || text[e] === '\t' || text[e] === '\r')) e++;
  if ((s === 0 || text[s - 1] === '\n') && (e >= text.length || text[e] === '\n')) return { start: s, end: e < text.length ? e + 1 : e };
  return { start, end };
}

function stripComments(text, { program, comments }) {
  if (!program || !comments.length) return text;
  const edits = [];
  const containers = [];
  walk(program, (n) => {
    if (n.type === 'JSXExpressionContainer' && n.expression?.type === 'JSXEmptyExpression') containers.push(n);
  });
  for (const c of comments) {
    const box = containers.find((x) => x.start <= c.start && x.end >= c.end);
    const span = box ? lineSpan(text, box.start, box.end) : lineSpan(text, c.start, c.end);
    if (!edits.some((e) => e.start <= span.start && e.end >= span.end)) edits.push({ ...span, text: '' });
  }
  return applyEdits(text, edits);
}

function tsxSafe(file, text, program) {
  if (!/\.m?ts$/.test(file)) return text;
  const edits = [];
  walk(program, (n) => {
    if (n.type === 'ArrowFunctionExpression' && n.typeParameters?.params?.length === 1) {
      const p = n.typeParameters.params[0];
      if (!p.constraint) edits.push({ start: p.end, end: p.end, text: ',' });
    }
    if (n.type === 'TSTypeAssertion') {
      edits.push({ start: n.start, end: n.expression.start, text: '(' });
      edits.push({ start: n.expression.end, end: n.end, text: ` as ${text.slice(n.typeAnnotation.start, n.typeAnnotation.end)})` });
    }
  });
  return edits.length ? applyEdits(text, edits) : text;
}

function identifierSites(program) {
  const sites = [];
  walk(program, (n, parent, key) => {
    if (n.type === 'JSXIdentifier') {
      if ((key === 'name' && (parent.type === 'JSXOpeningElement' || parent.type === 'JSXClosingElement')) || (key === 'object' && parent.type === 'JSXMemberExpression')) sites.push({ name: n.name, start: n.start, end: n.end });
      return;
    }
    if (n.type !== 'Identifier') return;
    if (!parent) return;
    const t = parent.type;
    if (key === 'property' && (t === 'MemberExpression' || t === 'StaticMemberExpression') && !parent.computed) return;
    if (key === 'key' && !parent.computed && /Property|MethodDefinition|PropertySignature|MethodSignature|AccessorProperty/.test(t)) return;
    if (key === 'id' && t === 'TSEnumMember') return;
    if (key === 'right' && t === 'TSQualifiedName') return;
    if (key === 'label') return;
    if (t === 'ImportSpecifier' || t === 'ImportDefaultSpecifier' || t === 'ImportNamespaceSpecifier') return;
    if (key === 'exported' && t === 'ExportSpecifier') return;
    if (key === 'meta' || (key === 'property' && t === 'MetaProperty')) return;
    sites.push({ name: n.name, start: n.start, end: n.end, shorthand: key === 'value' && t === 'Property' && parent.shorthand });
  });
  return sites;
}

function renameEdits(sites, map) {
  const out = [];
  for (const s of sites) {
    const to = map.get(s.name);
    if (!to || to === s.name) continue;
    out.push({ start: s.start, end: s.end, text: s.shorthand ? `${s.name}: ${to}` : to });
  }
  return out;
}

function declNames(decl) {
  if (!decl) return [];
  if (decl.type === 'VariableDeclaration') {
    const names = [];
    for (const d of decl.declarations) walk(d.id, (n, parent, key) => {
      if (n.type === 'Identifier' && !(key === 'key' && !parent?.computed) && key !== 'typeAnnotation' && key !== 'right') names.push(n.name);
      if (n.type === 'TSTypeAnnotation') return false;
      if (n.type === 'AssignmentPattern') {
        walk(n.left, (m, p, k) => {
          if (m.type === 'Identifier' && !(k === 'key' && !p?.computed)) names.push(m.name);
          if (m.type === 'TSTypeAnnotation') return false;
        });
        return false;
      }
    });
    return names;
  }
  if (decl.id?.name) return [decl.id.name];
  return [];
}

const norm = (s) => s.replace(/^export\s+(default\s+)?/, '').replace(/\s+/g, ' ').trim();

function resolveRelative(from, spec, paths) {
  if (!spec.startsWith('.')) return null;
  const base = path.posix.join(path.posix.dirname(from), spec);
  const tries = [base, base.replace(/\.(m?js|jsx)$/, '')];
  for (const t of tries) for (const ext of EXTS) if (paths.has(t + ext)) return t + ext;
  return null;
}

function resolveAlias(spec, paths) {
  if (spec.startsWith('.')) return null;
  const tail = spec.replace(/^[@~#]\//, '');
  if (tail === spec && !spec.startsWith('@/') && !spec.startsWith('~/')) {
    for (const p of paths) {
      const noExt = p.replace(/\.(tsx?|jsx?)$/, '');
      if (spec.includes('/') && (noExt.endsWith('/' + spec) || noExt === spec)) return p;
    }
    return null;
  }
  for (const p of paths) {
    const noExt = p.replace(/\.(tsx?|jsx?)$/, '').replace(/\/index$/, '');
    if (noExt === tail || noExt.endsWith('/' + tail)) return p;
  }
  return null;
}

const cleaned = new Map();
export const forgetCleaned = () => cleaned.clear();

function readFile(f, isMain, prepared = false) {
  const key = `${f.path}\0${f.text}`;
  const had = prepared ? null : cleaned.get(key);
  const whole = prepared || had ? null : parse(f.path, f.text);
  const stripped = had ? had.text : prepared ? f.text : stripComments(f.text, whole);
  const asTsx = f.path.replace(/\.m?ts$/, '.tsx');
  let parsed = whole && stripped === f.text ? whole : parse(prepared ? asTsx : (had?.file ?? f.path), stripped);
  if (!parsed.program || parsed.errors.length) return { path: f.path, error: parsed.errors[0]?.message || 'could not be read' };
  const safe = prepared || had ? stripped : tsxSafe(f.path, stripped, parsed.program);
  if (safe !== stripped) {
    parsed = parse(asTsx, safe);
    if (!parsed.program || parsed.errors.length) return { path: f.path, error: parsed.errors[0]?.message || 'could not be read' };
  }
  if (!prepared && !had) cleaned.set(key, { text: safe, file: safe === stripped ? f.path : asTsx });
  const text = safe;
  const program = parsed.program;
  const info = { path: f.path, text, program, isMain, imports: [], decls: [], exportsMap: new Map(), stmtEdits: [], sites: identifierSites(program), dynamic: [], typeArgs: new Map(), reexports: [] };
  walk(program, (n) => {
    const args = n.typeArguments?.params?.length || n.typeParameters?.params?.length;
    if (n.type === 'TSTypeReference' && n.typeName?.type === 'Identifier' && args) info.typeArgs.set(n.typeName.name, Math.max(info.typeArgs.get(n.typeName.name) || 0, args));
  });
  for (const st of program.body) {
    if (st.type === 'ImportDeclaration') {
      info.imports.push({
        stmt: st,
        source: st.source.value,
        typeOnly: st.importKind === 'type',
        specs: st.specifiers.map((x) => ({
          local: x.local.name,
          imported: x.type === 'ImportDefaultSpecifier' ? 'default' : x.type === 'ImportNamespaceSpecifier' ? '*' : x.imported.type === 'Identifier' ? x.imported.name : String(x.imported.value),
          isType: st.importKind === 'type' || x.importKind === 'type',
        })),
      });
      continue;
    }
    if (st.type === 'ExportNamedDeclaration' && st.source && st.specifiers.length && !st.specifiers.some((x) => (x.exported.name ?? x.exported.value) === 'default')) {
      const specs = st.specifiers.map((x) => ({
        local: x.exported.name ?? x.exported.value,
        imported: x.local.name ?? x.local.value,
        isType: st.exportKind === 'type' || x.exportKind === 'type',
      }));
      info.imports.push({ stmt: st, source: st.source.value, typeOnly: st.exportKind === 'type', reexport: true, specs });
      for (const x of specs) info.exportsMap.set(x.local, x.local);
      continue;
    }
    if (st.type === 'ExportAllDeclaration' || (st.type === 'ExportNamedDeclaration' && st.source)) {
      const from = st.source.value;
      if (!from.startsWith('.')) {
        if (st.type === 'ExportNamedDeclaration') info.reexports.push({ source: from, names: new Map(st.specifiers.map((s) => [s.exported.name ?? s.exported.value, s.local.name ?? s.local.value])) });
        else if (st.exported) info.reexports.push({ source: from, names: new Map([[st.exported.name ?? st.exported.value, '*']]) });
        else info.reexports.push({ source: from, names: null });
        info.sites = info.sites.filter((x) => x.start < st.start || x.start >= st.end);
      }
      info.stmtEdits.push({ start: st.start, end: st.end, remove: true, ...lineSpan(text, st.start, st.end), text: '' });
      continue;
    }
    if (st.type === 'ExportNamedDeclaration' && !st.declaration) {
      for (const s of st.specifiers) info.exportsMap.set(s.exported.name ?? s.exported.value, s.local.name ?? s.local.value);
      info.decls.push({ stmt: st, names: [], exportList: true });
      continue;
    }
    if (st.type === 'ExportDefaultDeclaration') {
      const d = st.declaration;
      const named = (d.type === 'FunctionDeclaration' || d.type === 'ClassDeclaration' || d.type === 'TSInterfaceDeclaration') && d.id;
      if (named) {
        info.exportsMap.set('default', d.id.name);
        info.decls.push({ stmt: st, decl: d, names: [d.id.name], defaultDecl: true, isType: d.type === 'TSInterfaceDeclaration', text: text.slice(st.start, st.end) });
      } else if (d.type === 'Identifier') {
        info.exportsMap.set('default', d.name);
        info.decls.push({ stmt: st, names: [], defaultRef: d.name });
      } else {
        info.decls.push({ stmt: st, decl: d, names: [], anonDefault: true, text: text.slice(st.start, st.end) });
      }
      continue;
    }
    const exported = st.type === 'ExportNamedDeclaration';
    const decl = exported ? st.declaration : st;
    const names = declNames(decl);
    if (exported) for (const n of names) info.exportsMap.set(n, n);
    info.decls.push({ stmt: st, decl, names, exported, isType: TYPE_DECL.has(decl.type), text: text.slice(st.start, st.end) });
  }
  walk(program, (n) => {
    if (n.type === 'ImportExpression' && n.source?.type === 'Literal' && typeof n.source.value === 'string') info.dynamic.push(n.source.value);
  });
  return info;
}

const SHIM_CLSX = (n) => `function ${n}(...args: any[]): string {
  const out: string[] = [];
  for (const a of args) {
    if (!a) continue;
    if (typeof a === 'string' || typeof a === 'number') out.push(String(a));
    else if (Array.isArray(a)) {
      const inner = ${n}(...a);
      if (inner) out.push(inner);
    } else if (typeof a === 'object') for (const k of Object.keys(a)) if (a[k]) out.push(k);
  }
  return out.join(' ');
}`;

const SHIM_CVA = (n, join) => `function ${n}(base?: any, config: any = {}) {
  return (props: any = {}): string => {
    const picked = (k: string) => props[k] ?? config.defaultVariants?.[k];
    const out: any[] = [base];
    for (const k of Object.keys(config.variants || {})) {
      const v = picked(k);
      if (v !== undefined && v !== null) out.push(config.variants[k][String(v)]);
    }
    for (const c of config.compoundVariants || []) {
      const { class: c1, className: c2, ...when } = c;
      if (Object.entries(when).every(([k, want]) => (Array.isArray(want) ? want.includes(picked(k)) : picked(k) === want))) out.push(c1, c2);
    }
    out.push(props.class, props.className);
    return ${join}(...out);
  };
}`;

function externalFor(source) {
  if (ALLOWED.test(source)) return source;
  if (/(^|[/@-])lucide($|[/-])/.test(source) && !/lucide-react/.test(source) && !isInstalled(source)) return 'lucide-react';
  return null;
}

const APP_ONLY_PACKAGE = /^(?:next|@next\/[^/]+|react-router(?:-dom)?|@remix-run\/[^/]+|@tanstack\/react-(?:router|query|start)|react-query|@apollo\/client|urql|swr|react-redux|@reduxjs\/toolkit|recoil|react-i18next|next-i18next|next-intl|@lingui\/react|react-intl|next-auth|@auth\/[^/]+|@clerk\/[^/]+|@stripe\/react-stripe-js|@trpc\/[^/]+|wouter|@vercel\/(?:analytics|speed-insights)|@supabase\/auth-(?:helpers|ui)-react|firebase|react-firebase-hooks|@react-oauth\/google|react-helmet(?:-async)?|server-only|client-only|gatsby|@inertiajs\/react)(?:\/|$)/;

function installedExternal(source) {
  return !RUNTIME_PACKAGE.test(source) && !APP_ONLY_PACKAGE.test(source) && isInstalled(source);
}

function localPackage(source) {
  const real = linkedPackageRoot(source);
  return Boolean(real) && !/[\\/]node_modules[\\/]/.test(real);
}

function thirdParty(source) {
  return installedExternal(source) && !localPackage(source);
}

function matchImport(list, from, source, imported) {
  if (thirdParty(source)) {
    const name = packageNameOfSpec(source);
    const own = list.filter((u) => (u.base === source || u.base === name) && u.exportName === imported);
    return own.length === 1 ? own[0] : null;
  }
  return matchUse(list, resolveSourcePath(from, source), imported);
}

function acceptedPackage(source) {
  if (ALLOWED.test(source)) return source;
  const ext = externalFor(source);
  if (ext) return ext;
  return installedExternal(source) ? source : null;
}

function packageReexport(target, imported) {
  if (!target || imported === '*') return null;
  const named = target.reexports.find((r) => r.names?.has(imported));
  const stars = target.reexports.filter((r) => !r.names);
  const via = named ? { source: named.source, imported: named.names.get(imported) } : stars.length === 1 && imported !== 'default' ? { source: stars[0].source, imported } : null;
  const source = via && acceptedPackage(via.source);
  return source ? { ...via, source } : null;
}

const anyType = (local, n) => `type ${local}${n ? `<${Array.from({ length: n }, (_, i) => `_${String.fromCharCode(65 + i)} = any`).join(', ')}>` : ''} = any;`;

const RADIX = /^(?:@radix-ui\/react-[\w-]+|radix-ui)$/;
const IN_PLACE = (local) => `const ${local} = ({ children }: { children?: any }) => <>{children}</>;`;
const PORTAL_SHIM = (local) => ({ value: true, code: IN_PLACE(local), flag: { rule: 'portal-inline', text: 'A Radix portal now renders in place instead of at the end of the page, which in Flipbook is outside the design; an ancestor with overflow or a transform can clip it', blocks: false } });

function portalMembers(f) {
  const spaces = new Set(f.imports.filter((i) => RADIX.test(i.source)).flatMap((i) => i.specs.filter((s) => !s.isType).map((s) => s.local)));
  const out = [];
  if (spaces.size) walk(f.program, (n) => {
    const member = n.type === 'JSXMemberExpression' || (n.type === 'MemberExpression' && !n.computed);
    if (member && spaces.has(n.object.name) && n.property.name === 'Portal') out.push({ start: n.start, end: n.end });
  });
  return out;
}

function packageShim(source, imported, local, need) {
  if (RADIX.test(source) && /Portal$/.test(imported)) return PORTAL_SHIM(local);
  const base = source.replace(/\/.*$/, '');
  if ((source === 'clsx' || source === 'clsx/lite' || source === 'classnames' || source === 'classnames/bind' || source === 'classnames/dedupe') && (imported === 'default' || imported === 'clsx')) return { value: true, code: SHIM_CLSX(local) };
  if ((source === 'clsx' || source === 'class-variance-authority') && (imported === 'ClassValue' || imported === 'ClassDictionary' || imported === 'ClassArray')) return { code: `type ${local} = any;` };
  if (source === 'tailwind-merge' && (imported === 'twMerge' || imported === 'twJoin')) return { value: true, code: `const ${local} = (...args: any[]): string => ${need('clsx')}(...args);` };
  if (source === 'tailwind-merge' && imported === 'extendTailwindMerge') return { value: true, code: `const ${local} = (..._config: any[]) => (...args: any[]): string => ${need('clsx')}(...args);` };
  if (source === 'tailwind-merge' && imported === 'ClassNameValue') return { code: `type ${local} = any;` };
  if (base === 'class-variance-authority' && imported === 'cva') return { value: true, code: SHIM_CVA(local, need('clsx')) };
  if (base === 'class-variance-authority' && (imported === 'cx')) return { value: true, code: `const ${local} = (...args: any[]): string => ${need('clsx')}(...args);` };
  if (source === 'react-dom' && imported === 'createPortal') return { value: true, code: `const ${local} = (node: any, _target?: any, _key?: any) => node;`, flag: { rule: 'portal-inline', text: `${local}() from react-dom now renders in place instead of into another element; a fixed overlay still covers the page, but an ancestor with overflow or a transform can clip it`, blocks: false } };
  if (source === 'react-dom' && imported === 'flushSync') return { value: true, code: `const ${local} = <T,>(fn: () => T): T => fn();` };
  return null;
}

const baseOf = (file) => file.replace(/\.(tsx?|jsx?)$/, '').replace(/\/index$/, '');

function importEdit(text, imp, keep) {
  const st = imp.stmt;
  const kept = st.specifiers.filter((x, i) => keep(imp.specs[i]));
  if (!kept.length) return { ...lineSpan(text, st.start, st.end), text: '' };
  const def = kept.find((x) => x.type === 'ImportDefaultSpecifier');
  const ns = kept.find((x) => x.type === 'ImportNamespaceSpecifier');
  const named = kept.filter((x) => x.type === 'ImportSpecifier').map((x) => text.slice(x.start, x.end));
  const head = [def && def.local.name, ns && text.slice(ns.start, ns.end), named.length ? `{ ${named.join(', ')} }` : null].filter(Boolean);
  return { start: st.start, end: st.end, text: `import ${imp.typeOnly ? 'type ' : ''}${head.join(', ')} from ${text.slice(st.source.start, st.source.end)};` };
}

function refCounts(program, sites) {
  const counts = new Map();
  const tops = [];
  for (const st of program.body) {
    if (st.type === 'ImportDeclaration') continue;
    const decl = st.type === 'ExportNamedDeclaration' || st.type === 'ExportDefaultDeclaration' ? st.declaration : st;
    for (const n of declNames(decl)) tops.push({ name: n, st });
  }
  for (const s of sites) {
    const owner = tops.find((t) => t.name === s.name && s.start >= t.st.start && s.end <= t.st.end);
    if (owner) continue;
    counts.set(s.name, (counts.get(s.name) || 0) + 1);
  }
  return counts;
}

function pruneOrphans(file, text, before, mainLocal) {
  let out = text;
  for (let round = 0; round < 8; round++) {
    const { program, errors } = parse(file, out);
    if (!program || errors.length) return out;
    const sites = identifierSites(program);
    const now = refCounts(program, sites);
    const gone = (n) => n !== mainLocal && (before.get(n) || 0) > 0 && !now.get(n);
    const edits = [];
    for (const st of program.body) {
      if (st.type === 'ImportDeclaration') {
        const specs = st.specifiers.map((x) => ({ local: x.local.name }));
        if (specs.some((s) => gone(s.local))) edits.push(importEdit(out, { stmt: st, specs, typeOnly: st.importKind === 'type' }, (s) => !gone(s.local)));
        continue;
      }
      if (st.type === 'ExportNamedDeclaration' || st.type === 'ExportDefaultDeclaration') continue;
      const names = declNames(st);
      if (names.length && names.every(gone)) edits.push({ ...lineSpan(out, st.start, st.end), text: '', whole: true });
    }
    if (!edits.length) return out;
    out = applyEdits(out, edits);
  }
  return out;
}

const RUNTIME_PACKAGE = /^react-dom(?:\/|$)/;
const cuttable = (d) => !d.isType && d.names.length && !d.defaultDecl && !d.anonDefault && !d.exportList && !d.defaultRef;
const TYPE_KEYS = new Set(['typeAnnotation', 'typeArguments', 'typeParameters', 'returnType', 'superTypeArguments', 'superTypeParameters', 'implements']);
const PORTAL_MEMBERS = new Set(['createPortal', 'flushSync']);

function runtimeReason(imp, s) {
  if (s.isType || imp.typeOnly) return null;
  if (/^[^?]+\?/.test(imp.source) && !ALLOWED.test(imp.source)) return `"${imp.source}"`;
  if (RUNTIME_PACKAGE.test(imp.source) && !packageShim(imp.source, s.imported, s.local, () => 'x')) return `${s.imported === 'default' || s.imported === '*' ? 'the default export' : s.imported} from ${imp.source}`;
  return null;
}

function typeRanges(program) {
  const out = [];
  walk(program, (n, parent, key) => {
    if (TYPE_KEYS.has(key) || n.type === 'TSTypeAliasDeclaration' || n.type === 'TSInterfaceDeclaration' || n.type === 'TSDeclareFunction') {
      out.push([n.start, n.end]);
      return false;
    }
  });
  return out;
}

function splitDeclarators(f) {
  const edits = [];
  for (const d of f.decls) {
    const v = d.decl;
    if (!cuttable(d) || v?.type !== 'VariableDeclaration' || v.declarations.length < 2) continue;
    const lead = d.exported ? 'export ' : '';
    edits.push({ start: d.stmt.start, end: d.stmt.end, text: v.declarations.map((x) => `${lead}${v.kind} ${f.text.slice(x.start, x.end)};`).join('\n') });
  }
  if (!edits.length) return f;
  const again = readFile({ path: f.path, text: applyEdits(f.text, edits) }, f.isMain, true);
  return again.error ? f : again;
}

function standIn(d) {
  const lead = d.exported ? 'export ' : '';
  const v = d.decl;
  const fn = v.type === 'FunctionDeclaration' || v.type === 'ClassDeclaration' || (v.type === 'VariableDeclaration' && v.declarations.length === 1 && d.names.length === 1 && /^(?:ArrowFunctionExpression|FunctionExpression)$/.test(bareNode(v.declarations[0].init)?.type || ''));
  if (fn) return d.names.map((n) => `${lead}const ${n}: any = function (..._args: any[]) { return ${/^use[A-Z0-9]/.test(n) ? '{}' : 'null'}; };`).join('\n');
  return d.names.map((n) => `${lead}${v.kind === 'const' ? 'const' : v.kind || 'let'} ${n}: any = null;`).join('\n');
}

function cutAppRuntime(original, mainIndex) {
  const main = original[mainIndex];
  if (!main || main.error) return null;
  const infos = original.map((f) => (f.error || f === main ? f : splitDeclarators(f)));
  const ok = infos.filter((f) => !f.error);
  const pathSet = new Set(ok.map((f) => f.path));
  const byPath = new Map(ok.map((f) => [f.path, f]));
  const targetOf = (f, imp) => byPath.get(resolveRelative(f.path, imp.source, pathSet) || resolveAlias(imp.source, pathSet));
  const declFor = (f, name, seen = new Set()) => {
    const key = `${f.path}|${name}`;
    if (seen.has(key)) return [];
    seen.add(key);
    const own = f.decls.filter((d) => d.names.includes(name));
    if (own.length) return own.map((d) => ({ f, d }));
    for (const imp of f.imports) for (const s of imp.specs) {
      if (s.local !== name) continue;
      const target = targetOf(f, imp);
      if (s.imported === '*') return target ? target.decls.filter((d) => d.names.length).map((d) => ({ f: target, d })) : [];
      const local = target && (target.exportsMap.get(s.imported) || (target.decls.some((d) => d.names.includes(s.imported)) ? s.imported : null));
      if (local) return declFor(target, local, seen);
      if (s.imported === 'default' || RUNTIME_PACKAGE.test(imp.source) || ALLOWED.test(imp.source)) return [];
      for (const g of ok) if (g !== f && g.exportsMap.has(s.imported)) return declFor(g, g.exportsMap.get(s.imported), seen);
      return [];
    }
    return [];
  };
  const within = (f, st) => f.sites.filter((s) => s.start >= st.start && s.end <= st.end);
  const types = new Map(ok.map((f) => [f, typeRanges(f.program)]));
  const valueSites = (f, st) => within(f, st).filter((s) => !types.get(f).some(([a, b]) => s.start >= a && s.end <= b));
  const reasons = new Map();
  for (const f of ok) {
    if (f === main) continue;
    const members = new Set();
    walk(f.program, (n) => {
      if (/MemberExpression$/.test(n.type) && !n.computed && n.object?.type === 'Identifier' && PORTAL_MEMBERS.has(n.property?.name)) members.add(n.object.start);
    });
    const all = valueSites(f, f.program);
    const bad = new Map();
    for (const imp of f.imports) for (const s of imp.specs) {
      if (targetOf(f, imp)) continue;
      const why = runtimeReason(imp, s);
      if (!why) continue;
      if (imp.source === 'react-dom' && (s.imported === 'default' || s.imported === '*') && all.filter((x) => x.name === s.local).every((x) => members.has(x.start))) continue;
      bad.set(s.local, why);
    }
    const loads = [];
    walk(f.program, (n) => {
      if (n.type === 'ImportExpression' && !(n.source?.type === 'Literal' && (ALLOWED.test(String(n.source.value)) || installedExternal(String(n.source.value))))) loads.push(n);
    });
    for (const d of f.decls) {
      if (!cuttable(d)) continue;
      const why = new Set();
      for (const s of valueSites(f, d.stmt)) if (bad.has(s.name)) why.add(bad.get(s.name));
      if (loads.some((n) => n.start >= d.stmt.start && n.end <= d.stmt.end)) why.add('import()');
      if (why.size) reasons.set(d, why);
    }
  }
  if (!reasons.size) return null;
  for (let changed = true; changed; ) {
    changed = false;
    for (const f of ok) {
      if (f === main) continue;
      for (const d of f.decls) {
        if (!cuttable(d)) continue;
        for (const s of valueSites(f, d.stmt)) for (const t of declFor(f, s.name)) {
          if (t.d === d || t.f === main || !reasons.has(t.d)) continue;
          const mine = reasons.get(d) || new Set();
          const size = mine.size;
          for (const r of reasons.get(t.d)) mine.add(r);
          if (!reasons.has(d) || mine.size !== size) {
            reasons.set(d, mine);
            changed = true;
          }
        }
      }
    }
  }
  const loose = (f, d) => f !== main && !d.names.length && !d.exportList && !d.defaultRef && !d.anonDefault;
  const reach = (cut) => {
    const seen = new Set(main.decls);
    const stack = [];
    const visit = (f, st) => {
      for (const s of within(f, st)) for (const t of declFor(f, s.name)) {
        if (seen.has(t.d)) continue;
        seen.add(t.d);
        if (!cut || !reasons.has(t.d)) stack.push(t);
      }
    };
    for (const st of main.program.body) if (st.type !== 'ImportDeclaration') visit(main, st);
    for (let more = true; more; ) {
      while (stack.length) {
        const { f, d } = stack.pop();
        visit(f, d.stmt);
      }
      more = false;
      for (const f of ok) for (const d of f.decls) {
        if (seen.has(d) || !loose(f, d) || !within(f, d.stmt).some((s) => declFor(f, s.name).some((t) => seen.has(t.d)))) continue;
        seen.add(d);
        visit(f, d.stmt);
        more = true;
      }
    }
    return seen;
  };
  const before = reach(false);
  const after = reach(true);
  const stand = new Set([...after].filter((d) => reasons.has(d) && before.has(d) && !main.decls.includes(d)));
  const gone = new Set([...before].filter((d) => !after.has(d) && !main.decls.includes(d)));
  for (let more = true; more; ) {
    more = false;
    for (const f of ok) for (const d of f.decls) {
      if (gone.has(d) || stand.has(d)) continue;
      for (const s of within(f, d.stmt)) for (const t of declFor(f, s.name)) if (gone.delete(t.d)) more = true;
    }
  }
  const cut = [];
  const next = infos.slice();
  for (const [i, f] of infos.entries()) {
    if (f.error || f === main) continue;
    const edits = [];
    const stood = new Set(f.decls.filter((d) => stand.has(d)).flatMap((d) => d.names));
    for (const d of f.decls) {
      if (stand.has(d)) {
        edits.push({ start: d.stmt.start, end: d.stmt.end, text: standIn(d) });
        for (const n of d.names) cut.push({ name: n, path: f.path, why: [...reasons.get(d)] });
      } else if (gone.has(d) || (d.decl?.type === 'TSDeclareFunction' && d.names.some((n) => stood.has(n)))) edits.push({ ...lineSpan(f.text, d.stmt.start, d.stmt.end), text: '' });
    }
    if (!edits.length) continue;
    const file = f.path.replace(/\.m?ts$/, '.tsx');
    const text = pruneOrphans(file, applyEdits(f.text, edits), refCounts(f.program, f.sites), null).replace(/\n{3,}/g, '\n\n');
    const again = readFile({ path: f.path, text }, f.isMain, true);
    if (again.error) return null;
    next[i] = again;
  }
  if (!cut.length) return null;
  return { infos: next, cut };
}

export function transplant(input, { name, kind = 'component', component = null, flipbookNames = {}, partsOf = {}, usages = [], link = false } = {}) {
  const flags = [];
  const flag = (rule, text, blocks) => {
    if (!flags.some((f) => f.rule === rule && f.text === text)) flags.push({ rule, text, blocks });
  };
  const codeFiles = input.files.filter((f) => f.role !== 'style');
  const mainIndex = Math.max(0, codeFiles.findIndex((f) => f.role === 'component'));
  const infos = codeFiles.map((f, i) => readFile(f, i === mainIndex));
  const runtime = cutAppRuntime(infos, mainIndex);
  if (runtime) {
    infos.splice(0, infos.length, ...runtime.infos);
    const byFile = new Map();
    for (const c of runtime.cut) {
      if (!byFile.has(c.path)) byFile.set(c.path, { names: [], why: new Set() });
      byFile.get(c.path).names.push(c.name);
      for (const w of c.why) byFile.get(c.path).why.add(w);
    }
    for (const [file, { names, why }] of byFile) {
      const many = names.length > 1;
      const shown = names.length > 3 ? `${names.slice(0, 3).join(', ')} and ${names.length - 3} more` : listNames(names);
      flag('app-runtime', `${shown} from ${file} ${many ? 'need' : 'needs'} what only the app has (${listNames([...why])}). A stand-in that does nothing takes ${many ? 'their' : 'its'} place (null; {} for a use... hook) and code only ${many ? 'they' : 'it'} used is left out. Draw what ${many ? 'they' : 'it'} gave without ${many ? 'them' : 'it'}, on a "Changed:" line in notes`, true);
    }
  }
  const broken = infos.filter((f) => f.error);
  const mainInfo = infos[mainIndex];
  if (!mainInfo || mainInfo.error) {
    flag('source-unreadable', `${mainInfo?.path || 'The component file'} could not be read: ${mainInfo?.error || 'missing'}`, true);
    return finish({ input, name, kind, component, usages, tsx: codeFiles[mainIndex]?.text || '', flags });
  }
  const files = infos.filter((f) => !f.error);
  for (const b of broken) flag('helper-unreadable', `${b.path} could not be read (${b.error}), so what the component uses from it is missing`, true);
  const paths = new Map(files.map((f) => [f.path, f]));
  const pathSet = new Set(paths.keys());
  const usesList = usedComponents(input, component, flipbookNames, partsOf);
  const unresolved = new Map();
  const missing = (source, what) => {
    if (!unresolved.has(source)) unresolved.set(source, new Set());
    unresolved.get(source).add(what);
  };
  const allNames = new Set();
  for (const f of files) for (const s of f.sites) allNames.add(s.name);
  for (const f of files) for (const imp of f.imports) for (const s of imp.specs) allNames.add(s.local);
  const fresh = (base) => {
    let n = 2;
    while (allNames.has(`${base}${n}`)) n++;
    const out = `${base}${n}`;
    allNames.add(out);
    return out;
  };

  const exportName = (component?.id || input.id || '').split('#')[1] || 'default';
  let mainLocal = mainInfo.exportsMap.get(exportName) || (exportName !== 'default' && mainInfo.decls.some((d) => d.names.includes(exportName)) ? exportName : null);
  const anonMain = !mainLocal && exportName === 'default' ? mainInfo.decls.find((d) => d.anonDefault) : null;

  const ownParts = (partsOf[component?.id || input.id] || []).map((p) => ({ ...p, local: mainInfo.exportsMap.get(p.exportName) || p.exportName })).filter((p) => mainInfo.decls.some((d) => d.names.includes(p.local)));
  const partLocals = new Map(ownParts.map((p) => [p.local, p]));
  const partExports = new Map(ownParts.map((p) => [p.exportName, p.flipbook]));

  const findExporter = (imported, except) => {
    for (const f of files) if (f !== except && f.exportsMap.has(imported)) return f;
    for (const f of files) if (f !== except && f.decls.some((d) => d.names.includes(imported))) return f;
    return null;
  };

  const demanded = (f, s) => files.some((g) => g.imports.some((i) => i.specs.some((x) => x.kind === 'internal' && x.file === f && (x.exported === s.local || x.exported === '*') && (x.used || x.demanded))));
  const resolveImport = (f, imp, only = null) => {
      const target = resolveRelative(f.path, imp.source, pathSet) || resolveAlias(imp.source, pathSet);
      imp.target = target ? paths.get(target) : null;
      for (const s of imp.specs) {
        if (only && !only.has(s)) continue;
        s.used = imp.reexport || f.sites.some((x) => x.name === s.local);
        if (/\.(css|scss|sass|less)$/.test(imp.source)) continue;
        let file = imp.target;
        const exported = s.imported;
        if (file && s.imported !== '*' && !file.exportsMap.has(s.imported) && !file.decls.some((d) => d.names.includes(s.imported))) file = null;
        const via = file ? null : packageReexport(imp.target, s.imported);
        if (via) {
          s.kind = 'external';
          s.source = via.source;
          s.imported = via.imported;
          continue;
        }
        if (!file && s.imported !== '*' && s.imported !== 'default' && !ALLOWED.test(imp.source) && !thirdParty(imp.source)) file = findExporter(s.imported, f);
        if (!file && s.imported === 'default' && imp.target) file = imp.target;
        if (file) {
          s.kind = 'internal';
          s.file = file;
          s.exported = exported;
          continue;
        }
        const fromPath = resolveSourcePath(f.path, imp.source);
        const ext = externalFor(imp.source);
        if (ext && (ext === imp.source || ext === 'lucide-react')) {
          s.kind = 'external';
          s.source = ext;
          continue;
        }
        if (RADIX.test(imp.source) && /Portal$/.test(s.imported) && !s.isType) {
          s.kind = 'shim';
          s.shim = PORTAL_SHIM(s.local);
          continue;
        }
        const hit = s.imported !== '*' ? matchImport(usesList, f.path, imp.source, s.imported) : null;
        if (hit && !s.isType) {
          s.kind = 'external';
          s.source = `@ds/${hit.from}/${hit.from}`;
          s.imported = hit.flipbook;
          continue;
        }
        if (installedExternal(imp.source)) {
          s.kind = 'external';
          s.source = imp.source;
          continue;
        }
        if (s.isType) {
          const owner = fromPath ? usesList.find((u) => u.base === fromPath) : null;
          if (owner && s.imported !== '*' && s.imported !== 'default') {
            s.kind = 'external';
            s.source = `@ds/${owner.from}/${owner.from}`;
            continue;
          }
          s.kind = 'shim';
          s.generic = f.typeArgs.get(s.local) || 0;
          continue;
        }
        const shim = packageShim(imp.source, s.imported, s.local, () => null);
        if (shim) {
          s.kind = 'shim';
          s.shim = shim;
          continue;
        }
        if (!s.used) {
          s.kind = 'drop';
          continue;
        }
        s.kind = 'unresolved';
        missing(imp.source, s.imported === 'default' ? 'its default export' : s.imported === '*' ? 'everything' : s.imported);
      }
  };
  for (const f of files) for (const imp of f.imports) if (!imp.reexport) resolveImport(f, imp);
  const reexports = files.flatMap((f) => f.imports.filter((imp) => imp.reexport).flatMap((imp) => imp.specs.map((s) => ({ f, imp, s }))));
  for (let left = reexports; left.length;) {
    const ready = left.filter(({ f, s }) => demanded(f, s));
    if (!ready.length) break;
    for (const { f, imp, s } of ready) {
      s.demanded = true;
      resolveImport(f, imp, new Set([s]));
    }
    left = left.filter((x) => !ready.includes(x));
  }
  for (const { s } of reexports) s.kind ||= 'drop';

  const claims = new Map();
  const renames = new Map(files.map((f) => [f, new Map()]));
  for (const f of files) {
    const own = new Set([...f.decls.flatMap((d) => d.names), ...f.imports.flatMap((i) => i.specs.map((x) => x.local))]);
    for (const site of f.sites) if (!own.has(site.name) && (/^[A-Z]/.test(site.name) || site.name in globalThis) && !claims.has(site.name)) claims.set(site.name, { file: null, identity: `global:${site.name}` });
  }
  for (const u of usesList) if (u.exportName !== 'default') claims.delete(u.exportName);
  if (mainLocal) claims.delete(mainLocal);
  claims.delete(name);
  const dropStmts = new Map(files.map((f) => [f, new Set()]));
  const claim = (f, nameKey, identity) => {
    const have = claims.get(nameKey);
    if (!have) {
      claims.set(nameKey, { file: f, identity });
      return nameKey;
    }
    if (have.identity === identity) return null;
    const to = fresh(nameKey);
    renames.get(f).set(nameKey, to);
    return to;
  };
  if (mainLocal) {
    allNames.add(name);
    if (mainLocal !== name) renames.get(mainInfo).set(mainLocal, name);
    claims.set(name, { file: mainInfo, identity: `main:${name}` });
  } else if (anonMain) claims.set(name, { file: mainInfo, identity: `main:${name}` });
  for (const p of ownParts) {
    allNames.add(p.flipbook);
    if (p.flipbook !== p.local) renames.get(mainInfo).set(p.local, p.flipbook);
    claims.set(p.flipbook, { file: mainInfo, identity: `part:${p.flipbook}` });
  }
  claims.set('Props', { file: mainInfo, identity: 'main:Props' });
  const order = [mainInfo, ...files.filter((f) => f !== mainInfo)];
  for (const f of order) {
    for (const d of f.decls) {
      for (const n of d.names) {
        if (f === mainInfo && (n === mainLocal || partLocals.has(n))) continue;
        if (f === mainInfo && n === 'Props') continue;
        const identity = norm(d.text || '') + '@' + n;
        const r = claim(f, n, identity);
        if (r === null && claims.get(n).file !== f) d.dupes = (d.dupes || 0) + 1;
      }
      if (d.names.length && d.dupes === d.names.length) dropStmts.get(f).add(d.stmt);
    }
    for (const imp of f.imports) for (const s of imp.specs) {
      if (s.kind === 'external') {
        const r = claim(f, s.local, `ext:${s.source}#${s.imported}`);
        if (r) s.local2 = r;
      } else if (s.kind === 'shim') {
        const identity = s.shim ? `shim:${imp.source}#${s.imported}` : `anytype:${imp.source}#${s.imported}`;
        claim(f, s.local, identity);
      } else if (s.kind === 'unresolved') claim(f, s.local, `raw:${rawModule(f.path, imp.source)}#${s.imported}`);
    }
  }
  const finalName = (f, local) => renames.get(f).get(local) || local;
  const bindingOf = (file, exported, seen = new Set()) => {
    if (seen.has(file)) return null;
    seen.add(file);
    const local = file.exportsMap.get(exported) || (file.decls.some((d) => d.names.includes(exported)) ? exported : null);
    if (local) {
      if (file.decls.some((d) => d.names.includes(local))) return finalName(file, local);
      for (const imp of file.imports) for (const s of imp.specs) if (s.local === local) {
        if (s.kind === 'internal') return bindingOf(s.file, s.exported, seen);
        return s.local2 || finalName(file, local);
      }
      return finalName(file, local);
    }
    if (exported === 'default' && file.defaultName) return file.defaultName;
    return null;
  };
  for (const f of files) {
    const anon = f.decls.find((d) => d.anonDefault);
    if (anon && f !== mainInfo) {
      f.defaultName = fresh(path.posix.basename(f.path).replace(/\.\w+$/, '').replace(/[^A-Za-z0-9_$]/g, '') + 'Default');
      f.exportsMap.set('default', f.defaultName);
    }
  }
  const namespaces = [];
  for (const f of files) {
    for (const imp of f.imports) for (const s of imp.specs) {
      if (s.kind !== 'internal') continue;
      if (s.exported === '*') {
        const members = [...s.file.exportsMap.keys()].filter((k) => k !== 'default' && !s.file.decls.find((d) => d.names.includes(s.file.exportsMap.get(k)))?.isType);
        const objName = finalName(f, s.local);
        namespaces.push(`const ${objName} = { ${members.map((m) => {
          const b = bindingOf(s.file, m);
          return b === m ? m : `${m}: ${b}`;
        }).join(', ')} };`);
        continue;
      }
      const b = bindingOf(s.file, s.exported);
      if (!b) {
        if (s.used) missing(imp.source, s.exported);
        continue;
      }
      if (b !== s.local) renames.get(f).set(s.local, b);
    }
    for (const imp of f.imports) for (const s of imp.specs) if (s.local2) renames.get(f).set(s.local, s.local2);
  }
  for (const [source, what] of unresolved) {
    const list = [...what];
    const shown = list.length > 4 ? `${list.slice(0, 4).join(', ')} and ${list.length - 4} more` : list.join(', ');
    const outside = !source.startsWith('.') && !source.startsWith('@/') && !source.startsWith('~/');
    const appOnly = outside && APP_ONLY_PACKAGE.test(source);
    const why = appOnly ? 'is part of the running app (its framework, router, data, sign-in or translations), which a design does not have' : outside ? 'is a package that is not installed in the workspace' : 'was not in the source Flipbook prepared';
    const fix = appOnly ? ': draw what it gives without it' : outside ? ': add it to the workspace\'s package.json, run npm install in the workspace folder, and import again' : '';
    flag('unresolved-import', `${shown} from "${source}" ${why}, and Flipbook has no stand-in for it${fix}`, true);
  }

  const externals = new Map();
  const addExternal = (source, imported, local, isType) => {
    if (!externals.has(source)) externals.set(source, new Map());
    const m = externals.get(source);
    const key = `${imported}|${local}`;
    const had = m.get(key);
    m.set(key, { imported, local, isType: had ? had.isType && isType : isType });
  };
  const shims = [];
  const shimSeen = new Set();
  const rawModules = new Map();
  let needClsx = null;
  for (const f of files) for (const imp of f.imports) for (const s of imp.specs) {
    if (!needClsx && s.kind === 'shim' && s.shim?.code?.startsWith('function ') && /^(clsx|classnames)/.test(imp.source)) needClsx = finalName(f, s.local);
  }
  const need = () => {
    if (!needClsx) {
      needClsx = fresh('joinClasses');
      shims.unshift(SHIM_CLSX(needClsx));
    }
    return needClsx;
  };
  const portals = files.map((f) => [f, portalMembers(f)]).filter(([, at]) => at.length);
  if (portals.length) {
    const local = allNames.has('InPlace') ? fresh('InPlace') : 'InPlace';
    const shim = PORTAL_SHIM(local);
    shims.push(shim.code);
    flag(shim.flag.rule, shim.flag.text, false);
    for (const [f, at] of portals) f.stmtEdits.push(...at.map((x) => ({ ...x, text: local })));
  }
  const packageCss = new Set();
  for (const f of files) {
    for (const imp of f.imports) {
      if (/\.(css|scss|sass|less)$/.test(imp.source)) {
        if (!imp.target && !imp.source.startsWith('.') && installedExternal(imp.source)) packageCss.add(imp.source);
        else if (!imp.target && !imp.source.startsWith('.')) flag('package-css', `"${imp.source}" is a stylesheet from a package; it was left out`, false);
        continue;
      }
      if (!imp.specs.length) {
        if (!imp.target && !ALLOWED.test(imp.source)) flag('side-effect-import', `"${imp.source}" was imported for its side effects and was left out`, false);
        continue;
      }
      const raw = [];
      for (const s of imp.specs) {
        const local = finalName(f, s.local);
        if (s.kind === 'external') addExternal(s.source, s.imported, local, s.isType);
        else if (s.kind === 'shim') {
          const key = `${local}`;
          if (shimSeen.has(key)) continue;
          shimSeen.add(key);
          if (s.shim) {
            const shim = packageShim(imp.source, s.imported, local, need);
            shims.push(shim.code);
            if (shim.flag) flag(shim.flag.rule, shim.flag.text, shim.flag.blocks);
          } else shims.push(anyType(local, s.generic));
        } else if (s.kind === 'unresolved') raw.push(s);
      }
      if (raw.length) {
        const key = rawModule(f.path, imp.source);
        if (!rawModules.has(key)) rawModules.set(key, { source: imp.source, defaults: new Set(), spaces: new Set(), named: new Set() });
        const mod = rawModules.get(key);
        for (const s of raw) {
          const local = finalName(f, s.local);
          if (s.imported === 'default') mod.defaults.add(local);
          else if (s.imported === '*') mod.spaces.add(local);
          else mod.named.add(s.imported === local ? local : `${s.imported} as ${local}`);
        }
      }
    }
    for (const d of f.dynamic) if (!ALLOWED.test(d) && !installedExternal(d)) flag('dynamic-import', `${f.path} loads "${d}" with import(), which a design cannot do`, true);
  }

  for (const { exportName: uName, flipbook, from } of usesList) {
    if (uName === 'default') continue;
    const declared = files.some((f) => f.decls.some((d) => d.names.some((n) => finalName(f, n) === uName)));
    const imported = [...externals.values()].some((m) => [...m.values()].some((x) => x.local === uName));
    const referenced = files.some((f) => !f.imports.some((i) => i.reexport && i.specs.some((s) => s.local === uName)) && f.sites.some((s) => s.name === uName && !renames.get(f).has(uName)));
    if (!declared && !imported && referenced) addExternal(`@ds/${from}/${from}`, flipbook, uName, false);
  }

  const visited = new Set();
  const ordered = [];
  const visit = (f) => {
    if (visited.has(f)) return;
    visited.add(f);
    for (const imp of f.imports) for (const s of imp.specs) if (s.kind === 'internal' && s.file) visit(s.file);
    for (const imp of f.imports) if (imp.target && !imp.specs.length) visit(imp.target);
    ordered.push(f);
  };
  for (const f of files) if (f !== mainInfo) visit(f);
  const helpersOrdered = ordered.filter((f) => f !== mainInfo);

  let propsDecl = null;
  for (const d of mainInfo.decls) if (d.names.includes('Props') && d.isType) propsDecl = d;
  if (!propsDecl) {
    const internalProps = mainInfo.imports.flatMap((i) => i.specs).find((s) => s.local === 'Props' && s.kind === 'internal');
    if (internalProps) propsDecl = { aliasTo: finalName(mainInfo, 'Props') };
  }

  const bodies = [];
  for (const f of [...helpersOrdered, mainInfo]) {
    const edits = [...f.stmtEdits];
    for (const imp of f.imports) edits.push({ ...lineSpan(f.text, imp.stmt.start, imp.stmt.end), remove: true, text: '' });
    for (const st of dropStmts.get(f)) edits.push({ ...lineSpan(f.text, st.start, st.end), remove: true, text: '' });
    const isMain = f === mainInfo;
    for (const d of f.decls) {
      if (dropStmts.get(f).has(d.stmt)) continue;
      const st = d.stmt;
      if (d.exportList) {
        if (isMain) {
          const keep = st.specifiers.filter((s) => (s.exported.name ?? s.exported.value) !== exportName && (s.exported.name ?? s.exported.value) !== 'default' && f.decls.some((x) => x.names.includes(s.local.name ?? s.local.value)));
          const local = (s) => finalName(f, s.local.name ?? s.local.value);
          const isMainSpec = st.specifiers.some((s) => (s.exported.name ?? s.exported.value) === exportName);
          if (isMainSpec || keep.length !== st.specifiers.length || keep.some((s) => partExports.has(s.exported.name ?? s.exported.value))) {
            const kept = keep.map((s) => {
              const l = local(s);
              const was = s.exported.name ?? s.exported.value;
              const e = partExports.get(was) ?? was;
              return l === e ? l : `${l} as ${e}`;
            });
            edits.push({ ...lineSpan(f.text, st.start, st.end), remove: true, text: kept.length ? `export { ${kept.join(', ')} };\n` : '' });
            if (isMainSpec && mainLocal) {
              const target = f.decls.find((x) => x.names.includes(mainLocal) && !x.exported && !x.exportList);
              if (target) edits.push({ start: target.stmt.start, end: target.stmt.start, text: 'export ' });
            }
          }
        } else edits.push({ ...lineSpan(f.text, st.start, st.end), remove: true, text: '' });
        continue;
      }
      if (d.defaultRef) {
        edits.push({ ...lineSpan(f.text, st.start, st.end), remove: true, text: '' });
        if (isMain && exportName === 'default' && mainLocal) {
          const target = f.decls.find((x) => x.names.includes(mainLocal) && !x.defaultRef);
          if (target && !target.exported) edits.push({ start: target.stmt.start, end: target.stmt.start, text: 'export ' });
        } else if (isMain && partExports.has('default')) {
          const target = f.decls.find((x) => x.names.includes(f.exportsMap.get('default')) && !x.defaultRef);
          if (target && !target.exported) edits.push({ start: target.stmt.start, end: target.stmt.start, text: 'export ' });
        }
        continue;
      }
      if (d.defaultDecl) {
        const keepExport = isMain && (exportName === 'default' || partExports.has('default'));
        edits.push({ start: st.start, end: d.decl.start, text: keepExport || (d.isType && !isMain) ? 'export ' : '' });
        continue;
      }
      if (d.anonDefault) {
        const decl = d.decl;
        const asName = isMain && exportName === 'default' ? name : f.defaultName;
        if (!asName) {
          edits.push({ ...lineSpan(f.text, st.start, st.end), remove: true, text: '' });
          continue;
        }
        const lead = isMain && exportName === 'default' ? 'export ' : '';
        if (decl.type === 'FunctionDeclaration' || decl.type === 'ClassDeclaration') {
          const head = /^(async\s+)?(function\s*\*?|class)\s*/.exec(f.text.slice(decl.start));
          edits.push({ start: st.start, end: decl.start, text: lead });
          edits.push({ start: decl.start + head[0].length, end: decl.start + head[0].length, text: `${asName} ` });
        } else {
          edits.push({ start: st.start, end: decl.start, text: `${lead}const ${asName} = ` });
          if (f.text[st.end - 1] !== ';') edits.push({ start: st.end, end: st.end, text: ';' });
        }
        continue;
      }
      if (d.exported && !isMain && !d.isType) edits.push({ start: st.start, end: d.decl.start, text: '' });
    }
    if (isMain && mainLocal && !mainInfo.exportsMap.has(mainLocal) && exportName !== 'default') {
      const target = f.decls.find((x) => x.names.includes(mainLocal) && !x.exported && !x.exportList);
      if (target && !f.decls.some((x) => x.exportList && x.stmt.specifiers.some((s) => (s.exported.name ?? s.exported.value) === exportName))) edits.push({ start: target.stmt.start, end: target.stmt.start, text: 'export ' });
    }
    if (isMain) {
      if (propsDecl?.stmt && !propsDecl.exported) edits.push({ start: propsDecl.stmt.start, end: propsDecl.stmt.start, text: 'export ' });
      if (!propsDecl) {
        const p = propsFor(f, mainLocal, anonMain, name);
        if (p.replace) edits.push(p.replace);
        const typeText = p.span ? applyEdits(f.text.slice(p.span.start, p.span.end), renameEdits(f.sites.filter((x) => x.start >= p.span.start && x.end <= p.span.end).map((x) => ({ ...x, start: x.start - p.span.start, end: x.end - p.span.start })), renames.get(f))) : p.text;
        const line = `export type Props = ${typeText};`;
        if (p.stmt) edits.push({ start: p.stmt.start, end: p.stmt.start, text: `${line}\n\n` });
        else f.propsLine = line;
        if (p.needsComponentProps) addExternal('react', 'ComponentProps', 'ComponentProps', true);
      } else if (propsDecl.aliasTo) f.propsLine = `export type Props = ${propsDecl.aliasTo};`;
    }
    edits.push(...cssModuleEdits(f, flag));
    edits.push(...renameEdits(f.sites, renames.get(f)));
    bodies.push({ file: f, text: applyEdits(f.text, edits).replace(/\n{3,}/g, '\n\n').trim() });
  }

  if (!mainLocal && !anonMain) flag('no-component', `${mainInfo.path} has no export named ${exportName}, so Flipbook could not tell which function is the component`, true);

  const importLines = [];
  for (const [source, m] of externals) {
    const specs = [...m.values()];
    const defaults = specs.filter((s) => s.imported === 'default');
    const nss = specs.filter((s) => s.imported === '*');
    const named = specs.filter((s) => s.imported !== 'default' && s.imported !== '*');
    const allTypes = named.length && named.every((s) => s.isType) && !defaults.length;
    const namedText = named.map((s) => `${s.isType && !allTypes ? 'type ' : ''}${s.imported === s.local ? s.local : `${s.imported} as ${s.local}`}`);
    for (const n of nss) importLines.push(`import * as ${n.local} from '${source}';`);
    const head = defaults[0]?.local;
    for (const d of defaults.slice(1)) importLines.push(`import ${d.local} from '${source}';`);
    if (head && namedText.length) importLines.push(`import ${head}, { ${namedText.join(', ')} } from '${source}';`);
    else if (head) importLines.push(`import ${head} from '${source}';`);
    else if (namedText.length) importLines.push(`import ${allTypes ? 'type ' : ''}{ ${namedText.join(', ')} } from '${source}';`);
  }
  importLines.sort((a, b) => rank(a) - rank(b));
  for (const source of packageCss) importLines.push(`import '${source}';`);

  const mainBody = bodies.find((b) => b.file === mainInfo).text;
  const helperBodies = bodies.filter((b) => b.file !== mainInfo).map((b) => b.text).filter(Boolean);
  const blocks = [
    [...importLines, ...rawImportLines(rawModules)].join('\n'),
    ...shims,
    ...namespaces,
    ...helperBodies,
    mainBody,
    mainInfo.propsLine || '',
  ].filter((s) => s && s.trim());
  const tsx = blocks.join('\n\n') + '\n';
  const originOf = (local) => files.find((f) => f.decls.some((d) => d.names.some((n) => finalName(f, n) === local)))?.path || mainInfo.path;
  for (const c of link ? [] : unprovidedContexts(tsx)) {
    const many = c.hooks.length > 1;
    flag('missing-provider', `${c.name} from ${originOf(c.name)} is read by ${listNames(c.hooks)}, which ${many ? 'throw' : 'throws'} without its provider, and the port has no provider for it, so it throws when it renders. Turn what ${many ? 'those hooks give' : `${c.hooks[0]} gives`} into props or local state, on a "Changed:" line in notes`, true);
  }
  return finish({ input, name, kind, component, usages, tsx, flags, link });
}

const listNames = (list) => (list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}` : list[0]);

const bareNode = (n) => {
  let x = n;
  while (x && /^(?:TSAsExpression|TSSatisfiesExpression|TSNonNullExpression|TSTypeAssertion|ParenthesizedExpression)$/.test(x.type)) x = x.expression;
  return x;
};

const calleeName = (c) => (c?.type === 'Identifier' ? c.name : c?.type === 'MemberExpression' && !c.computed && c.property?.type === 'Identifier' ? c.property.name : null);

function unprovidedContexts(tsx) {
  const { program } = parse('port.tsx', tsx);
  if (!program) return [];
  const contexts = [];
  const fns = new Map();
  for (const st of program.body) {
    const decl = st.type === 'ExportNamedDeclaration' || st.type === 'ExportDefaultDeclaration' ? st.declaration : st;
    if (!decl) continue;
    if (decl.type === 'FunctionDeclaration' && decl.id) fns.set(decl.id.name, decl);
    if (decl.type !== 'VariableDeclaration') continue;
    for (const d of decl.declarations) {
      if (d.id?.type !== 'Identifier') continue;
      const init = bareNode(d.init);
      if (init?.type === 'CallExpression' && calleeName(init.callee) === 'createContext') {
        const value = bareNode(init.arguments[0]);
        if (!value || (value.type === 'Literal' && value.value === null && value.raw === 'null') || (value.type === 'Identifier' && value.name === 'undefined')) contexts.push(d.id.name);
        continue;
      }
      const fn = unwrapFunction(d.init);
      if (fn) fns.set(d.id.name, fn);
    }
  }
  if (!contexts.length) return [];
  const provided = new Set();
  walk(program, (n) => {
    if (n.type === 'JSXOpeningElement' && n.name.type === 'JSXIdentifier') provided.add(n.name.name);
    if (n.type === 'JSXMemberExpression' && n.object.type === 'JSXIdentifier' && n.property.name === 'Provider') provided.add(n.object.name);
    if (n.type === 'MemberExpression' && n.object.type === 'Identifier' && !n.computed && n.property?.name === 'Provider') provided.add(n.object.name);
  });
  const facts = new Map();
  const readOf = (n) => (n?.type === 'CallExpression' && /^(?:useContext|use)$/.test(calleeName(n.callee) || '') && n.arguments[0]?.type === 'Identifier' && contexts.includes(n.arguments[0].name) ? n.arguments[0].name : null);
  const own = (root, fn) => walk(root, (n, parent, key) => (n !== root && /Function/.test(n.type) ? false : fn(n, parent, key)));
  const throwsIn = (node) => {
    let hit = false;
    own(node, (n) => {
      if (n.type === 'ThrowStatement') hit = true;
    });
    return hit;
  };
  for (const [fname, fn] of fns) {
    const f = { reads: new Set(), calls: [], bound: new Map(), guards: new Set(), params: (fn.params || []).map((p) => (p.type === 'AssignmentPattern' ? p.left : p)?.name || null) };
    own(fn.body, (n) => {
      const r = readOf(n);
      if (r) f.reads.add(r);
      if (n.type === 'VariableDeclarator' && n.id?.type === 'Identifier') own(n.init, (m) => {
        const x = readOf(m);
        if (x) f.bound.set(n.id.name, x);
      });
      if (n.type === 'IfStatement' && (throwsIn(n.consequent) || throwsIn(n.alternate))) own(n.test, (m) => {
        if (m.type === 'Identifier') f.guards.add(m.name);
        const x = readOf(m);
        if (x) f.guards.add(`context:${x}`);
      });
      if (n.type === 'CallExpression' && n.callee.type === 'Identifier') {
        const carries = n.arguments.map((a) => {
          const got = new Set();
          own(a, (m) => {
            const x = readOf(m);
            if (x) got.add(x);
            if (m.type === 'Identifier' && f.bound.has(m.name)) got.add(f.bound.get(m.name));
          });
          return got;
        });
        f.calls.push({ callee: n.callee.name, carries });
      }
    });
    facts.set(fname, f);
  }
  const guardsRead = (f, ctx) => f.guards.has(`context:${ctx}`) || [...f.bound].some(([b, x]) => x === ctx && f.guards.has(b));
  const out = [];
  for (const ctx of contexts) {
    if (provided.has(ctx)) continue;
    const direct = [...facts].filter(([, f]) => f.reads.has(ctx)).map(([n]) => n);
    const throws = direct.some((n) => {
      const f = facts.get(n);
      return guardsRead(f, ctx) || f.calls.some((c) => {
        const g = facts.get(c.callee);
        return g && c.carries.some((got, i) => got.has(ctx) && g.params[i] && g.guards.has(g.params[i]));
      });
    });
    if (!throws) continue;
    const readers = new Set(direct);
    for (let grew = true; grew; ) {
      grew = false;
      for (const [n, f] of facts) if (!readers.has(n) && f.calls.some((c) => readers.has(c.callee))) {
        readers.add(n);
        grew = true;
      }
    }
    const hooks = [...readers].filter((n) => /^use[A-Z0-9]/.test(n));
    out.push({ name: ctx, hooks: hooks.length ? hooks : direct });
  }
  return out;
}

function cssModuleEdits(f, flag) {
  const locals = new Set(f.imports.filter((i) => /\.(css|scss|sass|less)$/.test(i.source)).flatMap((i) => i.specs.map((x) => x.local)));
  if (!locals.size) return [];
  const edits = [];
  const handled = new Set();
  walk(f.program, (n, parent, key) => {
    if (n.type !== 'MemberExpression' || n.object?.type !== 'Identifier' || !locals.has(n.object.name)) return;
    const cls = !n.computed && n.property?.type === 'Identifier' ? n.property.name : n.computed && n.property?.type === 'Literal' && typeof n.property.value === 'string' ? n.property.value : null;
    if (cls === null) return;
    handled.add(n.object.start);
    if (key === 'expression' && parent.type === 'JSXExpressionContainer') {
      edits.push({ start: parent.start, end: parent.end, text: JSON.stringify(cls) });
      return false;
    }
    edits.push({ start: n.start, end: n.end, text: JSON.stringify(cls) });
    return false;
  });
  for (const site of f.sites) if (locals.has(site.name) && !handled.has(site.start)) {
    flag('css-module', `${f.path} uses the stylesheet object ${site.name} in a way Flipbook could not turn into class names`, true);
    break;
  }
  return edits;
}

function usedComponents(input, component, flipbookNames, partsOf) {
  const ids = Array.isArray(component?.uses) ? component.uses : [];
  const named = (input.uses || []).filter((u) => u?.name);
  if (ids.length) {
    return ids.flatMap((id, i) => {
      const [file, exportName = 'default'] = String(id).split('#');
      const flipbook = flipbookNames?.[id] || named[i]?.flipbook || named[i]?.name || exportName;
      const base = baseOf(file);
      return [{ id, base, exportName, flipbook, from: flipbook }, ...(partsOf[id] || []).map((p) => ({ id, base, exportName: p.exportName, flipbook: p.flipbook, from: p.from || flipbook }))];
    });
  }
  return named.map((u) => ({ id: null, base: null, exportName: u.name, flipbook: u.flipbook || u.name, from: u.flipbook || u.name }));
}

const rawModule = (from, source) => resolveSourcePath(from, source.replace(/\.(tsx?|jsx?)$/, '')) || source;

function rawImportLines(modules) {
  const lines = [];
  for (const { source, defaults, spaces, named } of modules.values()) {
    const [first, ...moreDefaults] = defaults;
    const [space, ...moreSpaces] = spaces;
    const head = [first, space && !named.size ? `* as ${space}` : null, named.size ? `{ ${[...named].join(', ')} }` : null].filter(Boolean);
    if (head.length) lines.push(`import ${head.join(', ')} from '${source}';`);
    for (const d of moreDefaults) lines.push(`import ${d} from '${source}';`);
    for (const n of named.size && space ? spaces : moreSpaces) lines.push(`import * as ${n} from '${source}';`);
  }
  return lines;
}

function resolveSourcePath(from, spec) {
  if (!spec.startsWith('.')) return null;
  return path.posix.join(path.posix.dirname(from), spec).replace(/\.(tsx?|jsx?)$/, '').replace(/\/index$/, '');
}

function matchUse(list, fromPath, imported) {
  if (fromPath) {
    const exact = list.find((u) => u.base === fromPath && u.exportName === imported);
    if (exact) return exact;
    if (list.some((u) => u.base === fromPath)) return null;
  }
  const byName = list.filter((u) => u.exportName === imported && imported !== 'default');
  return byName.length === 1 ? byName[0] : null;
}

function rank(line) {
  const src = /from '([^']+)'/.exec(line)?.[1] || '';
  if (src === 'react') return 0;
  if (src.startsWith('react')) return 1;
  if (src === 'motion/react') return 2;
  if (src.startsWith('lucide-react')) return 3;
  if (src === '@tokens') return 4;
  return 5;
}

function componentFunction(program, name) {
  for (const st of program.body) {
    const decl = st.type === 'ExportNamedDeclaration' || st.type === 'ExportDefaultDeclaration' ? st.declaration : st;
    if (!decl) continue;
    if ((decl.type === 'FunctionDeclaration' || decl.type === 'ClassDeclaration') && decl.id?.name === name) return { fn: decl, stmt: st };
    if (decl.type === 'VariableDeclaration') for (const d of decl.declarations) if (d.id?.name === name) return { fn: unwrapFunction(d.init), stmt: st, call: d.init };
  }
  return null;
}

function unwrapFunction(node) {
  let n = node;
  for (let i = 0; i < 4 && n; i++) {
    if (n.type === 'ArrowFunctionExpression' || n.type === 'FunctionExpression') return n;
    if (n.type === 'ParenthesizedExpression' || n.type === 'TSAsExpression' || n.type === 'TSSatisfiesExpression') n = n.expression;
    else if (n.type === 'CallExpression') n = n.arguments.find((a) => /Function|Call/.test(a.type)) || null;
    else return null;
  }
  return null;
}

function propsFor(f, mainLocal, anonMain, name) {
  let fn = null;
  let call = null;
  let stmt = anonMain?.stmt || null;
  if (mainLocal) {
    const found = componentFunction(f.program, mainLocal);
    fn = found?.fn;
    call = found?.call;
    stmt = found?.stmt || null;
  } else if (anonMain) {
    const d = anonMain.decl;
    fn = d.type === 'FunctionDeclaration' ? d : unwrapFunction(d);
    if (d.type === 'CallExpression') call = d;
  }
  const fallback = { text: `ComponentProps<typeof ${name}>`, needsComponentProps: true, stmt };
  if (call?.type === 'CallExpression' && /forwardRef$/.test(f.text.slice(call.callee.start, call.callee.end))) {
    const args = call.typeArguments?.params || call.typeParameters?.params;
    if (args?.[1]) return { span: args[1], stmt };
  }
  if (!fn || fn.type === 'ClassDeclaration') return fallback;
  if (fn.typeParameters?.params?.length) return fallback;
  const param = fn.params?.[0];
  const ann = param?.typeAnnotation?.typeAnnotation || (param?.type === 'AssignmentPattern' ? param.left?.typeAnnotation?.typeAnnotation : null);
  if (!ann) return fallback;
  if (ann.type === 'TSTypeReference') return { span: ann, stmt };
  return { span: ann, stmt, replace: { start: ann.start, end: ann.end, text: 'Props' } };
}

function addDataPart(tsx, name) {
  const { program, errors } = parse(`${name}.tsx`, tsx);
  if (!program || errors.length) return tsx;
  const found = componentFunction(program, name);
  const fn = found?.fn;
  if (!fn?.body) return tsx;
  const roots = [];
  const take = (n) => {
    if (!n) return;
    if (n.type === 'ParenthesizedExpression') take(n.expression);
    else if (n.type === 'ConditionalExpression') {
      take(n.consequent);
      take(n.alternate);
    } else if (n.type === 'LogicalExpression') take(n.right);
    else if (n.type === 'JSXElement') roots.push(n);
  };
  if (fn.body.type !== 'BlockStatement') take(fn.body);
  else walk(fn.body, (n) => {
    if (n !== fn.body && /Function/.test(n.type)) return false;
    if (n.type === 'ReturnStatement') take(n.argument);
  });
  const edits = [];
  const part = kebab(name);
  for (const r of roots) {
    const open = r.openingElement;
    if (open.name.type !== 'JSXIdentifier' || !/^[a-z]/.test(open.name.name)) continue;
    if (open.attributes.some((a) => a.type === 'JSXAttribute' && a.name?.name === 'data-part')) continue;
    edits.push({ start: open.name.end, end: open.name.end, text: ` data-part="${part}"` });
  }
  return edits.length ? applyEdits(tsx, edits) : tsx;
}

function finish({ input, name, kind, component, usages, tsx, flags, link }) {
  const out = addDataPart(tsx, name);
  const check = link ? null : parse(`${name}.tsx`, out);
  if (check && (!check.program || check.errors.length)) flags.push({ rule: 'port-unreadable', text: `The port does not parse: ${check.errors[0]?.message || 'unknown error'}`, blocks: true });
  let spec;
  let demo;
  try {
    spec = buildSpec({ name, kind, component, tsx: out, usages });
  } catch (e) {
    spec = { description: '', props: [], examples: [], states: [{ id: 'default', label: 'Default', via: {} }] };
    flags.push({ rule: 'spec-failed', text: `Flipbook could not build spec.json: ${e.message}`, blocks: true });
  }
  const gaps = [];
  try {
    demo = buildDemo({ name, kind, spec, tsx: out, sources: input.files, repo: input.repo, missing: gaps });
  } catch (e) {
    demo = `import { ${name}, type Props } from './${name}';\n\nexport default function Demo(props: Partial<Props>) {\n  return <${name} {...(props as Props)} />;\n}\n`;
    flags.push({ rule: 'demo-failed', text: `Flipbook could not build the demo: ${e.message}`, blocks: true });
    gaps.length = 0;
  }
  if (gaps.length) {
    const shown = gaps.slice(0, 4).map((g) => `${g.name} (${g.type.length > 40 ? `${g.type.slice(0, 37)}...` : g.type})`);
    const list = gaps.length > 4 ? `${shown.join(', ')} and ${gaps.length - 4} more` : shown.length < 2 ? shown.join('') : `${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]}`;
    flags.push({ rule: 'demo-incomplete', text: `The demo has no value for the required ${gaps.length === 1 ? 'prop' : 'props'} ${list}. Write ${name}.demo.tsx with real example values, so the component renders as it does in the app.`, blocks: true });
  }
  if (component?.propsUnread) flags.push({ rule: 'demo-incomplete', text: `${name} takes props, but Flipbook could not read which from its source, so spec.json lists none and the demo passes none. Read its props type, list the props in spec.json, and write ${name}.demo.tsx with real example values for the ones it needs, so the component renders as it does in the app.`, blocks: true });
  const ended = (text) => (text.endsWith('\n') ? text : `${text}\n`);
  return { files: { [`${name}.tsx`]: ended(out), [`${name}.demo.tsx`]: ended(demo) }, spec, flags };
}
