const VALUE = String.raw`("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')`;

export function onlyUsedEnv(code, env) {
  let out = code;
  for (const name of Object.keys(env)) {
    if (!name.startsWith('VITE_')) continue;
    const given = new RegExp(String.raw`(["']?)\b${name}\b\1\s*:\s*${VALUE},?`, 'g');
    const rest = out.replace(given, '');
    if (!new RegExp(String.raw`\b${name}\b`).test(rest)) out = rest;
  }
  return out;
}
