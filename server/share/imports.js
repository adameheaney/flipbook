import { parseSync } from 'oxc-parser';

const plainText = (node) => (node?.type === 'Literal' ? node.value : node?.type === 'TemplateLiteral' && !node.expressions.length ? node.quasis[0].value.cooked : null);

export function importedBy(code) {
  const { program, errors } = parseSync('design.cjs', code, { sourceType: 'script' });
  if (errors.length) return null;
  const names = new Set();
  const read = (node) => {
    if (Array.isArray(node)) return node.every(read);
    if (!node || typeof node.type !== 'string') return true;
    if (node.type === 'ImportExpression') return false;
    if (node.type === 'Identifier') return node.name !== 'require' && node.name !== 'eval';
    if (node.type === 'CallExpression' && node.callee.type === 'Identifier' && node.callee.name === 'require') {
      const name = node.arguments.length === 1 ? plainText(node.arguments[0]) : null;
      if (typeof name !== 'string') return false;
      names.add(name);
      return true;
    }
    return Object.values(node).every((value) => typeof value !== 'object' || read(value));
  };
  return read(program) ? names : null;
}

export const usesMotion = (modules) => Object.values(modules).some((code) => {
  const names = importedBy(code);
  return !names || [...names].some((name) => name.startsWith('motion'));
});
