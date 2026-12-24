import fs from 'node:fs';
import path from 'node:path';
import { parseSync } from 'oxc-parser';
import { resolverFor } from '../scan/resolve.js';
import { flipbookPartName } from '../scan/compounds.js';
import { composeParts, partNames, partsJsx } from './compound.js';
import { escapeRe } from '../text.js';

const SKIP_PROPS = new Set(['className', 'style', 'ref', 'key', 'as', 'asChild', 'sx', 'css', 'classNames', 'styles', 'id', 'testId', 'data-testid', 'innerRef', 'forwardedRef']);

const words = (s) => String(s).replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z])([A-Z][a-z])/g, '$1 $2').replace(/[-_.]+/g, ' ').trim().toLowerCase();
const sentence = (s) => {
  const t = String(s).trim();
  return t ? t[0].toUpperCase() + t.slice(1) : t;
};
const kebab = (s) => words(s).replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '') || 'item';
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const listText = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
const plural = (w) => (/is$/.test(w) ? `${w.slice(0, -2)}es` : /(s|x|sh|ch)$/.test(w) ? `${w}es` : /[^aeiou]y$/.test(w) ? `${w.slice(0, -1)}ies` : `${w}s`);
const article = (w) => (/^[aeiou]/i.test(w) ? 'An' : 'A');
const NUMBERS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const count = (n) => NUMBERS[n] || String(n);
const IDENT = /^[A-Za-z_$][\w$]*$/;

function parse(file, text) {
  try {
    const r = parseSync(file, text);
    return r.program?.body?.length ? r : null;
  } catch {
    return null;
  }
}

function walk(node, visit) {
  const stack = [node];
  while (stack.length) {
    const n = stack.pop();
    if (!n || typeof n !== 'object') continue;
    if (Array.isArray(n)) {
      for (let i = n.length - 1; i >= 0; i--) stack.push(n[i]);
      continue;
    }
    if (typeof n.type === 'string' && visit(n) === false) continue;
    const keys = Object.keys(n);
    for (let i = keys.length - 1; i >= 0; i--) {
      const v = n[keys[i]];
      if (v && typeof v === 'object') stack.push(v);
    }
  }
}

const unwrapExpr = (e) => {
  let x = e;
  while (x && (x.type === 'TSAsExpression' || x.type === 'TSSatisfiesExpression' || x.type === 'ParenthesizedExpression' || x.type === 'TSNonNullExpression')) x = x.expression;
  return x;
};
const keyName = (k) => (k?.type === 'Identifier' ? k.name : k?.type === 'Literal' ? String(k.value) : null);

function cleanDoc(raw) {
  const text = String(raw)
    .replace(/^\*+/, '')
    .split('\n')
    .map((l) => l.replace(/^\s*\*\s?/, '').trim())
    .filter((l) => l && !l.startsWith('@'))
    .join(' ')
    .replace(/`/g, '')
    .replace(/\s*[\u2014\u2013]\s*/g, ', ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return '';
  const first = text.split(/(?<=[.!?])\s+(?=[A-Z])/)[0];
  const out = first.length > 220 ? `${first.slice(0, 217).replace(/\s+\S*$/, '')}.` : first;
  return /[.!?]$/.test(out) ? out : `${out}.`;
}

const infoCache = new Map();
export const forgetSources = () => {
  for (const kept of [infoCache, typeCache, fileCache]) kept.clear();
};
const INFO_CACHE_SIZE = 300;
const remember = (cache, key, value, size) => {
  cache.delete(key);
  cache.set(key, value);
  while (cache.size > size) cache.delete(cache.keys().next().value);
  return value;
};

function moduleInfo(tsx) {
  const text = String(tsx || '');
  const hit = infoCache.get(text);
  return hit ? remember(infoCache, text, hit, INFO_CACHE_SIZE) : remember(infoCache, text, readInfo(text), INFO_CACHE_SIZE);
}

function readInfo(text) {
  const info = { text, aliases: new Map(), records: new Map(), consts: new Map(), propDocs: new Map(), fns: new Map(), docs: new Map(), dsUses: [], decls: new Map(), imports: new Map(), reexports: [], parts: new Map() };
  const addPart = (owner, part, local) => {
    if (!/^[A-Z]/.test(part) || !local) return;
    if (!info.parts.has(owner)) info.parts.set(owner, new Map());
    info.parts.get(owner).set(part, local);
  };
  const r = parse('Module.tsx', text);
  if (r) {
    const docs = (r.comments || []).filter((c) => c.type === 'Block' && c.value.startsWith('*')).sort((a, b) => a.end - b.end);
    const docBefore = (start) => {
      let best = null;
      for (const c of docs) {
        if (c.end > start) break;
        best = c;
      }
      return best && !text.slice(best.end, start).trim() ? cleanDoc(best.value) : '';
    };
    for (const st of r.program.body) {
      const doc = docBefore(st.start);
      const d = st.type === 'ExportNamedDeclaration' || st.type === 'ExportDefaultDeclaration' ? st.declaration : st;
      if (st.type === 'ImportDeclaration') {
        const m = /^@ds\/([A-Za-z0-9]+)\/\1$/.exec(st.source.value);
        if (m) info.dsUses.push(m[1]);
        for (const s of st.specifiers || []) {
          const imported = s.type === 'ImportDefaultSpecifier' ? 'default' : s.type === 'ImportNamespaceSpecifier' ? '*' : keyName(s.imported);
          if (s.local?.name && imported) info.imports.set(s.local.name, { source: st.source.value, imported });
        }
      }
      if (st.type === 'ExportAllDeclaration' && st.source) info.reexports.push({ source: st.source.value, names: null });
      if (st.type === 'ExportNamedDeclaration' && st.source) info.reexports.push({ source: st.source.value, names: new Map(st.specifiers.map((s) => [keyName(s.exported), keyName(s.local)])) });
      if (st.type === 'ExpressionStatement' && st.expression.type === 'AssignmentExpression') {
        const { left, right } = st.expression;
        if (left.type === 'MemberExpression' && !left.computed && left.object.type === 'Identifier' && right.type === 'Identifier') addPart(left.object.name, keyName(left.property), right.name);
      }
      if (!d) continue;
      if (st.type === 'ExportDefaultDeclaration' && /Function|Arrow|Call/.test(d.type)) {
        info.fns.set('default', d);
        if (doc) info.docs.set('default', doc);
      }
      if (d.type === 'FunctionDeclaration' && d.id) {
        info.fns.set(d.id.name, d);
        if (doc) info.docs.set(d.id.name, doc);
      }
      if (d.type === 'VariableDeclaration') {
        for (const x of d.declarations) {
          if (x.id?.type !== 'Identifier' || !x.init) continue;
          const init = unwrapExpr(x.init);
          if (/Function|Arrow|Call/.test(init.type)) {
            info.fns.set(x.id.name, init);
            if (doc) info.docs.set(x.id.name, doc);
          }
          const callee = init.type === 'CallExpression' ? init.callee : null;
          if (callee?.type === 'MemberExpression' && callee.object.name === 'Object' && keyName(callee.property) === 'assign' && init.arguments[1]?.type === 'ObjectExpression') {
            for (const p of init.arguments[1].properties) if (p.type === 'Property' && !p.computed && unwrapExpr(p.value)?.type === 'Identifier') addPart(x.id.name, keyName(p.key), unwrapExpr(p.value).name);
          }
        }
      }
    }
    walk(r.program, (n) => {
      if ((n.type === 'TSTypeAliasDeclaration' || n.type === 'TSInterfaceDeclaration') && n.id?.name && !info.decls.has(n.id.name)) info.decls.set(n.id.name, n);
      if (n.type === 'TSTypeAliasDeclaration' && n.id?.name && !info.aliases.has(n.id.name)) info.aliases.set(n.id.name, n.typeAnnotation);
      else if (n.type === 'TSInterfaceDeclaration' && n.id?.name && !info.aliases.has(n.id.name)) info.aliases.set(n.id.name, n.body);
      else if (n.type === 'VariableDeclarator' && n.id?.type === 'Identifier' && n.init) {
        const init = unwrapExpr(n.init);
        if ((init.type === 'ObjectExpression' || init.type === 'ArrayExpression') && !info.consts.has(n.id.name)) info.consts.set(n.id.name, init);
        const ann = n.id.typeAnnotation?.typeAnnotation;
        const key = ann?.type === 'TSTypeReference' && ann.typeName?.name === 'Record' ? ann.typeArguments?.params?.[0] : null;
        if (key?.type === 'TSTypeReference' && key.typeName?.type === 'Identifier' && init.type === 'ObjectExpression' && !info.records.has(key.typeName.name)) {
          const keys = init.properties.map((p) => (p.type === 'Property' && !p.computed ? keyName(p.key) : null));
          if (keys.length && keys.every((k) => k !== null)) info.records.set(key.typeName.name, keys);
        }
      } else if (n.type === 'TSPropertySignature') {
        const k = keyName(n.key);
        const doc = k ? docBefore(n.start) : '';
        if (k && doc && !info.propDocs.has(k)) info.propDocs.set(k, doc);
      }
    });
  }
  return info;
}

function literalValue(l) {
  if (!l) return undefined;
  if (l.type === 'Literal' && (typeof l.value === 'string' || typeof l.value === 'number')) return l.value;
  if (l.type === 'UnaryExpression' && l.operator === '-' && typeof l.argument?.value === 'number') return -l.argument.value;
  if (l.type === 'TemplateLiteral' && !l.expressions.length) return l.quasis[0]?.value?.cooked;
  return undefined;
}

function valuesOf(info, node, depth = 0) {
  if (!node || depth > 8) return null;
  switch (node.type) {
    case 'TSTypeAnnotation':
    case 'TSParenthesizedType':
      return valuesOf(info, node.typeAnnotation, depth + 1);
    case 'TSUnionType': {
      const out = [];
      for (const t of node.types) {
        if (t.type === 'TSUndefinedKeyword' || t.type === 'TSNullKeyword') continue;
        const v = valuesOf(info, t, depth + 1);
        if (!v) return null;
        out.push(...v);
      }
      return [...new Set(out)];
    }
    case 'TSLiteralType': {
      const v = literalValue(node.literal);
      return v === undefined ? null : [v];
    }
    case 'TSTypeReference': {
      const n = node.typeName?.type === 'Identifier' ? node.typeName.name : null;
      const a = n && info.aliases.get(n);
      const v = a && a.type !== 'TSInterfaceBody' ? valuesOf(info, a, depth + 1) : null;
      if (v) return v;
      if (n && info.records.has(n)) return info.records.get(n);
      const alias = a?.type === 'TSTypeReference' && a.typeName?.type === 'Identifier' ? a.typeName.name : null;
      return alias && info.records.has(alias) ? info.records.get(alias) : null;
    }
    case 'TSTypeOperator': {
      if (node.operator !== 'keyof') return null;
      let q = node.typeAnnotation;
      while (q?.type === 'TSParenthesizedType') q = q.typeAnnotation;
      if (q?.type === 'TSTypeQuery' && q.exprName?.type === 'Identifier') {
        const c = info.consts.get(q.exprName.name);
        if (c?.type === 'ObjectExpression') {
          const keys = c.properties.map((p) => (p.type === 'Property' && !p.computed ? keyName(p.key) : null));
          return keys.every((k) => k !== null) && keys.length ? keys : null;
        }
      }
      return null;
    }
    case 'TSIndexedAccessType': {
      let q = node.objectType;
      while (q?.type === 'TSParenthesizedType') q = q.typeAnnotation;
      if (q?.type === 'TSTypeQuery' && q.exprName?.type === 'Identifier' && node.indexType?.type === 'TSNumberKeyword') {
        const c = info.consts.get(q.exprName.name);
        if (c?.type === 'ArrayExpression') {
          const vals = c.elements.map(literalValue);
          return vals.length && vals.every((v) => v !== undefined) ? vals : null;
        }
      }
      return null;
    }
    default:
      return null;
  }
}

const typeCache = new Map();
function typeNode(text) {
  if (typeCache.has(text)) return typeCache.get(text);
  const r = parse('T.ts', `type __T = ${text};`);
  const node = r?.program.body[0]?.type === 'TSTypeAliasDeclaration' ? r.program.body[0].typeAnnotation : null;
  if (typeCache.size > 2000) typeCache.clear();
  typeCache.set(text, node);
  return node;
}

function resolveType(info, text) {
  const t = String(text || '').trim();
  if (!t) return null;
  const node = typeNode(t);
  return node ? valuesOf(info, node) : null;
}


function inferValues(info, prop) {
  const out = new Set();
  const p = escapeRe(prop);
  for (const m of info.text.matchAll(new RegExp(`\\b${p}\\s*[!=]==?\\s*['"]([\\w-]+)['"]`, 'g'))) out.add(m[1]);
  for (const m of info.text.matchAll(new RegExp(`['"]([\\w-]+)['"]\\s*[!=]==?\\s*${p}\\b`, 'g'))) out.add(m[1]);
  for (const m of info.text.matchAll(new RegExp(`\\b([A-Za-z_$][\\w$]*)\\[\\s*${p}\\s*\\]`, 'g'))) {
    const c = info.consts.get(m[1]);
    if (c?.type === 'ObjectExpression') for (const x of c.properties) if (x.type === 'Property' && !x.computed && keyName(x.key)) out.add(keyName(x.key));
  }
  return [...out];
}

const SIZE_LIKE = /^(size|density|scale|placement|orientation|align|alignment|side|position|direction|layout|width|height|gap|padding|spacing|radius|justify|elevation|weight)$/i;
const LOOK_ORDER = ['variant', 'tone', 'intent', 'appearance', 'emphasis', 'color', 'colour', 'kind', 'severity', 'status', 'look', 'theme', 'shape', 'level', 'priority', 'mode', 'type'];
const LOOK_SUFFIX = /(Variant|Tone|Intent|Appearance|Emphasis|Color|Kind|Severity|Status)$/;
const lookRank = (name) => {
  const i = LOOK_ORDER.indexOf(name.toLowerCase());
  if (i >= 0) return i;
  return LOOK_SUFFIX.test(name) ? LOOK_ORDER.length : -1;
};
const STATE_BOOLS = [
  ['checked', 'checked', 'Checked'],
  ['indeterminate', 'mixed', 'Mixed'],
  ['selected', 'selected', 'Selected'],
  ['active', 'active', 'Active'],
  ['current', 'current', 'Current'],
  ['pressed', 'pressed', 'Pressed'],
  ['expanded', 'expanded', 'Expanded'],
  ['open', 'open', 'Open'],
  ['loading', 'loading', 'Loading'],
  ['busy', 'busy', 'Busy'],
  ['pending', 'pending', 'Pending'],
  ['invalid', 'invalid', 'Invalid'],
  ['readOnly', 'read-only', 'Read only'],
  ['disabled', 'disabled', 'Disabled'],
];
const ERROR_PROPS = ['error', 'errorMessage', 'errorText'];
const OVERLAY = /modal|dialog|drawer|sheet|lightbox|overlay/i;
const WIDE = /field|input|select|textarea|combobox|search|alert|banner|callout|notice|card|panel|table|list|form|slider|progress|accordion|tabs|toast|section|editor|picker|chart|separator|divider|ratio|resizable/i;
const TEXT_NAMES = ['children', 'label', 'title', 'heading', 'text', 'name', 'content', 'message', 'description', 'subtitle', 'caption', 'hint', 'helperText', 'helpText', 'placeholder', 'tooltip', 'emptyText', 'buttonLabel', 'actionLabel'];
const PRIMARY_TEXT = ['label', 'title', 'heading', 'children', 'text', 'name', 'content', 'message', 'description'];
const TEXT_TYPE = /^\s*((React\.)?ReactNode|string|(React\.)?ReactElement|JSX\.Element|ReactChild)?\s*(\|\s*(undefined|null|string|(React\.)?ReactNode)\s*)*$/;

const FAMILIES = [
  [/modal|dialog|drawer|sheet|popover|lightbox/i, { title: 'Rename project', description: 'Everyone on the team will see the new name.', children: 'The new name shows everywhere this project appears.', long: 'Rename the spring launch project and move its files to the shared marketing folder', when: 'A focused task on top of the page.' }],
  [/alert|banner|callout|notice|toast|notification|message/i, { title: 'Changes saved', children: 'Your profile is up to date.', description: 'Your profile is up to date.', message: 'Your profile is up to date.', long: 'We could not reach the payment provider, so your card was not charged and the order is still open', when: 'A message about something that just happened.' }],
  [/checkbox|switch|toggle|radio/i, { label: 'Email me about new replies', children: 'Email me about new replies', description: 'Sent once a day, never more.', long: 'Email me when someone replies to a thread I started or mentions me in a comment', when: 'An option that can be on or off.' }],
  [/select|combobox|dropdown|listbox/i, { label: 'Team', placeholder: 'Choose a team', hint: 'Who reviews this project.', helperText: 'Who reviews this project.', description: 'Who reviews this project.', long: 'Design, research and engineering leads for every region', when: 'Picking one of a few known values.' }],
  [/field|input|textarea|search|picker|date/i, { label: 'Project name', placeholder: 'Spring launch', hint: 'Shown on the project card.', helperText: 'Shown on the project card.', description: 'Shown on the project card.', value: 'Spring launch', long: 'Spring launch campaign for the new subscription plans in every region', when: 'Asking for a short value.' }],
  [/button|action|cta|link/i, { children: 'Save changes', label: 'Save changes', title: 'Save changes', text: 'Save changes', long: 'Save changes and notify everyone on the project team', when: 'An action on a screen.' }],
  [/tooltip/i, { children: 'Copy link', content: 'Copy link', label: 'Copy link', title: 'Copy link', long: 'Copy a link to this project that anyone on the team can open', when: 'A short name for a control.' }],
  [/badge|tag|chip|pill|label|status|count/i, { children: 'Beta', label: 'Beta', text: 'Beta', long: 'Waiting for approval from finance', when: 'A short status beside a title.' }],
  [/avatar|user|profile|person|member/i, { name: 'Maya Chen', label: 'Maya Chen', title: 'Maya Chen', alt: 'Maya Chen', long: 'Maximiliana Alexandra Featherstonehaugh-Whitmore', when: 'Showing who someone is.' }],
  [/tab|menu|nav|breadcrumb|step|segment/i, { label: 'Overview', children: 'Overview', title: 'Overview', long: 'Billing and invoices for every workspace', when: 'Moving between sections.' }],
  [/empty|placeholder|zero/i, { title: 'No projects yet', description: 'Create a project to start tracking work.', children: 'Create a project to start tracking work.', long: 'No projects match these filters. Clear a filter or create a new project to start tracking work', when: 'A list with nothing in it yet.' }],
  [/card|panel|tile|section|box|item|row|group|list/i, { title: 'Monthly report', heading: 'Monthly report', label: 'Monthly report', children: 'Revenue grew 12% over last month.', description: 'Revenue grew 12% over last month.', long: 'Quarterly revenue, churn and new sign-ups across every region and product line', when: 'Grouping related content.' }],
  [/heading|title|text|paragraph|caption|prose/i, { children: 'Monthly report', title: 'Monthly report', text: 'Monthly report', long: 'Quarterly revenue, churn and new sign-ups across every region and product line', when: 'Text in the flow of a page.' }],
];
const BASE_TEXT = {
  label: 'Project settings',
  title: 'Project settings',
  heading: 'Project settings',
  children: 'Project settings',
  text: 'Project settings',
  content: 'Project settings',
  message: 'Choose who can see and edit this project.',
  description: 'Choose who can see and edit this project.',
  subtitle: 'Choose who can see and edit this project.',
  caption: 'Choose who can see and edit this project.',
  hint: 'Choose who can see and edit this project.',
  helperText: 'Choose who can see and edit this project.',
  helpText: 'Choose who can see and edit this project.',
  placeholder: 'Spring launch',
  name: 'Maya Chen',
  tooltip: 'Copy link',
  emptyText: 'Nothing here yet.',
  buttonLabel: 'Save changes',
  actionLabel: 'Save changes',
  long: 'Choose who can see, comment on and edit every page in this project',
};
const SAMPLE_LABELS = { actions: ['Rename', 'Duplicate', 'Move to folder'], tabs: ['Overview', 'Activity', 'Settings'], options: ['Design', 'Research', 'Engineering'], people: ['Maya Chen', 'Sam Ortiz', 'Priya Patel'], sections: ['Workspace', 'Projects'], account: ['Profile', 'Preferences', 'Sign out'], details: ['Maya Chen', 'Due Friday', 'In review'] };
const MORE_LABELS = { actions: ['Archive', 'Share', 'Delete'], tabs: ['Reports', 'Members', 'Billing'], options: ['Marketing', 'Sales', 'Support'], people: ['Lee Park', 'Ana Silva', 'Tom Weber'], sections: ['Workspace', 'Projects'], account: ['Profile', 'Preferences', 'Sign out'], details: ['Sam Ortiz', 'Due Monday', 'Approved'] };

const familyOf = (name) => FAMILIES.find(([re]) => re.test(name))?.[1] || {};
const textFor = (name, prop) => {
  const fam = familyOf(name);
  return fam[prop] ?? BASE_TEXT[prop] ?? (/label$/i.test(prop) ? fam.label ?? BASE_TEXT.label : /text$/i.test(prop) ? fam.children ?? BASE_TEXT.text : BASE_TEXT.label);
};

const VALUE_WHEN = [
  [/^(primary|main|cta)$/, 'The one main action of a screen or dialog.'],
  [/^(secondary)$/, 'Actions beside a primary one.'],
  [/^(tertiary|ghost|subtle|quiet|plain|text|link|minimal|bare|transparent)$/, 'Quiet actions in toolbars, lists and beside a primary.'],
  [/^(outline|outlined|bordered|stroke)$/, 'A secondary choice that still needs a clear edge.'],
  [/^(danger|destructive|error|bad|critical|negative|delete|red)$/, 'Something that removes data, or a failure.'],
  [/^(success|good|positive|ok|done|complete|green)$/, 'Something that finished well.'],
  [/^(warning|warn|caution|attention|yellow|orange)$/, 'Something that needs a look soon.'],
  [/^(serious|severe|major|urgent)$/, 'Something broken that can still be fixed.'],
  [/^(info|information|note|notice|blue)$/, 'News that needs no action yet.'],
  [/^(neutral|default|normal|base|gray|grey|standard|regular)$/, 'Everyday use with no extra meaning.'],
  [/^(accent|brand|highlight|featured|emphasis|primary-soft)$/, 'Drawing the eye to one thing on the screen.'],
  [/^(soft|tinted|muted|light|weak)$/, 'A calmer look on busy screens.'],
  [/^(solid|filled|strong|bold|dark|contrast|inverse|inverted)$/, 'The strongest look, on a plain background.'],
  [/^(elevated|raised|floating|shadow)$/, 'Floating above the page.'],
  [/^(flat|inset|sunken)$/, 'Sitting flush in the page.'],
  [/^(new)$/, 'Something added since the last visit.'],
  [/^(open|todo|to-do|pending|draft|in-progress|progress|running|queued)$/, 'Work that is still in progress.'],
  [/^(closed|archived|inactive|disabled|off)$/, 'Something no longer in use.'],
];
const whenFor = (prop, value) => VALUE_WHEN.find(([re]) => re.test(String(value).toLowerCase()))?.[1] || `Content that calls for the ${words(value)} ${words(prop)}.`;

const NAME_DESC = {
  value: 'The current value, when controlled.',
  defaultValue: 'The starting value, when uncontrolled.',
  checked: 'Whether it is checked, when controlled.',
  defaultChecked: 'Whether it starts checked, when uncontrolled.',
  open: 'Whether it is open, when controlled.',
  defaultOpen: 'Whether it starts open, when uncontrolled.',
  onChange: 'Called with the new value.',
  onValueChange: 'Called with the new value.',
  onCheckedChange: 'Called when it is checked or unchecked.',
  onOpenChange: 'Called when it opens or closes.',
  onClose: 'Called when it closes.',
  onClick: 'Called on click.',
  disabled: 'Turns off interaction.',
  loading: 'Shows that work is in progress.',
  busy: 'Shows that work is in progress.',
  label: 'The visible label.',
  children: 'The content.',
  title: 'The title.',
  description: 'Supporting text under the title or label.',
  hint: 'Help text.',
  placeholder: 'Shown while it is empty.',
  error: 'An error message; marks it invalid.',
  icon: 'An icon shown with the content.',
  size: 'The size.',
  variant: 'The visual style.',
  tone: 'The tone, by meaning.',
  required: 'Marks it as required.',
  readOnly: 'Shows the value without letting it change.',
  selected: 'Whether it is selected.',
  invalid: 'Marks it as invalid.',
  href: 'Turns it into a link to this address.',
};

function propDescription(p, info, values) {
  const doc = info.propDocs.get(p.name);
  if (doc) return doc;
  if (NAME_DESC[p.name]) return NAME_DESC[p.name];
  const m = /^on([A-Z]\w*)$/.exec(p.name);
  if (m) return `Called on ${words(m[1])}.`;
  if (values?.length) return `One of ${listText(values.map(String))}.`;
  return `${sentence(words(p.name))}.`;
}

function parseDefault(d) {
  if (d === undefined || d === null) return undefined;
  if (typeof d !== 'string') return d;
  const t = d.trim();
  if (!t || t === 'undefined') return undefined;
  const q = /^(['"`])(.*)\1$/.exec(t);
  if (q) return q[2];
  try {
    return JSON.parse(t);
  } catch {
    return undefined;
  }
}

function inferType(p) {
  const d = parseDefault(p.default);
  if (typeof d === 'boolean') return 'boolean';
  if (typeof d === 'number') return 'number';
  if (typeof d === 'string') return 'string';
  if (p.name === 'children') return 'ReactNode';
  if (/^on[A-Z]/.test(p.name)) return '() => void';
  if (/^(disabled|required|readOnly|checked|hidden|autoFocus|multiple|open|selected|loading|busy|invalid|indeterminate)$/.test(p.name) || /^(is|has|show|hide)[A-Z]/.test(p.name)) return 'boolean';
  if (/^(placeholder|title|name|href|type|label|alt|src|target|rel|role|value|defaultValue|tabIndex)$/.test(p.name)) return p.name === 'tabIndex' ? 'number' : 'string';
  return 'unknown';
}

function bodyText(info, name) {
  const fn = info.fns.get(name) || info.fns.get('default');
  if (!fn) return info.text;
  const slice = (f) => info.text.slice((f.body || f).start, (f.body || f).end);
  const own = slice(fn);
  const inner = [...new Set([...own.matchAll(/<([A-Z][\w$]*)/g)].map((m) => m[1]))].filter((t) => t !== name && info.fns.has(t));
  return [own, ...inner.map((t) => slice(info.fns.get(t)))].join('\n');
}

const usable = (s) => typeof s === 'string' && /[A-Za-z]/.test(s) && s.length <= 80 && !/[{}<>]/.test(s) && !/^[a-z0-9]+(-[a-z0-9]+)+$/.test(s);

function commonText(usages, prop, filter = () => true) {
  const tally = new Map();
  for (const u of usages || []) {
    if (!filter(u)) continue;
    const v = prop === 'children' ? u.children ?? u.props?.children ?? u.nested : u.props?.[prop];
    if (usable(v)) tally.set(v, (tally.get(v) || 0) + 1);
  }
  let best = null;
  let n = 0;
  for (const [v, c] of tally) if (c > n) [best, n] = [v, c];
  return best;
}

const HINTS = new WeakMap();
const SAMPLE_SKIP = /^(trigger|anchor|target|as|asChild|ref|key|className|style)$/;

function uniqueIds() {
  const seen = new Set();
  return (id) => {
    let out = id;
    let i = 2;
    while (seen.has(out)) out = `${id}-${i++}`;
    seen.add(out);
    return out;
  };
}

function pseudoStates(css, tsx) {
  const text = String(css || '');
  const tw = (v) => new RegExp(`(?:^|[\\s"'\`])(?:[\\w-]+:)*${v}:[\\w\\[-]`).test(String(tsx || ''));
  const out = [];
  if (/:hover\b/.test(text) || tw('hover')) out.push({ id: 'hover', label: 'Hover', via: { pseudo: 'hover' } });
  if (/:focus-visible\b/.test(text) || tw('focus-visible')) out.push({ id: 'focus', label: 'Focus', via: { pseudo: 'focus-visible' } });
  else if (/:focus-within\b/.test(text) || tw('focus-within')) out.push({ id: 'focus', label: 'Focus', via: { pseudo: 'focus-within' } });
  if (/:active\b/.test(text) || tw('active')) out.push({ id: 'pressed', label: 'Mouse down', via: { pseudo: 'active' } });
  return out;
}

const elementOnly = (t) => /ReactElement|JSX\.Element/.test(String(t)) && !/ReactNode|string/.test(String(t));
const NO_TEXT_TAG = /^(input|img|br|hr|area|col|embed|source|track|wbr|meta|link|textarea|select|svg|video|audio|iframe|canvas|object|picture)$/;
const NO_TEXT_EL = /^HTML(Input|Image|TextArea|Select|Video|Audio|IFrame|Canvas|BR|HR|Embed|Object)Element$/;
const HTML_PROPS = /^(ComponentProps|ComponentPropsWithRef|ComponentPropsWithoutRef|HTMLAttributes|HTMLProps|AllHTMLAttributes|DetailedHTMLProps|PropsWithChildren|[A-Z][A-Za-z]*HTMLAttributes)$/;

function refParts(node) {
  const e = node.type === 'TSTypeReference' ? node.typeName : node.expression;
  const name = e?.type === 'Identifier' ? e.name : e?.type === 'TSQualifiedName' ? e.right?.name : e?.type === 'MemberExpression' ? keyName(e.property) : null;
  return { name, args: node.typeArguments?.params || node.typeParameters?.params || [] };
}

function paramType(fn) {
  const param = fn?.params?.[0];
  return param?.typeAnnotation?.typeAnnotation || (param?.type === 'AssignmentPattern' ? param.left?.typeAnnotation?.typeAnnotation : null);
}

function htmlText(info, node, seen) {
  if (!node || seen.size > 12) return false;
  if (node.type === 'TSParenthesizedType') return htmlText(info, node.typeAnnotation, seen);
  if (node.type === 'TSIntersectionType') return node.types.some((t) => htmlText(info, t, seen));
  if (node.type !== 'TSTypeReference' && node.type !== 'TSInterfaceHeritage' && node.type !== 'TSClassImplements') return false;
  const { name, args } = refParts(node);
  if (!name) return false;
  if (name === 'Omit') return !(valuesOf(info, args[1]) || []).includes('children') && htmlText(info, args[0], seen);
  if (name === 'PropsWithChildren') return true;
  if (HTML_PROPS.test(name) && !/^(Input|Img|Textarea|Select|Video|Audio|Iframe|Canvas|Embed|Object|Source|Track)HTMLAttributes$/.test(name)) {
    const a = args[0];
    if (a?.type === 'TSLiteralType' && typeof a.literal?.value === 'string') return !NO_TEXT_TAG.test(a.literal.value);
    if (a?.type === 'TSTypeReference') return !NO_TEXT_EL.test(refParts(a).name || '');
    if (a?.type === 'TSTypeQuery') {
      const target = a.exprName?.type === 'Identifier' ? a.exprName.name : null;
      if (!target || seen.has(`typeof ${target}`)) return false;
      seen.add(`typeof ${target}`);
      return htmlText(info, paramType(info.fns.get(target)), seen);
    }
    return !a;
  }
  if (seen.has(name)) return false;
  seen.add(name);
  const d = info.decls.get(name);
  if (d?.type === 'TSTypeAliasDeclaration') return htmlText(info, d.typeAnnotation, seen);
  if (d?.type === 'TSInterfaceDeclaration') return !d.body.body.some((m) => keyName(m.key) === 'children') && (d.extends || []).some((h) => htmlText(info, h, seen));
  return false;
}

function inheritsChildren(info, name, body) {
  const fn = info.fns.get(name) || info.fns.get('default');
  const ann = paramType(fn);
  return !!ann && /\{\s*\.\.\.\s*[A-Za-z_$][\w$]*\s*\}/.test(body) && htmlText(info, ann, new Set());
}

const HOLDS_TEXT = /(?:Label|Button|Toggle|Link|Badge|Tag|Chip|Ratio|Title|Heading|Text)$/;

function spreadsOnPackage(info, name) {
  let found = false;
  walk(info.fns.get(name) || info.fns.get('default'), (n) => {
    if (n.type !== 'JSXElement' || n.children.length || !n.openingElement.attributes.some((a) => a.type === 'JSXSpreadAttribute')) return;
    const root = info.imports.get(String(jsxName(n.openingElement.name)).split('.')[0]);
    if (root && !/^[.@~#]\/|^@(?:app|ds)\//.test(root.source)) found = true;
  });
  return found;
}

const passesChildren = (info, name, usages) => (HOLDS_TEXT.test(name) || (usages || []).some((u) => u.children !== undefined || u.nested !== undefined)) && spreadsOnPackage(info, name);

function slottedProps(info, name) {
  const out = new Set();
  const nameOf = (e) => {
    const x = unwrapExpr(e);
    return x?.type === 'Identifier' ? x.name : x?.type === 'MemberExpression' && !x.computed && x.object.name === 'props' ? keyName(x.property) : null;
  };
  walk(info.fns.get(name) || info.fns.get('default'), (n) => {
    if (n.type !== 'JSXElement') return;
    const attr = (k) => n.openingElement.attributes.find((a) => a.type === 'JSXAttribute' && a.name?.name === k);
    const asChild = attr('asChild');
    const render = attr('render');
    if (render?.value?.type === 'JSXExpressionContainer') out.add(nameOf(render.value.expression));
    if (!(asChild && (asChild.value === null || unwrapExpr(asChild.value.expression)?.value === true)) && !/^Slot(\.Root)?$/.test(jsxName(n.openingElement.name))) return;
    const kids = n.children.filter((c) => c.type !== 'JSXText' || c.value.trim());
    if (kids.length === 1 && kids[0].type === 'JSXExpressionContainer') out.add(nameOf(kids[0].expression));
  });
  out.delete(null);
  return out;
}

function compoundPart(info, name) {
  const entries = [...(info.parts.get(name) || [])];
  const pick = entries.find(([p]) => p === 'Item') || entries.find(([p]) => /Item|Tab|Panel|Option|Row|Step|Entry/.test(p));
  const fn = pick && info.fns.get(pick[1]);
  return fn && /Function|Arrow/.test(fn.type) ? { part: pick[0], local: pick[1], fn } : null;
}

const HIDDEN_ATTR = /^(aria-|data-)|^(key|id|ref|role|className|class|style|htmlFor|tabIndex)$|^on[A-Z]/;
const HIDDEN_KEY = /^(aria-|data-)|^(role|title|alt|id|key)$/;
const HANDLER_KEY = /^on[A-Z]/;
const HANDLER_CALLS = /^(useCallback|useEffect|useLayoutEffect|useInsertionEffect|addEventListener|setTimeout|setInterval|requestAnimationFrame|queueMicrotask)$/;
const FUNCTION_TYPES = new Set(['ArrowFunctionExpression', 'FunctionExpression', 'FunctionDeclaration']);

function showsAsText(info, name, prop) {
  let fn = info.fns.get(name) || info.fns.get('default');
  for (let i = 0; i < 4 && fn?.type === 'CallExpression'; i++) fn = fn.arguments.map(unwrapExpr).find((a) => /Function|Call/.test(a?.type || ''));
  const param = fn?.params?.[0];
  if (!param || !fn.body) return true;
  const base = param.type === 'AssignmentPattern' ? param.left : param;
  const names = new Set();
  const wholes = new Set();
  const fromPattern = (pat) => {
    let named = false;
    for (const p of pat.properties || []) {
      if (p.type === 'RestElement' && p.argument?.type === 'Identifier') wholes.add(p.argument.name);
      if (p.type !== 'Property' || keyName(p.key) !== prop) continue;
      named = true;
      const v = p.value?.type === 'AssignmentPattern' ? p.value.left : p.value;
      if (v?.type === 'Identifier') names.add(v.name);
    }
    if (named) for (const p of pat.properties || []) if (p.type === 'RestElement' && p.argument?.type === 'Identifier') wholes.delete(p.argument.name);
  };
  if (base.type === 'ObjectPattern') fromPattern(base);
  else if (base.type === 'Identifier') wholes.add(base.name);
  else return true;
  const tagOf = (opening) => {
    const el = opening?.name;
    return el?.type === 'JSXIdentifier' ? el.name : el ? 'Part' : '';
  };
  const isRef = (n, parent) => {
    if (n.type === 'MemberExpression' && !n.computed && n.object?.type === 'Identifier' && wholes.has(n.object.name) && keyName(n.property) === prop) return true;
    if (n.type === 'Identifier' && wholes.has(n.name) && parent?.type === 'JSXSpreadAttribute') return true;
    if (n.type !== 'Identifier' || !names.has(n.name)) return false;
    if (parent?.type === 'MemberExpression' && parent.property === n && !parent.computed) return false;
    if (parent?.type === 'Property' && parent.key === n && (!parent.shorthand || parent.value !== n)) return false;
    return true;
  };
  const ownerOf = (up, n) => {
    if (up.type === 'Property' && up.value === n) return HANDLER_KEY.test(keyName(up.key) || '') ? 'test' : null;
    if (up.type === 'CallExpression' && up.arguments.includes(n)) {
      const c = up.callee;
      const nm = c?.type === 'Identifier' ? c.name : c?.type === 'MemberExpression' ? keyName(c.property) : '';
      return HANDLER_CALLS.test(nm || '') ? 'test' : null;
    }
    if (up.type === 'VariableDeclarator') return 'test';
    return null;
  };
  const verdict = (chain) => {
    for (let i = chain.length - 1; i > 0; i--) {
      const n = chain[i];
      const up = chain[i - 1];
      if (FUNCTION_TYPES.has(n.type) && up.type !== 'JSXExpressionContainer') {
        if (n === fn) return 'shown';
        const v = ownerOf(up, n);
        if (v) return v;
        continue;
      }
      if (up.type === 'JSXSpreadAttribute') return /^[a-z]/.test(tagOf(chain[i - 2])) || !tagOf(chain[i - 2]) ? 'hidden' : 'shown';
      if (up.type === 'JSXExpressionContainer') {
        const host = chain[i - 2];
        if (host?.type === 'JSXElement' || host?.type === 'JSXFragment') return 'shown';
        if (host?.type === 'JSXAttribute') {
          const attr = host.name?.type === 'JSXIdentifier' ? host.name.name : host.name?.name?.name || '';
          const tag = tagOf(chain[i - 3]);
          if (attr === 'children') return 'shown';
          return /^[a-z]/.test(tag) || !tag || HIDDEN_ATTR.test(attr) ? 'hidden' : 'shown';
        }
        return 'hidden';
      }
      if ((n.type === 'JSXElement' || n.type === 'JSXFragment') && (up.type === 'JSXElement' || up.type === 'JSXFragment')) continue;
      if (up.type === 'Property' && up.value === n && HIDDEN_KEY.test(keyName(up.key) || '')) return 'hidden';
      if ((up.type === 'ConditionalExpression' || up.type === 'IfStatement') && up.test === n) return 'test';
      if (up.type === 'LogicalExpression' && up.left === n && up.operator === '&&') return 'test';
      if ((up.type === 'BinaryExpression' && up.operator !== '+') || up.type === 'UnaryExpression') return 'test';
      if (up.type === 'VariableDeclarator') {
        if (up.init === n && up.id?.type === 'Identifier') return { alias: up.id.name };
        return 'test';
      }
      if (up.type === 'ReturnStatement') {
        let k = i - 2;
        while (k >= 0 && !FUNCTION_TYPES.has(chain[k].type)) k--;
        if (k < 0) return 'test';
        if (chain[k] === fn) return 'shown';
        i = k + 1;
        continue;
      }
      if (FUNCTION_TYPES.has(up.type) && up.body === n) continue;
      if (/Statement$|Declaration$/.test(up.type) || FUNCTION_TYPES.has(up.type)) return 'test';
    }
    return 'test';
  };
  const seenAlias = new Set();
  for (let round = 0; round < 4; round++) {
    let grew = false;
    let shown = false;
    const visit = (n, chain) => {
      if (shown || !n || typeof n !== 'object') return;
      if (Array.isArray(n)) {
        for (const x of n) visit(x, chain);
        return;
      }
      if (typeof n.type !== 'string') return;
      if (n.type === 'VariableDeclarator' && n.id?.type === 'ObjectPattern' && n.init?.type === 'Identifier' && wholes.has(n.init.name)) fromPattern(n.id);
      const parent = chain[chain.length - 1];
      const next = [...chain, n];
      if (isRef(n, parent)) {
        const v = verdict(next);
        if (v === 'shown') shown = true;
        else if (v && typeof v === 'object' && !seenAlias.has(v.alias)) {
          seenAlias.add(v.alias);
          names.add(v.alias);
          grew = true;
        }
        return;
      }
      for (const k of Object.keys(n)) {
        if (k === 'type' || k === 'start' || k === 'end' || /^type(Annotation|Arguments|Parameters)$/.test(k)) continue;
        const v = n[k];
        if (v && typeof v === 'object') visit(v, next);
      }
    };
    visit(fn.body, [fn]);
    if (shown) return true;
    if (!grew) return false;
  }
  return false;
}

function declaredProps(info, name) {
  const out = new Map();
  const read = (node, seen) => {
    switch (node?.type) {
      case 'TSParenthesizedType':
      case 'TSTypeAliasDeclaration':
        read(node.typeAnnotation, seen);
        return;
      case 'TSIntersectionType':
        for (const t of node.types) read(t, seen);
        return;
      case 'TSInterfaceDeclaration':
        for (const h of node.extends || []) if (h.expression?.type === 'Identifier') named(h.expression.name, seen);
        read({ type: 'TSTypeLiteral', members: node.body.body }, seen);
        return;
      case 'TSTypeLiteral':
        for (const m of node.members) {
          const name = m.type === 'TSPropertySignature' && !m.computed ? keyName(m.key) : null;
          const t = m.typeAnnotation?.typeAnnotation;
          const method = m.type === 'TSMethodSignature' && !m.computed ? keyName(m.key) : null;
          if (method) out.set(method, { name: method, type: arrowType(info.text.slice(m.key.end, m.end).replace(/^\s*\?/, '').replace(/[;,]\s*$/, '')), optional: Boolean(m.optional) });
          if (name && t) out.set(name, { name, type: info.text.slice(t.start, t.end), optional: Boolean(m.optional) });
        }
        return;
      case 'TSTypeReference':
        named(refParts(node).name, seen);
    }
  };
  const named = (name, seen) => {
    const decl = name && !seen.has(name) ? info.decls.get(name) : null;
    if (decl) read(decl, new Set([...seen, name]));
  };
  const own = info.fns.has(name) ? paramType(info.fns.get(name)) : null;
  if (own && !/^TS(Any|Unknown)Keyword$/.test(own.type)) read(own, new Set());
  else named('Props', new Set());
  return out;
}

function withDeclared(scanned, info, name) {
  if (!scanned.length || scanned.some((p) => p?.type)) return scanned;
  const declared = declaredProps(info, name);
  if (!declared.size) return scanned;
  const known = new Set(scanned.map((p) => p?.name));
  return [...scanned.map((p) => (declared.has(p?.name) ? { ...p, ...declared.get(p.name) } : p)), ...[...declared.values()].filter((p) => !known.has(p.name))];
}

function partSpecs(info, name, parts) {
  return parts.map((part) => {
    const own = flipbookPartName(name, part);
    const description = info.docs.get(own);
    const props = withDeclared(part.props || [], info, own)
      .filter((p) => typeof p?.name === 'string' && !SKIP_PROPS.has(p.name) && !/^(aria|data)-/.test(p.name))
      .map((p) => ({ name: p.name, type: String(p.type || '').trim() || inferType(p), description: propDescription(p, info, null), ...(p.default !== undefined && p.default !== null && String(p.default).trim() !== '' ? { default: String(p.default) } : {}) }));
    return { name: own, ...(description ? { description } : {}), ...(props.length ? { props } : {}) };
  });
}

const node = (part, attrs, ...kids) => ({ part, attrs, kids });

function fitParts(drawn, parts) {
  const bySuffix = new Map(parts.map((p) => [p.suffix, p]));
  const has = (...list) => list.every((s) => bySuffix.has(s));
  const is = (n, part) => n?.part === part;
  const inGroups = (kids) => {
    const next = kids.map((n) => (typeof n === 'string' ? n : { ...n, kids: inGroups(n.kids) }));
    const from = next.findIndex((n) => is(n, 'Label'));
    if (from < 0 || !has('Group')) return next;
    const cut = next.findIndex((n, i) => i > from && !is(n, 'Item'));
    const to = cut < 0 ? next.length : cut;
    return [...next.slice(0, from), node('Group', {}, ...next.slice(from, to)), ...next.slice(to)];
  };
  const shape = () => {
    if (has('Panel', 'Handle')) return { attrs: {}, kids: [node('Panel', {}, 'Everyone on the team can open it.'), node('Handle', {}), node('Panel', {}, 'Updated today')] };
    if (!drawn) {
      if (has('Option')) return { attrs: {}, kids: [['design', 'Design'], ['research', 'Research'], ['engineering', 'Engineering']].map(([value, text]) => node('Option', { value }, text)) };
      if (has('Addon', 'Input')) return { attrs: {}, kids: [node('Addon', {}, 'https://'), node('Input', { placeholder: 'example.com', 'aria-label': 'Website' })] };
      if (bySuffix.get('Slot')?.props?.some((p) => p.name === 'index')) {
        const slots = ['0', '1', '2', '3'].map((index) => node('Slot', { index }));
        return { attrs: { maxLength: 4, defaultValue: '4821' }, kids: has('Group') ? [node('Group', {}, ...slots)] : slots };
      }
      return null;
    }
    const { kids } = drawn;
    const trigger = kids.find((n) => is(n, 'Trigger'));
    const content = kids.find((n) => is(n, 'Content'));
    if (has('Menu', 'Item') && trigger && content) return { ...drawn, opens: false, kids: [node('Menu', {}, { ...trigger, kids: ['Project'] }, content)] };
    const list = kids.find((n) => is(n, 'List'));
    if (has('Item') && list?.kids.length && list.kids.every((n) => is(n, 'Trigger'))) {
      const entry = (t) => node('Item', { value: t.attrs.value }, { ...t, attrs: {} }, ...kids.filter((n) => n !== list && n.attrs?.value === t.attrs.value).map((n) => ({ ...n, attrs: {} })));
      return { ...drawn, kids: [{ ...list, kids: list.kids.map(entry) }] };
    }
    if (is(kids[0], 'Content') && kids.some((n) => is(n, 'Item')) && kids[0].kids.every((k) => typeof k === 'string')) {
      const inside = kids.filter((n) => ['Item', 'Label', 'Separator'].includes(n.part));
      return { ...drawn, kids: [{ ...kids[0], kids: inside }, ...kids.slice(1).filter((n) => !inside.includes(n))] };
    }
    return drawn;
  };
  const fits = (n) => typeof n === 'string' || (!(bySuffix.get(n.part).props || []).some((p) => p.optional === false && p.name !== 'children' && !(p.name in n.attrs)) && n.kids.every(fits));
  const made = shape();
  if (!made) return null;
  const out = { opens: false, ...made, kids: inGroups(made.kids) };
  return out.kids.every(fits) ? out : drawn;
}

const namedParts = (name, parts, nodes) => nodes.map((n) => (typeof n === 'string' ? n : { ...n, part: flipbookPartName(name, parts.find((p) => p.suffix === n.part)), kids: namedParts(name, parts, n.kids) }));

function familyFor(info, name, parts, body, source) {
  if (!parts.length) return null;
  const alias = !info.fns.has(name) && !info.fns.has('default');
  const composed = composeParts(source, parts, { overlay: alias || OVERLAY.test(source) });
  const frames = (p) => /^(Provider|Viewport)$/.test(p.suffix);
  const ownsParts = parts.some((p) => !frames(p) && new RegExp(`<${flipbookPartName(name, p)}\\b`).test(body));
  const takesParts = alias || (!ownsParts && /\bchildren\b|\{\s*\.\.\./.test(body));
  const only = parts.every(frames);
  const fitted = takesParts ? fitParts(composed.body, parts) : null;
  const drawsViewport = new RegExp(`<${name}Viewport\\b`).test(body);
  return { ...composed, body: fitted && { ...fitted, kids: namedParts(name, parts, fitted.kids) }, viewport: composed.viewport && !drawsViewport, unplaced: takesParts && !only && !fitted, alias };
}

export function buildSpec({ name, kind = 'component', component = {}, tsx = '', usages = [], css = '' }) {
  const info = moduleInfo(tsx);
  const body = bodyText(info, name);
  const compound = compoundPart(info, name);
  const parts = Array.isArray(component?.parts) ? component.parts : [];
  const family = familyFor(info, name, parts, body, component?.name || name);
  const rendersChildren = /\bchildren\b/.test(body) || !!compound || !!family?.body || inheritsChildren(info, name, body) || passesChildren(info, name, usages);
  const isComponent = !kind || kind === 'component';
  const overlay = OVERLAY.test(name);
  const raw = [...withDeclared(Array.isArray(component.props) ? component.props : [], info, name)];
  if (rendersChildren && !raw.some((p) => p?.name === 'children')) raw.push({ name: 'children', type: 'ReactNode', optional: true });
  const seen = new Set();
  const props = [];
  const meta = new Map();
  for (const p of raw) {
    if (!p || typeof p.name !== 'string' || seen.has(p.name) || (SKIP_PROPS.has(p.name) && !(p.optional === false && arrayElement(p.type))) || /^(aria|data)-/.test(p.name)) continue;
    if (p.name === 'children' && !rendersChildren) continue;
    seen.add(p.name);
    const original = String(p.type || '').trim();
    let values = resolveType(info, original);
    if (values && !values.length) values = null;
    let type = original || inferType(p);
    if (values && values.length <= 12 && values.every((v) => typeof v === 'string')) type = values.map((v) => `'${v}'`).join(' | ');
    else if (values && values.length <= 12 && values.every((v) => typeof v === 'number')) type = values.join(' | ');
    if ((!values || !values.length) && /^\s*(string|[A-Z][\w.]*)\s*$/.test(type) && !/^(ReactNode|ReactElement|IconName|CSSProperties)$/.test(type) && (lookRank(p.name) >= 0 || SIZE_LIKE.test(p.name))) {
      const found = inferValues(info, p.name);
      const used = [...new Set((usages || []).map((u) => u.props?.[p.name]).filter((v) => typeof v === 'string' && /^[\w-]+$/.test(v)))];
      const all = [...new Set([...found, ...used])];
      if (all.length >= 2 && all.length <= 8) {
        values = all;
        if (/^\s*string\s*$/.test(type)) type = all.map((v) => `'${v}'`).join(' | ');
      }
    }
    const entry = { name: p.name, type, description: propDescription(p, info, values) };
    if (p.default !== undefined && p.default !== null && String(p.default).trim() !== '') entry.default = String(p.default);
    props.push(entry);
    meta.set(p.name, { values, type, optional: p.optional !== false, def: parseDefault(p.default) });
  }
  const boolish = (n) => meta.has(n) && /^\s*boolean\s*$/.test(meta.get(n).type.replace(/\|\s*(undefined|null)/g, ''));
  const strValues = (n) => {
    const v = meta.get(n)?.values;
    return v && v.length >= 2 && v.every((x) => typeof x === 'string') ? v : null;
  };

  const looks = [...meta.keys()]
    .filter((n) => lookRank(n) >= 0 && strValues(n) && !(n === 'type' && strValues(n).some((v) => ['submit', 'button', 'reset', 'text', 'email', 'password', 'number'].includes(v))))
    .sort((a, b) => lookRank(a) - lookRank(b));
  const sizes = [...meta.keys()].filter((n) => /size/i.test(n) && !looks.includes(n) && !/^on[A-Z]/.test(n)).map(strValues).find((vals) => vals && vals.length <= 8);

  const slotted = slottedProps(info, name);
  const text = Object.fromEntries(
    TEXT_NAMES.filter((n) => meta.has(n) && !slotted.has(n) && TEXT_TYPE.test(meta.get(n).type) && !elementOnly(meta.get(n).type) && !meta.get(n).values && !(n === 'children' && (compound || family?.body))).map((n) => [n, commonText(usages, n) || textFor(name, n)]),
  );
  const samples = {};
  const best = (usages || []).find((u) => u.samples && Object.keys(u.samples).length);
  for (const [k, v] of Object.entries(best?.samples || {})) {
    if (meta.has(k) && !(k in text) && k !== 'children' && !/^on[A-Z]/.test(k) && typeof v !== 'boolean' && !SAMPLE_SKIP.test(k)) samples[k] = v;
  }
  const primaryText = PRIMARY_TEXT.find((n) => n in text && (n === 'children' || showsAsText(info, name, n)));

  const id = uniqueIds();
  const states = [{ id: id('default'), label: 'Default', via: {} }];
  if (isComponent) for (const s of pseudoStates(css, tsx)) states.push({ ...s, id: id(s.id) });
  const stateProps = new Set();
  const addState = (sid, label, propsOf) => {
    states.push({ id: id(sid), label, via: { props: propsOf } });
    for (const k of Object.keys(propsOf)) stateProps.add(k);
  };
  const has = (n) => meta.has(n);
  const flag = (n) => boolish(n) || (meta.has(n) && meta.get(n).type === 'unknown' && /^(disabled|loading|open|selected|checked)$/.test(n));
  const isNames = (n) => [n, `is${cap(n)}`].find((x) => flag(x));
  for (const [prop, sid, label] of STATE_BOOLS) {
    if (prop === 'checked') {
      const c = isNames('checked') || (boolish('value') ? 'value' : null) || (boolish('on') ? 'on' : null);
      if (c) addState(sid, label, { [c]: true });
      continue;
    }
    if (prop === 'open' && overlay) continue;
    if (prop === 'invalid') {
      const inv = isNames('invalid');
      if (inv) addState(sid, label, { [inv]: true });
      else {
        const e = ERROR_PROPS.find((n) => has(n) && /string|ReactNode/.test(meta.get(n).type));
        if (e) addState(sid, label, { [e]: 'Fill in this field.' });
      }
      continue;
    }
    const n = isNames(prop);
    if (n) addState(sid, label, { [n]: true });
    else if (prop === 'disabled' && isComponent && /\b(?:rest|props|others|attrs|native|domProps)\.disabled\b/.test(info.text)) addState(sid, label, { disabled: true });
  }

  const examples = [];
  const eid = (x) => id(x);
  const fam = familyOf(name);
  const textFrom = (look, value) => (primaryText ? commonText(usages, primaryText, (u) => u.props?.[look] === value) : null);
  if (looks.length) {
    const [main, ...rest] = looks;
    const vals = strValues(main);
    const def = meta.get(main).def;
    const ordered = def !== undefined && vals.includes(def) ? [def, ...vals.filter((v) => v !== def)] : vals;
    for (const v of ordered.slice(0, 8)) {
      const p = { [main]: v };
      const t = textFrom(main, v);
      if (t && t !== text[primaryText]) p[primaryText] = t;
      examples.push({ id: eid(kebab(v)), label: sentence(words(v)), kind: 'use', props: p, when: whenFor(main, v) });
    }
    for (const r of rest.slice(0, 2)) {
      const d = meta.get(r).def;
      const others = strValues(r).filter((v) => v !== d && v !== (d === undefined ? strValues(r)[0] : undefined)).slice(0, 4);
      for (const v of others) {
        examples.push({ id: eid(`${kebab(r)}-${kebab(v)}`), label: `${sentence(words(v))} ${words(r)}`, kind: 'use', props: { [r]: v }, when: whenFor(r, v) });
      }
    }
  } else {
    const job = kind === 'page' ? 'The page as people usually see it.' : kind === 'shell' ? 'The frame around every page.' : fam.when || `Wherever ${article(words(name)).toLowerCase()} ${words(name)} is needed.`;
    examples.push({ id: eid('basic'), label: 'Basic', kind: 'use', props: {}, when: job });
  }
  if (isComponent && primaryText) {
    const word = primaryText === 'children' ? 'text' : words(primaryText);
    examples.push({ id: eid(`long-${kebab(word)}`), label: `Long ${word}`, kind: 'edge', props: { [primaryText]: fam.long || BASE_TEXT.long }, note: `A long ${word} wraps or truncates and the rest of the layout holds.` });
    if (meta.get(primaryText).optional && !(primaryText === 'children' && /button|link|tab|badge|tag|chip|tooltip/i.test(name))) {
      examples.push({ id: eid(`no-${kebab(word)}`), label: `No ${word}`, kind: 'edge', props: { [primaryText]: '' }, note: `With an empty ${word}, the layout still holds.` });
    }
  }

  const description = info.docs.get(name) || info.docs.get('default') || describe(name, kind, looks, sizes, strValues);
  const spec = {
    description,
    props,
    ...(parts.length ? { parts: partSpecs(info, name, parts) } : {}),
    examples,
    states,
    transitions: [],
    knobs: [],
    uses: { components: [...new Set(info.dsUses)].filter((n) => n !== name) },
  };
  if (kind === 'shell') {
    spec.slots = props
      .filter((p) => !/^on[A-Z]/.test(p.name) && p.name !== 'children' && /string|'/.test(p.type))
      .map((p) => ({ prop: p.name, type: p.type, description: p.description, ...(strValues(p.name) ? { options: strValues(p.name) } : {}) }));
  }
  const required = Object.fromEntries([...meta].filter(([, m]) => !m.optional).map(([n, m]) => [n, m.values?.[0]]));
  HINTS.set(spec, { text, overlay: overlay || Boolean(family?.body?.opens), required, samples, family });
  return spec;
}

function describe(name, kind, looks, sizes, strValues) {
  const noun = words(name);
  if (kind === 'page') return `The ${noun} page.`;
  if (kind === 'shell') return `The app frame: its navigation and the region every page sits in.`;
  const parts = [`${article(noun)} ${noun}`];
  if (looks.length) {
    const v = strValues(looks[0]).map(words);
    parts.push(` in ${v.length <= 4 ? listText(v) : count(v.length)} ${plural(words(looks[0]))}`);
  }
  if (sizes) parts.push(`${looks.length ? ',' : ''} in ${count(sizes.length)} sizes`);
  return `${parts.join('')}.`;
}

function hintsFrom(name, spec) {
  const props = new Map((spec?.props || []).map((p) => [p.name, p]));
  const text = Object.fromEntries(TEXT_NAMES.filter((n) => props.has(n) && TEXT_TYPE.test(String(props.get(n).type || '')) && !elementOnly(props.get(n).type)).map((n) => [n, textFor(name, n)]));
  return { text, overlay: OVERLAY.test(name), required: {}, samples: {} };
}

const jsKey = (k) => (IDENT.test(k) ? k : JSON.stringify(k));
const RAW = Symbol('raw');
const jsValue = (v) => (v && v[RAW] ? v[RAW] : typeof v === 'string' ? `'${v.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'` : v && typeof v === 'object' && !Array.isArray(v) ? (Object.keys(v).length ? `{ ${Object.entries(v).map(([k, x]) => `${jsKey(k)}: ${jsValue(x)}`).join(', ')} }` : '{}') : Array.isArray(v) ? `[${v.map(jsValue).join(', ')}]` : JSON.stringify(v));
const jsxAttr = (k, v) => (typeof v === 'string' && !/["{}<>\n]/.test(v) ? `${k}="${v}"` : `${k}={${JSON.stringify(v)}}`);

function arrayElement(type) {
  const t = String(type || '').replace(/\|\s*(undefined|null)/g, '').trim();
  const m = /^(?:readonly\s+)?(?:Array<(.+)>|\(?(.+?)\)?\[\])$/.exec(t);
  return m ? (m[1] || m[2]).trim() : null;
}

const CODE_FILE = /\.(m?[jt]sx?)$/;
const SOURCE_EXTS = ['', '.ts', '.tsx', '.d.ts', '.js', '.jsx', '/index.ts', '/index.tsx', '/index.js'];
const MAX_SOURCE_BYTES = 512 * 1024;
const FILE_CACHE_SIZE = 2000;
const fileCache = new Map();

function typeWorld(tsx, sources, repo) {
  const port = { path: null, info: moduleInfo(tsx) };
  const mods = new Map();
  const list = [];
  let main = null;
  for (const f of Array.isArray(sources) ? sources : []) {
    if (!f || typeof f.text !== 'string' || typeof f.path !== 'string' || !CODE_FILE.test(f.path)) continue;
    const m = { path: path.posix.normalize(f.path.replace(/\\/g, '/')), info: moduleInfo(f.text) };
    mods.set(m.path, m);
    list.push(m);
    if (f.role === 'component' && !main) main = m;
  }
  const root = repo ? path.resolve(String(repo)) : null;
  const load = (p) => {
    if (mods.has(p)) return mods.get(p);
    let m = null;
    if (root && CODE_FILE.test(p) && !p.startsWith('../') && !path.posix.isAbsolute(p)) {
      try {
        const abs = path.join(root, p);
        const st = fs.statSync(abs);
        if (st.isFile() && st.size <= MAX_SOURCE_BYTES) {
          const had = fileCache.get(abs);
          const info = had && had.mtime === st.mtimeMs && had.size === st.size ? had.info : readInfo(fs.readFileSync(abs, 'utf8'));
          remember(fileCache, abs, { mtime: st.mtimeMs, size: st.size, info }, FILE_CACHE_SIZE);
          m = { path: p, info };
        }
      } catch {
        m = null;
      }
    }
    mods.set(p, m);
    return m;
  };
  const target = (from, source) => {
    if (!from || typeof source !== 'string' || !source.startsWith('.')) return null;
    const base = path.posix.normalize(path.posix.join(path.posix.dirname(from), source));
    const bases = /\.jsx?$/.test(base) ? [base, base.replace(/\.jsx?$/, '')] : [base];
    for (const b of bases) for (const e of SOURCE_EXTS) {
      const m = load(b + e);
      if (m) return m;
    }
    return null;
  };
  const find = (name, mod, seen) => {
    if (!mod || !name) return null;
    const k = `${mod.path}#${name}`;
    if (seen.has(k)) return null;
    seen.add(k);
    const decl = mod.info.decls.get(name);
    if (decl) return { decl, mod };
    const imp = mod.info.imports.get(name);
    if (imp && imp.imported !== '*') {
      const hit = find(imp.imported === 'default' ? name : imp.imported, target(mod.path, imp.source), seen);
      if (hit) return hit;
    }
    for (const re of mod.info.reexports) {
      const local = re.names ? re.names.get(name) : name;
      const hit = local ? find(local, target(mod.path, re.source), seen) : null;
      if (hit) return hit;
    }
    return null;
  };
  const weak = (hit) => hit?.decl.type === 'TSTypeAliasDeclaration' && /^TS(Any|Unknown)Keyword$/.test(hit.decl.typeAnnotation?.type);
  const lookup = (name, mod) => {
    const tries = [() => find(name, mod, new Set()), () => (mod !== main && main ? find(name, main, new Set()) : null), ...list.map((m) => () => (m.info.decls.has(name) ? { decl: m.info.decls.get(name), mod: m } : null))];
    let fallback = null;
    for (const t of tries) {
      const hit = t();
      if (hit && !weak(hit)) return hit;
      fallback = fallback || hit;
    }
    return fallback;
  };
  return { port, lookup };
}

const FAIL = Symbol('fail');
const SAMPLE_ICON = 'Star';
const SAMPLE_DATE = '2026-12-15T09:30:00.000Z';
const ICON_PICKS = ['home', 'inbox', 'settings', 'users', 'calendar', 'search', 'folder', 'star', 'user', 'file', 'chart-bar', 'bell'];
const OPTIONAL_KEEP = /^(id|value|key|slug|label|title|name|text|heading|href)$/;
const raw = (code) => ({ [RAW]: code });
const plainObject = (v) => v && typeof v === 'object' && !Array.isArray(v) && !v[RAW];

const LABEL_KINDS = [
  [/menu|action|command/i, 'actions'],
  [/tab|nav|step|segment|crumb|accordion|section/i, 'tabs'],
  [/user|people|member|avatar|person/i, 'people'],
];

function labelSet(trail, key, alt, typeName = '') {
  const from = alt ? MORE_LABELS : SAMPLE_LABELS;
  const s = `${trail} ${typeName} ${key}`;
  if (/^(sections?|groups?)$/i.test(key)) return from.sections;
  if (/user|account|profile/i.test(trail) && /menu/i.test(s)) return from.account;
  const own = LABEL_KINDS.find(([re]) => re.test(`${typeName} ${key}`)) || LABEL_KINDS.find(([re]) => re.test(s));
  return from[own ? own[1] : 'options'];
}

function numberFor(key, index) {
  const k = String(key || '');
  if (/^(min|start|from|offset|index|depth|level)$|(Index|Offset|Start|Min)$/.test(k)) return 0;
  if (/^(max|end|limit)$|(Max|End|Limit)$/.test(k)) return 100;
  if (/percent|progress|ratio|pct/i.test(k)) return 64;
  if (/^(duration|delay|timeout|interval)$|(Ms|Duration|Delay)$/.test(k)) return 300;
  if (/^step$/i.test(k)) return 1;
  if (/year/i.test(k)) return 2026;
  if (/^(value|amount|price|total|revenue|cost|balance)$|(Amount|Price|Total|Value)$/.test(k)) return [1280, 640, 320][index % 3];
  return [12, 48, 30][index % 3];
}

function stringFor(key, label, index) {
  const k = String(key || '');
  if (/^(id|value|key|slug)$|Id$/.test(k)) return kebab(label);
  if (/^(href|url|link)$/i.test(k)) return '#';
  if (/^(date|time|timestamp|when)$|(Date|Time|At)$/.test(k)) return SAMPLE_DATE;
  if (/^email$/i.test(k)) return `${kebab(label)}@example.com`;
  if (/^(description|hint|subtitle|caption|summary|message|body|note)$/.test(k)) return `${label} work for this quarter.`;
  if (/^(detail|details|value|content|meta)$/.test(k)) return SAMPLE_LABELS.details[index % SAMPLE_LABELS.details.length];
  return label;
}

function nodeText(node) {
  const { name } = node?.type === 'TSTypeReference' ? refParts(node) : {};
  return name || '';
}

const HANDLER = /Handler$|^Dispatch$|^SetStateAction$/;
const ICON_COMPONENT = /^(ComponentType|FC|FunctionComponent|LucideIcon|Icon|IconType|IconComponent|TablerIcon|PhosphorIcon|ComponentClass|ExoticComponent|ForwardRefExoticComponent)$/;
const ICON_PACKAGE = /icon|lucide|feather/i;
const anyAlias = (hit) => hit.decl.type === 'TSTypeAliasDeclaration' && /^TS(Any|Unknown)Keyword$/.test(hit.decl.typeAnnotation?.type);
const ROW_BUDGET = 400;
const RECORD_KEYS = 40;

function makeSampler(world, owner, uses = {}) {
  const building = new Set();
  let spent = 0;
  const declId = (hit) => `${hit.mod.path}#${hit.decl.id?.name}`;
  const pick = (vals, c) => {
    if (/icon/i.test(c.key)) {
      const good = ICON_PICKS.filter((i) => vals.includes(i));
      if (good.length) return good[c.index % good.length];
    }
    return vals[0];
  };
  const fnOf = (node, mod, c, depth) => {
    const quiet = (t) => !t || /^TS(Void|Undefined|Any|Unknown)Keyword$/.test(t.type) || (t.type === 'TSUnionType' && t.types.some((x) => x.type === 'TSVoidKeyword'));
    const ret = node.returnType?.typeAnnotation;
    if (quiet(ret)) return raw('() => {}');
    const promised = ret.type === 'TSTypeReference' && refParts(ret).name === 'Promise' ? refParts(ret).args[0] : null;
    if (promised !== null && quiet(promised)) return raw('async () => {}');
    const v = sample(promised || ret, mod, c, depth + 1);
    return v === FAIL ? FAIL : raw(`${promised ? 'async ' : ''}() => (${jsValue(v)})`);
  };
  const arrayOf = (el, mod, c, depth) => {
    if (!el) return FAIL;
    const own = el.type === 'TSTypeReference' && !c.bind?.has(refParts(el).name) ? world.lookup(refParts(el).name, mod) : null;
    if (own && building.has(declId(own))) return [];
    const level = (c.level || 0) + 1;
    const all = labelSet(c.trail, c.key, c.alt, nodeText(el));
    const labels = level > 2 || spent > ROW_BUDGET ? all.slice(0, 1) : all;
    if (el.type === 'TSStringKeyword') return [...labels];
    if (el.type === 'TSNumberKeyword') return [12, 48, 30].slice(0, labels.length);
    const out = [];
    for (let i = 0; i < labels.length; i++) {
      spent++;
      const v = sample(el, mod, { key: c.key, label: labels[i], index: i, alt: i % 2 === 1, trail: `${c.trail} ${c.key}`, bind: c.bind, level }, depth + 1);
      if (v === FAIL) return FAIL;
      out.push(v);
    }
    return out;
  };
  const objectOf = (members, mod, c, depth, heritage = []) => {
    const out = {};
    for (const h of heritage) {
      const { name, args } = refParts(h);
      const hit = name && world.lookup(name, mod);
      if (!hit) continue;
      const base = declSample(hit, c, depth + 1, args, mod);
      if (base === FAIL) return FAIL;
      if (plainObject(base)) Object.assign(out, base);
    }
    for (const m of members) {
      if (m.computed) continue;
      spent++;
      const k = keyName(m.key);
      if (m.type === 'TSMethodSignature') {
        if (!m.optional && k) out[k] = raw('() => {}');
        continue;
      }
      if (m.type !== 'TSPropertySignature') continue;
      if (!k) return FAIL;
      const t = m.typeAnnotation?.typeAnnotation;
      const kc = { ...c, key: k };
      if (m.optional) {
        if (!t || !OPTIONAL_KEEP.test(k)) continue;
        const v = sample(t, mod, kc, depth + 1);
        if (typeof v === 'string') out[k] = v;
        continue;
      }
      const v = t ? sample(t, mod, kc, depth + 1) : c.label;
      if (v === FAIL) return FAIL;
      out[k] = v;
    }
    return out;
  };
  const declSample = (hit, c, depth, args = [], from = null) => {
    const id = declId(hit);
    if (building.has(id)) return FAIL;
    building.add(id);
    const params = hit.decl.typeParameters?.params || [];
    if (params.length) {
      const bind = new Map(c.bind || []);
      params.forEach((p, i) => bind.set(p.name?.name ?? p.name, [args[i] && from ? { node: args[i], mod: from, bind: c.bind } : null, p.constraint || p.default ? { node: p.constraint || p.default, mod: hit.mod, bind: null } : null].filter(Boolean)));
      c = { ...c, bind };
    }
    try {
      if (hit.decl.type === 'TSInterfaceDeclaration') return objectOf(hit.decl.body.body, hit.mod, c, depth, hit.decl.extends || []);
      return sample(hit.decl.typeAnnotation, hit.mod, c, depth);
    } finally {
      building.delete(id);
    }
  };
  const rank = (t) => (t.type === 'TSTypeReference' && nodeText(t) === 'Date' ? 0 : t.type === 'TSTypeLiteral' || (t.type === 'TSTypeReference' && !/^(ReactNode|ReactElement|Element|ReactChild)$/.test(nodeText(t))) ? 1 : t.type === 'TSLiteralType' ? 2 : t.type === 'TSStringKeyword' || t.type === 'TSTypeReference' ? 3 : t.type === 'TSNumberKeyword' ? 4 : t.type === 'TSBooleanKeyword' ? 5 : 6);
  const sample = (node, mod, c, depth = 0) => {
    if (!node || depth > 14) return FAIL;
    switch (node.type) {
      case 'TSTypeAnnotation':
      case 'TSParenthesizedType':
        return sample(node.typeAnnotation, mod, c, depth + 1);
      case 'TSStringKeyword':
        return stringFor(c.key, c.label, c.index);
      case 'TSNumberKeyword':
        return numberFor(c.key, c.index);
      case 'TSBooleanKeyword':
        return false;
      case 'TSAnyKeyword':
      case 'TSUnknownKeyword':
        return c.label;
      case 'TSLiteralType': {
        const v = typeof node.literal?.value === 'boolean' ? node.literal.value : literalValue(node.literal);
        return v === undefined ? FAIL : v;
      }
      case 'TSFunctionType':
        return fnOf(node, mod, c, depth);
      case 'TSArrayType':
        return arrayOf(node.elementType, mod, c, depth);
      case 'TSTupleType': {
        const out = (node.elementTypes || []).map((t, i) => sample(t, mod, { ...c, index: i }, depth + 1));
        return out.includes(FAIL) ? FAIL : out;
      }
      case 'TSTypeOperator':
        if (node.operator === 'readonly') return sample(node.typeAnnotation, mod, c, depth + 1);
        return (valuesOf(mod.info, node) || []).length ? pick(valuesOf(mod.info, node), c) : FAIL;
      case 'TSIndexedAccessType': {
        const vals = valuesOf(mod.info, node);
        if (vals?.length) return pick(vals, c);
        const key = node.indexType?.type === 'TSLiteralType' ? node.indexType.literal?.value : null;
        const hit = typeof key === 'string' && node.objectType?.type === 'TSTypeReference' ? world.lookup(refParts(node.objectType).name, mod) : null;
        const body = hit?.decl.type === 'TSInterfaceDeclaration' ? hit.decl.body.body : hit?.decl.typeAnnotation?.type === 'TSTypeLiteral' ? hit.decl.typeAnnotation.members : [];
        const m = body.find((x) => x.type === 'TSPropertySignature' && keyName(x.key) === key);
        return m?.typeAnnotation ? sample(m.typeAnnotation.typeAnnotation, hit.mod, { ...c, key }, depth + 1) : FAIL;
      }
      case 'TSUnionType': {
        const vals = valuesOf(mod.info, node);
        if (vals?.length) return pick(vals, c);
        const members = node.types.filter((t) => !/^TS(Undefined|Null|Void)Keyword$/.test(t.type)).map((t, i) => [t, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]);
        for (const [t] of members) {
          const v = sample(t, mod, c, depth + 1);
          if (v !== FAIL) return v;
        }
        if (node.types.some((t) => t.type === 'TSNullKeyword')) return null;
        if (node.types.some((t) => t.type === 'TSUndefinedKeyword')) return undefined;
        return FAIL;
      }
      case 'TSIntersectionType': {
        const out = {};
        for (const t of node.types) {
          const v = sample(t, mod, c, depth + 1);
          if (v === FAIL && t.type === 'TSTypeReference') continue;
          if (!plainObject(v)) return FAIL;
          Object.assign(out, v);
        }
        return out;
      }
      case 'TSTypeLiteral':
        return objectOf(node.members, mod, c, depth);
      case 'TSTypeReference': {
        const { name, args } = refParts(node);
        if (!name) return FAIL;
        if (name === 'Array' || name === 'ReadonlyArray') return arrayOf(args[0], mod, c, depth);
        if (name === 'Date') return raw(`new Date('${SAMPLE_DATE}')`);
        if (/^(ReactNode|ReactChild|ReactText)$/.test(name)) return /^(description|hint|subtitle|caption|summary|message|body|note|detail|details|value|content|meta)$/.test(c.key) ? stringFor(c.key === 'value' ? 'detail' : c.key, c.label, c.index) : c.label;
        if (/^(ReactElement|Element)$/.test(name)) return raw(`<span>${c.label}</span>`);
        const bound = c.bind?.get(name);
        if (bound) {
          for (const b of bound) {
            const v = sample(b.node, b.mod, { ...c, bind: b.bind }, depth + 1);
            if (v !== FAIL) return v;
          }
          return stringFor(c.key, c.label, c.index);
        }
        const icon = ICON_COMPONENT.test(name) || ICON_COMPONENT.test(mod?.info.imports.get(name)?.imported || '');
        const hit = world.lookup(name, mod);
        if (hit && !(icon && anyAlias(hit))) return declSample(hit, c, depth + 1, args, mod);
        if (name === 'Record') {
          const keyNode = args[0]?.type === 'TSTypeReference' ? world.lookup(refParts(args[0]).name, mod) : null;
          const keys = (keyNode ? valuesOf(keyNode.mod.info, keyNode.decl.typeAnnotation) : valuesOf(mod.info, args[0])) || [];
          const out = {};
          for (const key of keys.slice(0, RECORD_KEYS)) {
            const v = sample(args[1], mod, { ...c, key: String(key) }, depth + 1);
            if (v === FAIL) return depth ? {} : FAIL;
            out[key] = v;
          }
          return out;
        }
        if (name === 'Partial') return {};
        if (/^(Readonly)?(Set|Map)$/.test(name)) return raw(`new ${name.replace(/^Readonly/, '')}()`);
        if (/^(RefObject|MutableRefObject|Ref)$/.test(name)) return raw('{ current: null }');
        if (name === 'Pick' || name === 'Omit') {
          const v = sample(args[0], mod, c, depth + 1);
          const keys = valuesOf(mod.info, args[1]) || [];
          if (!plainObject(v)) return v === FAIL ? FAIL : v;
          return Object.fromEntries(Object.entries(v).filter(([k]) => keys.includes(k) === (name === 'Pick')));
        }
        if (/^(NonNullable|Readonly|Required)$/.test(name)) return sample(args[0], mod, c, depth + 1);
        if (HANDLER.test(name)) return raw('() => {}');
        if (name === 'CSSProperties') return {};
        if (name === 'ElementType') return 'span';
        if (icon) {
          uses.icon = true;
          return raw(SAMPLE_ICON);
        }
        if (/^[A-Z]$/.test(name)) return stringFor(c.key, c.label, c.index);
        return FAIL;
      }
      case 'TSTypeQuery': {
        const q = node.exprName?.type === 'Identifier' ? node.exprName.name : null;
        const from = q ? mod?.info.imports.get(q)?.source : null;
        if (!q || !/^[A-Z]/.test(q) || !(/Icon/.test(q) || (from && !from.startsWith('.') && ICON_PACKAGE.test(from)))) return FAIL;
        uses.icon = true;
        return raw(SAMPLE_ICON);
      }
      default:
        return FAIL;
    }
  };
  return (node, mod, c) => sample(node, mod, { index: 0, alt: false, trail: owner, level: 0, ...c });
}

function aliasText(info, name) {
  const a = info.aliases.get(String(name).trim());
  return a ? info.text.slice(a.start, a.end) : '';
}

const TRIGGER_TEXT = (name) => (/menu/i.test(name) ? 'More actions' : /tooltip/i.test(name) ? 'Copy link' : /popover|dropdown/i.test(name) ? 'Show details' : 'Open');

const PAIRS = { value: ['onValueChange', 'onChange'], checked: ['onCheckedChange', 'onChange'], open: ['onOpenChange', 'onClose', 'onToggle'], selected: ['onSelectedChange', 'onSelectionChange', 'onSelect'], expanded: ['onExpandedChange', 'onToggle'], pressed: ['onPressedChange'] };

function seedFor(p, name, hints, overlay, first) {
  const t = String(p.type || '');
  const d = parseDefault(p.default);
  if (/^\s*boolean/.test(t)) return p.name === 'open' && overlay ? 'true' : JSON.stringify(typeof d === 'boolean' ? d : false);
  const vals = [...t.matchAll(/'([^']*)'/g)].map((m) => m[1]);
  if (vals.length && /^\s*'/.test(t)) return JSON.stringify(typeof d === 'string' ? d : vals[0]);
  if (/^\s*number/.test(t)) return JSON.stringify(typeof d === 'number' ? d : 0);
  if (/\[\]|Array</.test(t)) return '[]';
  if (/string/.test(t)) {
    if (typeof d === 'string') return JSON.stringify(d);
    if (first !== undefined) return JSON.stringify(first);
    if (p.name === 'value' && !hints.text.placeholder && familyOf(name).value) return JSON.stringify(familyOf(name).value);
    return '""';
  }
  return null;
}

const LIST_PROPS = /^(items|options|tabs|steps|links|entries|crumbs|choices|nav|navItems|columns|rows|data|users|people|members)$/;
const constName = (p) => p.replace(/([a-z0-9])([A-Z])/g, '$1_$2').replace(/[^\w$]/g, '_').toUpperCase();
const jsPretty = (v, ind = '') => {
  const flat = jsValue(v);
  if (flat.length + ind.length <= 100 || !v || typeof v !== 'object' || v[RAW]) return flat;
  const next = `${ind}  `;
  if (Array.isArray(v)) return `[\n${v.map((x) => `${next}${jsPretty(x, next)},`).join('\n')}\n${ind}]`;
  return `{\n${Object.entries(v).map(([k, x]) => `${next}${jsKey(k)}: ${jsPretty(x, next)},`).join('\n')}\n${ind}}`;
};
function arrowType(type) {
  const t = String(type || '').trim();
  if (!t.startsWith('(')) return t;
  let depth = 0;
  for (let i = 0; i < t.length; i++) {
    if (t[i] === '(') depth++;
    else if (t[i] === ')' && --depth === 0) {
      const rest = t.slice(i + 1);
      return /^\s*:/.test(rest) ? `${t.slice(0, i + 1)} => ${rest.replace(/^\s*:\s*/, '')}` : t;
    }
  }
  return t;
}
const attrOf = (k, v) => (typeof v === 'string' ? jsxAttr(k, v) : `${k}={${jsValue(v)}}`);

export function buildDemo({ name, kind = 'component', spec, tsx = '', sources = [], repo = null, missing = null }) {
  const info = moduleInfo(tsx);
  const hints = (spec && HINTS.get(spec)) || hintsFrom(name, spec);
  const props = new Map((spec?.props || []).map((p) => [p.name, p]));
  const exportsProps = /export\s+(?:type|interface)\s+Props\b/.test(info.text) || /export\s*(?:type\s*)?\{[^}]*\bProps\b[^}]*\}/.test(info.text);
  const claimed = new Set();
  const controls = [];
  for (const [p, def] of props) {
    if (/^on[A-Z]/.test(p) || /^default[A-Z]/.test(p) || p === 'children' || !IDENT.test(p)) continue;
    const cbs = [`on${cap(p)}Change`, ...(PAIRS[p] || [])];
    const cb = cbs.find((c) => props.has(c) && !claimed.has(c));
    if (!cb) continue;
    if (cb === 'onChange' && p === 'value' && props.has('checked')) continue;
    claimed.add(cb);
    controls.push({ prop: p, cb, def, cbType: String(props.get(cb).type || '') });
  }
  const shell = kind === 'shell';
  const uses = {};
  let lazy = null;
  const sampler = () => {
    if (!lazy) {
      const world = typeWorld(tsx, sources, repo);
      lazy = { world, sampleOf: makeSampler(world, name, uses) };
    }
    return lazy;
  };
  const sampleNode = (node, c) => (node ? sampler().sampleOf(node, sampler().world.port, c) : FAIL);
  const sampleType = (text, c) => {
    const t = arrowType(text);
    return sampleNode(t ? typeNode(t) : null, c);
  };
  const req = hints.required || {};
  const required = new Set(Object.keys(req));
  const gaps = [];
  const hooks = controls.length ? ['useEffect', 'useState'] : [];
  const lines = [];
  if (hooks.length) lines.push(`import { ${hooks.join(', ')} } from 'react';`);
  const iconAt = lines.length;
  if (!exportsProps) lines.push(`import type { ComponentProps } from 'react';`);
  const family = !shell && hints.family ? hints.family : null;
  const drawn = [...(family?.provider ? [`${name}Provider`] : []), ...partNames(family?.body?.kids || []), ...(family?.viewport ? [`${name}Viewport`] : [])].map((s) => `, ${s}`).join('');
  const slotted = slottedProps(info, name);
  const button = `<button type="button">${TRIGGER_TEXT(name)}</button>`;
  if (family?.unplaced) gaps.push({ name: 'children', type: `its parts ${(spec.parts || []).slice(0, 4).map((p) => p.name).join(', ')}` });
  lines.push(exportsProps ? `import { ${name}${drawn}, type Props } from './${name}';` : `import { ${name}${drawn} } from './${name}';`);
  lines.push('');
  if (!exportsProps) lines.push(`type Props = ComponentProps<typeof ${name}>;`, '');
  const consts = [];
  const constNames = new Set();
  const hoist = (p, v) => {
    let c = constName(p);
    while (constNames.has(c)) c = `${c}_2`;
    constNames.add(c);
    consts.push(`const ${c} = ${Array.isArray(v) ? `[\n${v.map((x) => `  ${jsPretty(x, '  ')},`).join('\n')}\n]` : jsPretty(v)};`);
    return c;
  };
  let firstId;
  const attrs = [];
  for (const [p, def] of props) {
    if (p === 'children' || claimed.has(p) || controls.some((c) => c.prop === p)) continue;
    const elementType = /^\s*(React\.)?ReactElement\b|JSX\.Element/.test(String(def.type)) || (IDENT.test(String(def.type)) && /ReactElement/.test(aliasText(info, def.type)));
    const needed = required.has(p) && !('default' in def);
    if (slotted.has(p) && !elementType && (needed || /^(trigger|anchor|target)$/.test(p))) attrs.push(`${p}={${button}}`);
    else if (p in hints.text && !(shell && p === 'children') && !(p === 'children' && elementType)) attrs.push(jsxAttr(p, hints.text[p]));
    else if (/^(trigger|anchor|target)$/.test(p) && elementType) attrs.push(`${p}={${button}}`);
    else if (p in req && req[p] !== undefined && !('default' in def)) attrs.push(jsxAttr(p, req[p]));
    else if (hints.samples && p in hints.samples && !elementType) {
      let v = hints.samples[p];
      if (needed && plainObject(v)) {
        const typed = sampleType(def.type, { key: p, label: labelSet(name, p, false, String(def.type))[0] });
        if (plainObject(typed)) v = { ...typed, ...v };
      }
      attrs.push(Array.isArray(v) || plainObject(v) ? `${p}={${hoist(p, v)}}` : attrOf(p, v));
    }
    else if (needed || (IDENT.test(p) && arrayElement(def.type) && LIST_PROPS.test(p))) {
      const v = sampleType(def.type, { key: p, label: labelSet(name, p, false, arrayElement(def.type) || String(def.type))[0] });
      if (v === FAIL) {
        if (needed) gaps.push({ name: p, type: String(def.type || '').trim() || 'unknown' });
        continue;
      }
      if (Array.isArray(v) || plainObject(v)) {
        attrs.push(`${p}={${hoist(p, v)}}`);
        const head = Array.isArray(v) ? v[0] : undefined;
        if (firstId === undefined && plainObject(head)) firstId = head.value ?? head.id ?? head.key;
        else if (firstId === undefined && typeof head === 'string') firstId = head;
      } else attrs.push(attrOf(p, v));
    }
  }
  const body = [];
  for (const c of controls) {
    const setter = `set${cap(c.prop)}`;
    const dflt = props.has(`default${cap(c.prop)}`) ? ` ?? props.default${cap(c.prop)}` : '';
    const first = /^(value|selected|active|current|activeId|selectedId|tab)$/.test(c.prop) ? firstId : undefined;
    let seed = seedFor(c.def, name, hints, hints.overlay, first);
    if (seed === null) {
      const v = sampleType(c.def.type, { key: c.prop, label: labelSet(name, c.prop, false, String(c.def.type))[0] });
      if (v === FAIL) {
        seed = 'undefined';
        if (required.has(c.prop) && !('default' in c.def) && !dflt) gaps.push({ name: c.prop, type: String(c.def.type || '').trim() || 'unknown' });
      } else if (typeof v === 'string' && first !== undefined) seed = JSON.stringify(first);
      else seed = Array.isArray(v) || plainObject(v) ? hoist(c.prop, v) : v === undefined ? 'undefined' : jsValue(v);
    }
    body.push(`  const [${c.prop}, ${setter}] = useState(props.${c.prop}${dflt} ?? ${seed});`);
    body.push(`  useEffect(() => {`, `    if (props.${c.prop} !== undefined) ${setter}(props.${c.prop});`, `  }, [props.${c.prop}]);`);
  }
  if (consts.length) lines.push(...consts, '');
  const handlers = controls.map((c) => {
    const setter = `set${cap(c.prop)}`;
    const params = `...args: Parameters<NonNullable<Props['${c.cb}']>>`;
    let next = 'args[0]';
    if (c.cb === 'onClose') next = 'false';
    else if (c.cb === 'onToggle') next = `!${c.prop}`;
    else if (/Event\b|\bevent\b|\be\b\s*:/.test(c.cbType)) next = /^\s*boolean/.test(String(c.def.type)) ? `(args[0] as unknown as { currentTarget: { checked: boolean } }).currentTarget.checked` : `(args[0] as unknown as { currentTarget: { value: string } }).currentTarget.value`;
    else if (/^\s*boolean/.test(String(c.def.type))) next = 'Boolean(args[0])';
    return `${c.cb}={(${params}) => {\n    ${setter}(${next});\n    props.${c.cb}?.(...args);\n  }}`;
  });
  const childText = props.has('children') && !shell ? hints.text.children : undefined;
  const childType = props.has('children') ? String(props.get('children').type || '') : '';
  const childElement = props.has('children') && (slotted.has('children') || /^\s*(React\.)?ReactElement\b|JSX\.Element/.test(childType));
  const childNode = /=>/.test(childType) ? typeNode(childType) : null;
  const childMembers = childNode?.type === 'TSUnionType' ? childNode.types.filter((t) => !/^TS(Undefined|Null)Keyword$/.test(t.type)) : childNode ? [childNode] : [];
  if (!shell && required.has('children') && childMembers.length && childMembers.every((t) => t.type === 'TSFunctionType' || t.type === 'TSParenthesizedType')) gaps.push({ name: 'children', type: childType });
  const compound = !shell && props.has('children') ? compoundPart(info, name) : null;
  let rows = null;
  if (compound) {
    const ann = paramType(compound.fn);
    const labels = labelSet(name, 'items', false);
    const tag = `${name}.${compound.part}`;
    const built = labels.map((label, i) => (ann ? sampleNode(ann, { key: 'item', label, index: i }) : {}));
    const takesText = /\bchildren\b/.test(info.text.slice(compound.fn.start, compound.fn.end));
    if (built.some((b) => !plainObject(b))) gaps.push({ name: 'children', type: `${tag} rows` });
    else {
      rows = built.map((b, i) => {
        const a = Object.entries(b).filter(([k]) => k !== 'children' && k !== 'key').map(([k, v]) => attrOf(k, v));
        const open = [tag, ...a].join(' ');
        return takesText ? `<${open}>Everything about ${labels[i].toLowerCase()} in one place.</${tag}>` : `<${open} />`;
      });
    }
  }
  if (family?.body) {
    attrs.push(...Object.entries(family.body.attrs).filter(([k]) => !attrs.some((a) => a.split('=')[0] === k)).map(([k, v]) => (v === true ? k : jsxAttr(k, v))));
    const root = info.fns.has(name) ? bodyText(info, name) : '';
    if (family.body.opens && !controls.some((c) => c.prop === 'open')) {
      if (family.alias || props.has('defaultOpen') || /<[A-Z][\w.]*[^<>]*\{\s*\.\.\./.test(root)) attrs.push('defaultOpen', 'modal={false}');
      else if (props.has('open')) attrs.push('open');
    }
  }
  const labelled = props.has('label') && 'label' in hints.text;
  const open = [`<${name}`, ...attrs, '{...(props as Props)}', ...controls.map((c) => `${c.prop}={${c.prop}}`), ...handlers];
  const wide = !shell && kind !== 'page' && WIDE.test(name) && !hints.overlay;
  const indent = (t, n) => t.split('\n').map((l) => ' '.repeat(n) + l).join('\n');
  const tag = open.map((a, i) => (i === 0 ? a : `  ${a}`)).join('\n');
  let element;
  if (shell) element = `${tag}\n>\n  {props.children}\n</${name}>`;
  else if (childElement) element = `${tag}\n>\n  {props.children ?? ${button}}\n</${name}>`;
  else if (family?.body) element = `${tag}\n>\n  {props.children ?? (\n    <>\n${partsJsx('', family.body.kids, '      ')}\n    </>\n  )}\n</${name}>`;
  else if (rows) element = `${tag}\n>\n  {props.children ?? (\n    <>\n${rows.map((r) => `      ${r}`).join('\n')}\n    </>\n  )}\n</${name}>`;
  else if (props.has('children') && !labelled && !compound) element = `${tag}\n>\n  {props.children ?? ${JSON.stringify(childText ?? textFor(name, 'children'))}}\n</${name}>`;
  else element = `${tag}\n/>`;
  if (family?.viewport) element = `<>\n${indent(element, 2)}\n  <${name}Viewport />\n</>`;
  if (family?.provider) element = `<${name}Provider>\n${indent(element, 2)}\n</${name}Provider>`;
  if (wide) element = `<div style={{ inlineSize: '24rem', maxInlineSize: '100%' }}>\n${indent(element, 2)}\n</div>`;
  else if (hints.overlay) element = `<div style={{ minBlockSize: '20rem' }}>\n${indent(element, 2)}\n</div>`;
  element = indent(element, 4);
  lines.push(`export default function Demo(props: Partial<Props>) {`, ...body, `  return (`, element, `  );`, `}`, '');
  if (uses.icon && name !== SAMPLE_ICON) lines.splice(iconAt, 0, `import { ${SAMPLE_ICON} } from 'lucide-react';`);
  if (Array.isArray(missing)) missing.push(...gaps);
  return lines.join('\n');
}

const usageCache = new WeakMap();
const NOT_LITERAL = Symbol('not literal');

function literalOf(e, depth = 0) {
  const x = unwrapExpr(e);
  if (!x || depth > 4) return NOT_LITERAL;
  if (x.type === 'Literal') return x.regex || typeof x.value === 'bigint' ? NOT_LITERAL : x.value;
  if (x.type === 'TemplateLiteral') return x.expressions.length ? NOT_LITERAL : x.quasis[0]?.value?.cooked ?? '';
  if (x.type === 'UnaryExpression' && x.operator === '-' && typeof x.argument?.value === 'number') return -x.argument.value;
  if (x.type === 'ArrayExpression') {
    const out = x.elements.map((el) => (el ? literalOf(el, depth + 1) : NOT_LITERAL));
    return out.includes(NOT_LITERAL) ? NOT_LITERAL : out;
  }
  if (x.type === 'ObjectExpression') {
    const out = {};
    for (const p of x.properties) {
      if (p.type !== 'Property' || p.computed || p.kind !== 'init') return NOT_LITERAL;
      const v = literalOf(p.value, depth + 1);
      const k = keyName(p.key);
      if (v === NOT_LITERAL || k === null) return NOT_LITERAL;
      out[k] = v;
    }
    return out;
  }
  return NOT_LITERAL;
}

function jsxText(n, consts, depth) {
  const parts = [];
  for (const c of n.children || []) {
    if (c.type === 'JSXText') parts.push(c.value);
    else if (c.type === 'JSXElement' || c.type === 'JSXFragment') parts.push(` ${jsxText(c, consts, depth + 1)} `);
    else if (c.type === 'JSXExpressionContainer' && c.expression.type !== 'JSXEmptyExpression') {
      const v = sampleOf(c.expression, consts, depth + 1);
      if (typeof v === 'string' || typeof v === 'number') parts.push(String(v));
    }
  }
  return parts.join('').replace(/\s+/g, ' ').trim();
}

function sampleOf(e, consts, depth = 0) {
  const x = unwrapExpr(e);
  if (!x || depth > 6) return NOT_LITERAL;
  if (x.type === 'Identifier') return consts.has(x.name) && consts.get(x.name) !== x ? sampleOf(consts.get(x.name), consts, depth + 1) : NOT_LITERAL;
  if (x.type === 'JSXElement' || x.type === 'JSXFragment') return jsxText(x, consts, depth) || NOT_LITERAL;
  if (x.type === 'ArrayExpression') {
    const out = x.elements.map((el) => (el && el.type !== 'SpreadElement' ? sampleOf(el, consts, depth + 1) : NOT_LITERAL)).filter((v) => v !== NOT_LITERAL);
    return out.length ? out : NOT_LITERAL;
  }
  if (x.type === 'ObjectExpression') {
    const out = {};
    for (const p of x.properties) {
      if (p.type !== 'Property' || p.computed || p.kind !== 'init') continue;
      const k = keyName(p.key);
      const v = sampleOf(p.value, consts, depth + 1);
      if (k !== null && v !== NOT_LITERAL) out[k] = v;
    }
    return Object.keys(out).length ? out : NOT_LITERAL;
  }
  return literalOf(x, depth);
}

function constsOf(program) {
  const consts = new Map();
  const twice = new Set();
  walk(program, (n) => {
    if (n.type !== 'VariableDeclarator' || n.id?.type !== 'Identifier' || !n.init) return;
    if (consts.has(n.id.name)) twice.add(n.id.name);
    consts.set(n.id.name, n.init);
  });
  for (const name of twice) consts.delete(name);
  return consts;
}

function storyArgs(program, consts) {
  let component = null;
  const args = [];
  const metaOf = (node) => {
    const o = unwrapExpr(node?.type === 'Identifier' ? consts.get(node.name) : node);
    return o?.type === 'ObjectExpression' ? o : null;
  };
  const propOf = (o, key) => o?.properties.find((p) => p.type === 'Property' && !p.computed && keyName(p.key) === key)?.value;
  for (const st of program.body) {
    if (st.type === 'ExportDefaultDeclaration') {
      const meta = metaOf(st.declaration);
      const c = unwrapExpr(propOf(meta, 'component'));
      if (c?.type === 'Identifier') component = c.name;
      const a = propOf(meta, 'args');
      if (a) args.push({ base: true, node: a });
    } else if (st.type === 'ExportNamedDeclaration' && st.declaration?.type === 'VariableDeclaration') {
      for (const d of st.declaration.declarations) {
        const a = propOf(metaOf(d.init), 'args');
        if (a) args.push({ base: false, node: a });
      }
    }
  }
  if (!component || !args.length) return [];
  const base = args.filter((a) => a.base).map((a) => sampleOf(a.node, consts)).find((v) => v !== NOT_LITERAL && typeof v === 'object') || {};
  const stories = args.filter((a) => !a.base).map((a) => sampleOf(a.node, consts)).filter((v) => v !== NOT_LITERAL && typeof v === 'object' && !Array.isArray(v));
  return (stories.length ? stories : [{}]).map((v) => ({ tag: component, props: {}, samples: { ...base, ...v } }));
}

const jsxName = (n) => (n?.type === 'JSXIdentifier' ? n.name : n?.type === 'JSXMemberExpression' ? `${jsxName(n.object)}.${n.property.name}` : null);

const MAX_GALLERY_BYTES = 1024 * 1024;

function fileIndex(root, file, gallery = false) {
  let text;
  try {
    text = fs.readFileSync(path.join(root, file), 'utf8');
  } catch {
    return null;
  }
  if (gallery && text.length > MAX_GALLERY_BYTES) return null;
  if (!/<[A-Z]/.test(text) && !(gallery && /\bargs\b/.test(text))) return { imports: [], elements: [] };
  let r;
  try {
    r = parseSync(file, text, /\.m?jsx?$/.test(file) ? { lang: 'jsx' } : undefined);
  } catch {
    return null;
  }
  const imports = [];
  for (const st of r.program.body) {
    if (st.type !== 'ImportDeclaration') continue;
    for (const s of st.specifiers) {
      imports.push({ local: s.local.name, source: st.source.value, imported: s.type === 'ImportDefaultSpecifier' ? 'default' : s.type === 'ImportNamespaceSpecifier' ? '*' : keyName(s.imported) });
    }
  }
  const consts = gallery ? constsOf(r.program) : null;
  const elements = gallery ? storyArgs(r.program, consts) : [];
  walk(r.program, (n) => {
    if (n.type !== 'JSXElement') return;
    const tag = jsxName(n.openingElement.name);
    if (!tag || !/^[A-Z]|\./.test(tag)) return;
    const props = {};
    for (const a of n.openingElement.attributes) {
      if (a.type !== 'JSXAttribute' || a.name?.type !== 'JSXIdentifier') continue;
      const v = a.value === null ? true : a.value.type === 'JSXExpressionContainer' ? literalOf(a.value.expression) : a.value.type === 'Literal' ? a.value.value : NOT_LITERAL;
      if (v !== NOT_LITERAL) props[a.name.name] = v;
    }
    let children;
    if (n.children.length) {
      const parts = n.children.map((c) => (c.type === 'JSXText' ? c.value : c.type === 'JSXExpressionContainer' && c.expression.type !== 'JSXEmptyExpression' ? literalOf(c.expression) : NOT_LITERAL));
      if (!parts.includes(NOT_LITERAL)) {
        const t = parts.join('').replace(/\s+/g, ' ').trim();
        if (t) children = t;
      }
    }
    const nested = children === undefined && n.children.some((c) => c.type === 'JSXElement') ? (n.children.every((c) => c.type === 'JSXText' || c.type === 'JSXElement') ? n.children.map((c) => (c.type === 'JSXText' ? c.value : ' ')).join('').replace(/\s+/g, ' ').trim() : '') : undefined;
    const element = { tag, props, children, nested };
    if (gallery) {
      const samples = {};
      for (const a of n.openingElement.attributes) {
        if (a.type !== 'JSXAttribute' || a.name?.type !== 'JSXIdentifier' || a.value === null) continue;
        const v = a.value.type === 'JSXExpressionContainer' ? sampleOf(a.value.expression, consts) : a.value.type === 'Literal' ? a.value.value : NOT_LITERAL;
        if (v !== NOT_LITERAL) samples[a.name.name] = v;
      }
      if (Object.keys(samples).length) element.samples = samples;
    }
    elements.push(element);
  });
  return { imports, elements };
}

const stem = (f) => path.posix.basename(String(f)).replace(/\.[^.]+$/, '').replace(/^index$/, '');

export function findUsages(repo, scan, id, limit = 12) {
  if (!scan || !Array.isArray(scan.components)) return [];
  const root = path.resolve(repo || scan.root || '.');
  let cache = usageCache.get(scan);
  if (!cache) {
    cache = { files: new Map(), results: new Map() };
    usageCache.set(scan, cache);
  }
  const key = `${id}\u0000${limit}`;
  if (cache.results.has(key)) return cache.results.get(key);
  const target = scan.components.find((c) => c.id === id);
  if (!target) return [];
  const [targetFile, exportName = target.exportName] = String(id).split('#');
  const files = new Set([targetFile]);
  for (const c of scan.components) if (Array.isArray(c.uses) && c.uses.includes(id) && c.file) files.add(c.file);
  const galleries = new Set(Array.isArray(scan.galleries) ? scan.galleries : []);
  const named = exportName !== 'default' && scan.components.filter((c) => c.exportName === exportName || c.name === target.name).length === 1;
  let resolve = null;
  try {
    resolve = galleries.size ? resolverFor(scan) : null;
  } catch {
    resolve = null;
  }
  const found = [];
  for (const file of new Set([...files, ...galleries])) {
    const gallery = galleries.has(file);
    let idx = cache.files.get(`${gallery ? 'g' : 'a'}\u0000${file}`);
    if (idx === undefined) {
      idx = fileIndex(root, file, gallery);
      cache.files.set(`${gallery ? 'g' : 'a'}\u0000${file}`, idx);
    }
    if (!idx) continue;
    const tags = new Set();
    if (file === targetFile) {
      tags.add(target.name);
      if (exportName !== 'default') tags.add(exportName);
    }
    for (const im of idx.imports) {
      if (gallery) {
        const hit = resolve ? resolve(file, im.source) : null;
        if (!hit || hit.kind !== 'file' || (hit.file !== targetFile && !named)) continue;
      }
      if (im.imported === '*' || (/^[A-Z]/.test(im.local) && exportName !== 'default' && im.imported !== exportName && !/^default$/.test(im.imported))) tags.add(`${im.local}.${exportName === 'default' ? target.name : exportName}`);
      else if (target.access && im.imported === 'default' && stem(im.source) === stem(targetFile)) tags.add(`${im.local}.${target.access.slice(8)}`);
      else if (exportName !== 'default' && im.imported === exportName) tags.add(im.local);
      else if (exportName === 'default' && im.imported === 'default' && (stem(im.source) === stem(targetFile) || stem(im.source) === '' )) tags.add(im.local);
    }
    for (const el of idx.elements) {
      if (!tags.has(el.tag)) continue;
      const out = { file, props: el.props };
      if (el.children !== undefined) out.children = el.children;
      if (el.nested !== undefined) out.nested = el.nested;
      if (el.samples) out.samples = el.samples;
      if (gallery) out.gallery = true;
      found.push(out);
    }
  }
  const score = (u) => Object.keys(u.props).length + (u.children ? 2 : 0) + (u.samples ? Object.values(u.samples).filter((v) => typeof v !== 'boolean').length + 3 : 0);
  const result = found
    .map((u, i) => [u, i])
    .sort((a, b) => score(b[0]) - score(a[0]) || a[1] - b[1])
    .slice(0, limit)
    .map(([u]) => u);
  cache.results.set(key, result);
  return result;
}
