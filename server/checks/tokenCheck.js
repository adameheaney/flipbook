export const ALIAS = /\{([^}]+)\}/g;

const ONE_ALIAS = /^\{([^}]+)\}$/;
export const MAX_PROBLEMS = 20;
const GROUP_KEYS = ['$type', '$description', '$extensions', '$deprecated', '$root', '$extends'];
const isObject = (x) => Boolean(x) && typeof x === 'object' && !Array.isArray(x);
const HEX = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const badHex = (value) => value.trim().startsWith('#') && !HEX.test(value.trim());
const known = (type) => typeof type === 'string' && Boolean(type) && type !== 'other';

export function loopFrom(start, byPath, own) {
  const done = new Set();
  const walk = (p, chain) => {
    const at = chain.indexOf(p);
    if (at >= 0) return [...chain.slice(at), p];
    if (done.has(p)) return null;
    const t = byPath.get(p);
    if (!t) return null;
    for (const m of String(own(t)).matchAll(ALIAS)) {
      const loop = walk(m[1].trim(), [...chain, p]);
      if (loop) return loop;
    }
    done.add(p);
    return null;
  };
  return walk(start, []);
}

export const loopText = (loop, mode) =>
  `These tokens point to each other in a loop${mode === 'dark' ? ' in dark' : ''}: ${loop.slice(0, -1).join(', then ')}, then ${loop[loop.length - 1]} again. Give one of them a value instead of an alias.`;

function tokensOf(raw, problems) {
  const out = [];
  const walk = (node, trail) => {
    const p = trail.join('.');
    if ('$value' in node) {
      const kids = Object.keys(node).filter((k) => !k.startsWith('$') && node[k] && typeof node[k] === 'object');
      if (kids.length) problems.push({ code: 'shape', severity: 'error', path: p, text: `${p} has a "$value" and tokens inside it (${kids.slice(0, 3).join(', ')}). A token is either a value or a group.` });
      let ok = true;
      if (typeof node.$value !== 'string' && typeof node.$value !== 'number') {
        problems.push({ code: 'shape', severity: 'error', path: p, text: `${p} has a "$value" that is not text or a number.` });
        ok = false;
      }
      if (node.$type !== undefined && typeof node.$type !== 'string') problems.push({ code: 'shape', severity: 'error', path: p, text: `${p} has a "$type" that is not text.` });
      const dark = node.$extensions?.mode?.dark;
      if (dark !== undefined && typeof dark !== 'string') problems.push({ code: 'shape', severity: 'error', path: p, mode: 'dark', text: `${p} has a dark value that is not text.` });
      if (ok) out.push({ path: p, value: String(node.$value), type: typeof node.$type === 'string' ? node.$type : '', ...(typeof dark === 'string' && dark.trim() ? { dark } : {}) });
      return;
    }
    const said = Object.keys(node).filter((k) => k.startsWith('$'));
    const odd = said.find((k) => !GROUP_KEYS.includes(k));
    if (trail.length && odd && !Object.keys(node).some((k) => isObject(node[k]) && !k.startsWith('$'))) problems.push({ code: 'shape', severity: 'error', path: p, text: `${p} has no "$value", so it is not a token. It has "${odd}": is that a typing mistake?` });
    for (const key of Object.keys(node)) {
      if (key.startsWith('$')) continue;
      if (isObject(node[key])) walk(node[key], [...trail, key]);
    }
  };
  walk(raw, []);
  return out;
}

export function checkTokens(raw, { limit = MAX_PROBLEMS } = {}) {
  if (!isObject(raw)) return [{ code: 'shape', severity: 'error', text: 'tokens.json must be one JSON object of token groups.' }];
  const problems = [];
  const flat = tokensOf(raw, problems);
  const byPath = new Map(flat.map((t) => [t.path, t]));
  for (const mode of ['light', 'dark']) {
    const own = (t) => (mode === 'dark' && t.dark !== undefined ? t.dark : t.value);
    const inMode = mode === 'dark' ? { mode: 'dark' } : {};
    for (const t of flat) {
      if (mode === 'dark' && t.dark === undefined) continue;
      const value = own(t);
      if (badHex(value)) problems.push({ code: 'color', severity: 'warn', path: t.path, ...inMode, text: `${t.path} is ${value.trim()}${mode === 'dark' ? ' in dark' : ''}, which is not a color: after the # come 3, 4, 6 or 8 digits from 0 to f.` });
      const missing = new Set();
      for (const m of value.matchAll(ALIAS)) {
        const to = m[1].trim();
        if (!byPath.has(to) && !missing.has(to)) {
          missing.add(to);
          problems.push({ code: 'alias-missing', severity: 'warn', path: t.path, ...inMode, text: `${t.path} points to {${to}}${mode === 'dark' ? ' in dark' : ''}, which is not a token.` });
        }
      }
      const one = ONE_ALIAS.exec(value.trim());
      const target = one ? byPath.get(one[1].trim()) : null;
      if (target && known(t.type) && known(target.type) && t.type !== target.type) {
        problems.push({ code: 'alias-type', severity: 'warn', path: t.path, ...inMode, text: `${t.path} is a ${t.type} token, but it points to {${target.path}}${mode === 'dark' ? ' in dark' : ''}, which is a ${target.type} token. Point it to a ${t.type} token or give it a ${t.type} value.` });
      }
    }
    const looped = new Set();
    for (const t of flat) {
      if (looped.has(t.path)) continue;
      const loop = loopFrom(t.path, byPath, own);
      if (!loop) continue;
      const members = loop.slice(0, -1);
      if (members.some((p) => looped.has(p)) || (mode === 'dark' && members.every((p) => byPath.get(p).dark === undefined))) continue;
      for (const p of members) looped.add(p);
      problems.push({ code: 'alias-loop', severity: 'error', path: [...members].sort()[0], ...inMode, text: loopText(loop, mode) });
    }
  }
  const sorted = [...problems.filter((p) => p.severity === 'error'), ...problems.filter((p) => p.severity !== 'error')];
  return Number.isFinite(limit) ? sorted.slice(0, limit) : sorted;
}

const problemKey = (p) => `${p.code}|${p.path || ''}|${p.mode || ''}`;

export function newProblems(before, after) {
  const had = new Set((before || []).map(problemKey));
  return (after || []).filter((p) => !had.has(problemKey(p)));
}
