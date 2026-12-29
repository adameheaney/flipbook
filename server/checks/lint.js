import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { getTokens, hasNoTokens, getRoot, repoRoot, getStandards, inScope, listDir, readJsonShared, readText, ruleItems } from '../store.js';
import { parseSync } from 'oxc-parser';
import { deadRules, withoutRules } from './deadCss.js';
import { exportNames } from '../compile/lucide.js';
import { APP_PREFIX, appTarget } from '../app/files.js';
import { installedPackage, isBare, isBuiltinName, isInstalled, moduleSpecifiers, packageNameOfSpec, sharingLookups } from '../compile/packages.js';
import { editDistance, escapeRe } from '../text.js';

let lucide;
export function lucideNames() {
  if (lucide !== undefined) return lucide;
  try {
    const dir = path.dirname(createRequire(import.meta.url).resolve('lucide-react/package.json'));
    const names = exportNames(fs.readFileSync(path.join(dir, 'dist', 'esm', 'lucide-react.mjs'), 'utf8'));
    lucide = names.size ? names.add('default') : null;
  } catch {
    lucide = null;
  }
  return lucide;
}
export const iconsReady = Promise.resolve();

export const BREAKS = new Set(['unknown-icon', 'unknown-component', 'unknown-part', 'missing-package', 'missing-app-file', 'sass-nesting', 'broken-stroke', 'does-not-compile', 'css-not-imported']);

export function brokenStroke(files) {
  const all = Object.entries(files).filter(([f]) => /\.(tsx|css)$/.test(f) && !f.endsWith('.demo.tsx'));
  const text = all.map(([, t]) => stripComments(t)).join('\n');
  const stretched = /preserveAspectRatio\s*[=:]\s*\{?\s*["'`]none["'`]/.test(text);
  const unscaled = /non-scaling-stroke/.test(text);
  const counted = /pathLength\s*[=:]/.test(text);
  const dashed = /stroke-?dasharray/i.test(text);
  if (!(stretched && unscaled && counted && dashed)) return [];
  const file = all.find(([, t]) => /non-scaling-stroke/.test(t))?.[0] || all[0][0];
  return [
    {
      file,
      rule: 'broken-stroke',
      text: 'A dashed line counted with pathLength is drawn with vector-effect: non-scaling-stroke inside an svg stretched by preserveAspectRatio="none". Its dash is then laid out in screen pixels while pathLength counts the unstretched path, so the line breaks into pieces when the svg is wider than its viewBox. Keep the stretched svg and the pathLength dash, and drop non-scaling-stroke from that line (or draw the line without a pathLength dash)',
    },
  ];
}

export const RENDER_RULES = new Set(['render-error', 'blank', 'overflow', 'overlap', 'clipped', 'truncation']);

export { isCurrentFinding, currentFindings } from './findings.js';

const stripComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');

let batch = 0;
let held = null;

export function lintBatch(fn) {
  batch++;
  try {
    return sharingLookups(fn);
  } finally {
    if (!--batch) held = null;
  }
}

function kept(key, make) {
  if (!batch) return make();
  if (!held) held = new Map();
  if (!held.has(key)) held.set(key, make());
  return held.get(key);
}

function readApproved(name, ext) {
  return readText(path.join(getRoot(), 'components', name, `${name}.${ext}`));
}

function approvedFiles(names, ext) {
  const out = new Map();
  for (const name of names) {
    const text = kept(`${ext}:${name}`, () => readApproved(name, ext));
    if (text !== null) out.set(name, text);
  }
  return out;
}

function approvedComponents() {
  return kept('names', listApproved);
}

export function listApproved() {
  const base = path.join(getRoot(), 'components');
  return listDir(base).filter((name) => {
    if (!/^[A-Z][A-Za-z0-9]*$/.test(name) || !listDir(path.join(base, name)).includes(`${name}.tsx`)) return false;
    return readJsonShared(path.join(base, name, 'spec.json'), null)?.status === 'approved';
  });
}

function withoutVars(css) {
  let out = css;
  for (let i = 0; i < 6 && /var\(/.test(out); i++) out = out.replace(/var\((?:[^()]|\([^()]*\))*\)/g, ' ');
  return out;
}

const RAW_COLOR = /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb)\([^)]*\)/g;
const RELATIVE_COLOR = /^[a-z]+\(\s*from\s+var\(/i;
const RAW_TIME = /(?<![\w.-])\d*\.?\d+m?s\b/g;
const RAW_LENGTH = /(?<![\w.#-])-?\d*\.?\d+(?:px|rem|em)\b/g;

const RESET_RULE = /[^{}]*\[class\*="ds-[\w-]+"\][^{}]*\{[^{}]*\}/g;

function importedRawValues(file, raw) {
  const css = stripComments(raw).replace(RESET_RULE, '');
  const seen = new Map();
  const note = (value) => {
    const v = value.replace(/\s+/g, ' ').trim();
    if (v && !seen.has(v)) seen.set(v, { file, rule: 'imported-raw-value', text: `Imported value ${v} has no token yet` });
  };
  for (const m of css.matchAll(/([\w-]+)\s*:\s*([^;{}]+)(?=[;}])/g)) {
    const prop = m[1].toLowerCase();
    const value = withoutVars(m[2]);
    if (/^(?:box|text|drop)-shadow$|^filter$/.test(prop)) {
      if (/#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab)\(|-?\d*\.?\d+px/.test(value) && !/^\s*(?:none|inherit|initial|unset)\s*$/.test(value)) note(m[2]);
      continue;
    }
    for (const c of value.match(RAW_COLOR) || []) if (!RELATIVE_COLOR.test(c)) note(c);
    if (/transition|animation/.test(prop)) for (const t of value.match(RAW_TIME) || []) if (!/^0m?s$/.test(t)) note(t);
    for (const b of value.match(/\b(?:cubic-bezier|steps|linear)\([^)]*\)/g) || []) note(b);
    if (/^(?:transition|animation)/.test(prop)) continue;
    for (const l of value.replace(RAW_COLOR, ' ').match(RAW_LENGTH) || []) if (!/^-?0*\.?0*(?:px|rem|em)$/.test(l) && l !== '1px') note(l);
  }
  return [...seen.values()];
}

function importedCss(file, raw, files) {
  const dead = deadRules({ name: file.split(/[\\/]/).pop().replace(/\.css$/, ''), css: raw, code: Object.entries(files).filter(([f]) => f.endsWith('.tsx')).map(([, t]) => t) });
  return { dead, raw: importedRawValues(file, withoutRules(raw, dead.rules)) };
}

export function importedRawLeft(files) {
  let count = 0;
  for (const [file, raw] of Object.entries(files)) if (file.endsWith('.css')) count += importedCss(file, raw, files).raw.length;
  return count;
}

const RULE_FINDS = 5;
const RULE_SCAN_CHARS = 200000;
const RULE_TIMEOUTS_MS = [50, 500];
const ruleScan = new vm.Script(`(() => {
  const re = new RegExp(pattern, 'g');
  const out = [];
  let m;
  while (out.length < limit && (m = re.exec(text))) {
    if (!m[0]) {
      re.lastIndex++;
      continue;
    }
    const hit = m[0].trim();
    if (hit && !out.includes(hit)) out.push(hit);
  }
  return out.join('\\u0000');
})()`);
const scanContext = vm.createContext({});
const slowPatterns = new Set();

function scanRule(pattern, text, [timeout, ...longer] = RULE_TIMEOUTS_MS) {
  Object.assign(scanContext, { pattern, text: text.slice(0, RULE_SCAN_CHARS), limit: RULE_FINDS });
  try {
    const found = String(ruleScan.runInContext(scanContext, { timeout }));
    return found ? found.split('\u0000') : [];
  } catch (e) {
    if (e?.code === 'ERR_SCRIPT_EXECUTION_TIMEOUT') return longer.length ? scanRule(pattern, text, longer) : null;
    return [];
  } finally {
    scanContext.text = '';
  }
}

export function ruleFindings(files, kind, name, standards = getStandards()) {
  const out = [];
  for (const r of standards) {
    if (!r?.check?.pattern || !inScope(kind, name)(r) || (ruleItems(r).length && !name)) continue;
    const scanned = Object.keys(files).filter((f) => /\.(?:css|tsx)$/.test(f));
    if (!scanned.length) continue;
    const title = String(r.title || r.id).trim();
    const text = r.check.message || `Breaks the rule "${title}"`;
    const slow = { file: scanned[0], rule: 'rule-pattern-slow', of: `rule:${r.id}`, text: `The check pattern of the rule "${title}" took too long to run, so the rule was not checked. Write a simpler pattern for it on the Rules page.` };
    if (slowPatterns.has(r.check.pattern)) {
      out.push(slow);
      continue;
    }
    for (const file of scanned) {
      const found = scanRule(r.check.pattern, String(files[file])) ?? scanRule(r.check.pattern, String(files[file]));
      if (!found) {
        slowPatterns.add(r.check.pattern);
        out.push({ ...slow, file });
        break;
      }
      for (const m of found) out.push({ file, rule: `rule:${r.id}`, text: `${text}: ${m.length > 80 ? `${m.slice(0, 80)}...` : m}` });
    }
  }
  return out;
}

export function exportsOf(tsx) {
  if (!tsx) return null;
  const { module, errors } = parseSync('Component.tsx', tsx);
  if (errors.length) return null;
  const entries = module.staticExports.flatMap((e) => e.entries);
  if (entries.some((e) => e.importName.kind === 'AllButDefault')) return null;
  const named = (list) => new Set(list.map((e) => (e.exportName.kind === 'Default' ? 'default' : e.exportName.name)));
  return { all: named(entries), values: named(entries.filter((e) => !e.isType)) };
}

const withoutCodeComments = (tsx) => tsx.replace(/("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\\n])*`)|\/\*[\s\S]*?\*\/|(?<![:"'`])\/\/[^\n]*/g, '$1');

const OWN_IMPORT = /^(?:@tokens|@flow|@ds\/.+|\.\/[^/]+)$/;
const inTheApp = (spec, root) => {
  const app = spec.startsWith(APP_PREFIX) ? repoRoot() : null;
  return Boolean(app && appTarget(spec.split('?')[0], { app, root, setup: {} }));
};
export function disallowedImports(tsx, root = getRoot()) {
  const ok = (spec) => OWN_IMPORT.test(spec) || inTheApp(spec, root) || isInstalled(spec, root);
  const out = new Set();
  for (const { spec, typeOnly } of moduleSpecifiers(tsx)) if (!typeOnly && !ok(spec)) out.add(spec);
  return out;
}

export function importFinding(file, from, root = getRoot()) {
  if (from.startsWith(APP_PREFIX)) return { file, rule: 'missing-app-file', text: repoRoot() ? `"${from}" is not a file of the connected app, so this cannot render. The path starts at the app's folder, with no alias` : `"${from}" needs a connected app, and this workspace has none` };
  const name = isBare(from) ? packageNameOfSpec(from) : null;
  if (name && installedPackage(from.toLowerCase(), root)) return { file, rule: 'missing-package', text: `the package "${from}" is not installed, so this cannot render. Package names are case-sensitive: did you mean "${from.toLowerCase()}"?` };
  if (isBuiltinName(from) && !(name && isInstalled(name, root))) return { file, rule: 'missing-package', text: `"${from}" is a Node.js module, which a browser does not have, so this cannot render. Do without it, or install a browser package that offers what it gives` };
  if (name) return { file, rule: 'missing-package', text: `the package "${from}" is not installed, so this cannot render: add it to the workspace's package.json and run npm install in the workspace folder` };
  return { file, rule: 'disallowed-import', text: `"${from}" is not something a design can import: it may import packages installed in the workspace or shipped with Flipbook, approved components from "@ds/<Name>/<Name>", "@tokens", "@flow" and its own files with "./"${repoRoot() ? ', and the connected app\'s own files as "@app/<path>"' : ''}` };
}

const baseName = (f) => f.split(/[\\/]/).pop();

export function cssNotImported(files, name) {
  const code = Object.entries(files).filter(([f]) => f.endsWith('.tsx')).map(([, t]) => withoutCodeComments(t)).join('\n');
  const sheets = Object.entries(files).filter(([f]) => f.endsWith('.css'));
  if (!code.trim()) return [];
  const named = (text, file) => new RegExp(`["'\`]\\./${escapeRe(baseName(file))}(?:\\?[^"'\`]*)?["'\`]`, 'i').test(text);
  const reached = new Set(sheets.filter(([f]) => named(code, f)).map(([f]) => f));
  for (let grew = true; grew; ) {
    grew = false;
    for (const [f] of sheets) {
      if (reached.has(f)) continue;
      const linked = new RegExp(`@import\\s+(?:url\\(\\s*)?["']?(?:\\./)?${escapeRe(baseName(f))}(?=["')\\s;?]|$)`, 'i');
      if (![...reached].some((r) => linked.test(stripComments(files[r])))) continue;
      reached.add(f);
      grew = true;
    }
  }
  const tsx = Object.keys(files).filter((f) => f.endsWith('.tsx') && !f.endsWith('.demo.tsx'));
  const out = [];
  for (const [file, raw] of sheets) {
    if (reached.has(file) || !stripComments(raw).trim()) continue;
    const css = baseName(file);
    const into = tsx.find((f) => baseName(f) === css.replace(/\.css$/, '.tsx')) || tsx.find((f) => baseName(f) === `${name}.tsx`) || tsx[0] || (name ? `${name}.tsx` : 'its .tsx');
    out.push({ file, rule: 'css-not-imported', text: `${css} has styles, but no .tsx of this design imports it, so none of them apply and the design is drawn unstyled. Add the line import './${css}'; at the top of ${baseName(into)}` });
  }
  return out;
}

const QUOTED = /'[^'\n]*'|"[^"\n]*"/g;

export function choicesOf(type) {
  const text = String(type || '');
  if (!/^[\s|]*$/.test(text.replace(QUOTED, '').replace(/\b(?:undefined|null)\b/g, ''))) return [];
  return (text.match(QUOTED) || []).map((q) => q.slice(1, -1));
}

function textsGiven(node) {
  if (node?.type === 'JSXExpressionContainer') return textsGiven(node.expression);
  if (node?.type === 'ConditionalExpression') return [...textsGiven(node.consequent), ...textsGiven(node.alternate)];
  return node?.type === 'Literal' && typeof node.value === 'string' ? [node.value] : [];
}

function wrongChoices(file, tsx) {
  if (!tsx.includes('@ds/')) return [];
  const { program, errors } = parseSync(file, tsx);
  if (errors.length) return [];
  const used = new Map();
  for (const n of program.body) {
    const from = n.type === 'ImportDeclaration' && /^@ds\/(\w+)\/\1$/.exec(n.source.value)?.[1];
    if (!from) continue;
    for (const s of n.specifiers) if (s.type === 'ImportSpecifier' && s.imported.name === from) used.set(s.local.name, from);
  }
  if (!used.size) return [];
  const known = new Map();
  const choicesFor = (name) => {
    if (!known.has(name)) {
      const props = readJsonShared(path.join(getRoot(), 'components', name, 'spec.json'), {})?.props;
      known.set(name, { props: Array.isArray(props) ? props : [], code: approvedFiles([name], 'tsx').get(name) || '' });
    }
    return known.get(name);
  };
  const out = new Map();
  const walk = (node) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) return node.forEach(walk);
    const name = node.type === 'JSXOpeningElement' && node.name.type === 'JSXIdentifier' && used.get(node.name.name);
    if (name) {
      const { props, code } = choicesFor(name);
      for (const a of node.attributes.slice(node.attributes.findLastIndex((x) => x.type === 'JSXSpreadAttribute') + 1)) {
        if (a.type !== 'JSXAttribute') continue;
        const choices = choicesOf(props.find((p) => p?.name === a.name.name)?.type);
        for (const v of choices.length ? textsGiven(a.value) : []) if (!choices.includes(v) && !/[&\\]/.test(v) && !code.includes(`'${v}'`) && !code.includes(`"${v}"`)) out.set(`${name} ${a.name.name} ${v}`, { file, rule: 'unknown-choice', text: `${name} has no ${a.name.name} "${v}", so it may not render or look as meant. Its spec.json lists: ${choices.join(', ')}` });
      }
    }
    for (const k in node) if (k !== 'type' && k !== 'start' && k !== 'end') walk(node[k]);
  };
  walk(program.body);
  return [...out.values()];
}

export function nearestToken(name, flat) {
  const names = flat.map((t) => t.name);
  const ending = names.filter((t) => t.endsWith(`-${name}`));
  if (ending.length === 1) return ending[0];
  let best = null;
  let score = Math.max(2, Math.floor(name.length / 4)) + 1;
  for (const t of names) {
    const d = editDistance(name, t);
    if (d < score) [best, score] = [t, d];
  }
  return best;
}

export function lintFiles(files, { kind, name, steered = false } = {}) {
  const flat = getTokens().flat;
  const known = new Set(flat.map((t) => t.name));
  const bare = hasNoTokens();
  const warnings = [];
  for (const [file, raw] of Object.entries(files)) {
    if (!file.endsWith('.css')) continue;
    const css = stripComments(raw);
    const local = new Set([...css.matchAll(/(^|[\s;{])--([\w-]+)\s*:/g)].map((m) => m[2]));

    const joined = [...new Set((css.match(/&[A-Za-z0-9_-]+/g) || []))];
    if (joined.length) warnings.push({ file, rule: 'sass-nesting', text: `${joined.slice(0, 3).join(', ')}${joined.length > 3 ? ` and ${joined.length - 3} more` : ''}: this is Sass, not CSS. Native nesting cannot join a suffix to the parent's class name, so these rules match nothing and the design is drawn unstyled. Write each class in full (".ds-name__part { ... }"), nested or at the top level; keep "&" for "&:hover", "&[data-x]" and "& .child"` });

    const unknown = new Set();
    for (const m of css.matchAll(/var\(\s*--([\w-]+)/g)) if (!known.has(m[1]) && !local.has(m[1]) && !m[1].startsWith('_')) unknown.add(m[1]);
    for (const n of unknown) {
      const near = nearestToken(n, flat);
      warnings.push({ file, rule: 'unknown-token', text: bare ? `--${n} is not defined: the workspace has no tokens. Write the value itself, or name a property of the design's own with an underscore, --_${n}` : `--${n} is not a defined token${near ? `: did you mean --${near}?` : ''}` });
    }
  }
  for (const [file, written] of Object.entries(files)) {
    if (!file.endsWith('.tsx')) continue;
    const text = withoutCodeComments(written);
    for (const from of disallowedImports(written)) warnings.push(importFinding(file, from));

    const icons = text.includes('lucide-react') ? lucideNames() : null;
    if (icons) {
      for (const m of text.matchAll(/import\s*(type\s*)?\{([^}]*)\}\s*from\s*["']lucide-react["']/g)) {
        if (m[1]) continue;
        for (const part of m[2].split(',')) {
          const name = part.trim().split(/\s+as\s+/)[0].trim();
          if (!name || name.startsWith('type ') || icons.has(name) || /^Lucide(Icon|Props)$|^IconNode$/.test(name)) continue;
          warnings.push({ file, rule: 'unknown-icon', text: `lucide-react has no icon named ${name}, so this cannot render` });
        }
      }
    }
    for (const m of text.matchAll(/import\s*\{([^}]*)\}\s*from\s*["']@ds\/(\w+)\/\2["']/g)) {
      const names = exportsOf(approvedFiles([m[2]], 'tsx').get(m[2]));
      if (!names) continue;
      const lost = m[1].split(',').map((s) => s.trim()).filter((s) => s && !s.startsWith('type ')).map((s) => s.split(/\s+as\s+/)[0]).filter((n) => !names.all.has(n));
      if (lost.length) warnings.push({ file, rule: 'unknown-part', text: `@ds/${m[2]}/${m[2]} does not export ${lost.join(', ')}, so this cannot render. It exports ${[...names.values].filter((n) => /^[A-Z]/.test(n)).join(', ') || 'no component'}` });
    }
    for (const m of text.matchAll(/from\s*["']@ds\/(\w+)\/\w+["']/g)) {
      if (fs.existsSync(path.join(getRoot(), 'components', m[1], `${m[1]}.tsx`))) continue;
      warnings.push({ file, rule: 'unknown-component', text: `There is no approved component ${m[1]} to import from "@ds/${m[1]}", so this cannot render` });
    }
    warnings.push(...wrongChoices(file, written));
  }
  warnings.push(...brokenStroke(files));
  warnings.push(...containerSelf(files));
  warnings.push(...cssNotImported(files, name));
  if (!steered && (kind === 'page' || kind === 'shell')) warnings.push(...handBuiltControls(files, approvedComponents()));
  if (kind === 'page') warnings.push(...deadDemo(files, name));
  if (kind) warnings.push(...ruleFindings(files, kind, name));
  return warnings;
}

export function deadDemo(files, name) {
  const main = files[`${name}.tsx`];
  const demo = files[`${name}.demo.tsx`];
  if (!main || !demo) return [];
  const actions = [...new Set([...withoutCodeComments(main).matchAll(/(?:^|[{;,\s])(on[A-Z]\w*)\??\s*:\s*\(/g)].map((m) => m[1]))];
  if (!actions.length) return [];
  const code = withoutCodeComments(demo);
  if (actions.some((a) => new RegExp(`\\b${a}\\b`).test(code))) return [];
  const listed = actions.slice(0, 3).join(', ') + (actions.length > 3 ? ` and ${actions.length - 3} more` : '');
  return [{ file: `${name}.demo.tsx`, rule: 'dead-demo', text: `${name} takes ${listed}, but the Demo handles none of them, so its buttons do nothing when clicked. Keep local state in the Demo and pass handlers that change it, so each action shows its result (a status changes, a note joins the list, a Toast appears). Fake it: no fetching, routing or saving` }];
}

const INPUT_TYPES = { checkbox: ['Checkbox'], radio: ['RadioGroup', 'Radio'], range: ['Slider'] };
const SKIPPED_INPUTS = new Set(['hidden', 'file', 'submit', 'reset', 'button', 'image', 'color']);
const TEXT_INPUTS = ['TextField', 'Input', 'TextInput'];

function tagAttrs(text, from) {
  let depth = 0;
  for (let i = from; i < text.length && i < from + 2000; i++) {
    const c = text[i];
    if (c === '{') depth++;
    else if (c === '}') depth--;
    else if (c === '>' && depth <= 0) return text.slice(from, i);
  }
  return text.slice(from, from + 2000);
}

function controlNames(tag, attrs) {
  const role = attrs.match(/\brole\s*=\s*\{?\s*["'`]([\w-]+)["'`]/)?.[1];
  if (tag === 'button') {
    if (role === 'switch') return ['Toggle', 'Switch'];
    if (role || /\baria-(?:expanded|haspopup|controls|pressed)\b/.test(attrs)) return [];
    return ['Button'];
  }
  if (tag === 'input') {
    const type = (attrs.match(/\btype\s*=\s*\{?\s*["'`]([\w-]+)["'`]/)?.[1] || 'text').toLowerCase();
    if (SKIPPED_INPUTS.has(type)) return [];
    if (role === 'switch') return ['Toggle', 'Switch'];
    return INPUT_TYPES[type] || TEXT_INPUTS;
  }
  return { select: ['Select'], textarea: ['TextArea', 'Textarea'], dialog: ['Dialog', 'Modal'], progress: ['ProgressBar', 'Progress'] }[tag] || [];
}

const CONTAINER_DECL = /([^{};]+)\{[^{}]*?\bcontainer-type\s*:\s*(?:inline-size|size)\b/g;

function topSelectors(block) {
  const out = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < block.length; i++) {
    const c = block[i];
    if (c === '{') {
      if (depth === 0) out.push(block.slice(start, i).trim());
      depth++;
    } else if (c === '}') {
      depth--;
      if (depth === 0) start = i + 1;
    } else if (c === ';' && depth === 0) start = i + 1;
  }
  return out;
}

export function containerSelf(files) {
  const out = [];
  for (const [file, raw] of Object.entries(files)) {
    if (!file.endsWith('.css')) continue;
    const css = stripComments(raw);
    const containers = new Set();
    for (const m of css.matchAll(CONTAINER_DECL)) for (const sel of m[1].split(',')) containers.add(sel.trim());
    if (!containers.size) continue;
    const said = new Set();
    for (const m of css.matchAll(/@container\b[^{]*\{/g)) {
      let depth = 1;
      let i = m.index + m[0].length;
      const from = i;
      for (; i < css.length && depth > 0; i++) depth += css[i] === '{' ? 1 : css[i] === '}' ? -1 : 0;
      for (const sel of topSelectors(css.slice(from, i - 1))) for (const part of sel.split(',')) {
        const name = part.trim();
        if (containers.has(name) && !said.has(name)) {
          said.add(name);
          out.push({ file, rule: 'container-self', text: `${name} is a container, but an @container rule on ${name} itself asks about the nearest container above it, not ${name}'s own width: to follow ${name}'s width, put the rule on a child of ${name}` });
        }
      }
    }
  }
  return out;
}

export function handBuiltControls(files, approved) {
  const have = new Set(approved);
  if (!have.size) return [];
  const out = [];
  for (const [file, raw] of Object.entries(files)) {
    if (!file.endsWith('.tsx') || file.endsWith('.demo.tsx')) continue;
    const text = withoutCodeComments(raw);
    const found = new Map();
    for (const m of text.matchAll(/<(button|input|select|textarea|dialog|progress)\b/g)) {
      const component = controlNames(m[1], tagAttrs(text, m.index + m[0].length)).find((n) => have.has(n));
      if (!component) continue;
      const seen = found.get(component) || { tag: m[1], count: 0 };
      seen.count += 1;
      found.set(component, seen);
    }
    for (const [component, { tag, count }] of found) {
      out.push({ file, rule: 'hand-built-control', text: `This draws its own <${tag}>${count > 1 ? ` (${count} times)` : ''} while the workspace has an approved ${component}. Import it with import { ${component} } from "@ds/${component}/${component}" and use it, unless the request asks to experiment or it lacks what this needs` });
    }
  }
  return out;
}
