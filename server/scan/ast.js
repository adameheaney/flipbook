import path from 'node:path';

export const PASCAL = /^\p{Lu}[\p{L}\p{N}]*$/u;

export const HOOK_WRAPPERS = new Set(['memo', 'forwardRef', 'observer']);

export const posix = (p) => p.split(path.sep).join('/');
export const pascal = (s) => String(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join('');
export const compact = (s) => s.replace(/\s+/g, ' ').trim();

export const KEEP_TS = new Set(['TSAsExpression', 'TSSatisfiesExpression', 'TSNonNullExpression', 'TSTypeAssertion', 'TSInstantiationExpression']);

export function walkAst(node, fn) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const c of node) walkAst(c, fn);
    return;
  }
  const t = node.type;
  if (typeof t === 'string') {
    if (t.startsWith('TS') && !KEEP_TS.has(t)) return;
    if (fn(node) === false) return;
  }
  for (const k in node) {
    if (k === 'type' || k === 'start' || k === 'end') continue;
    const v = node[k];
    if (v && typeof v === 'object') walkAst(v, fn);
  }
}

export function splitUnion(type) {
  const out = [];
  let depth = 0;
  let quote = '';
  let from = 0;
  const t = String(type || '');
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (quote) {
      if (ch === '\\') i++;
      else if (ch === quote) quote = '';
    } else if (ch === "'" || ch === '"' || ch === '`') quote = ch;
    else if ('([{<'.includes(ch)) depth++;
    else if (')]}>'.includes(ch) && t[i - 1] !== '=') depth--;
    else if (ch === '=' && t[i + 1] === '>' && depth === 0) return [t.trim()];
    else if (ch === '|' && depth === 0) {
      out.push(t.slice(from, i).trim());
      from = i + 1;
    }
  }
  out.push(t.slice(from).trim());
  return out.filter(Boolean);
}

export function takesPropsOf(fn) {
  const first = fn?.params?.[0];
  if (!first) return false;
  const base = first.type === 'AssignmentPattern' ? first.left : first;
  if (base.type === 'ObjectPattern') return base.properties.some((p) => p.type === 'Property');
  if (base.type !== 'Identifier' || !fn.body) return false;
  let used = false;
  const visit = (n, parent) => {
    if (used || !n || typeof n !== 'object') return;
    if (Array.isArray(n)) {
      for (const x of n) visit(x, parent);
      return;
    }
    if (typeof n.type === 'string' && n.type.startsWith('TS') && !KEEP_TS.has(n.type)) return;
    if (n.type === 'Identifier' && n.name === base.name) {
      const passed = parent?.type === 'JSXSpreadAttribute' || parent?.type === 'SpreadElement' || (parent?.type === 'CallExpression' && parent.arguments.includes(n));
      const key = (parent?.type === 'MemberExpression' && parent.property === n && !parent.computed) || (parent?.type === 'Property' && parent.key === n && !parent.shorthand);
      if (!passed && !key) used = true;
      return;
    }
    for (const k in n) {
      if (k === 'type' || k === 'start' || k === 'end') continue;
      const v = n[k];
      if (v && typeof v === 'object') visit(v, typeof n.type === 'string' ? n : parent);
    }
  };
  visit(fn.body, fn);
  return used;
}

export const propName = (key) => (!key ? null : key.type === 'Identifier' ? key.name : key.type === 'Literal' && typeof key.value === 'string' ? key.value : null);
export const calleeName = (c) => (!c ? '' : c.type === 'Identifier' ? c.name : c.type === 'MemberExpression' && !c.computed ? c.property?.name || '' : '');

export function loaderSpec(fn) {
  if (!fn || (fn.type !== 'ArrowFunctionExpression' && fn.type !== 'FunctionExpression')) return null;
  let body = fn.body;
  if (body && body.type === 'BlockStatement') body = body.body.length === 1 && body.body[0].type === 'ReturnStatement' ? body.body[0].argument : null;
  while (body && body.type === 'CallExpression' && body.callee?.type === 'MemberExpression' && body.callee.property?.name === 'then') body = body.callee.object;
  return body && body.type === 'ImportExpression' && body.source?.type === 'Literal' && typeof body.source.value === 'string' ? body.source.value : null;
}

export function jsxTag(nameNode) {
  if (!nameNode) return null;
  if (nameNode.type === 'JSXIdentifier') return { root: nameNode.name, member: null };
  if (nameNode.type === 'JSXMemberExpression') {
    const chain = [];
    let n = nameNode;
    while (n && n.type === 'JSXMemberExpression') {
      chain.unshift(n.property.name);
      n = n.object;
    }
    return n && n.type === 'JSXIdentifier' ? { root: n.name, member: chain[0], chain: [n.name, ...chain] } : null;
  }
  return null;
}

export function collectStrings(node, out, depth = 0) {
  if (!node || depth > 12) return;
  switch (node.type) {
    case 'Literal':
      if (typeof node.value === 'string') out.push(node.value);
      break;
    case 'TemplateLiteral':
      for (const q of node.quasis) out.push(q.value?.cooked ?? q.value?.raw ?? '');
      for (const e of node.expressions) collectStrings(e, out, depth + 1);
      break;
    case 'JSXExpressionContainer':
    case 'ParenthesizedExpression':
    case 'TSAsExpression':
    case 'TSSatisfiesExpression':
    case 'TSNonNullExpression':
      collectStrings(node.expression, out, depth + 1);
      break;
    case 'CallExpression':
      for (const a of node.arguments) collectStrings(a, out, depth + 1);
      break;
    case 'ConditionalExpression':
      collectStrings(node.consequent, out, depth + 1);
      collectStrings(node.alternate, out, depth + 1);
      break;
    case 'LogicalExpression':
    case 'BinaryExpression':
      collectStrings(node.left, out, depth + 1);
      collectStrings(node.right, out, depth + 1);
      break;
    case 'ArrayExpression':
      for (const el of node.elements) collectStrings(el, out, depth + 1);
      break;
    case 'ObjectExpression':
      for (const p of node.properties) if (p.type === 'Property') (typeof propName(p.key) === 'string' && !p.computed ? out.push(propName(p.key)) : null);
      break;
    case 'ArrowFunctionExpression':
      collectStrings(node.body, out, depth + 1);
      break;
    default:
  }
}

export function patternNames(p, out) {
  if (!p) return out;
  if (p.type === 'Identifier') out.push(p.name);
  else if (p.type === 'ObjectPattern') for (const q of p.properties) patternNames(q.type === 'RestElement' ? q.argument : q.value, out);
  else if (p.type === 'ArrayPattern') for (const q of p.elements) patternNames(q, out);
  else if (p.type === 'AssignmentPattern') patternNames(p.left, out);
  else if (p.type === 'RestElement') patternNames(p.argument, out);
  else if (p.type === 'TSParameterProperty') patternNames(p.parameter, out);
  return out;
}

export const GLOBAL_OBJECTS = new Set(['window', 'globalThis', 'self']);

export const PASCAL_ID = /^\p{Lu}/u;

export function bare(e) {
  let x = e;
  while (x && (x.type === 'ParenthesizedExpression' || x.type === 'TSAsExpression' || x.type === 'TSSatisfiesExpression' || x.type === 'TSNonNullExpression')) x = x.expression;
  return x;
}
