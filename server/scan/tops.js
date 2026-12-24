
export function readTops({ mod, program, idents, notRefs, binds, jsx, propRefs, expand }) {
  const tops = [];
  for (const st of program.body) {
    const d = (st.type === 'ExportNamedDeclaration' || st.type === 'ExportDefaultDeclaration') && st.declaration ? st.declaration : st;
    if (d.type === 'VariableDeclaration') {
      for (const dec of d.declarations) if (dec.id.type === 'Identifier') tops.push({ name: dec.id.name, start: dec.start, end: dec.end });
    } else if ((d.type === 'FunctionDeclaration' || d.type === 'ClassDeclaration') && d.id) tops.push({ name: d.id.name, start: st.start, end: st.end });
  }
  const topAt = (pos) => tops.find((t) => pos >= t.start && pos < t.end) || null;
  const byName = new Map();
  for (const t of tops) {
    t.refs = [];
    t.idents = new Set();
    if (!byName.has(t.name)) byName.set(t.name, t);
  }
  const refsIn = (start, end) => {
    const bound = new Set(binds.filter((b) => b.pos >= start && b.pos < end).map((b) => b.name));
    return idents.filter((id) => id.pos >= start && id.pos < end && !notRefs.has(id.pos) && !bound.has(id.name)).map((id) => id.name);
  };
  for (const t of tops) for (const name of refsIn(t.start, t.end)) t.idents.add(name);
  for (const j of jsx) if (j.component) topAt(j.pos)?.refs.push(...expand(j.root, j.member));
  for (const p of propRefs) topAt(p.pos)?.refs.push(...expand(p.root, null));
  for (const c of [...mod.cands.values(), ...mod.low.values()]) {
    const seen = new Set();
    const todo = refsIn(c.start, c.end);
    while (todo.length) {
      const name = todo.pop();
      if (seen.has(name)) continue;
      seen.add(name);
      const h = byName.get(name);
      if (!h || mod.cands.has(name) || (h.start <= c.start && h.end >= c.end)) continue;
      c.refs.push(...h.refs);
      todo.push(...h.idents);
    }
    c.reach = seen;
  }
}
