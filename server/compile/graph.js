const IMPORT_NAMES = /import\s*(?:([\w$]+)\s*,?\s*)?(?:\{([^}]*)\}|\*\s*as\s*[\w$]+)?\s*from\s*(["'])flipbook-unit:([^"']+)\3/g;

export function namesImported(code) {
  const out = [];
  for (const m of code.matchAll(IMPORT_NAMES)) {
    const names = m[1] ? ['default'] : [];
    for (const part of (m[2] || '').split(',')) {
      const name = part.trim().split(/\s+as\s+/)[0];
      if (name) names.push(name);
    }
    out.push({ rel: decodeURIComponent(m[4]), names });
  }
  return out;
}

export function sccs(nodes, edges) {
  let index = 0;
  const idx = new Map();
  const low = new Map();
  const stack = [];
  const on = new Set();
  const out = [];
  const visit = (v) => {
    idx.set(v, index);
    low.set(v, index);
    index += 1;
    stack.push(v);
    on.add(v);
    for (const w of edges(v)) {
      if (!idx.has(w)) {
        visit(w);
        low.set(v, Math.min(low.get(v), low.get(w)));
      } else if (on.has(w)) low.set(v, Math.min(low.get(v), idx.get(w)));
    }
    if (low.get(v) === idx.get(v)) {
      const group = [];
      let w;
      do {
        w = stack.pop();
        on.delete(w);
        group.push(w);
      } while (w !== v);
      out.push(group);
    }
  };
  for (const v of nodes) if (!idx.has(v)) visit(v);
  return out;
}
