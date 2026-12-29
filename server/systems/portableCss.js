import { parseSync } from 'oxc-parser';
import { parseCss } from '../checks/parseCss.js';
import { classText, compoundsOf, sameWeight, selectorText, splitList } from './selectors.js';

const SHORTEST_PIECE = 3;
const PAGE = new Set(['html', 'body']);
const PAGE_STATE = new Set(['root', 'host']);
const INHERITED = /^(?:font|font-.*|line-height|letter-spacing|word-spacing|text-align|text-rendering|-webkit-font-smoothing|-moz-osx-font-smoothing|-webkit-text-size-adjust|text-size-adjust|tab-size|white-space)$/;
const VAR = /var\(\s*(--[\w-]+)/g;
const NO_FALLBACK = /var\(\s*(--[\w-]+)\s*\)/g;
const DATA_THEME = 'data-theme';

export function classWords(code, file = 'design.tsx') {
  const exact = new Set();
  const starts = new Set();
  const ends = new Set();
  const add = (text, before, after) => {
    const pieces = text.split(/\s+/);
    pieces.forEach((piece, i) => {
      if (!piece) return;
      const open = after && i === pieces.length - 1;
      const cut = before && i === 0;
      if (!open && !cut) exact.add(piece);
      else if (piece.length >= SHORTEST_PIECE) (open ? starts : ends).add(piece);
    });
  };
  const walk = (node) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) return node.forEach(walk);
    if (node.type === 'ImportDeclaration') return;
    if (node.type === 'Literal' && typeof node.value === 'string') add(node.value, false, false);
    if (node.type === 'BinaryExpression' && node.operator === '+') {
      if (typeof node.left?.value === 'string') add(node.left.value, false, true);
      if (typeof node.right?.value === 'string') add(node.right.value, true, false);
    }
    if (node.type === 'TemplateLiteral') node.quasis.forEach((q, i) => add(q.value.cooked ?? q.value.raw, i > 0, i < node.expressions.length));
    if (node.type === 'Property' && !node.computed && node.key?.type === 'Identifier') exact.add(node.key.name);
    for (const [key, value] of Object.entries(node)) if (key !== 'type' && value && typeof value === 'object') walk(value);
  };
  walk(parseSync(file, code).program);
  return (name) => exact.has(name) || [...starts].some((s) => name.startsWith(s)) || [...ends].some((s) => name.endsWith(s));
}

const NO_MARKS = { light: { classes: [], attributes: {} }, dark: { classes: [], attributes: {} } };

function themeIn(part, marks) {
  for (const theme of ['dark', 'light']) {
    const mark = marks[theme];
    if (part.type === 'class' && mark.classes.includes(part.name)) return theme;
    if (part.type === 'attribute' && Object.hasOwn(mark.attributes, part.name) && (!part.how || part.value === mark.attributes[part.name])) return theme;
  }
  if (part.type === 'attribute' && part.name === DATA_THEME && part.value) return ['dark', 'light'].includes(part.value) ? part.value : 'other';
  return part.type === 'state' && (part.name === 'is' || part.name === 'where') && part.list.length ? themeOfAll(part.list, marks) : null;
}

function themeOfAll(list, marks) {
  const inside = list.map((compounds) => {
    const parts = compounds.flatMap((c) => c.parts);
    const theme = parts.map((p) => themeIn(p, marks)).find(Boolean);
    return theme && parts.every((p) => p.type === 'any' || themeIn(p, marks)) ? theme : null;
  });
  return inside.every((t) => t && t === inside[0]) ? inside[0] : null;
}

const isPage = (part) => (part.type === 'tag' && PAGE.has(part.name)) || (part.type === 'state' && PAGE_STATE.has(part.name));

function classesFit(parts, used, note) {
  let any = false;
  for (const part of parts) {
    if (part.type === 'class') {
      if (!used(part.name)) return null;
      note?.(part.name);
      any = true;
    } else if (part.type === 'attribute' && used.otherSlot?.(part)) {
      return null;
    } else if (part.type === 'attribute' && used.slot?.(part)) {
      note?.(part.text, true);
      any = true;
    } else if (part.list?.length && part.name !== 'not') {
      const inside = part.list.map((compounds) => classesFit(compounds.flatMap((c) => c.parts), used, note));
      if (inside.every((x) => x === null)) return null;
      any ||= inside.some(Boolean);
    }
  }
  return any;
}

const notTheme = (part, marks) => {
  if (part.type !== 'state' || !part.list.length) return null;
  if (part.name === 'not') return themeOfAll(part.list, marks);
  const parts = part.list.length === 1 && /^(?:is|where)$/.test(part.name) ? part.list[0].flatMap((c) => c.parts) : [];
  return parts.length === 1 ? notTheme(parts[0], marks) : null;
};
const OPPOSITE = { light: 'dark', dark: 'light' };

function sorted(selector, { used, marks, note, nested }) {
  let theme = null;
  const left = [];
  const lead = [];
  for (const { joint, parts } of compoundsOf(selector)) {
    const page = !left.length && parts.some(isPage);
    const kept = parts.filter((p) => {
      const t = themeIn(p, marks);
      const not = t ? null : notTheme(p, marks);
      theme = t ?? OPPOSITE[not] ?? theme;
      return !t && !not;
    });
    if (page && kept.length && kept.every(isPage)) lead.push({ joint, parts: kept });
    else if (kept.length) left.push({ joint, parts: kept });
  }
  if (theme === 'other') return { kind: 'none' };
  if (!left.length) return { kind: 'page', theme };
  if (left.at(-1).parts.some(isPage)) return { kind: 'none' };
  const fit = classesFit(left.flatMap((c) => c.parts), used, note);
  if (fit === null) return { kind: 'none' };
  const above = theme || lead.some((c) => c.parts.some((p) => p.name === 'host')) ? [] : lead;
  if (lead.length && !above.length) left[0] = { ...left[0], joint: '' };
  return { kind: fit || nested || left.some((c) => c.parts.some((p) => p.type === 'nesting')) ? 'own' : 'base', theme, compounds: trimmed([...above, ...left], used) };
}

function trimmed(compounds, used) {
  return compounds.map((c) => ({
    ...c,
    parts: c.parts.map((p) => {
      if (!p.list?.length || !/^(?:is|where|has)$/.test(p.name)) return p;
      const list = p.list.filter((inner) => classesFit(inner.flatMap((x) => x.parts), used) !== null);
      return list.length === p.list.length || (p.name !== 'where' && !sameWeight(list, p.list)) ? p : { ...p, list, text: `:${p.name}(${list.map((inner) => selectorText(trimmed(inner, used))).join(', ')})` };
    }),
  }));
}

const KEEPS_ITS_OWN = [
  ['font-style', ['i', 'em', 'cite', 'address', 'dfn', 'var']],
  ['font-weight', ['b', 'strong', 'th', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6']],
  ['font-size', ['small', 'sub', 'sup', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6']],
  ['font', ['button', 'input', 'select', 'textarea', 'code', 'kbd', 'samp', 'pre']],
];

const GROUPS = /^@(?:media|supports|layer|container|scope|starting-style|document)\b/i;
const nameOf = (text) => text.slice(0, text.indexOf(':')).trim();
const valueOf = (text) => text.slice(text.indexOf(':') + 1).trim();
const DARK = `[${DATA_THEME}="dark"]`;
const ON_PAGE = { dark: DARK, light: `:where(html):not(${DARK})` };
const underTheme = (theme, text) => (theme ? `${ON_PAGE[theme]} ${text}` : text);
const indented = (text) => text.replace(/^(?=.)/gm, '  ');

const marked = (compounds) => compounds.at(-1).parts.every((p) => p.type === 'attribute' && p.name.startsWith('data-') && p.value);

const SLOT = /\b(data-[\w-]+)=\{?["']([^"']+)["']/g;
export function portableCss(sheets, { code, marks = NO_MARKS, names = new Map() }, bySlot = false) {
  const used = classWords(code);
  const slots = new Set([...code.matchAll(SLOT)].map(([, name, value]) => `${name}=${value}`));
  if (bySlot) {
    const slotNames = new Set([...slots].map((x) => x.split('=')[0]));
    used.slot = (part) => part.how === '=' && slots.has(`${part.name}=${part.value}`);
    used.otherSlot = (part) => part.how === '=' && slotNames.has(part.name) && !used.slot(part);
  }
  const css = sheets.join('\n');
  const { nodes } = parseCss(css);
  const own = new Set();
  const ownSlots = new Set();
  let byName = false;
  const values = new Map();
  const pageText = new Map();
  const fromAbove = new Set();
  const tags = new Set([...code.matchAll(/<([a-z][a-z0-9]*)[\s/>]/g)].map((m) => m[1]));

  const survey = (list, nested = false) => {
    for (const node of list) {
      if (node.type === 'at' && GROUPS.test(node.prelude)) survey(node.children, nested);
      if (node.type !== 'rule') continue;
      const kinds = splitList(node.prelude).map((s) => sorted(s, { used, marks, nested, note: (name, slot) => (slot ? ownSlots : own).add(name) }));
      byName ||= kinds.some((k) => k.kind === 'base' && k.compounds.at(-1).parts.some((p) => p.type === 'tag' && tags.has(p.name)));
      if (kinds.some((k) => k.kind === 'page')) {
        if (kinds.some((k) => k.kind === 'page' && k.theme !== 'dark')) for (const d of node.children) if (d.type === 'decl' && INHERITED.test(nameOf(d.text))) pageText.set(nameOf(d.text), valueOf(d.text));
        for (const d of node.children) if (d.type === 'decl' && d.text.startsWith('--')) values.set(nameOf(d.text), `${values.get(nameOf(d.text)) ?? ''} ${d.text}`);
      }
      if (kinds.some((k) => k.kind === 'base' && marked(k.compounds))) for (const d of node.children) if (d.type === 'decl' && d.text.startsWith('--')) fromAbove.add(nameOf(d.text));
      if (kinds.some((k) => k.kind === 'own')) survey(node.children, true);
    }
  };
  survey(nodes);
  if (!own.size && !ownSlots.size) return !bySlot && slots.size ? portableCss(sheets, { code, marks, names }, true) : { css: '', classes: [], missing: [], byName };

  const classes = [...[...own].sort().map(classText), ...ownSlots];
  const notInside = `:not(:where([data-part] *, ${classes.map((c) => `${c} *`).join(', ')}))`;
  const outermost = `:where(${classes.join(', ')})${notInside}`;
  const inside = `:where(${classes.flatMap((c) => [c, `${c} *`]).join(', ')})`;
  const scoped = (compounds) => {
    const last = compounds.at(-1);
    const at = last.parts.findIndex((p) => p.type === 'element');
    const cut = at < 0 ? last.parts.length : at;
    return selectorText([...compounds.slice(0, -1), { ...last, parts: [...last.parts.slice(0, cut), { text: inside }, ...last.parts.slice(cut)] }]);
  };

  const fromPage = (name) => [...pageText].filter(([on]) => on === name || (name === 'font' && (on.startsWith('font-') || on === 'line-height'))).map(([on, value]) => `${on}: ${value};`);

  const build = (needed, spoken) => {
    const write = (list, nested) => list.map((node) => one(node, nested)).filter(Boolean).join('\n');
    const block = (prelude, inner) => (inner.trim() ? `${prelude} {\n${indented(inner)}\n}` : '');
    const one = (node, nested) => {
      if (node.type === 'decl') return `${node.text};`;
      if (node.type === 'stmt') return /^@layer\b/i.test(node.text) ? `${node.text};` : nested ? `${node.text};` : '';
      if (node.type === 'at') {
        if (GROUPS.test(node.prelude)) return block(node.prelude, write(node.children, nested));
        const [, what, name = ''] = /^@([\w-]+)\s*([^\s{]*)/.exec(node.prelude) ?? [];
        if (/keyframes$/i.test(what)) return !spoken || spoken(name.replace(/["']/g, '')) ? css.slice(node.start, node.end) : '';
        if (what === 'property') return needed.has(name) ? css.slice(node.start, node.end) : '';
        return '';
      }
      const kinds = splitList(node.prelude).map((s) => sorted(s, { used, marks, nested }));
      const selectors = kinds.flatMap((k) => (k.kind === 'own' ? [underTheme(k.theme, selectorText(k.compounds))] : k.kind === 'base' ? [underTheme(k.theme, marked(k.compounds) ? selectorText(k.compounds) : scoped(k.compounds))] : []));
      const out = [];
      const pages = [...new Set(kinds.filter((k) => k.kind === 'page').map((k) => k.theme))];
      if (pages.length) {
        const decls = node.children.filter((d) => d.type === 'decl');
        const vars = decls.filter((d) => d.text.startsWith('--') && needed.has(nameOf(d.text)));
        const above = vars.filter((d) => fromAbove.has(nameOf(d.text)));
        const kept = [...vars.filter((d) => !above.includes(d)), ...decls.filter((d) => INHERITED.test(nameOf(d.text)))];
        const at = (where) => pages.map((t) => (t ? `:where(${ON_PAGE[t]}) ${where}` : where)).join(', ');
        out.push(block(pages.map((t) => (t ? `:where(${ON_PAGE[t]})` : ':where(:root)')).join(', '), write(above, true)), block(at(outermost), write(kept, true)));
        if (decls.some((d) => nameOf(d.text) === 'font')) {
          for (const [what, list] of KEEPS_ITS_OWN) {
            const here = list.filter((t) => tags.has(t));
            if (here.length) out.push(block(at(`:where(${here.join(', ')})${outermost}`), `${what}: revert;`));
          }
        }
      }
      if (selectors.length) out.push(block(selectors.join(',\n'), write(node.children, true)));
      const asPage = nested ? [] : node.children.filter((d) => d.type === 'decl' && valueOf(d.text) === 'inherit').flatMap((d) => fromPage(nameOf(d.text)));
      if (selectors.length && asPage.length) out.push(block(selectors.map((sel) => `${sel}${notInside}`).join(',\n'), asPage.join('\n')));
      return out.filter(Boolean).join('\n');
    };
    return `${write(nodes, false)}\n`;
  };

  const needed = new Set();
  const need = (text) => {
    for (const [, name] of text.matchAll(VAR)) {
      if (needed.has(name) || names.has(name)) continue;
      needed.add(name);
      if (values.has(name)) need(values.get(name));
    }
  };
  need(build(needed));
  need(code);
  const full = build(needed);
  need(full);
  const said = `${build(needed).replace(/@(?:-\w+-)?keyframes\s+[\w-]+/gi, '')}\n${code}`;
  const words = new Set(said.match(/[\w-]+/g));
  const out = build(needed, (name) => words.has(name)).replace(VAR, (whole, name) => (names.has(name) ? whole.replace(name, names.get(name)) : whole)).replace(/(?<![\w-])--[\w-]+(?=\s*:)/g, (name) => names.get(name) ?? name);
  const set = new Set([...out.matchAll(/(?<![\w-])(--[\w-]+)\s*:/g), ...out.matchAll(/@property\s+(--[\w-]+)/g)].map((m) => m[1]));
  const missing = [...new Set([...out.matchAll(NO_FALLBACK)].map((m) => m[1]))].filter((n) => !set.has(n) && !code.includes(n));
  return { css: out, classes: [...own], missing };
}
