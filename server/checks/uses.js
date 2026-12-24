const DS_IMPORT = /^\s*(?:import|export)\s+(type\s+)?([^'";]*?)\s*\bfrom\s*["']@ds\/([A-Za-z0-9]+)\/\3["']/gm;

const typesOnly = (specifiers) => /^\{[^}]*\}$/.test(specifiers.trim()) && specifiers.replace(/[{}]/g, '').split(',').map((s) => s.trim()).filter(Boolean).every((s) => /^type\s/.test(s));

const withoutBlockComments = (text) => text.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '));

export function importedComponents(files, name) {
  const out = [];
  for (const [file, text] of Object.entries(files || {})) {
    if (!file.endsWith('.tsx') || file === `${name}.demo.tsx` || typeof text !== 'string') continue;
    for (const m of withoutBlockComments(text).matchAll(DS_IMPORT)) if (!m[1] && !typesOnly(m[2]) && !out.includes(m[3])) out.push(m[3]);
  }
  return out;
}

export function usedComponents(files, name, approved, written = []) {
  const allowed = new Set(approved);
  const imported = importedComponents(files, name).filter((n) => n !== name && allowed.has(n));
  const first = (Array.isArray(written) ? written : []).filter((n, i, all) => imported.includes(n) && all.indexOf(n) === i);
  return [...first, ...imported.filter((n) => !first.includes(n))];
}
