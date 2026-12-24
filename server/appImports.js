const FROM_APP = /\b(import|export)(\s+(?:type\s+)?)([^;"']*?)(\s*from\s*)(["']@app\/[^"'\n]*["'])/g;
const APP_PATH = /(["'])@app\/[^"'\n]*\1/g;
const MARK = '\u0000';

export function besideAppImports(text, from, to, rename) {
  if (!text.includes('@app/')) return rename(text, []);
  const kept = [];
  const theirs = [];
  const keep = (part) => `${MARK}${kept.push(part) - 1}${MARK}`;
  const local = (name) => {
    if (name === from) return to;
    theirs.push(name);
    return name;
  };
  const clause = (word, names) =>
    names
      .replace(/\{([^}]*)\}/, (_, list) => `{${list.replace(/(type\s+)?([\w$]+)(?:(\s+as\s+)([\w$]+))?/g, (whole, type = '', name, as, alias) => {
        const now = local(alias ?? name);
        return now === (alias ?? name) ? whole : `${type}${name}${as ?? ' as '}${now}`;
      })}}`)
      .replace(/^(\s*(?:\*\s+as\s+)?)([\w$]+)/, (whole, lead, name) => (word === 'import' ? `${lead}${local(name)}` : whole));
  const masked = text.replace(FROM_APP, (_, word, gap, names, between, path) => keep(`${word}${gap}${clause(word, names)}${between}${path}`)).replace(APP_PATH, keep);
  return rename(masked, theirs).replace(new RegExp(`${MARK}(\\d+)${MARK}`, 'g'), (_, i) => kept[i]);
}
