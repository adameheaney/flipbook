
function skipString(src, i) {
  const q = src[i];
  let j = i + 1;
  while (j < src.length && src[j] !== q) {
    if (src[j] === '\\') j++;
    else if (src[j] === '\n') break;
    j++;
  }
  return j + 1;
}

export function parseCss(src) {
  let i = 0;
  const n = src.length;
  const comments = [];
  const firstReal = (a, b) => {
    let k = a;
    while (k < b) {
      if (/\s/.test(src[k])) k++;
      else if (src[k] === '/' && src[k + 1] === '*') {
        const e = src.indexOf('*/', k + 2);
        k = e < 0 ? b : e + 2;
      } else break;
    }
    return k;
  };
  const lastReal = (a, b) => {
    let k = b;
    while (k > a && /\s/.test(src[k - 1])) k--;
    return k;
  };
  function list(nested) {
    const out = [];
    let start = i;
    let depth = 0;
    while (i < n) {
      const c = src[i];
      if (c === '/' && src[i + 1] === '*') {
        const e = src.indexOf('*/', i + 2);
        const end = e < 0 ? n : e + 2;
        comments.push([i, end]);
        i = end;
        continue;
      }
      if (c === '"' || c === "'") {
        i = skipString(src, i);
        continue;
      }
      if (c === '\\') {
        i += 2;
        continue;
      }
      if (c === '(' || c === '[') depth++;
      else if ((c === ')' || c === ']') && depth > 0) depth--;
      else if (depth === 0 && c === '{') {
        const ps = firstReal(start, i);
        const pe = lastReal(ps, i);
        const prelude = stripComments(src.slice(ps, pe)).trim();
        const node = { type: prelude.startsWith('@') ? 'at' : 'rule', prelude, start: ps, preludeEnd: pe, open: i };
        i++;
        node.children = list(true);
        node.close = i;
        node.end = Math.min(n, i + 1);
        i++;
        out.push(node);
        start = i;
        continue;
      } else if (depth === 0 && c === ';') {
        const ps = firstReal(start, i);
        if (ps < i) {
          const text = stripComments(src.slice(ps, i)).trim();
          out.push({ type: text.startsWith('@') ? 'stmt' : 'decl', text, start: ps, end: i + 1 });
        }
        i++;
        start = i;
        continue;
      } else if (depth === 0 && c === '}') {
        if (nested) {
          const ps = firstReal(start, i);
          const pe = lastReal(ps, i);
          if (ps < pe) out.push({ type: 'decl', text: stripComments(src.slice(ps, pe)).trim(), start: ps, end: pe });
          return out;
        }
        i++;
        start = i;
        continue;
      }
      i++;
    }
    const ps = firstReal(start, n);
    const pe = lastReal(ps, n);
    if (ps < pe) out.push({ type: 'decl', text: stripComments(src.slice(ps, pe)).trim(), start: ps, end: pe });
    return out;
  }
  const nodes = list(false);
  return { nodes, comments };
}

function stripComments(text) {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"' || c === "'") {
      const e = skipString(text, i);
      out += text.slice(i, e);
      i = e - 1;
    } else if (c === '/' && text[i + 1] === '*') {
      const e = text.indexOf('*/', i + 2);
      i = e < 0 ? text.length : e + 1;
    } else out += c;
  }
  return out;
}

function unescapeIdent(raw) {
  return raw.replace(/\\([0-9a-fA-F]{1,6}\s?|[\s\S])/g, (m, g) => (/^[0-9a-fA-F]/.test(g) && /^[0-9a-fA-F]{1,6}\s?$/.test(g) ? String.fromCodePoint(parseInt(g.trim(), 16)) : g));
}

export function selectorClasses(sel) {
  const out = [];
  let i = 0;
  let bracket = 0;
  let depth = 0;
  while (i < sel.length) {
    const c = sel[i];
    if (c === '"' || c === "'") {
      i = skipString(sel, i);
      continue;
    }
    if (c === '\\') {
      i += 2;
      continue;
    }
    if (c === '[') bracket++;
    else if (c === ']' && bracket) bracket--;
    else if (c === '(' && !bracket) depth++;
    else if (c === ')' && !bracket && depth) depth--;
    else if (c === '.' && !bracket && /[A-Za-z_\\\u0080-\uffff-]/.test(sel[i + 1] || '') && !/[0-9]/.test(sel[i - 1] || '')) {
      let j = i + 1;
      while (j < sel.length) {
        if (sel[j] === '\\') {
          const hex = /^\\[0-9a-fA-F]{1,6}\s?/.exec(sel.slice(j));
          j += hex ? hex[0].length : 2;
        } else if (/[A-Za-z0-9_\u0080-\uffff-]/.test(sel[j])) j++;
        else break;
      }
      out.push({ start: i, end: j, name: unescapeIdent(sel.slice(i + 1, j)), depth });
      i = j;
      continue;
    }
    i++;
  }
  return out;
}
