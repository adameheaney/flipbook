import { bare, jsxTag } from './ast.js';

const SCREEN_WRAPPERS = new Set(['Suspense', 'Fragment', 'StrictMode', 'Activity', 'ErrorBoundary', 'KeepAlive']);
export const SWITCH_MIN = 3;

export function switchReader(src, switches) {
  const isLit = (e) => {
    const x = bare(e);
    return (x?.type === 'Literal' && typeof x.value === 'string') || (x?.type === 'TemplateLiteral' && !x.expressions.length);
  };
  const keyOf = (test) => {
    const t = bare(test);
    if (t?.type !== 'BinaryExpression' || (t.operator !== '===' && t.operator !== '==')) return null;
    if (isLit(t.right) && !isLit(t.left)) return src(t.left);
    if (isLit(t.left) && !isLit(t.right)) return src(t.right);
    return null;
  };
  const screenTag = (e, depth = 0) => {
    const x = bare(e);
    if (!x || depth > 3) return null;
    if (x.type === 'JSXExpressionContainer') return screenTag(x.expression, depth);
    if (x.type !== 'JSXElement' && x.type !== 'JSXFragment') return null;
    const tag = x.type === 'JSXElement' ? jsxTag(x.openingElement.name) : null;
    if (tag && /^[A-Z]/.test(tag.root) && !SCREEN_WRAPPERS.has(tag.member || tag.root)) return tag;
    const kids = x.children.filter((c) => c.type === 'JSXElement' || c.type === 'JSXFragment' || (c.type === 'JSXExpressionContainer' && c.expression.type !== 'JSXEmptyExpression'));
    return kids.length === 1 ? screenTag(kids[0], depth + 1) : null;
  };
  const keyedGroups = (pairs) => {
    const byKey = new Map();
    for (const { key, tag } of pairs) if (key && tag) byKey.set(key, [...(byKey.get(key) || []), tag]);
    return [...byKey.values()].filter((tags) => tags.length >= SWITCH_MIN);
  };
  const logicalSwitch = (n) => {
    const pairs = (n.children || []).filter((c) => c.type === 'JSXExpressionContainer' && bare(c.expression)?.type === 'LogicalExpression' && bare(c.expression).operator === '&&').map((c) => ({ key: keyOf(bare(c.expression).left), tag: screenTag(bare(c.expression).right) }));
    for (const tags of keyedGroups(pairs)) switches.push({ pos: n.start, tags });
  };
  const returnedTag = (stmts) => {
    for (const s of stmts || []) {
      if (s.type === 'ReturnStatement') return screenTag(s.argument);
      if (s.type === 'BlockStatement') return returnedTag(s.body);
    }
    return null;
  };
  return { isLit, keyOf, screenTag, returnedTag, logicalSwitch };
}
