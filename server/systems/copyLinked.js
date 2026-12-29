import fs from 'node:fs';
import path from 'node:path';
import { parseSync } from 'oxc-parser';
import * as S from '../store.js';
import { appPreview, appResolve } from '../app/files.js';
import { sharingLookups } from '../compile/packages.js';
import { activeCompiler } from '../compile/compiler.js';
import { findUsages } from '../port/spec.js';
import { parseModule } from '../port/slice.js';
import { sourceOf } from '../port/source.js';
import { transplant } from '../port/transplant.js';
import { flipbookPartName } from '../scan/compounds.js';
import { resolverFor } from '../scan/resolve.js';
import { slash } from '../paths.js';
import { portableCss } from './portableCss.js';

const MOST_BYTES = 1024 * 1024;
const IN_APP = /["']@app\//;
const ONLY_EXAMPLES = new Set(['demo-incomplete', 'demo-failed', 'spec-failed']);

const plain = (node) => {
  if (!node) return undefined;
  if (node.type === 'Literal') return node.value;
  if (node.type === 'ArrayExpression') return node.elements.map(plain);
  if (node.type === 'ObjectExpression') return Object.fromEntries(node.properties.filter((p) => p.type === 'Property').map((p) => [p.key.name ?? p.key.value, plain(p.value)]));
  return node.expression ? plain(node.expression) : undefined;
};

export function themeMarks(preview) {
  const none = () => ({ classes: [], attributes: {} });
  const marks = { light: none(), dark: none() };
  if (!preview) return marks;
  const { program } = parseSync(preview, fs.readFileSync(preview, 'utf8'));
  const page = program.body.flatMap((n) => n.declaration?.declarations ?? []).find((d) => d.id?.name === 'page');
  const read = plain(page?.init) ?? {};
  for (const theme of ['light', 'dark']) {
    const at = read[theme];
    if (!at || typeof at !== 'object') continue;
    const classes = at.className ?? at.class ?? at.attributes?.class;
    marks[theme].classes = (Array.isArray(classes) ? classes : String(classes ?? '').split(/\s+/)).filter(Boolean);
    marks[theme].attributes = Object.fromEntries(Object.entries(at.attributes ?? {}).filter(([k]) => k !== 'class'));
  }
  return marks;
}

const PACKAGE = 'package';
function exportedFrom({ repo, scan, root }, file, name, depth = 0) {
  if (depth > 8) return null;
  const rel = slash(path.relative(repo, file));
  const item = scan.components.find((c) => c.file === rel && c.exportName === name);
  if (item) return { component: item.id };
  const mod = parseModule(file, S.readText(file) ?? '');
  const step = (spec, imported) => {
    const at = appResolve(spec, file, { app: repo, root });
    if (at) return exportedFrom({ repo, scan, root }, at, imported, depth + 1);
    return spec.startsWith('.') || resolverFor(scan)(rel, spec)?.kind === 'file' ? null : { [PACKAGE]: spec, imported };
  };
  const local = mod.exportsMap?.get(name);
  const bound = local !== undefined && !mod.declOf.has(local) ? mod.imports.get(local) : null;
  if (bound) return step(bound.spec, bound.imported);
  if (local !== undefined) return { own: rel };
  const named = mod.reexports?.find((r) => r.exported === name);
  if (named) return step(named.spec, named.imported);
  for (const star of mod.reexports ?? []) {
    const found = star.exported === null && star.imported === null ? step(star.spec, name) : null;
    if (found && !(PACKAGE in found)) return found;
  }
  return null;
}

const APP_IMPORT = /^import\s+(type\s+)?([^'"]*?)\s*from\s*(['"])(@app\/[^'"]+)\3;?[ \t]*$/gm;
function withoutApp(demo, { name, repo, scan, root, linkedNames }) {
  let why = '';
  const out = demo.replace(APP_IMPORT, (whole, allTypes, what, _q, spec) => {
    const at = appResolve(spec, path.join(root, 'x.tsx'), { app: repo, root });
    const list = /^\{([\s\S]*)\}$/.exec(what.trim())?.[1];
    if (!at || list === undefined) {
      why ||= `its demo imports ${spec}`;
      return whole;
    }
    return list.split(',').map((x) => x.trim()).filter(Boolean).map((one) => {
      const [, type, from, as = from] = /^(type\s+)?(\w+)(?:\s+as\s+(\w+))?$/.exec(one) ?? [];
      if (allTypes || type) return `type ${as}<_A = any, _B = any> = any;`;
      const found = from ? exportedFrom({ repo, scan, root }, at, from) : null;
      if (found?.component && linkedNames[found.component]) {
        const to = linkedNames[found.component];
        return `import { ${to === as ? to : `${to} as ${as}`} } from '${to === name ? `./${name}` : `@ds/${to}/${to}`}';`;
      }
      if (found?.[PACKAGE]) return found.imported === 'default' ? `import ${as} from '${found[PACKAGE]}';` : `import { ${found.imported === as ? as : `${found.imported} as ${as}`} } from '${found[PACKAGE]}';`;
      why ||= `its demo uses ${from ?? one} from ${spec.slice(5)}`;
      return whole;
    }).join('\n');
  });
  return IN_APP.test(out) ? { why: why || 'its demo needs the app' } : { demo: out };
}

const tokenNames = () => new Map(S.getTokens().flat.flatMap((t) => (t.from ?? []).filter((n) => n !== `--${t.name}`).map((n) => [n, `--${t.name}`])));

const CSS_MODULE = /\.module\.\w+(?:\?|$)/;
async function sheetsOf(dir, name, compiler) {
  const { styles, problems } = await compiler.compile(`${dir}/${name}.demo.tsx`);
  if (problems.length) throw new Error(problems[0].message);
  if (styles.some(({ id }) => CSS_MODULE.test(id))) throw new Error('its styles are CSS modules, which Flipbook cannot copy yet');
  const out = [];
  for (const { id, url } of styles) {
    if (id.endsWith('tokens-in-the-app.css')) continue;
    const hit = await compiler.serve(url);
    if (hit) out.push(String(hit.body));
  }
  return out;
}

export function onlyLinked(scan, linkedNames) {
  const known = (id) => Object.hasOwn(linkedNames, id);
  return { ...scan, components: scan.components.filter((c) => known(c.id)).map((c) => ({ ...c, uses: (c.uses ?? []).filter(known) })) };
}

export async function copyLinked({ kind, name, spec }, { repo, scan, linkedNames, compiler = activeCompiler() }) {
  const id = `${spec.link.file}#${spec.link.export}`.toLowerCase();
  const component = scan.components.find((c) => c.id.toLowerCase() === id);
  if (!component) return { why: `its code is no longer in ${spec.link.file}` };
  if (component.other) return { why: `${spec.link.file} is not React` };
  const dir = S.artifactDir(kind, name);
  const had = S.readCode(dir);
  const partsOf = Object.fromEntries(
    scan.components.filter((c) => c.parts?.length).map((c) => [c.id, c.parts.map((p) => ({ ...p, flipbook: flipbookPartName(linkedNames[c.id] ?? c.name, p) }))]),
  );
  const input = sourceOf(repo, scan, component.id, { maxBytes: MOST_BYTES });
  const made = sharingLookups(() => transplant({ ...input, repo }, { name, kind, component, usages: findUsages(repo, scan, component.id) || [], flipbookNames: linkedNames, partsOf }));
  const stops = made.flags.find((f) => (f.blocks || f.rule === 'app-runtime') && !ONLY_EXAMPLES.has(f.rule));
  if (stops) return { why: stops.text };
  const code = made.files[`${name}.tsx`];
  if (IN_APP.test(code)) return { why: 'its code still needs the app' };
  const own = withoutApp(had[`${name}.demo.tsx`] ?? '', { name, repo, scan, root: S.getRoot(), linkedNames });
  if (own.why) return own;
  const { demo } = own;
  const sheets = await sheetsOf(`${S.KIND_DIR[kind]}/${name}`, name, compiler);
  const { css, missing, byName } = portableCss(sheets, { code: `${code}\n${demo.replace(/^import\b[^;]*;/gm, '')}`, marks: themeMarks(appPreview(S.getRoot())), names: tokenNames() });
  const tokens = new Set(S.getTokens().flat.map((t) => `--${t.name}`));
  const lost = missing.filter((n) => !tokens.has(n));
  const { link: _link, builtInApp: _built, builtAgainst: _against, approvedFrom: _from, ...design } = spec;
  return {
    files: { [`${name}.tsx`]: css ? `import './${name}.css';\n${code}` : code, ...(css ? { [`${name}.css`]: css } : {}), [`${name}.demo.tsx`]: demo },
    spec: design,
    lost,
    byName,
  };
}
