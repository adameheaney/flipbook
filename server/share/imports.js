import { parseSync } from 'oxc-parser';

const plainText = (node) => (node?.type === 'Literal' ? node.value : node?.type === 'TemplateLiteral' && !node.expressions.length ? node.quasis[0].value.cooked : null);

export function importedBy(code) {
  const { program, errors } = parseSync('design.cjs', code, { sourceType: 'script' });
  if (errors.length) return null;
  const names = new Set();
  const left = [program];
  while (left.length) {
    const node = left.pop();
    if (Array.isArray(node)) {
      for (const one of node) left.push(one);
      continue;
    }
    if (!node || typeof node.type !== 'string') continue;
    if (node.type === 'ImportExpression') return null;
    if (node.type === 'Identifier') {
      if (node.name === 'require' || node.name === 'eval') return null;
      continue;
    }
    if (node.type === 'CallExpression' && node.callee.type === 'Identifier' && node.callee.name === 'require') {
      const name = node.arguments.length === 1 ? plainText(node.arguments[0]) : null;
      if (typeof name !== 'string') return null;
      names.add(name);
      continue;
    }
    for (const value of Object.values(node)) if (value && typeof value === 'object') left.push(value);
  }
  return names;
}

export const usesMotion = (modules) => Object.values(modules).some((code) => {
  const names = importedBy(code);
  return !names || [...names].some((name) => name.startsWith('motion'));
});
