import { PASCAL_ID, bare, collectStrings, jsxTag, propName } from './ast.js';

export function routeReader() {
  const seenRoutes = new WeakSet();
  const routePathOf = (v) => {
    if (!v) return null;
    const out = [];
    collectStrings(v, out);
    return out.length ? out.join('') : null;
  };
  const routeTargets = (value) => {
    const chain = [];
    let x = bare(value);
    for (let depth = 0; x && depth < 12; depth++) {
      if (x.type === 'JSXExpressionContainer') x = bare(x.expression);
      if (x?.type !== 'JSXElement' && x?.type !== 'JSXFragment') break;
      const tag = x.type === 'JSXElement' ? jsxTag(x.openingElement.name) : null;
      if (tag && PASCAL_ID.test(tag.root)) chain.push(tag);
      const kids = x.children.filter((k) => !(k.type === 'JSXText' && !k.value.trim()) && !(k.type === 'JSXExpressionContainer' && k.expression?.type === 'JSXEmptyExpression'));
      if (kids.length !== 1) break;
      x = kids[0];
    }
    return chain;
  };
  const routeFromJsx = (el) => {
    seenRoutes.add(el);
    const spec = { path: null, index: false, targets: [], children: [] };
    for (const a of el.openingElement.attributes) {
      if (a.type !== 'JSXAttribute' || a.name.type !== 'JSXIdentifier') continue;
      const n = a.name.name;
      if (n === 'path') spec.path = routePathOf(a.value);
      else if (n === 'index') spec.index = true;
      else if (n === 'element' && a.value?.type === 'JSXExpressionContainer') spec.targets = routeTargets(a.value);
      else if (n === 'Component' && a.value?.type === 'JSXExpressionContainer' && a.value.expression?.type === 'Identifier') spec.targets = [{ root: a.value.expression.name, member: null }];
    }
    for (const c of el.children || []) if (c.type === 'JSXElement' && jsxTag(c.openingElement.name)?.root === 'Route') spec.children.push(routeFromJsx(c));
    return spec;
  };
  const routeFromObject = (o, depth = 0) => {
    const spec = { path: null, index: false, targets: [], children: [] };
    if (depth > 12) return spec;
    for (const p of o.properties) {
      if (p.type !== 'Property') continue;
      const k = propName(p.key);
      const v = bare(p.value);
      if (k === 'path') spec.path = routePathOf(v);
      else if (k === 'index') spec.index = true;
      else if (k === 'element') spec.targets = routeTargets(v);
      else if (k === 'Component' && v.type === 'Identifier') spec.targets = [{ root: v.name, member: null }];
      else if (k === 'children' && v.type === 'ArrayExpression') for (const c of v.elements) if (c && c.type === 'ObjectExpression') spec.children.push(routeFromObject(c, depth + 1));
    }
    return spec;
  };
  return { routeFromJsx, routeFromObject, seenRoutes };
}
