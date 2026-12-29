import fs from 'node:fs';
import path from 'node:path';
import { parseSync } from 'oxc-parser';
import { resolveFile } from '../resolveFile.js';
import { APP_PREFIX, same, isSecret, standInFor, RELINK, relinked } from './files.js';
import { frontendHome } from '../compile/packages.js';
import { svgIsComponent } from './svg.js';
import { realPath, slash } from '../paths.js';
import { listDir, readJsonShared } from '../store/files.js';

export const SWAP_ID = '\0flipbook-app-swap:';

export const SELF_ID = '\0flipbook-app-self:';
export const ORIGINAL = 'flipbook-original';
export const SHARED_WITH_REDESIGN = 'flipbook-shared';

export function replacedFrom(text, name, { app, root }) {
  const [given, wanted] = String(text || '').trim().replace(/^@app\//, '').split('#');
  const file = given ? resolveFile(path.join(app, ...slash(given).split('/'))) : null;
  const rel = file ? slash(path.relative(app, file)) : '';
  const standIn = file && !rel.startsWith('..') ? standInFor(file, { app, root }) : null;
  const secret = file && (isSecret(file, app) || isSecret(realPath(file) ?? file, app));
  if (file && !standIn && !rel.startsWith('..') && !secret && !/\.[cm]?[jt]sx?$/.test(file)) return { error: `${rel} is not a React file, so there is no code to start from. Give it a stand-in first (flipbook_guide topic "app"), then start this round again.` };
  if (!file || rel.startsWith('..') || secret) return { error: `"${given}" is not a component file in the connected app. Give its path from the app's folder, such as src/ui/Button.tsx, and #ExportName when the export is not called ${name}.` };
  const code = fs.readFileSync(standIn ?? file, 'utf8');
  const has = (n) => (n === 'default' ? /\bexport\s+default\b|\bas\s+default\b/.test(code) : namedExport(code, n));
  const name1 = wanted || (has(name) ? name : has('default') ? 'default' : '');
  if (!name1 || !/^[\w$]+$/.test(name1) || !has(name1)) return { error: `${standIn ? `The stand-in for ${rel}` : rel} does not export ${wanted || name}. Name the export after a #, as ${rel}#ExportName.` };
  return { file: rel, export: name1 };
}

export function alreadyReplaced(replaces, name, root) {
  const taken = redesigns(root).byFile.get(slash(replaces.file).toLowerCase())?.find((s) => s.export === replaces.export && s.name !== name);
  return taken ? `${taken.name} is already the approved redesign of ${replaces.file}, export ${replaces.export}. Start the round on ${taken.name} with fromCurrent to change it.` : null;
}

export function appSeed(replaces, name, { app, root }) {
  const file = path.join(app, replaces.file);
  const standIn = standInFor(file, { app, root });
  const text = fs.readFileSync(standIn ?? file, 'utf8').replace(/\r\n/g, '\n');
  const home = standIn ? null : frontendHome(root);
  let code = standIn ? text : relinked(text, file, { app, root, asPart: (at) => svgIsComponent(at, { app, home }) });
  if (replaces.export === 'default') {
    const named = defaultName(code);
    if (named === name && namedExport(code, name)) return code;
    if (named === name) code = code.replace(/\bexport\s+default\s+(?=(?:async\s+)?(?:function|class)\s)/, 'export ').replace(new RegExp(`\\bexport\\s+default\\s+${name}[ \\t]*(?:;|(?=\\n)|$)`), `export { ${name} };`);
    else if (named) code += `\nexport { ${named} as ${name} };\n`;
    else code = `${code.replace(/\bexport\s+default\s+/, `const ${name}Original = `)}\nexport { ${name}Original as ${name} };\n`;
  } else if (replaces.export !== name) code += `\nexport { ${replaces.export} as ${name} };\n`;
  return code;
}

export function appSeedFiles(replaces, name, where) {
  const styles = {};
  const standIn = standInFor(path.join(where.app, replaces.file), where);
  const code = appSeed(replaces, name, where);
  if (!standIn) return { [`${name}.tsx`]: code };
  const main = code.replace(RELINK, (whole, lead, q, spec) => {
    const at = /^\.\.?\//.test(spec) ? resolveFile(path.resolve(path.dirname(standIn), spec.split('?')[0])) : null;
    if (!at) return whole;
    if (/\.css$/i.test(at)) {
      styles[path.basename(at)] = fs.readFileSync(at, 'utf8').replace(/\r\n/g, '\n');
      return `${lead}${q}./${path.basename(at)}${q}`;
    }
    const rel = slash(path.relative(where.app, at));
    return rel.startsWith('..') ? whole : `${lead}${q}${APP_PREFIX}${rel}${q}`;
  });
  return { [`${name}.tsx`]: main, ...styles };
}

export function redesigns(root) {
  const base = path.join(root, 'components');
  const out = { byFile: new Map(), key: '' };
  for (const name of listDir(base)) {
    const spec = readJsonShared(path.join(base, name, 'spec.json'), null);
    if (spec?.status !== 'approved' || !spec.replaces?.file || spec.replaces.access) continue;
    const file = slash(spec.replaces.file).toLowerCase();
    const had = out.byFile.get(file) ?? [];
    const taken = spec.replaces.export || name;
    if (!had.some((s) => s.export === taken)) out.byFile.set(file, [...had, { name, export: taken }]);
  }
  out.key = JSON.stringify([...out.byFile]);
  return out;
}

const drawsItself = (from, swaps, root) => Boolean(from) && !path.relative(root, from).startsWith('..') && swaps.some((s) => fs.existsSync(path.join(path.dirname(from), `${s.name}.tsx`)));

export const swapId = (file) => SWAP_ID + file;

export function redesignOf(file, from, { app, root, changes }) {
  const swaps = changes.byFile.get(slash(path.relative(app, file)).toLowerCase());
  if (!swaps) return null;
  return (drawsItself(from, swaps, root) && from ? SELF_ID : SWAP_ID) + file;
}

const defaultName = (code) => code.match(/\bexport\s+default\s+(?:async\s+)?(?:function|class)\s+([\w$]+)/)?.[1] ?? code.match(/\bexport\s+default\s+([A-Za-z_$][\w$]*)[ \t]*(?:;|\n|$)/)?.[1] ?? code.match(/\b([\w$]+)\s+as\s+default\b/)?.[1] ?? null;
const namedExport = (code, n) => new RegExp(`\\bexport\\s+(?:async\\s+)?(?:function|const|let|class)\\s+${n.replace(/\$/g, '\\$')}\\b|\\bexport\\s*\\{[^}]*(?:^|[{,\\s])${n.replace(/\$/g, '\\$')}\\s*[,}]`).test(code);

const localName = (code, exported) => (exported === 'default' ? defaultName(code) : (code.match(new RegExp(`\\b([\\w$]+)\\s+as\\s+${exported.replace(/\$/g, '\\$')}\\b`))?.[1] ?? exported));

function declarationsOf(program, name) {
  const found = [];
  for (const node of program.body) {
    const inner = node.type === 'ExportNamedDeclaration' || node.type === 'ExportDefaultDeclaration' ? node.declaration : node;
    if (!inner) continue;
    if (/^(?:TSDeclareFunction|FunctionDeclaration|ClassDeclaration)$/.test(inner.type) && inner.id?.name === name) found.push({ node, id: inner.id });
    if (inner.type === 'VariableDeclaration') for (const d of inner.declarations) if (d.id.type === 'Identifier' && d.id.name === name) found.push({ node, id: d.id, alone: inner.declarations.length === 1 });
  }
  return found;
}

const FUNCTION = /Function/;
function visitNodes(node, see, { functions = true } = {}) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const n of node) visitNodes(n, see, { functions });
    return;
  }
  if (typeof node.type === 'string') {
    see(node);
    if (!functions && FUNCTION.test(node.type)) return;
  }
  for (const k in node) if (k !== 'parent' && node[k] && typeof node[k] === 'object') visitNodes(node[k], see, { functions });
}

const parsed = (file, code) => {
  const { program, errors } = parseSync(`${file}${/\.[cm]?js$/i.test(file) ? 'x' : ''}`, code);
  return errors.some((e) => e.severity === 'Error') ? null : program;
};
const rootName = (node) => {
  let at = node;
  while (at?.type === 'MemberExpression') at = at.object;
  return at?.type === 'Identifier' ? at : null;
};
const originalName = (name) => `${name}FlipbookOriginal`;
const redesignFile = (root, name) => slash(path.join(root, 'components', name, `${name}.tsx`));

function rewritten(file, code, swaps, root) {
  const program = parsed(file, code);
  if (!program) return null;
  const edits = [];
  const imports = [];
  const added = [];
  for (const s of swaps) {
    const name = localName(code, s.export);
    const found = name ? declarationsOf(program, name) : [];
    if (!found.length) return null;
    let assigned = false;
    visitNodes(program, (n) => {
      if (n.type === 'AssignmentExpression' && n.left.type === 'Identifier' && n.left.name === name) assigned = true;
    });
    if (assigned) return null;
    const rename = (id) => edits.push({ start: id.start, end: id.start + name.length, text: originalName(name) });
    imports.push(`import { ${s.name} as ${name} } from ${JSON.stringify(redesignFile(root, s.name))};`);
    for (const f of found) rename(f.id);
    for (const node of program.body) {
      const e = node.type === 'ExpressionStatement' ? node.expression : null;
      if (e?.type !== 'AssignmentExpression' || e.left.type !== 'MemberExpression') continue;
      const id = rootName(e.left);
      if (id?.name === name) rename(id);
    }
    const first = found[0].node;
    if (first.type === 'ExportDefaultDeclaration') {
      for (const f of found) edits.push({ start: f.node.start, end: f.node.declaration.start, text: '' });
      added.push(`export default ${name};`);
    } else if (first.type === 'ExportNamedDeclaration') added.push(`export { ${name} };`);
    if (first.type !== 'ExportNamedDeclaration') added.push(`export { ${originalName(name)} };`);
    added.push(`try { for (const k of Object.keys(${originalName(name)})) if (/^[A-Z]/.test(k) && !(k in ${name})) ${name}[k] = ${originalName(name)}[k]; } catch {}`);
  }
  let out = code;
  for (const e of edits.sort((a, b) => b.start - a.start)) out = out.slice(0, e.start) + e.text + out.slice(e.end);
  return `${imports.join('\n')}\n${out}\n${added.join('\n')}\n`;
}

function usedWhileLoading(code, file) {
  const program = parsed('redesign.tsx', code);
  if (!program) return true;
  const names = new Set();
  for (const node of program.body) {
    if (node.type !== 'ImportDeclaration' || !same(resolveFile(node.source.value) ?? '', file)) continue;
    for (const s of node.specifiers) names.add(s.local.name);
  }
  let used = false;
  for (const node of program.body) {
    if (node.type === 'ImportDeclaration') continue;
    visitNodes(node, (n) => {
      if (n.type === 'Identifier' && names.has(n.name)) used = true;
    }, { functions: false });
  }
  return used;
}

export function selfCode(file, { app, root, changes }) {
  const own = JSON.stringify(`${slash(file)}?${ORIGINAL}`);
  const code = fs.readFileSync(file, 'utf8');
  const hasDefault = /\bexport\s+default\b|\bas\s+default\b/.test(code);
  const swaps = changes.byFile.get(slash(path.relative(app, file)).toLowerCase()) ?? [];
  const early = swaps.some((s) => {
    try {
      const text = fs.readFileSync(redesignFile(root, s.name), 'utf8').replace(/(["'])@app\/([^"']+)\1/g, (_, q, at) => `${q}${slash(path.join(app, at))}${q}`);
      return usedWhileLoading(text, file);
    } catch {
      return true;
    }
  });
  if (early || !rewritten(file, code, swaps, root)) return `export * from ${own};\n${hasDefault ? `export { default } from ${own};\n` : ''}`;
  const shared = JSON.stringify(`${slash(file)}?${SHARED_WITH_REDESIGN}`);
  const lines = [`export * from ${shared};`];
  const named = new Set();
  for (const s of swaps) {
    named.add(s.export);
    lines.push(`export { ${originalName(localName(code, s.export))} as ${s.export} } from ${shared};`);
  }
  if (hasDefault && !named.has('default')) {
    const twin = swaps.find((s) => localName(code, s.export) === defaultName(code));
    lines.push(`export { ${twin ? originalName(defaultName(code)) : 'default'} ${twin ? 'as default ' : ''}} from ${shared};`);
  }
  return `${lines.join('\n')}\n`;
}

export function swapCode(file, { app, root, changes }) {
  const swaps = changes.byFile.get(slash(path.relative(app, file)).toLowerCase()) ?? [];
  const inPlace = rewritten(file, fs.readFileSync(file, 'utf8'), swaps, root);
  if (inPlace) return { code: inPlace, moduleType: /\.tsx?$/i.test(file) ? 'tsx' : 'jsx' };
  const original = JSON.stringify(`${slash(file)}?${ORIGINAL}`);
  const lines = [`export * from ${original};`];
  const code = fs.readFileSync(file, 'utf8');
  const hasDefault = /\bexport\s+default\b|\bas\s+default\b/.test(code);
  const main = hasDefault ? defaultName(code) : null;
  const done = new Set();
  for (const s of swaps) {
    const to = JSON.stringify(slash(path.join(root, 'components', s.name, `${s.name}.tsx`)));
    const names = [s.export];
    if (main && s.export === main) names.push('default');
    if (main && s.export === 'default' && namedExport(code, main)) names.push(main);
    for (const n of names.filter((n) => !done.has(n) && (n === s.export || !swaps.some((o) => o.export === n)))) {
      done.add(n);
      lines.push(`export { ${s.name} as ${n} } from ${to};`);
    }
  }
  if (hasDefault && !done.has('default')) lines.push(`export { default } from ${original};`);
  return { code: `${lines.join('\n')}\n`, moduleType: 'js' };
}
