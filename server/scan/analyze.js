import { RENDER_CALLS, componentCandidates, sortCandidates } from './candidates.js';
import { routeReader } from './routeSpecs.js';
import { shadowReader } from './shadows.js';
import { SWITCH_MIN, switchReader } from './switches.js';
import { readTops } from './tops.js';
import { PASCAL_ID, bare } from './ast.js';
import { HOOK_WRAPPERS, compact, walkAst, propName, calleeName, loaderSpec, jsxTag, patternNames, GLOBAL_OBJECTS } from './ast.js';

const ROUTER_FNS = new Set(['createBrowserRouter', 'createHashRouter', 'createMemoryRouter', 'createStaticRouter', 'useRoutes']);



const ELEMENT_CALLS = new Set(['createElement', 'jsx', 'jsxs', 'jsxDEV']);
export const PATH = 'Via:';
export const FROM = 'from ';
export const AT = 'at ';
export const pathRef = (chain) => PATH + chain.join('\n');
export const pathOf = (root) => root.slice(PATH.length).split('\n');
const inside = (root, member) => (member && root.startsWith(PATH) ? { root: pathRef([...pathOf(root), member]), member: null } : { root, member });

const MOUNT_PACKAGES = /^(react-dom(\/client)?|preact|preact\/compat)$/;

export function analyze(rel, text, program, module) {
  const src = (n) => compact(text.slice(n.start, n.end));
  const mod = {
    rel,
    bytes: Buffer.byteLength(text),
    imports: [],
    bindings: new Map(),
    exportsLocal: new Map(),
    reexports: [],
    cands: new Map(),
    low: new Map(),
    values: new Map(),
    assigned: new Map(),
    globals: [],
    loose: [],
    usageRefs: [],
    routeSpecs: [],
    routeImports: [],
    routeConsts: new Map(),
    loaderTables: [],
    pathTables: [],
    resolved: new Map(),
    nextRoute: null,
    aliasTo: new Map(),
    memberAliases: new Map(),
    providerProps: [],
    bare: new Map(),
    switches: [],
    mounts: [],
    opaqueMounts: [],
  };

  for (const imp of module.staticImports) {
    const spec = imp.moduleRequest.value;
    const entries = [];
    for (const e of imp.entries) {
      const imported = e.importName.kind === 'Default' ? 'default' : e.importName.kind === 'NamespaceObject' ? '*' : e.importName.name;
      const local = e.localName.value;
      entries.push({ local, imported, isType: !!e.isType });
      mod.bindings.set(local, { spec, imported, isType: !!e.isType });
    }
    mod.imports.push({ spec, entries, side: entries.length === 0 });
  }
  for (const ex of module.staticExports) {
    for (const e of ex.entries) {
      if (e.isType) continue;
      const exported = e.exportName.kind === 'Default' ? 'default' : e.exportName.kind === 'Name' ? e.exportName.name : null;
      if (e.moduleRequest) {
        const k = e.importName.kind;
        const imported = k === 'AllButDefault' ? null : k === 'All' ? '*' : e.importName.name;
        mod.reexports.push({ spec: e.moduleRequest.value, imported, exported });
      } else if (exported) {
        mod.exportsLocal.set(exported, e.localName.name || null);
      }
    }
  }

  const typeDecls = new Map();
  const topConsts = new Map();
  for (const st of program.body) {
    const d = st.type === 'ExportNamedDeclaration' && st.declaration ? st.declaration : st;
    if ((d.type === 'TSTypeAliasDeclaration' || d.type === 'TSInterfaceDeclaration') && d.id) typeDecls.set(d.id.name, d);
    if (d.type === 'VariableDeclaration') for (const dec of d.declarations) if (dec.id.type === 'Identifier' && dec.init) topConsts.set(dec.id.name, dec.init);
  }

  mod.cands = componentCandidates({ program, src, typeDecls });

  for (const [name, init] of topConsts) mod.values.set(name, init);
  mod.contexts = new Set([...topConsts].filter(([, init]) => bare(init)?.type === 'CallExpression' && calleeName(bare(init).callee) === 'createContext').map(([n]) => n));
  for (const st of program.body) if (st.type === 'ExportDefaultDeclaration' && !/Declaration$/.test(st.declaration.type)) mod.values.set('*default*', st.declaration);
  const atTop = (name) => mod.values.has(name) || (mod.bindings.has(name) && !mod.bindings.get(name).isType) || GLOBAL_OBJECTS.has(name);
  const chainOf = (expr) => {
    const chain = [];
    let x = bare(expr);
    if (x?.type === 'ChainExpression') x = bare(x.expression);
    while (x?.type === 'MemberExpression' && (!x.computed || x.property.type === 'Literal')) {
      chain.unshift(String(x.computed ? x.property.value : x.property.name));
      x = bare(x.object);
    }
    if (x?.type === 'AwaitExpression') x = bare(x.argument);
    const spec = x?.type === 'ImportExpression' ? x.source : x?.type === 'CallExpression' && x.callee.name === 'require' ? x.arguments[0] : null;
    if (typeof spec?.value === 'string') return [FROM + spec.value, ...chain];
    return x?.type === 'Identifier' && (atTop(x.name) || (!chain.length && mod.cands.has(x.name))) ? [x.name, ...chain] : null;
  };
  const componentAt = (expr) => {
    const chain = chainOf(expr);
    if (!chain) return null;
    return chain.length === 1 && !chain[0].startsWith(FROM) ? chain[0] : pathRef(chain);
  };
  const tableIds = (name, tag = false) => tableOf(topConsts.get(name), tag);
  const tableOf = (node, tag) => {
    const t = bare(node);
    if (!t) return [];
    const values = t.type === 'ObjectExpression' ? t.properties.filter((p) => p.type === 'Property').map((p) => bare(p.value)) : t.type === 'ArrayExpression' ? t.elements.map(bare) : [];
    const out = [];
    for (const v of values) {
      if (v?.type === 'Identifier' && PASCAL_ID.test(v.name)) out.push(v.name);
      else if (tag && componentAt(v)) out.push(componentAt(v));
      else if (v?.type === 'ObjectExpression') for (const p of v.properties) if (p.type === 'Property' && bare(p.value)?.type === 'Identifier' && PASCAL_ID.test(bare(p.value).name)) out.push(bare(p.value).name);
    }
    return out;
  };
  const idsOf = (expr, tag = false, depth = 0) => {
    const e = bare(expr);
    if (!e || depth > 4) return [];
    if (e.type === 'Identifier') {
      const table = PASCAL_ID.test(e.name) ? [e.name] : tableIds(e.name, tag);
      return table.length || !tag || !componentAt(e) ? table : [e.name];
    }
    if (e.type === 'ConditionalExpression') return [...idsOf(e.consequent, tag, depth + 1), ...idsOf(e.alternate, tag, depth + 1)];
    if (e.type === 'LogicalExpression') return [...idsOf(e.left, tag, depth + 1), ...idsOf(e.right, tag, depth + 1)];
    if (e.type === 'MemberExpression') {
      const from = bare(e.object);
      const at = tag && !(e.computed && e.property.type !== 'Literal') ? componentAt(e) : null;
      if (at) return [at];
      if (from?.type === 'ObjectExpression') return tag ? tableOf(from, tag) : [];
      const table = from?.type === 'Identifier' ? tableIds(from.name, tag) : [];
      const chain = tag && e.computed && !table.length ? chainOf(from) : null;
      return chain ? [pathRef([...chain, '*'])] : table;
    }
    if (e.type === 'CallExpression' && HOOK_WRAPPERS.has(calleeName(e.callee))) return idsOf(e.arguments[0], tag, depth + 1);
    return [];
  };
  const tagAliases = new Map();
  const picked = (pattern, chain) => (chain ? pattern.properties : []).flatMap((q) => {
    const to = q.type === 'Property' && (q.value.type === 'AssignmentPattern' ? q.value.left : q.value);
    return to?.type === 'Identifier' && PASCAL_ID.test(to.name) && propName(q.key) ? [[to.name, pathRef([...chain, propName(q.key)])]] : [];
  });
  const loaded = new Map();
  const noteLoads = (pattern, expr) => {
    let x = bare(expr);
    if (x?.type === 'AwaitExpression') x = bare(x.argument);
    const list = x?.type === 'CallExpression' && calleeName(x.callee) === 'all' ? bare(x.arguments[0]) : null;
    if (list?.type === 'ArrayExpression' && pattern?.type === 'ArrayPattern') pattern.elements.forEach((p, i) => noteLoads(p, list.elements[i]));
    else if (pattern?.type === 'ObjectPattern' && x?.type === 'ImportExpression') loaded.set(pattern, chainOf(x));
  };
  for (const st of program.body) {
    if (st.type === 'ExportDefaultDeclaration' && !mod.cands.has('*default*')) {
      const ids = idsOf(st.declaration);
      if (ids.length === 1) mod.aliasTo.set('*default*', ids[0]);
      continue;
    }
    const d = st.type === 'ExportNamedDeclaration' && st.declaration ? st.declaration : st;
    if (d.type !== 'VariableDeclaration') continue;
    for (const dec of d.declarations) {
      if (dec.id.type === 'ObjectPattern') for (const [name, at] of picked(dec.id, chainOf(dec.init))) if (!mod.bindings.has(name)) tagAliases.set(name, [at]);
      if (dec.id.type !== 'Identifier' || !dec.init || mod.cands.has(dec.id.name) || !PASCAL_ID.test(dec.id.name)) continue;
      const ids = idsOf(dec.init, true).filter((x) => x !== dec.id.name);
      if (!ids.length) continue;
      tagAliases.set(dec.id.name, ids);
      if (ids.length === 1) mod.aliasTo.set(dec.id.name, ids[0]);
    }
  }
  for (const [name, init] of topConsts) {
    if (!PASCAL_ID.test(name) || mod.cands.has(name)) continue;
    let x = bare(init);
    while (x?.type === 'MemberExpression' && !x.computed) x = bare(x.object);
    const b = x?.type === 'Identifier' && mod.bindings.get(x.name);
    if (b && !b.isType) mod.memberAliases.set(name, b.spec);
  }
  const staticMembers = [];
  for (const st of program.body) {
    const e = st.type === 'ExpressionStatement' ? bare(st.expression) : null;
    if (e?.type !== 'AssignmentExpression' || e.left.type !== 'MemberExpression' || bare(e.left.object)?.type !== 'Identifier') continue;
    const holder = bare(e.left.object).name;
    if (!e.left.computed && atTop(holder)) {
      if (!mod.assigned.has(holder)) mod.assigned.set(holder, new Map());
      mod.assigned.get(holder).set(e.left.property.name, e.right);
    }
    for (const id of idsOf(e.right)) staticMembers.push({ owner: bare(e.left.object).name, root: id });
  }

  const elementNames = new Map();
  for (const [name, b] of mod.bindings) if (RENDER_CALLS.has(b.imported)) elementNames.set(name, b.imported);
    else if (name === 'h' && /^preact/.test(b.spec)) elementNames.set(name, 'createElement');
  for (const [name, init] of topConsts) if (bare(init)?.type === 'MemberExpression' && ELEMENT_CALLS.has(propName(bare(init).property))) elementNames.set(name, 'createElement');
  for (const st of program.body) for (const dec of st.declarations || []) if (dec.id.type === 'ObjectPattern') for (const q of dec.id.properties) if (q.type === 'Property' && ELEMENT_CALLS.has(propName(q.key)) && q.value.type === 'Identifier') elementNames.set(q.value.name, propName(q.key));
  const makesElement = (callee, names) => {
    if (callee?.type === 'Identifier' && elementNames.has(callee.name)) return names.has(elementNames.get(callee.name));
    if (callee?.type === 'MemberExpression' && /^(?:document|ownerDocument)$/.test(bare(callee.object)?.name ?? bare(callee.object)?.property?.name ?? '')) return false;
    return names.has(calleeName(callee));
  };
  const jsx = [];
  const propRefs = [];
  const childrenUses = [];
  const calls = [];
  const dyns = [];
  const lazyBound = new Set();
  const idents = [];
  const notRefs = new Set();
  const binds = [];
  const loaderTables = [];
  const switches = [];
  const mountCalls = [];
  const seenConds = new WeakSet();
  const { isLit, keyOf, screenTag, returnedTag, logicalSwitch } = switchReader(src, switches);
  const { routeFromJsx, routeFromObject, seenRoutes } = routeReader();
  for (const [name, init] of topConsts) {
    let arr = init;
    while (arr && (arr.type === 'TSAsExpression' || arr.type === 'TSSatisfiesExpression')) arr = arr.expression;
    if (arr?.type !== 'ArrayExpression') continue;
    const objs = arr.elements.filter((o) => o && o.type === 'ObjectExpression');
    if (objs.length && objs.some((o) => o.properties.some((p) => p.type === 'Property' && ['element', 'Component', 'children', 'path'].includes(propName(p.key))))) mod.routeConsts.set(name, objs.map((o) => routeFromObject(o)));
  }

  const globalPath = (expr) => {
    const chain = chainOf(expr);
    return chain?.length > 1 && GLOBAL_OBJECTS.has(chain[0]) && !mod.bindings.has(chain[0]) ? chain.slice(1) : null;
  };
  const pushTag = (pos, chain) => {
    const [root, member = null] = chain;
    if (PASCAL_ID.test(root) && chain.length < 3) jsx.push({ pos, root, member, name: root, component: true });
    else if (chain.length > 1 ? atTop(root) : mod.cands.has(root) || mod.bindings.has(root)) jsx.push({ pos, root: chain.length > 1 ? pathRef(chain) : root, member: null, name: root, component: true });
    else if (chain.length > 1 && PASCAL_ID.test(chain.at(-1))) {
      jsx.push({ pos, root: null, member: null });
      mod.loose.push(chain.at(-1));
    }
  };
  walkAst(program, (n) => {
    if (n.type === 'AssignmentExpression' && n.left.type === 'MemberExpression') {
      const at = globalPath(n.left);
      if (at) mod.globals.push({ at, node: n.right });
    } else if (n.type === 'VariableDeclarator') noteLoads(n.id, n.init);
    if (n.type === 'MemberExpression' && !n.computed && n.property) {
      notRefs.add(n.property.start);
    }
    if (n.type === 'CallExpression' || n.type === 'NewExpression') {
      const callee = bare(n.callee);
      if (callee?.type === 'Identifier') calls.push(callee.name);
    }
    if (n.type === 'Property' && !n.computed && !n.shorthand && n.key) notRefs.add(n.key.start);
    else if (n.type === 'VariableDeclarator') for (const name of patternNames(n.id, [])) binds.push({ pos: n.start, name });
    else if (n.type === 'FunctionDeclaration' || n.type === 'FunctionExpression' || n.type === 'ArrowFunctionExpression') {
      for (const q of n.params || []) for (const name of patternNames(q, [])) binds.push({ pos: n.start, name });
      if (n.id?.type === 'Identifier') binds.push({ pos: n.start, name: n.id.name });
    } else if (n.type === 'CatchClause' && n.param) for (const name of patternNames(n.param, [])) binds.push({ pos: n.start, name });
    switch (n.type) {
      case 'JSXOpeningElement': {
        const tag = jsxTag(n.name);
        if (tag?.chain) pushTag(n.start, tag.chain);
        else if (tag) jsx.push({ pos: n.start, root: tag.root, member: null, name: tag.root, component: PASCAL_ID.test(tag.root) });
        if (tag && !tag.member && /^[A-Z]\w*Provider$/.test(tag.root)) {
          for (const a of n.attributes) if (a.type === 'JSXAttribute' && a.name.type === 'JSXIdentifier' && a.value?.type === 'JSXExpressionContainer' && a.value.expression?.type === 'Identifier') mod.providerProps.push({ root: tag.root, prop: a.name.name, ident: a.value.expression.name });
        }
        break;
      }
      case 'Identifier':
        idents.push({ pos: n.start, name: n.name });
        break;
      case 'JSXFragment':
        jsx.push({ pos: n.start, root: null, member: null });
        logicalSwitch(n);
        break;
      case 'JSXElement': {
        logicalSwitch(n);
        const tag = jsxTag(n.openingElement.name);
        if (tag && tag.root === 'Route' && !seenRoutes.has(n)) mod.routeSpecs.push(routeFromJsx(n));
        break;
      }
      case 'JSXAttribute': {
        if (n.name.type !== 'JSXIdentifier') break;
        const name = n.name.name;
        const looks = name === 'className' || name === 'class' || name === 'style';
        if (!looks && n.value?.type === 'JSXExpressionContainer') for (const id of idsOf(n.value.expression)) propRefs.push({ pos: n.start, root: id });
        break;
      }
      case 'JSXExpressionContainer': {
        const e = n.expression;
        if (e && ((e.type === 'Identifier' && e.name === 'children') || (e.type === 'MemberExpression' && e.property?.name === 'children'))) childrenUses.push(n.start);
        break;
      }
      case 'ConditionalExpression': {
        if (seenConds.has(n)) break;
        const tags = [];
        const keys = new Set();
        let keyed = 0;
        const flat = (c) => {
          const x = bare(c);
          if (x?.type === 'ConditionalExpression') {
            seenConds.add(x);
            const k = keyOf(x.test);
            if (k) {
              keyed++;
              keys.add(k);
            }
            flat(x.consequent);
            flat(x.alternate);
          } else {
            const t = screenTag(x);
            if (t) tags.push(t);
          }
        };
        flat(n);
        if (keyed >= SWITCH_MIN - 1 && keys.size === 1 && tags.length >= SWITCH_MIN) switches.push({ pos: n.start, tags });
        break;
      }
      case 'SwitchStatement':
        if (n.cases.filter((c) => c.test && isLit(c.test)).length >= SWITCH_MIN) {
          const tags = n.cases.filter((c) => !c.test || isLit(c.test)).map((c) => returnedTag(c.consequent)).filter(Boolean);
          if (tags.length >= SWITCH_MIN) switches.push({ pos: n.start, tags });
        }
        break;
      case 'CallExpression': {
        const nm = calleeName(n.callee);
        const mounted = nm === 'hydrateRoot' ? n.arguments[1] : nm === 'render' ? n.arguments[0] : null;
        if (mounted && (bare(mounted)?.type === 'JSXElement' || bare(mounted)?.type === 'JSXFragment')) {
          const tags = [];
          const beside = new Set();
          walkAst(mounted, (x) => {
            const kids = (x.type === 'JSXElement' || x.type === 'JSXFragment') && x.children.filter((k) => k.type === 'JSXElement' && PASCAL_ID.test(jsxTag(k.openingElement.name)?.root ?? ''));
            if (kids?.length > 1) for (const k of kids) beside.add(k.openingElement);
            if (x.type !== 'JSXOpeningElement') return;
            const tag = jsxTag(x.name);
            if (tag && /^[A-Z]/.test(tag.root)) tags.push({ ...tag, selfClosing: Boolean(x.selfClosing), beside: beside.has(x) });
          });
          mountCalls.push({ pos: n.start, tags });
        }
        if (nm === 'then') noteLoads(bare(n.arguments[0])?.params?.[0], n.callee.object);
        if (nm === 'assign' && n.arguments.length > 1) {
          const at = globalPath(n.arguments[0]);
          if (at) for (const node of n.arguments.slice(1)) mod.globals.push({ at, node });
        }
        if (makesElement(n.callee, ELEMENT_CALLS) && n.arguments[0]) {
          const first = bare(n.arguments[0]);
          const chain = [];
          let x = first;
          for (; x?.type === 'MemberExpression' && !x.computed; x = bare(x.object)) chain.unshift(propName(x.property));
          if (x?.type === 'Identifier') pushTag(n.start, [x.name, ...chain]);
        }
        if (ROUTER_FNS.has(nm) && n.arguments[0]) {
          let arr = n.arguments[0];
          if (arr.type === 'Identifier' && !topConsts.has(arr.name) && mod.bindings.has(arr.name)) {
            const b = mod.bindings.get(arr.name);
            if (!b.isType && b.imported !== '*') mod.routeImports.push({ spec: b.spec, imported: b.imported });
          }
          if (arr.type === 'Identifier') arr = topConsts.get(arr.name);
          while (arr && (arr.type === 'TSAsExpression' || arr.type === 'TSSatisfiesExpression')) arr = arr.expression;
          if (arr && arr.type === 'ArrayExpression') for (const o of arr.elements) if (o && o.type === 'ObjectExpression') mod.routeSpecs.push(routeFromObject(o));
        }
        break;
      }
      case 'ImportExpression': {
        if (n.source?.type === 'Literal' && typeof n.source.value === 'string') dyns.push({ pos: n.start, spec: n.source.value });
        break;
      }
      case 'ObjectExpression': {
        const entries = [];
        for (const p of n.properties) {
          if (p.type !== 'Property') continue;
          const key = propName(p.key);
          const spec = key && loaderSpec(p.value);
          if (spec) entries.push({ key, spec });
        }
        if (entries.length >= 2 && entries.length * 2 >= n.properties.length) loaderTables.push({ pos: n.start, entries });
        break;
      }
      case 'ArrayExpression': {
        const table = new Map();
        for (const el of n.elements) {
          if (!el || el.type !== 'ObjectExpression') continue;
          let id = null;
          let to = null;
          for (const p of el.properties) {
            if (p.type !== 'Property' || p.value?.type !== 'Literal' || typeof p.value.value !== 'string') continue;
            const k = propName(p.key);
            if (k === 'id' || k === 'key') id = id ?? p.value.value;
            else if (k === 'path') to = p.value.value;
          }
          if (id && to) table.set(id, to);
        }
        if (table.size >= 2) mod.pathTables.push(table);
        break;
      }
      case 'VariableDeclarator': {
        if (n.id.type === 'Identifier' && n.init && n.init.type === 'CallExpression' && calleeName(n.init.callee) === 'lazy') {
          const fnArg = n.init.arguments[0];
          let body = fnArg && bare(fnArg.body);
          let imported = 'default';
          if (body?.type === 'CallExpression' && body.callee?.type === 'MemberExpression' && propName(body.callee.property) === 'then' && bare(body.callee.object)?.type === 'ImportExpression') {
            const pick = body.arguments[0];
            const out = pick && bare(pick.body);
            const param = pick?.params?.[0];
            const def = out?.type === 'ObjectExpression' ? out.properties.find((p) => p.type === 'Property' && propName(p.key) === 'default') : null;
            const v = def && bare(def.value);
            if (v?.type === 'MemberExpression' && !v.computed && param?.type === 'Identifier' && bare(v.object)?.type === 'Identifier' && bare(v.object).name === param.name) imported = propName(v.property) || 'default';
            body = bare(body.callee.object);
          }
          if (body && body.type === 'ImportExpression' && body.source?.type === 'Literal' && typeof body.source.value === 'string') {
            mod.bindings.set(n.id.name, { spec: body.source.value, imported, isType: false });
            lazyBound.add(body.source.value);
            mod.imports.push({ spec: body.source.value, entries: [{ local: n.id.name, imported, isType: false }], side: false });
          }
        } else if (n.id.type === 'Identifier' && n.init && PASCAL_ID.test(n.id.name) && !mod.cands.has(n.id.name) && !tagAliases.has(n.id.name)) {
          const ids = idsOf(n.init, true).filter((x) => x !== n.id.name);
          if (ids.length) tagAliases.set(n.id.name, ids);
        }
        if (n.id.type === 'Identifier' && PASCAL_ID.test(n.id.name) && n.init) {
          const pick = bare(n.init);
          const table = pick?.type === 'MemberExpression' && pick.computed && bare(pick.object)?.type === 'Identifier' ? tableIds(bare(pick.object).name) : [];
          if (new Set(table).size >= SWITCH_MIN) switches.push({ pos: n.start, tags: table.map((root) => ({ root, member: null })) });
        }
        break;
      }
      default:
    }
  });

  const localIds = shadowReader({ program, idsOf, picked, chainOf, loaded });
  const unshadowed = (list, keep) => list.flatMap((r) => {
    const ids = r.root && PASCAL_ID.test(r.root) ? localIds(r.pos, r.root) : null;
    if (!ids) return [r];
    return ids.length ? ids.map((root) => ({ pos: r.pos, ...inside(root, r.member), name: root.startsWith(PATH) ? null : root, component: true })) : keep ? [{ pos: r.pos, root: null, member: null }] : [];
  });
  jsx.splice(0, jsx.length, ...unshadowed(jsx, true));
  propRefs.splice(0, propRefs.length, ...unshadowed(propRefs, false));

  const cands = [...mod.cands.values()];
  const owner = (pos) => cands.find((c) => pos >= c.start && pos < c.end) || null;
  const expand = (root, member, seen = new Set()) => {
    if (seen.has(root) || seen.size > 40) return [];
    seen.add(root);
    const via = tagAliases.get(root);
    if (!via) return [{ root, member }];
    return via.flatMap((x) => (x.startsWith(PATH) ? [inside(x, member)] : expand(x, null, seen)));
  };
  for (const j of jsx) {
    const c = owner(j.pos);
    const targets = j.component ? expand(j.root, j.member) : [];
    if (c) {
      c.hasJsx = true;
      if (j.name && !c.jsxNames.includes(j.name)) c.jsxNames.push(j.name);
      c.refs.push(...targets);
    }
    for (const t of targets) mod.usageRefs.push({ ...t, owner: c ? c.local : null });
  }
  for (const p of propRefs) {
    const c = owner(p.pos);
    if (c) c.refs.push(...expand(p.root, null));
  }
  for (const m of staticMembers) {
    const c = mod.cands.get(m.owner);
    if (c) c.refs.push(...expand(m.root, null));
  }
  for (const pos of childrenUses) {
    const c = owner(pos);
    if (c) c.children = true;
  }
  const dynSpecs = new Set();
  for (const d of dyns) {
    if (lazyBound.has(d.spec) || dynSpecs.has(d.spec)) continue;
    dynSpecs.add(d.spec);
    mod.imports.push({ spec: d.spec, entries: [], side: false });
  }
  for (const t of loaderTables) {
    const c = owner(t.pos);
    mod.loaderTables.push({ owner: c ? c.local : null, entries: t.entries });
  }

  for (const [exportName, local] of mod.exportsLocal) {
    const key = local || (exportName === 'default' ? '*default*' : null);
    const c = key && (mod.cands.get(key) || mod.cands.get(mod.aliasTo.get(key)));
    if (c) c.exportNames.push(exportName);
  }
  for (const c of cands) {
    if (c.isDefault && c.local === '*default*' && !c.exportNames.includes('default')) c.exportNames.push('default');
  }
  sortCandidates({ mod, rel, makesElement });
  const one = (t) => {
    const e = expand(t.root, t.member);
    return e.length === 1 ? e[0] : null;
  };
  mod.switches = switches.map((sw) => ({ owner: owner(sw.pos)?.local ?? null, targets: sw.tags.map(one).filter(Boolean) }));
  const mountsReact = mod.imports.some((i) => MOUNT_PACKAGES.test(i.spec));
  mod.mounts = mountsReact ? mountCalls.filter((m) => !owner(m.pos)).flatMap((m) => {
    const framed = m.tags.some((t) => t.beside && expand(t.root, t.member).length > 1);
    return m.tags.map((t) => ({ ...one(t), framed: framed && t.beside })).filter((t) => t.root);
  }) : [];
  mod.opaqueMounts = mountsReact ? mountCalls.filter((m) => !owner(m.pos)).flatMap((m) => m.tags.filter((t) => t.selfClosing && !t.member).map((t) => t.root)) : [];
  readTops({ mod, program, idents, notRefs, binds, jsx, propRefs, expand });
  mod.calls = calls;
  return mod;
}
