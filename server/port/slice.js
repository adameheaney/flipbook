import { parseSync } from 'oxc-parser';

const CLASS_HELPERS = /^(?:cx|clsx|cn|classNames|classnames|cva|tv|twMerge|twJoin)$/;

function bindingNames(p, out) {
  if (!p) return out;
  switch (p.type) {
    case 'Identifier':
      out.push(p.name);
      break;
    case 'ObjectPattern':
      for (const q of p.properties) bindingNames(q.type === 'RestElement' ? q.argument : q.value, out);
      break;
    case 'ArrayPattern':
      for (const q of p.elements) bindingNames(q, out);
      break;
    case 'AssignmentPattern':
      bindingNames(p.left, out);
      break;
    case 'RestElement':
      bindingNames(p.argument, out);
      break;
    default:
  }
  return out;
}

const CLASS_WORD = /^-?[A-Za-z_][\w-]*$/;
const CLASS_PREFIX = /^[A-Za-z_][\w-]*[A-Za-z0-9][-_]+$/;

function addStrings(text, open, acc) {
  const pieces = String(text).split(/\s+/);
  pieces.forEach((w, i) => {
    if (open && i === pieces.length - 1 && CLASS_PREFIX.test(w)) acc.prefixes.add(w);
    else if (CLASS_WORD.test(w)) acc.classes.add(w);
  });
}

function collectRefs(node, acc) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const c of node) collectRefs(c, acc);
    return;
  }
  switch (node.type) {
    case 'Identifier':
      acc.refs.add(node.name);
      collectRefs(node.typeAnnotation, acc);
      return;
    case 'Literal':
      if (typeof node.value === 'string') addStrings(node.value, CLASS_PREFIX.test(node.value), acc);
      return;
    case 'TemplateLiteral':
      node.quasis.forEach((q, i) => addStrings(q.value?.cooked ?? q.value?.raw ?? '', i < node.expressions.length, acc));
      collectRefs(node.expressions, acc);
      return;
    case 'JSXIdentifier':
      if (/^[A-Z_$]/.test(node.name)) acc.refs.add(node.name);
      return;
    case 'JSXMemberExpression': {
      let o = node.object;
      while (o?.type === 'JSXMemberExpression') o = o.object;
      if (o?.type === 'JSXIdentifier') acc.refs.add(o.name);
      return;
    }
    case 'JSXAttribute':
      collectRefs(node.value, acc);
      return;
    case 'MemberExpression':
      collectRefs(node.object, acc);
      if (node.computed) collectRefs(node.property, acc);
      return;
    case 'Property':
    case 'PropertyDefinition':
    case 'MethodDefinition':
    case 'TSPropertySignature':
    case 'TSMethodSignature':
      if (node.computed) collectRefs(node.key, acc);
      collectRefs(node.value, acc);
      collectRefs(node.typeAnnotation, acc);
      collectRefs(node.params, acc);
      collectRefs(node.returnType, acc);
      return;
    case 'CallExpression':
      if (node.callee?.type === 'Identifier' && CLASS_HELPERS.test(node.callee.name)) {
        for (const a of node.arguments) if (a.type === 'ObjectExpression') for (const q of a.properties) {
          if (q.type !== 'Property' || q.computed) continue;
          if (q.key.type === 'Identifier') acc.classes.add(q.key.name);
          else if (q.key.type === 'Literal' && typeof q.key.value === 'string') addStrings(q.key.value, false, acc);
        }
      }
      break;
    default:
  }
  for (const k in node) {
    if (k === 'type' || k === 'start' || k === 'end') continue;
    const v = node[k];
    if (v && typeof v === 'object') collectRefs(v, acc);
  }
}

function assignRoot(e) {
  let x = e;
  if (x?.type === 'AssignmentExpression') x = x.left;
  else if (x?.type === 'CallExpression' && x.callee?.type === 'MemberExpression') x = x.callee;
  else return null;
  while (x && x.type === 'MemberExpression') x = x.object;
  return x?.type === 'Identifier' ? x.name : null;
}

const declared = (d) => {
  if (!d) return [];
  if (d.type === 'VariableDeclaration') return d.declarations.flatMap((x) => bindingNames(x.id, []));
  return d.id?.type === 'Identifier' ? [d.id.name] : d.id?.type === 'Literal' ? [String(d.id.value)] : [];
};

export function parseModule(file, text) {
  let result;
  try {
    result = parseSync(file, text, /\.m?js$/.test(file) ? { lang: 'jsx' } : undefined);
  } catch {
    return null;
  }
  if (result.errors.some((e) => e.severity === 'Error')) return null;
  const stmts = [];
  const imports = new Map();
  const exportsMap = new Map();
  const reexports = [];
  for (const st of result.program.body) {
    const s = { start: st.start, end: st.end, kind: 'other', names: [], refs: new Set(), classes: new Set(), prefixes: new Set(), root: null };
    if (st.type === 'ImportDeclaration') {
      s.kind = 'import';
      s.source = st.source.value;
      s.typeOnly = st.importKind === 'type';
      s.specs = st.specifiers.map((x) => ({
        local: x.local.name,
        imported: x.type === 'ImportDefaultSpecifier' ? 'default' : x.type === 'ImportNamespaceSpecifier' ? '*' : x.imported.type === 'Identifier' ? x.imported.name : String(x.imported.value),
        isType: s.typeOnly || x.importKind === 'type',
      }));
      for (const x of s.specs) imports.set(x.local, { spec: s.source, imported: x.imported, isType: x.isType });
    } else if (st.type === 'ExportAllDeclaration') {
      s.kind = 'reexport';
      reexports.push({ spec: st.source.value, imported: null, exported: st.exported ? st.exported.name ?? st.exported.value : null });
    } else if (st.type === 'ExportNamedDeclaration' && st.source) {
      s.kind = 'reexport';
      for (const x of st.specifiers) reexports.push({ spec: st.source.value, imported: x.local.name ?? x.local.value, exported: x.exported.name ?? x.exported.value });
    } else if (st.type === 'ExportNamedDeclaration' && !st.declaration) {
      s.kind = 'exports';
      for (const x of st.specifiers) exportsMap.set(x.exported.name ?? x.exported.value, x.local.name ?? x.local.value);
    } else if (st.type === 'ExportDefaultDeclaration') {
      const d = st.declaration;
      if ((d.type === 'FunctionDeclaration' || d.type === 'ClassDeclaration') && d.id) {
        s.kind = 'decl';
        s.names = [d.id.name];
        exportsMap.set('default', d.id.name);
      } else if (d.type === 'Identifier') {
        s.kind = 'exports';
        exportsMap.set('default', d.name);
      } else {
        s.kind = 'decl';
        s.names = ['*default*'];
        exportsMap.set('default', '*default*');
      }
    } else if (st.type === 'ExportNamedDeclaration') {
      s.kind = 'decl';
      s.names = declared(st.declaration);
      for (const n of s.names) exportsMap.set(n, n);
    } else if (/Declaration$/.test(st.type)) {
      s.kind = 'decl';
      s.names = declared(st);
    } else if (st.type === 'ExpressionStatement') {
      s.kind = 'expr';
      s.root = assignRoot(st.expression);
    }
    if (s.kind !== 'import' && s.kind !== 'reexport') collectRefs(st, s);
    stmts.push(s);
  }
  const declOf = new Map();
  stmts.forEach((s, i) => {
    for (const n of s.names) {
      if (!declOf.has(n)) declOf.set(n, []);
      declOf.get(n).push(i);
    }
  });
  return { file, text, stmts, imports, exportsMap, reexports, declOf };
}

function importText(s, used) {
  const keep = s.specs.filter((x) => used.has(x.local));
  if (keep.length === s.specs.length) return null;
  if (!keep.length) return '';
  const def = keep.find((x) => x.imported === 'default');
  const ns = keep.find((x) => x.imported === '*');
  const named = keep.filter((x) => x !== def && x !== ns).map((x) => `${x.isType && !s.typeOnly ? 'type ' : ''}${x.imported === x.local ? x.local : `${x.imported} as ${x.local}`}`);
  const parts = [def?.local, ns ? `* as ${ns.local}` : null, named.length ? `{ ${named.join(', ')} }` : null].filter(Boolean);
  return `import ${s.typeOnly ? 'type ' : ''}${parts.join(', ')} from '${s.source}';`;
}

function classesOf(stmts) {
  const out = { classes: new Set(), prefixes: new Set() };
  for (const s of stmts) {
    for (const c of s.classes) out.classes.add(c);
    for (const c of s.prefixes) out.prefixes.add(c);
  }
  return out;
}

export function sliceModule(mod, roots, exclude = new Set()) {
  const keep = new Set();
  const usedImports = new Set();
  const names = new Set();
  const todo = [...roots];
  const visit = () => {
    while (todo.length) {
      const name = todo.pop();
      if (names.has(name)) continue;
      names.add(name);
      if (exclude.has(name) && !roots.includes(name)) continue;
      if (mod.imports.has(name)) usedImports.add(name);
      for (const i of mod.declOf.get(name) || []) {
        if (keep.has(i)) continue;
        keep.add(i);
        todo.push(...mod.stmts[i].refs);
      }
    }
  };
  visit();
  let grew = true;
  while (grew) {
    grew = false;
    const keptNames = new Set([...keep].flatMap((i) => mod.stmts[i].names));
    mod.stmts.forEach((s, i) => {
      if ((s.kind === 'expr' || s.kind === 'other') && !keep.has(i) && [...s.refs].some((r) => keptNames.has(r))) {
        keep.add(i);
        todo.push(...s.refs);
        grew = true;
      }
    });
    visit();
  }
  const left = [];
  let unnamed = 0;
  mod.stmts.forEach((s, i) => {
    if ((s.kind === 'decl' || s.kind === 'expr' || s.kind === 'other') && !keep.has(i)) {
      if (s.names.length) left.push(...s.names);
      else unnamed++;
    }
  });
  if (unnamed) left.push(`${unnamed} top-level statement${unnamed > 1 ? 's' : ''}`);
  const whole = !left.length;
  const classes = classesOf([...keep].map((i) => mod.stmts[i]));
  const imports = [...mod.imports.keys()].filter((local) => usedImports.has(local)).map((local) => ({ local, ...mod.imports.get(local) }));
  const sideImports = mod.stmts.filter((s) => s.kind === 'import' && !s.specs.length).map((s) => s.source);
  if (whole) return { text: mod.text, whole: true, left: [], imports, sideImports, classes: classesOf(mod.stmts), kept: [...keep].flatMap((i) => mod.stmts[i].names) };
  const out = [];
  mod.stmts.forEach((s, i) => {
    if (s.kind === 'import') {
      if (!s.specs.length) out.push(mod.text.slice(s.start, s.end));
      else {
        const t = importText(s, usedImports);
        if (t === null) out.push(mod.text.slice(s.start, s.end));
        else if (t) out.push(t);
      }
    } else if (keep.has(i)) out.push(`\n${mod.text.slice(s.start, s.end)}`);
  });
  return { text: `${out.join('\n').trim()}\n`, whole: false, left: [...new Set(left)], imports, sideImports, classes, kept: [...keep].flatMap((i) => mod.stmts[i].names) };
}
