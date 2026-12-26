import path from 'node:path';
import { parseSync } from 'oxc-parser';

const WORTH = new RegExp([
  'module\\.exports|(?:^|[^.\\w])exports\\.|\\brequire\\s*\\(|\\bextends\\s+[\\w.]{0,60}Component\\b|Object\\.assign\\s*\\(',
  'export\\s+default\\s+(?:\\{|class\\b|styled\\b|[\\w.]{1,80}\\s*\\(|function\\s+[a-z_]|[\\w$]{1,80}\\s*;?\\s*$)',
  '(?:const|let|var)\\s+\\p{Lu}[\\p{L}\\p{N}]{0,80}\\s*(?::[^=\\n]{0,200})?=\\s*[\\w.]{1,80}\\s*(?:<[^=\\n]{0,200}>)?\\s*[(\`]',
  '^\\s*(?:export\\s*=|(?:export\\s+)?(?:namespace|module)\\s+\\p{Lu}|(?:export\\s+)?(?:let|var)\\s+\\p{Lu}[^=;\\n]{0,200}(?:;|$))',
].join('|'), 'mu');
const PASCAL = /^\p{Lu}[\p{L}\p{N}]*$/u;
const MAKER_NAME = /^(?:with|connect|create|make|use|get|mount|render|inject|build|define|setup|init)(?:[A-Z_]|$)/;
const MAKES = /^(?:with|create|make|build|define|enhance|compose|connect|hoc|styled|observer|inject)/i;
const KNOWN = /^(?:memo|forwardRef|lazy|dynamic|loadable|assign|freeze|keys|values|entries|from|of|require|cva|tv|clsx|cn|css|keyframes|parse|stringify|now|fromEntries|resolve|all|bind|call|apply|map|filter|reduce|join|split|slice|concat|toString)$/;
const NOT_VIEW = /(?:Context|Store|Slice|Api|API|Router|Client|Selector|Theme|Hook|Styles?|Variants?|Schema|Query|Mutation|Reducer|Action|Actions|Machine|Portal|Element|Root|Ref|Config|Instance|Service|Server|Map|Set|Error)$/;
const pascal = (text) => text.split(/[^\p{L}\p{N}]+/u).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join('');

const RESERVED = /^(?:in|of|for|if|do|new|let|var|const|class|default|delete|return|switch|case|this|null|true|false|function|typeof|void|with|yield|await|enum|export|import|extends|super|static|package|private|public|interface)$/;
const GENERIC = /^(?:index|main|impl|view|component|ui|styles?|default)$/i;
const SUFFIX = /[.](?:component|view|ui|container|screen|widget|element|client|server|page|block|section)$/i;
export function nameFromFile(file) {
  const parts = file.split('/');
  let base = parts.pop().replace(/\.[^.]+$/, '');
  while (SUFFIX.test(base)) base = base.replace(SUFFIX, '');
  while (GENERIC.test(base) && parts.length) base = parts.pop();
  return pascal(base.replace(/[[\]().@]/g, ' ')) || 'Component';
}

const unwrap = (n) => (n && /^(?:TSAsExpression|TSSatisfiesExpression|TSNonNullExpression|ParenthesizedExpression|TSInstantiationExpression)$/.test(n.type) ? unwrap(n.expression) : n);
const calleeName = (n) => {
  let at = unwrap(n);
  while (at?.type === 'CallExpression') at = unwrap(at.callee);
  if (at?.type === 'TaggedTemplateExpression') return calleeName(at.tag);
  if (at?.type === 'MemberExpression') return at.object.type === 'Identifier' && at.object.name === 'styled' ? 'styled' : at.property.name;
  return at?.type === 'Identifier' ? at.name : null;
};
const STYLES_FILE = /(?:^|[./])style[sd]?\.[^./]+$/i;
const styledTag = (n) => {
  const styled = (at) => at?.type === 'Identifier' && at.name === 'styled';
  for (let at = unwrap(n); at; ) {
    if (at.type === 'TaggedTemplateExpression') at = unwrap(at.tag);
    else if (at.type === 'MemberExpression') {
      if (styled(at.object)) return at.computed ? null : JSON.stringify(at.property.name);
      at = unwrap(at.object);
    } else if (at.type === 'CallExpression') {
      if (!styled(at.callee)) at = unwrap(at.callee);
      else {
        const made = unwrap(at.arguments[0]);
        return typeof made?.value === 'string' ? JSON.stringify(made.value) : made?.type === 'Identifier' && PASCAL.test(made.name) ? made.name : null;
      }
    } else return null;
  }
  return null;
};
const firstArg = (n) => {
  let at = unwrap(n);
  while (at?.type === 'CallExpression') {
    const id = at.arguments.map(unwrap).find((a) => (a?.type === 'Identifier' && PASCAL.test(a.name)) || a?.type === 'CallExpression' || /Function/.test(a?.type ?? ''));
    if (!id) return null;
    if (id.type !== 'CallExpression') return id;
    at = id;
  }
  return null;
};
const isComponentClass = (n) => /^Class(?:Declaration|Expression)$/.test(n?.type ?? '') && /(?:^|\.)(?:Pure)?Component$/.test(n.superClass?.type === 'MemberExpression' ? `${n.superClass.object.name}.${n.superClass.property.name}` : (n.superClass?.name ?? ''));

export function plainSource(file, text) {
  if (!WORTH.test(text)) return { text, via: new Map(), maybe: new Set(), renamed: false };
  let parsed;
  try {
    parsed = parseSync(file, text, /\.[cm]?js$/.test(path.extname(file)) ? { lang: 'jsx' } : undefined);
  } catch {
    return { text, via: new Map(), maybe: new Set(), renamed: false };
  }
  const { program } = parsed;
  let renamed = false;
  const ownStyled = /import\s*(?:\{[^}]*\bstyled\b[^}]*\}|styled)\s*from\s*['"](?:\.|~|#|@\/)/.test(text);
  const maybe = new Set();
  const objects = new Map();
  const edits = [];
  const added = [];
  const via = new Map();
  const exported = new Set();
  const local = new Set();
  const own = nameFromFile(file);
  const cut = (n) => text.slice(n.start, n.end);
  const assigned = new Map();
  for (const raw of program.body) {
    const d = raw.declaration ?? raw;
    const set = raw.type === 'ExpressionStatement' && raw.expression.type === 'AssignmentExpression' && raw.expression.operator === '=' && raw.expression.left.type === 'Identifier' ? raw.expression : null;
    if (set) assigned.set(set.left.name, assigned.has(set.left.name) ? null : set);
    if (raw.type === 'ExportNamedDeclaration') {
      for (const s of raw.specifiers) exported.add(s.exported.name ?? s.exported.value);
      if (raw.declaration?.id) exported.add(raw.declaration.id.name);
      for (const v of raw.declaration?.declarations ?? []) if (v.id.name) exported.add(v.id.name);
    }
    if (/^(?:Function|Class)Declaration$/.test(d.type) && d.id) local.add(d.id.name);
    if (d.type === 'VariableDeclaration') for (const v of d.declarations) if (v.id.type === 'Identifier') {
      local.add(v.id.name);
      if (unwrap(v.init)?.type === 'ObjectExpression') objects.set(v.id.name, unwrap(v.init));
    }
  }

  const classAsFunction = (node, name) => {
    const render = node.body.body.find((m) => m.type === 'MethodDefinition' && m.key.name === 'render')?.value?.body;
    if (!render) return null;
    const props = node.superTypeArguments?.params?.[0] ?? node.superTypeParameters?.params?.[0];
    const kept = node.body.body.filter((m) => m.static && /^(?:propTypes|defaultProps)$/.test(m.key?.name) && m.value).map((m) => `\n${name}.${m.key.name} = ${cut(m.value)};`).join('');
    const body = cut(render);
    for (const m of node.body.body) {
      const key = m.static && m.type === 'PropertyDefinition' ? m.key?.name : null;
      if (!key || !PASCAL.test(key) || !/Function/.test(unwrap(m.value)?.type ?? '')) continue;
      added.push(`export const ${name}${key} = ${cut(m.value)};`);
      via.set(name + key, `${exported.has(name) ? name : 'default'}.${key}`);
    }
    const taken = body.match(/const\s*(\{[^{}]*\})\s*=\s*this\.props\s*(?:;|(?=\n))/);
    const inner = taken ? body.replace(taken[0], '') : body;
    const used = taken ? null : [...new Set([...inner.matchAll(/this\.props\.(\w+)/g)].map((m) => m[1]))];
    const plainNames = used && !used.some((n) => RESERVED.test(n));
    const params = `${taken ? taken[1] : used.length && plainNames ? `{ ${used.join(', ')} }` : 'props'}${props ? `: ${cut(props)}` : ''}`;
    return { code: `function ${name}(${params}) ${inner.replace(/this\.props\.(\w+)/g, plainNames ? '$1' : 'props.$1').replace(/this\.props\b/g, 'props').replace(/this\.state\b/g, '({})').replace(/this\./g, 'self.')}`, after: kept };
  };
  const standIn = (name, value) => {
    const from = firstArg(value);
    return from?.type === 'Identifier' ? `(props) => createElement(${from.name}, props)` : null;
  };
  const asValue = (value, name) => (isComponentClass(value) ? classAsFunction(value, name)?.code : null) ?? cut(value);
  const isFunction = (value) => /^(?:ArrowFunction|Function|Class)Expression$/.test(value?.type ?? '');
  const maybeStyled = !STYLES_FILE.test(file);
  const isDefaultName = (name) => program.body.some((s) => s.type === 'ExportDefaultDeclaration' && s.declaration.name === name);
  const tagOf = (template) => {
    if (calleeName(template) === 'styled' && !ownStyled) return null;
    let tag = unwrap(template.tag);
    while (tag?.type === 'CallExpression' && tag.callee.type === 'CallExpression') tag = unwrap(tag.callee);
    const first = tag?.type === 'CallExpression' ? unwrap(tag.arguments[0]) : null;
    if (typeof first?.value === 'string' && /^[a-z][a-z\d-]*$/.test(first.value)) return JSON.stringify(first.value);
    if (first?.type === 'Identifier' && PASCAL.test(first.name)) return first.name;
    return tag?.type === 'MemberExpression' && !tag.computed ? JSON.stringify(tag.property.name) : null;
  };
  const styledCode = (made, tag) => {
    const typed = made.typeArguments ?? unwrap(made.tag ?? made.callee)?.typeArguments;
    return `(props${typed?.params?.[0] ? `: ${cut(typed.params[0])}` : ''}) => createElement(${tag}, props)`;
  };
  const flatten = (raw, node) => {
    const isDefault = program.body.some((s) => (s.type === 'ExportDefaultDeclaration' ? s.declaration.name : s.type === 'TSExportAssignment' ? s.expression.name : null) === node.id.name);
    const access = isDefault ? 'default' : raw !== node || exported.has(node.id.name) ? node.id.name : null;
    if (!access || node.body?.type !== 'TSModuleBlock') return;
    const names = node.body.body.flatMap((s) => (s.type === 'ExportNamedDeclaration' && s.declaration && !/^TS/.test(s.declaration.type) ? [s.declaration.id?.name, ...(s.declaration.declarations ?? []).map((v) => v.id.name)] : [])).filter(Boolean);
    if (names.some((n) => local.has(n) || (exported.has(n) && n !== node.id.name))) return;
    for (const n of names) {
      exported.add(n);
      local.add(n);
      if (PASCAL.test(n)) via.set(n, `${access}.${n}`);
    }
    edits.push({ start: raw.start, end: node.body.start + 1, text: '' }, { start: node.body.end - 1, end: node.body.end, text: '' });
  };
  const lateValues = (raw, node) => {
    const valueOf = (v) => (v.init || v.id.type !== 'Identifier' ? null : unwrap(assigned.get(v.id.name)?.right));
    const late = node.declarations.filter((v) => isFunction(valueOf(v)) || valueOf(v)?.type === 'CallExpression');
    if (!late.length) return;
    const lead = raw === node ? '' : 'export ';
    const rest = node.declarations.filter((v) => !late.includes(v));
    edits.push({ start: raw.start, end: raw.end, text: rest.length ? `${lead}${node.kind} ${rest.map(cut).join(', ')};` : '' });
    for (const v of late) {
      const set = assigned.get(v.id.name);
      edits.push({ start: set.start, end: set.end, text: `${lead}const ${cut(v.id)} = ${asValue(valueOf(v), v.id.name)}` });
    }
  };
  const fromObject = (object, access) => {
    for (const p of object.properties) {
      if (p.type !== 'Property' || p.computed) continue;
      const key = p.key.name ?? p.key.value;
      const value = unwrap(p.value);
      if (!PASCAL.test(key) || exported.has(key)) continue;
      if (value.type === 'Identifier' && local.has(value.name)) added.push(`export { ${value.name}${value.name === key ? '' : ` as ${key}`} };`);
      else if (/Function|Class/.test(value.type)) added.push(`export const ${key} = ${p.method ? 'function ' : ''}${cut(value)};`);
      else continue;
      exported.add(key);
      if (access) via.set(key, `${access}.${key}`);
    }
  };

  for (const raw of program.body) {
    const node = raw.declaration ?? raw;
    const isDefault = raw.type === 'ExportDefaultDeclaration';
    if (isComponentClass(node)) {
      const name = node.id && (!isDefault || PASCAL.test(node.id.name)) ? node.id.name : own;
      const made = classAsFunction(node, name);
      if (made) {
        edits.push({ start: node.start, end: node.end, text: made.code });
        if (made.after) added.push(made.after.trim());
      }
      continue;
    }
    if (isDefault && node.type === 'FunctionDeclaration' && node.id && !PASCAL.test(node.id.name) && !MAKER_NAME.test(node.id.name)) {
      edits.push({ start: node.id.start, end: node.id.end, text: own });
      renamed = true;
    }
    if (raw.type === 'TSExportAssignment' && raw.expression.type === 'Identifier') edits.push({ start: raw.start, end: raw.end, text: `export default ${raw.expression.name};` });
    if (raw.type === 'TSImportEqualsDeclaration' && raw.moduleReference.type === 'TSExternalModuleReference') edits.push({ start: raw.start, end: raw.end, text: `import ${raw.id.name} from ${JSON.stringify(raw.moduleReference.expression.value)};` });
    if (node.type === 'TSModuleDeclaration') flatten(raw, node);
    if (node.type === 'VariableDeclaration' && node.kind !== 'const' && !node.declare) lateValues(raw, node);
    if (node.type === 'VariableDeclaration') for (const v of node.declarations) {
      const init = unwrap(v.init);
      if (v.id.type === 'Identifier' && isComponentClass(init)) {
        const made = classAsFunction(init, v.id.name);
        if (made) edits.push({ start: init.start, end: init.end, text: made.code });
        continue;
      }
      if (init?.type === 'CallExpression' && calleeName(init) === 'require' && typeof init.arguments[0]?.value === 'string') {
        const names = v.id.type === 'ObjectPattern' ? `{ ${v.id.properties.filter((p) => p.type === 'Property' && p.value.type === 'Identifier').map((p) => (p.key.name === p.value.name ? p.key.name : `${p.key.name} as ${p.value.name}`)).join(', ')} }` : v.id.name;
        if (names) added.push(`import ${names} from ${JSON.stringify(init.arguments[0].value)};`);
        continue;
      }
      const piece = maybeStyled && !ownStyled && v.id.name === own && (exported.has(own) || isDefaultName(own)) ? styledTag(init) : null;
      if (piece) {
        edits.push({ start: init.start, end: init.end, text: styledCode(init, piece) });
        continue;
      }
      if (init?.type === 'TaggedTemplateExpression' && raw.type === 'ExportNamedDeclaration' && v.id.type === 'Identifier' && PASCAL.test(v.id.name)) {
        const tag = tagOf(init);
        if (!tag) continue;
        maybe.add(v.id.name);
        edits.push({ start: init.start, end: init.end, text: `(props) => createElement(${tag}, props)` });
        continue;
      }
      const made = calleeName(init);
      const base = init?.type === 'CallExpression' && made === 'assign' ? unwrap(init.arguments[0]) : null;
      if (base?.type === 'Identifier' && v.id.type === 'Identifier' && PASCAL.test(v.id.name) && local.has(base.name)) {
        edits.push({ start: init.start, end: init.end, text: base.name });
        for (const extra of init.arguments.slice(1).map(unwrap)) for (const p of extra?.properties ?? []) {
          const at = unwrap(p.value);
          if (!p.key?.name || !PASCAL.test(p.key.name) || at?.type !== 'Identifier' || !local.has(at.name)) continue;
          added.push(`export { ${at.name} as ${v.id.name}${p.key.name} };`);
          via.set(v.id.name + p.key.name, `${v.id.name}.${p.key.name}`);
        }
        continue;
      }
      if (v.id.type !== 'Identifier' || !PASCAL.test(v.id.name) || !made || NOT_VIEW.test(made) || NOT_VIEW.test(v.id.name)) continue;
      if (!MAKES.test(made)) {
        if (raw.type !== 'ExportNamedDeclaration' || init.type !== 'CallExpression' || !/^[a-z]/.test(made) || KNOWN.test(made)) continue;
        maybe.add(v.id.name);
      }
      if ((made === 'styled' && !ownStyled) || init.type !== 'CallExpression') continue;
      edits.push({ start: init.start, end: init.end, text: standIn(v.id.name, init) ?? "(props) => createElement('span', props)" });
    }
    if (isDefault) {
      const value = unwrap(node);
      const piece = ownStyled || !maybeStyled ? null : styledTag(value);
      if (piece) edits.push({ start: node.start, end: node.end, text: styledCode(value, piece) });
      else if (value.type === 'ObjectExpression') fromObject(value, 'default');
      else if (value.type === 'Identifier' && objects.has(value.name)) fromObject(objects.get(value.name), 'default');
      else if (value.type === 'CallExpression') {
        const name = calleeName(value);
        const first = unwrap(value.arguments[0]);
        if (name === 'assign' && first?.type === 'Identifier' && local.has(first.name)) {
          edits.push({ start: value.start, end: value.end, text: first.name });
          for (const extra of value.arguments.slice(1).map(unwrap)) {
            if (extra?.type !== 'ObjectExpression') continue;
            for (const p of extra.properties) {
              const key = p.key?.name;
              const at = unwrap(p.value);
              if (!key || !PASCAL.test(key) || at?.type !== 'Identifier' || !local.has(at.name) || exported.has(first.name + key)) continue;
              added.push(`export { ${at.name} as ${first.name}${key} };`);
              via.set(first.name + key, `default.${key}`);
            }
          }
        } else if (name && MAKES.test(name) && !NOT_VIEW.test(name)) {
          const from = firstArg(value);
          if (from?.type === 'Identifier' && from.name !== own && !local.has(own)) {
            edits.push({ start: raw.start, end: raw.end, text: `export default function ${own}(props) { return createElement(${from.name}, props); }` });
          } else if (from?.type === 'Identifier') edits.push({ start: value.start, end: value.end, text: from.name });
        }
      }
    }
    const e = raw.type === 'ExpressionStatement' ? raw.expression : null;
    if (e?.type !== 'AssignmentExpression' || e.left.type !== 'MemberExpression') continue;
    const to = cut(e.left);
    const value = unwrap(e.right);
    const named = /^(?:module\.)?exports\.([\w$]+)$/.exec(to)?.[1];
    if (isFunction(value) && (to === 'module.exports' || named)) {
      if (!named || named === 'default') edits.push({ start: raw.start, end: raw.end, text: `export default ${asValue(value, own)};` });
      else if (!local.has(named) && !exported.has(named)) edits.push({ start: raw.start, end: raw.end, text: `export const ${named} = ${asValue(value, named)};` });
      continue;
    }
    if (to === 'module.exports') {
      if (value.type === 'ObjectExpression') fromObject(value, null);
      else if (value.type === 'Identifier' && local.has(value.name)) added.push(`export default ${value.name};`);
    } else if (/^(?:module\.)?exports\.[A-Z]\w*$/.test(to) && value.type === 'Identifier' && local.has(value.name)) added.push(`export { ${value.name} as ${to.split('.').pop()} };`);
    else if (/^(?:module\.)?exports\.default$/.test(to) && value.type === 'Identifier') added.push(`export default ${value.name};`);
  }
  if (!edits.length && !added.length) return { text, via, maybe, renamed, parsed };
  let out = text;
  for (const e of edits.sort((a, b) => b.start - a.start)) out = out.slice(0, e.start) + e.text + out.slice(e.end);
  return { text: `${out}\n${added.join('\n')}\n`, via, maybe, renamed };
}
