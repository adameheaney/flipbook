import { playground } from './appItems.js';

export const GLOBAL_STYLE = /(?<!\.module)\.(?:css|s[ac]ss|less)$/i;
const FRAMEWORK_ENTRY = /(?:^|\/)(?:app\/(?:.*\/)?layout|pages\/_app|app\/root|routes\/__root)\.[jt]sx?$/;

export function entryStyles(mods, resolveImport) {
  const out = new Set();
  for (const mod of mods.values()) {
    if (playground(mod) || !(mod.mounts.length || mod.opaqueMounts.length || FRAMEWORK_ENTRY.test(mod.rel))) continue;
    for (const { spec } of mod.imports) {
      const hit = spec.includes('?') ? resolveImport(mod.rel, spec.split('?')[0]) : mod.resolved.get(spec);
      if (hit?.kind === 'file' && GLOBAL_STYLE.test(hit.file)) out.add(hit.file);
    }
  }
  return [...out].sort();
}
