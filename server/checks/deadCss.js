import { parseCss, selectorClasses } from './parseCss.js';
import { escapeRe, kebab } from '../text.js';


function splitTop(text) {
  const out = [];
  let depth = 0;
  let last = 0;
  let quote = null;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === '\\') i++;
      else if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'") quote = c;
    else if (c === '\\') i++;
    else if (c === '(' || c === '[') depth++;
    else if (c === ')' || c === ']') depth--;
    else if (c === ',' && depth === 0) {
      out.push(text.slice(last, i));
      last = i + 1;
    }
  }
  out.push(text.slice(last));
  return out.map((s) => s.trim()).filter(Boolean);
}

function evidence(code, root) {
  const exact = new Set();
  const prefixes = [];
  for (const m of code.matchAll(/(__|--)([A-Za-z0-9_-]*)/g)) {
    const before = /[\w-]*$/.exec(code.slice(Math.max(0, m.index - 80), m.index))[0];
    if (before !== root && /^ds-/.test(before)) continue;
    const suffix = m[1] + m[2];
    const after = code.slice(m.index + m[0].length, m.index + m[0].length + 4);
    const open = !m[2] || /[-_]$/.test(m[2]) || /^\$\{/.test(after) || /^['"`]\s*\+/.test(after);
    if (open) prefixes.push(suffix);
    else exact.add(suffix);
  }
  const all = [...exact, ...prefixes];
  return (suffix) => exact.has(suffix) || prefixes.some((p) => suffix.startsWith(p)) || all.some((e) => e.startsWith(suffix) && /^(?:__|--)/.test(e.slice(suffix.length)));
}

export function deadRules({ name, css, code }) {
  const root = `ds-${kebab(name)}`;
  const text = Array.isArray(code) ? code.join('\n') : String(code || '');
  if (!text.includes(root)) return { rules: [], classes: [] };
  const used = evidence(text, root);
  const own = new RegExp(`^${escapeRe(root)}(__|--)`);
  const rules = [];
  const classes = new Set();
  const deadSelector = (sel) => {
    const unused = selectorClasses(sel).filter((c) => c.depth === 0 && own.test(c.name) && !used(c.name.slice(root.length)));
    return unused.length ? unused.map((c) => c.name) : null;
  };
  const visit = (nodes, parentDead) => {
    for (const node of nodes) {
      if (node.type === 'at') {
        if (/^@(?:media|container|supports|layer|scope|document)\b/i.test(node.prelude)) visit(node.children || [], parentDead);
        continue;
      }
      if (node.type !== 'rule') continue;
      let dead = parentDead;
      if (!dead) {
        const found = splitTop(node.prelude).map(deadSelector);
        if (found.length && found.every(Boolean)) {
          dead = true;
          for (const list of found) for (const c of list) classes.add(c);
        }
      }
      if (dead) {
        rules.push({ start: node.start, end: node.end, selector: node.prelude });
        continue;
      }
      visit(node.children || [], false);
    }
  };
  visit(parseCss(css).nodes, false);
  return { rules, classes: [...classes] };
}

export function withoutRules(css, rules) {
  let out = css;
  for (const r of [...rules].sort((a, b) => b.start - a.start)) out = out.slice(0, r.start) + out.slice(r.start, r.end).replace(/[^\n]/g, ' ') + out.slice(r.end);
  return out;
}
