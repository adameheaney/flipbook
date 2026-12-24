import path from 'node:path';
import { parseSync } from 'oxc-parser';

const PRIMITIVE = { string: 'string', number: 'number', bool: 'boolean', func: '() => void', node: 'ReactNode', element: 'ReactElement', elementType: 'ElementType', object: 'object', array: 'unknown[]', any: 'unknown', symbol: 'symbol' };
const keyOf = (p) => (p?.type === 'Property' && !p.computed ? (p.key.name ?? (typeof p.key.value === 'string' || typeof p.key.value === 'number' ? String(p.key.value) : null)) : null);
const quoted = (v) => (typeof v === 'string' ? `'${v.replace(/'/g, "\\'")}'` : String(v));
const unwrap = (n) => (n && /^(?:TSAsExpression|TSSatisfiesExpression|TSNonNullExpression|ParenthesizedExpression)$/.test(n.type) ? unwrap(n.expression) : n);
const literal = (n) => {
  const v = unwrap(n);
  if (v?.type === 'Literal' && ['string', 'number', 'boolean'].includes(typeof v.value)) return v.value;
  if (v?.type === 'TemplateLiteral' && !v.expressions.length) return v.quasis[0].value.cooked;
  return undefined;
};

function typeOf(node, consts) {
  let n = unwrap(node);
  let required = false;
  if (n?.type === 'MemberExpression' && n.property.name === 'isRequired') {
    required = true;
    n = n.object;
  }
  if (n?.type === 'MemberExpression' || n?.type === 'Identifier') return { type: PRIMITIVE[n.property?.name ?? n.name] ?? '', required };
  if (n?.type !== 'CallExpression') return { type: '', required };
  const kind = n.callee.property?.name ?? n.callee.name;
  let arg = unwrap(n.arguments[0]);
  if (arg?.type === 'Identifier') arg = consts.get(arg.name) ?? arg;
  if (kind === 'arrayOf' || kind === 'objectOf') {
    const inner = typeOf(arg, consts).type || 'unknown';
    return { type: kind === 'arrayOf' ? `${/[|&]/.test(inner) ? `(${inner})` : inner}[]` : `Record<string, ${inner}>`, required };
  }
  if ((kind === 'shape' || kind === 'exact') && arg?.type === 'ObjectExpression') {
    const fields = arg.properties.map((p) => {
      const t = typeOf(p.value, consts);
      return keyOf(p) ? `${keyOf(p)}: ${t.type || 'unknown'}` : null;
    });
    return { type: `{ ${fields.filter(Boolean).join('; ')} }`, required };
  }
  if (kind === 'oneOf') {
    const from = arg?.type === 'CallExpression' && arg.callee.object?.name === 'Object' ? consts.get(unwrap(arg.arguments[0])?.name) : arg;
    const values = from?.type === 'ArrayExpression' ? from.elements.map(literal) : from?.type === 'ObjectExpression' ? from.properties.map((p) => (arg.callee.property.name === 'values' ? literal(p.value) : (keyOf(p) ?? undefined))) : [];
    return { type: values.filter((v) => v !== undefined).map(quoted).join(' | '), required };
  }
  if (kind === 'oneOfType' && arg?.type === 'ArrayExpression') return { type: [...new Set(arg.elements.map((e) => typeOf(e, consts).type).filter(Boolean))].join(' | '), required };
  return { type: '', required };
}

function variantTables(program) {
  const out = new Map();
  const visit = (n) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) {
      n.forEach(visit);
      return;
    }
    if (n.type === 'ObjectExpression') {
      const at = n.properties.find((p) => keyOf(p) === 'variants');
      const table = unwrap(at?.value);
      if (table?.type === 'ObjectExpression') {
        const preset = unwrap(n.properties.find((p) => keyOf(p) === 'defaultVariants')?.value);
        for (const p of table.properties) {
          const name = keyOf(p);
          const options = unwrap(p.value);
          if (!name || options?.type !== 'ObjectExpression') continue;
          const values = options.properties.map(keyOf).filter(Boolean);
          if (!values.length || out.has(name)) continue;
          const given = preset?.type === 'ObjectExpression' ? literal(preset.properties.find((d) => keyOf(d) === name)?.value) : undefined;
          const flag = values.every((v) => v === 'true' || v === 'false');
          out.set(name, { type: flag ? 'boolean' : values.map(quoted).join(' | '), ...(given !== undefined ? { default: typeof given === 'string' ? quoted(given) : String(given) } : {}) });
        }
      }
    }
    for (const k in n) if (k !== 'type' && n[k] && typeof n[k] === 'object') visit(n[k]);
  };
  visit(program);
  return out;
}

export function propHints(file, text) {
  if (!/\bpropTypes\b|\bdefaultProps\b|\bvariants\s*:/.test(text)) return null;
  let program;
  try {
    program = parseSync(file, text, /\.[cm]?js$/.test(path.extname(file)) ? { lang: 'jsx' } : undefined).program;
  } catch {
    return null;
  }
  const consts = new Map();
  const byName = new Map();
  const at = (name) => byName.get(name) ?? byName.set(name, { types: new Map(), defaults: new Map() }).get(name);
  const read = (name, which, value) => {
    let v = unwrap(value);
    if (v?.type === 'Identifier') v = consts.get(v.name) ?? v;
    if (v?.type !== 'ObjectExpression') return;
    for (const p of v.properties) {
      const key = keyOf(p);
      if (!key) continue;
      if (which === 'propTypes') at(name).types.set(key, typeOf(p.value, consts));
      else at(name).defaults.set(key, literal(p.value) === undefined ? text.slice(p.value.start, p.value.end).slice(0, 80) : quoted(literal(p.value)));
    }
  };
  for (const raw of program.body) {
    const node = /^Export(?:Named|Default)Declaration$/.test(raw.type) && raw.declaration ? raw.declaration : raw;
    if (node.type === 'VariableDeclaration') for (const d of node.declarations) if (d.id.type === 'Identifier' && d.init) consts.set(d.id.name, unwrap(d.init));
  }
  for (const raw of program.body) {
    const node = /^Export(?:Named|Default)Declaration$/.test(raw.type) && raw.declaration ? raw.declaration : raw;
    if (node.type === 'ClassDeclaration' && node.id) for (const m of node.body.body) if (m.static && /^(?:propTypes|defaultProps)$/.test(m.key?.name)) read(node.id.name, m.key.name, m.value);
    const e = node.type === 'ExpressionStatement' ? node.expression : null;
    if (e?.type === 'AssignmentExpression' && e.left.type === 'MemberExpression' && e.left.object.type === 'Identifier' && /^(?:propTypes|defaultProps)$/.test(e.left.property.name)) read(e.left.object.name, e.left.property.name, e.right);
  }
  return { byName, variants: variantTables(program) };
}

const VAGUE = /^(?:|unknown|any)$/;
export function improveProps(props, hints, localName) {
  if (!hints) return props;
  const own = hints.byName.get(localName) ?? { types: new Map(), defaults: new Map() };
  const out = props.map((p) => {
    const declared = own.types.get(p.name);
    const table = hints.variants.get(p.name);
    const next = { ...p };
    if (VAGUE.test(String(p.type ?? '').trim())) {
      if (declared?.type) next.type = declared.type;
      else if (table) next.type = table.type;
    }
    if (declared) next.optional = !declared.required;
    if (next.default === undefined) {
      const given = own.defaults.get(p.name) ?? (next.type === table?.type ? table?.default : undefined);
      if (given !== undefined) next.default = given;
    }
    return next;
  });
  for (const [name, t] of own.types) if (!out.some((p) => p.name === name)) out.push({ name, type: t.type, optional: !t.required, ...(own.defaults.has(name) ? { default: own.defaults.get(name) } : {}) });
  return out;
}
