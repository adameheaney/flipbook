const CLOSES = { '(': ')', '[': ']' };
const IDENT = /^(?:\\[0-9a-fA-F]{1,6}\s?|\\[^\n]|[\w-]|[^\x00-\x7f])+/;

const unescaped = (raw) => raw.replace(/\\(?:([0-9a-fA-F]{1,6})\s?|([^\n]))/g, (_, hex, char) => (hex ? String.fromCodePoint(parseInt(hex, 16)) : char));
export const classText = (name) => `.${name.replace(/^(-?)(\d)/, (_, dash, d) => `${dash}\\3${d} `).replace(/[^\w\s\\-]|(?<=\\3\d )\s/g, (c) => (c.charCodeAt(0) > 127 ? c : `\\${c}`))}`;

function closing(text, from) {
  const close = CLOSES[text[from]];
  let depth = 0;
  let quote = '';
  for (let i = from; i < text.length; i += 1) {
    const c = text[i];
    if (c === '\\') i += 1;
    else if (quote) quote = c === quote ? '' : quote;
    else if (c === '"' || c === "'") quote = c;
    else if (c === text[from]) depth += 1;
    else if (c === close && !--depth) return i;
  }
  return text.length - 1;
}

export function splitList(text) {
  const out = [];
  let last = 0;
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === '\\') i += 1;
    else if (CLOSES[text[i]]) i = closing(text, i);
    else if (text[i] === ',') {
      out.push(text.slice(last, i).trim());
      last = i + 1;
    }
  }
  out.push(text.slice(last).trim());
  return out.filter(Boolean);
}

const TAKES_SELECTORS = /^(?:is|where|not|has|-webkit-any|-moz-any|matches)$/i;

function partAt(text, i) {
  const c = text[i];
  if (c === '&' || c === '*') return { type: c === '&' ? 'nesting' : 'any', text: c };
  if (c === '[') {
    const whole = text.slice(i, closing(text, i) + 1);
    const m = /^\[\s*([\w|-]+)\s*(?:([~|^$*]?=)\s*(?:"([^"]*)"|'([^']*)'|([^\s\]]+)))?/.exec(whole);
    return { type: 'attribute', text: whole, name: m?.[1] ?? '', how: m?.[2], value: m?.[3] ?? m?.[4] ?? m?.[5] };
  }
  const lead = /^(?:::?|[.#])/.exec(text.slice(i))?.[0] ?? '';
  const raw = IDENT.exec(text.slice(i + lead.length))?.[0] ?? '';
  if (!raw) return null;
  let whole = lead + raw;
  const name = unescaped(raw);
  if (lead === '.') return { type: 'class', text: whole, name };
  if (lead === '#') return { type: 'id', text: whole, name };
  if (!lead) return { type: 'tag', text: whole, name: name.toLowerCase() };
  let list = [];
  if (text[i + whole.length] === '(') {
    const end = closing(text, i + whole.length);
    const inner = text.slice(i + whole.length + 1, end);
    whole = text.slice(i, end + 1);
    if (TAKES_SELECTORS.test(name)) list = splitList(inner).map(compoundsOf);
  }
  const element = lead === '::' || /^(?:before|after|first-line|first-letter)$/i.test(name);
  return { type: element ? 'element' : 'state', text: whole, name: name.toLowerCase(), list };
}

export function compoundsOf(text) {
  const out = [];
  let joint = '';
  let parts = [];
  let i = 0;
  while (i < text.length) {
    const gap = /^\s*([>+~]|\|\|)?\s*/.exec(text.slice(i))[0];
    if (gap) {
      if (parts.length) out.push({ joint, parts });
      if (parts.length || gap.trim()) joint = gap.trim() ? ` ${gap.trim()} ` : out.length ? ' ' : '';
      parts = [];
      i += gap.length;
      continue;
    }
    const part = partAt(text, i);
    if (!part) throw new Error(`cannot read the selector ${text}`);
    parts.push(part);
    i += part.text.length;
  }
  if (parts.length) out.push({ joint, parts });
  return out;
}

export const selectorText = (compounds) => compounds.map((c, i) => (i || c.joint.trim() ? c.joint : '') + c.parts.map((p) => p.text).join('')).join('').trim();

const add = (a, b) => a.map((n, i) => n + b[i]);
const above = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
const strongest = (list) => list.map(weight).sort(above).at(-1) ?? [0, 0, 0];
function weight(compounds) {
  return compounds.flatMap((c) => c.parts).map((p) => {
    if (p.type === 'id') return [1, 0, 0];
    if (p.type === 'class' || p.type === 'attribute') return [0, 1, 0];
    if (p.type === 'tag' || p.type === 'element') return [0, 0, 1];
    if (p.type !== 'state' || p.name === 'where') return [0, 0, 0];
    return p.list.length ? strongest(p.list) : [0, 1, 0];
  }).reduce(add, [0, 0, 0]);
}
export const sameWeight = (a, b) => above(strongest(a), strongest(b)) === 0;
