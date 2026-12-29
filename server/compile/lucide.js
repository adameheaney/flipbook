import fs from 'node:fs';
import path from 'node:path';
import { packageDir } from '../packagePaths.js';

export const ICON_PREFIX = 'virtual:flipbook-icon/';
const IMPORT = /import\s*\{([^}]*)\}\s*from\s*(['"])lucide-react\2\s*;?/g;
const EXPORT_LINE = /^export \{([^}]*)\} from '\.\/icons\/([\w-]+)\.mjs';$/gm;

export function iconFiles(entrySource) {
  const map = new Map();
  for (const [, list, file] of entrySource.matchAll(EXPORT_LINE)) {
    for (const part of list.split(',')) {
      const m = /^\s*default as (\w+)\s*$/.exec(part);
      if (m) map.set(m[1], file);
    }
  }
  return map;
}

export function exportNames(entrySource) {
  const names = new Set();
  for (const [, list] of entrySource.matchAll(/^export \{([^}]*)\}/gm)) {
    for (const part of list.split(',')) {
      const m = /^\s*(?:\w+\s+as\s+)?(\w+)\s*$/.exec(part);
      if (m) names.add(m[1]);
    }
  }
  return names;
}

export function rewriteLucide(code, icons) {
  if (!code.includes('lucide-react')) return null;
  let changed = false;
  const out = code.replace(IMPORT, (whole, list) => {
    const parts = list.split(',').map((p) => p.trim()).filter(Boolean);
    const direct = [];
    const kept = [];
    for (const part of parts) {
      const m = /^(type\s+)?(\w+)(?:\s+as\s+(\w+))?$/.exec(part);
      if (!m) return whole;
      const [, isType, name, local = name] = m;
      if (!isType && icons.has(name)) direct.push(`import ${local} from '${ICON_PREFIX}${icons.get(name)}';`);
      else kept.push(part);
    }
    if (!direct.length) return whole;
    changed = true;
    const rest = kept.length ? ` import { ${kept.join(', ')} } from 'lucide-react';` : '';
    return direct.join(' ') + rest + '\n'.repeat(whole.split('\n').length - 1);
  });
  return changed ? out : null;
}

export function iconData(source) {
  const m = /const __iconData = (\{[\s\S]*?\n\});/.exec(source);
  return m ? m[1] : null;
}

export function lucideLoader(projectRoot) {
  const dir = path.join(packageDir('lucide-react', projectRoot) ?? path.join(projectRoot, 'node_modules', 'lucide-react'), 'dist', 'esm');
  let icons = null;
  const codes = new Map();
  return {
    icons() {
      if (!icons) {
        try {
          icons = iconFiles(fs.readFileSync(path.join(dir, 'lucide-react.mjs'), 'utf8'));
        } catch {
          icons = new Map();
        }
      }
      return icons;
    },
    module(file) {
      if (codes.has(file)) return codes.get(file);
      if (!/^[\w-]+$/.test(file)) return null;
      let data = null;
      try {
        data = iconData(fs.readFileSync(path.join(dir, 'icons', `${file}.mjs`), 'utf8'));
      } catch {
        return null;
      }
      if (!data) return null;
      codes.set(file, `import { createLucideIcon } from '@flipbook/lucide-core';\nexport default createLucideIcon(${data});\n`);
      return codes.get(file);
    },
  };
}
