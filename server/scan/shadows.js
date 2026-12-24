import { PASCAL_ID, walkAst } from './ast.js';

export function shadowReader({ program, idsOf, picked, chainOf, loaded }) {
  const shadows = new Map();
  const shadow = (name, at, init) => {
    if (!PASCAL_ID.test(name)) return;
    if (!shadows.has(name)) shadows.set(name, []);
    shadows.get(name).push({ start: at.start, end: at.end, ids: typeof init === 'string' ? [init] : init ? idsOf(init, true).filter((x) => x !== name) : [] });
  };
  const shadowPattern = (p, at, init = null) => {
    if (!p) return;
    if (p.type === 'Identifier') shadow(p.name, at, init);
    else if (p.type === 'AssignmentPattern') shadowPattern(p.left, at, init || p.right);
    else if (p.type === 'ObjectPattern') {
      const from = new Map(picked(p, loaded.get(p) ?? (init ? chainOf(init) : null)));
      for (const q of p.properties) {
        const to = q.type === 'RestElement' ? q.argument : q.value.type === 'AssignmentPattern' ? q.value.left : q.value;
        shadowPattern(to, at, from.get(to.name) ?? null);
      }
    } else if (p.type === 'ArrayPattern') for (const q of p.elements) shadowPattern(q, at);
    else if (p.type === 'RestElement') shadowPattern(p.argument, at);
    else if (p.type === 'TSParameterProperty') shadowPattern(p.parameter, at);
  };
  const shadowDecls = (stmts, at) => {
    for (const s of stmts || []) {
      const d = s?.type === 'ExportNamedDeclaration' ? s.declaration : s;
      if (d?.type === 'VariableDeclaration' && d.kind !== 'var') for (const dec of d.declarations) shadowPattern(dec.id, at, dec.init);
      else if ((d?.type === 'FunctionDeclaration' || d?.type === 'ClassDeclaration') && d.id) shadow(d.id.name, at, null);
    }
  };
  walkAst(program, (n) => {
    if (n.type === 'FunctionDeclaration' || n.type === 'FunctionExpression' || n.type === 'ArrowFunctionExpression') {
      for (const q of n.params || []) shadowPattern(q, n);
      if (n.type === 'FunctionExpression' && n.id) shadow(n.id.name, n, null);
      walkAst(n.body, (x) => {
        if (x !== n.body && (x.type === 'FunctionDeclaration' || x.type === 'FunctionExpression' || x.type === 'ArrowFunctionExpression')) return false;
        if (x.type === 'VariableDeclaration' && x.kind === 'var') for (const dec of x.declarations) shadowPattern(dec.id, n, dec.init);
      });
    } else if (n.type === 'BlockStatement' || n.type === 'StaticBlock') shadowDecls(n.body, n);
    else if (n.type === 'SwitchStatement') shadowDecls(n.cases.flatMap((c) => c.consequent), n);
    else if (n.type === 'ForStatement' || n.type === 'ForInStatement' || n.type === 'ForOfStatement') shadowDecls([n.init || n.left], n);
    else if (n.type === 'CatchClause' && n.param) shadowPattern(n.param, n);
  });
  const localIds = (pos, root, seen = new Set()) => {
    const hits = (shadows.get(root) || []).filter((s) => pos >= s.start && pos < s.end);
    if (!hits.length) return null;
    if (seen.has(root) || seen.size > 20) return [];
    seen.add(root);
    const ids = hits.reduce((a, b) => (b.end - b.start < a.end - a.start ? b : a)).ids;
    return ids.flatMap((id) => localIds(pos, id, seen) ?? [id]);
  };
  return localIds;
}
