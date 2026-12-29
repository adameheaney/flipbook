import { ROOT, put, resetRoot } from '../setup.js';
import fs from 'node:fs';
import path from 'node:path';
import * as S from '../../server/store.js';
import * as V from '../../server/versions.js';

export const SPEC = { status: 'draft', description: 'A pill', props: [], examples: [{ id: 'plain', label: 'Plain', props: {} }], states: [{ id: 'default', label: 'Default', via: {} }], transitions: [] };

export function round(id, name, variants, at = new Date().toISOString()) {
  const letters = 'abcd';
  variants.forEach((css, i) => {
    const dir = `runs/${id}/${letters[i]}`;
    put(`${dir}/${name}.tsx`, `import './${name}.css';\nexport function ${name}() { return <span className="ds-${name.toLowerCase()}">x</span>; }\n`);
    put(`${dir}/${name}.css`, css);
    put(`${dir}/${name}.demo.tsx`, `import { ${name} } from './${name}';\nexport default ${name};\n`);
    put(`${dir}/spec.json`, { ...SPEC, name, kind: 'component' });
  });
  put(`runs/${id}/run.json`, { id, kind: 'component', name, brief: `Brief of ${id}`, picks: [], createdAt: at, chat: 'c1', variants: variants.map((_, i) => ({ id: letters[i], status: 'ready', notes: `Look ${letters[i]}: a note` })) });
}

export const blobs = () => {
  try {
    return fs.readdirSync(path.join(ROOT, 'versions', 'blobs'));
  } catch {
    return [];
  }
};
export const numbers = (kind, name) => V.list(kind, name).versions.map((v) => v.n);
export const live = (kind, name) => V.list(kind, name).versions.find((v) => v.live);
export function inApp(change) {
  V.syncAll();
  V.appRequest.begin();
  try {
    return change();
  } finally {
    V.syncAll();
    V.appRequest.end();
  }
}
export const pause = () => new Promise((r) => setTimeout(r, 3));

export function freshVersions() {
  S.setWorkspace(null);
  resetRoot();
  for (const f of ['versions', 'decisions.jsonl']) fs.rmSync(path.join(ROOT, f), { recursive: true, force: true });
  fs.rmSync(path.join(ROOT, 'runs', '.history'), { recursive: true, force: true });
  S.forget();
  V.forgetSyncs();
}
