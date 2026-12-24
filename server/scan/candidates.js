import path from 'node:path';
import { HOOK_WRAPPERS, PASCAL, bare, calleeName, compact, pascal, propName, splitUnion, takesPropsOf, walkAst } from './ast.js';

export const RENDER_CALLS = new Set(['createElement', 'cloneElement', 'jsx', 'jsxs', 'jsxDEV', 'createPortal']);

function deriveName(rel) {
  const base = path.basename(rel).replace(/\.[^.]+$/, '');
  const name = pascal(/^index$/i.test(base) ? path.basename(path.dirname(rel)) : base);
  return PASCAL.test(name) ? name : '';
}

export function componentCandidates({ program, src, typeDecls }) {
  const cands = new Map();
  const membersOf = (t, seen = new Set(), depth = 0) => {
    const props = [];
    if (!t || depth > 8) return props;
    const addAll = (r) => props.push(...r);
    switch (t.type) {
      case 'TSParenthesizedType':
        return membersOf(t.typeAnnotation, seen, depth + 1);
      case 'TSTypeLiteral':
        for (const m of t.members) {
          if (m.type === 'TSPropertySignature' && !m.computed) {
            const name = propName(m.key);
            if (name) props.push({ name, type: m.typeAnnotation ? src(m.typeAnnotation.typeAnnotation) : '', optional: !!m.optional });
          } else if (m.type === 'TSMethodSignature' && !m.computed) {
            const name = propName(m.key);
            if (name) props.push({ name, type: compact(src(m).replace(/[;,]$/, '').slice(Math.max(0, m.key.end - m.start)).replace(/^\?/, '')), optional: !!m.optional });
          }
        }
        return props;
      case 'TSIntersectionType':
        for (const x of t.types) addAll(membersOf(x, seen, depth + 1));
        return props;
      case 'TSUnionType': {
        const all = t.types.filter((x) => !/^TS(Null|Undefined|Never)Keyword$/.test(x.type)).map((x) => membersOf(x, new Set(seen), depth + 1));
        const parts = all.filter((p) => p.length);
        const unread = parts.length < all.length;
        const names = [];
        for (const p of parts) for (const m of p) if (!names.includes(m.name)) names.push(m.name);
        for (const name of names) {
          const found = parts.map((p) => p.find((m) => m.name === name)).filter(Boolean);
          const types = [];
          for (const m of found) for (const x of splitUnion(m.type)) if (x && !types.includes(x)) types.push(x);
          props.push({ name, type: types.length > 1 ? types.map((x) => (/=>/.test(x) && !/^\(.*\)$/.test(x) ? `(${x})` : x)).join(' | ') : types.join(''), optional: unread || found.length < parts.length || found.some((m) => m.optional) });
        }
        return props;
      }
      case 'TSInterfaceDeclaration':
        for (const h of t.extends || []) {
          const nm = h.expression?.type === 'Identifier' ? h.expression.name : '';
          const d = nm && typeDecls.get(nm);
          if (d && !seen.has(nm) && !h.typeArguments) {
            seen.add(nm);
            addAll(membersOf(d, seen, depth + 1));
          }
        }
        addAll(membersOf({ type: 'TSTypeLiteral', members: t.body.body }, seen, depth + 1));
        return props;
      case 'TSTypeAliasDeclaration':
        return membersOf(t.typeAnnotation, seen, depth + 1);
      case 'TSTypeReference': {
        const nm = t.typeName?.type === 'Identifier' ? t.typeName.name : '';
        const d = nm && typeDecls.get(nm);
        if (d && !seen.has(nm)) {
          seen.add(nm);
          return membersOf(d, seen, depth + 1);
        }
        return props;
      }
      default:
        return props;
    }
  };

  const extractProps = (fn, hint) => {
    const first = fn.params && fn.params[0];
    let typeNode = null;
    let pattern = null;
    let whole = null;
    if (first) {
      const base = first.type === 'AssignmentPattern' ? first.left : first;
      if (base.type === 'ObjectPattern') pattern = base;
      else if (base.type === 'Identifier') whole = base.name;
      typeNode = base.typeAnnotation?.typeAnnotation || null;
    }
    typeNode = typeNode || hint || null;
    const typed = membersOf(typeNode);
    const defaults = new Map();
    const names = [];
    const fromPattern = (pat) => {
      for (const p of pat.properties) {
        if (p.type !== 'Property') continue;
        const name = propName(p.key);
        if (!name) continue;
        if (!names.includes(name)) names.push(name);
        if (p.value && p.value.type === 'AssignmentPattern' && !defaults.has(name)) defaults.set(name, src(p.value.right));
      }
    };
    if (pattern) fromPattern(pattern);
    if (whole && fn.body) {
      walkAst(fn.body, (n) => {
        if (n.type === 'VariableDeclarator' && n.id?.type === 'ObjectPattern' && n.init?.type === 'Identifier' && n.init.name === whole) fromPattern(n.id);
        else if (n.type === 'MemberExpression' && !n.computed && n.object?.type === 'Identifier' && n.object.name === whole) {
          const name = propName(n.property);
          if (name && !names.includes(name)) names.push(name);
        }
      });
    }
    const seenNames = new Set();
    const props = [];
    for (const t of typed) {
      if (seenNames.has(t.name)) continue;
      seenNames.add(t.name);
      const prop = { name: t.name, type: t.type, optional: t.optional };
      if (defaults.has(t.name)) prop.default = defaults.get(t.name);
      props.push(prop);
    }
    for (const name of names) {
      if (seenNames.has(name)) continue;
      seenNames.add(name);
      const prop = { name, type: '', optional: true };
      if (defaults.has(name)) prop.default = defaults.get(name);
      props.push(prop);
    }
    return props;
  };

  const unwrap = (expr) => {
    let e = expr;
    let hint = null;
    for (let i = 0; i < 5 && e; i++) {
      if (e.type === 'ParenthesizedExpression' || e.type === 'TSAsExpression' || e.type === 'TSSatisfiesExpression' || e.type === 'TSNonNullExpression') e = e.expression;
      else if (e.type === 'ArrowFunctionExpression' || e.type === 'FunctionExpression') return { fn: e, hint };
      else if (e.type === 'CallExpression') {
        const nm = calleeName(e.callee);
        if (!HOOK_WRAPPERS.has(nm)) return null;
        const params = e.typeArguments?.params;
        if (params && !hint) hint = nm === 'forwardRef' ? params[1] || null : params[0] || null;
        e = e.arguments[0];
      } else return null;
    }
    return null;
  };

  const addCand = (local, fnInfo, range, annotation, isDefault) => {
    let hint = fnInfo.hint;
    if (!hint && annotation && annotation.type === 'TSTypeReference' && /(^|\.)(FC|FunctionComponent|VFC|ComponentType|NamedExoticComponent)$/.test(src(annotation.typeName)) && annotation.typeArguments?.params) hint = annotation.typeArguments.params[0];
    const props = extractProps(fnInfo.fn, hint);
    const takesProps = takesPropsOf(fnInfo.fn);
    cands.set(local, { local, fnName: fnInfo.fn.id?.name || null, isDefault, start: range.start, end: range.end, props, takesProps, exportNames: [], refs: [], jsxNames: [], hasJsx: false, fn: fnInfo.fn, children: false });
  };

  for (const st of program.body) {
    if (st.type === 'ExportDefaultDeclaration') {
      const d = st.declaration;
      if (d.type === 'FunctionDeclaration') addCand(d.id ? d.id.name : '*default*', { fn: d, hint: null }, d, null, true);
      else if (d.type !== 'ClassDeclaration' && d.type !== 'Identifier') {
        const u = unwrap(d);
        if (u) addCand('*default*', u, d, null, true);
      }
      continue;
    }
    const d = st.type === 'ExportNamedDeclaration' && st.declaration ? st.declaration : st;
    if (d.type === 'FunctionDeclaration' && d.id) addCand(d.id.name, { fn: d, hint: null }, d, null, false);
    else if (d.type === 'VariableDeclaration') {
      for (const dec of d.declarations) {
        if (dec.id.type !== 'Identifier' || !dec.init) continue;
        const u = unwrap(dec.init);
        if (u) addCand(dec.id.name, u, dec.init, dec.id.typeAnnotation?.typeAnnotation || null, false);
      }
    }
  }
  return cands;
}

export function sortCandidates({ mod, rel, makesElement }) {
  const renderCall = (n) => n.type === 'CallExpression' && makesElement(n.callee, RENDER_CALLS);
  const nothing = (e) => {
    const x = bare(e);
    return !x || (x.type === 'Literal' && (x.value === null || x.value === false)) || (x.type === 'Identifier' && x.name === 'undefined');
  };
  const returnsSomething = (fn) => {
    if (fn.body?.type !== 'BlockStatement') return !nothing(fn.body);
    let found = false;
    walkAst(fn.body, (n) => {
      if (found || n.type === 'FunctionDeclaration' || n.type === 'FunctionExpression' || n.type === 'ArrowFunctionExpression') return false;
      if (n.type === 'ReturnStatement' && !nothing(n.argument)) found = true;
    });
    return found;
  };
  for (const c of mod.cands.values()) {
    if (c.hasJsx || !c.fn) continue;
    walkAst(c.fn, (n) => {
      if (renderCall(n)) c.hasJsx = true;
    });
  }
  const isFunction = (e) => /^(?:ArrowFunction|Function)Expression$/.test(bare(e)?.type);
  const makesFunction = (fn) => {
    if (fn.body?.type !== 'BlockStatement') return isFunction(fn.body);
    const out = fn.body.body.filter((s) => s.type === 'ReturnStatement');
    const inner = new Set(fn.body.body.filter((s) => s.type === 'FunctionDeclaration').map((s) => s.id.name));
    return out.length === 1 && (isFunction(out[0].argument) || inner.has(bare(out[0].argument)?.name));
  };
  const drawsItself = (fn) => {
    let found = false;
    walkAst(fn.body, (n) => {
      if (found || /Function/.test(n.type)) return false;
      if (n.type === 'JSXElement' || n.type === 'JSXFragment' || renderCall(n)) found = true;
    });
    return found;
  };
  for (const c of mod.cands.values()) c.opens = Boolean(c.fn) && !drawsItself(c.fn);
  for (const [k, c] of mod.cands) {
    if (c.fn && makesFunction(c.fn)) {
      mod.cands.delete(k);
      continue;
    }
    const own = c.local === '*default*' ? c.fnName || deriveName(rel) : c.local;
    const label = PASCAL.test(own || '') ? own : c.exportNames.find((n) => PASCAL.test(n)) || own;
    if (!c.hasJsx || !PASCAL.test(label || '')) {
      mod.cands.delete(k);
      if (label && !PASCAL.test(label) && c.fn && (c.hasJsx || returnsSomething(c.fn))) mod.low.set(k, { ...c, label: pascal(label), low: true });
      else if (PASCAL.test(label || '') && c.exportNames.length) mod.bare.set(k, { ...c, label, bare: true, renders: Boolean(c.fn && returnsSomething(c.fn)) });
    } else c.label = label;
  }
}
