import * as S from '../store.js';

const OWN_DARK = /\[data-theme=["']?dark|prefers-color-scheme:\s*dark|light-dark\(/;

export function drawnWith(files, components = []) {
  const light = S.resolvedTokens();
  const inDark = S.resolvedTokens('dark');
  const names = new Set(S.usedTokenNames(files));
  for (const name of components) for (const n of S.usedTokenNames(S.readCode(S.artifactDir('component', name)))) names.add(n);
  const tokens = {};
  const dark = {};
  for (const n of [...names].sort()) {
    if (!(n in light)) continue;
    tokens[n] = light[n];
    if (inDark[n] !== light[n]) dark[n] = inDark[n];
  }
  const ownDark = Object.entries(files).some(([file, text]) => file.endsWith('.css') && OWN_DARK.test(text));
  return { tokens, ...(Object.keys(dark).length ? { dark } : {}), ...(ownDark ? { ownDark } : {}) };
}

function changesSince(had, light, inDark) {
  const out = [];
  for (const [name, was] of Object.entries(had.tokens || {})) {
    const now = light[name];
    if (now !== was) {
      out.push({ name, was, ...(now === undefined ? {} : { now }) });
      continue;
    }
    const wasDark = had.dark?.[name] ?? was;
    if (inDark[name] !== wasDark) out.push({ name, was: wasDark, now: inDark[name], dark: true });
  }
  return out;
}

export function tokensSince(run) {
  if (run.kind === 'tokens' || run.approved || S.getTokens().broken) return {};
  const light = S.resolvedTokens();
  const inDark = S.resolvedTokens('dark');
  const found = run.variants.filter((v) => v.status === 'ready' && v.drawnWith).map((v) => [v.id, changesSince(v.drawnWith, light, inDark)]);
  return Object.fromEntries(found.filter(([, changes]) => changes.length));
}
