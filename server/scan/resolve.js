import fs from 'node:fs';
import path from 'node:path';
import { parseSync } from 'oxc-parser';
import { safeRead } from './safeRead.js';
import { DEFERRED_DIRS, CONFIG_FILE, walkTree } from './walk.js';
import { posix, walkAst, propName, calleeName } from './ast.js';

export const MAX_PARSE_BYTES = 400 * 1024;

const PROBE_EXT = ['.tsx', '.ts', '.jsx', '.js', '.mjs', '.mts', '.cjs', '.js.jsx'];

function parseJsonc(text) {
  let out = '';
  let i = 0;
  const s = text.replace(/^﻿/, '');
  while (i < s.length) {
    const c = s[i];
    if (c === '"') {
      let j = i + 1;
      while (j < s.length && s[j] !== '"') j += s[j] === '\\' ? 2 : 1;
      out += s.slice(i, j + 1);
      i = j + 1;
    } else if (c === '/' && s[i + 1] === '/') {
      while (i < s.length && s[i] !== '\n') i++;
    } else if (c === '/' && s[i + 1] === '*') {
      const end = s.indexOf('*/', i + 2);
      i = end < 0 ? s.length : end + 2;
    } else {
      out += c;
      i++;
    }
  }
  try {
    return JSON.parse(out.replace(/,(\s*[}\]])/g, '$1'));
  } catch {
    return null;
  }
}

export const statCache = new Map();
let folders = null;
export function listingFolders(read) {
  folders = new Map();
  try {
    return read();
  } finally {
    folders = null;
  }
}
function namesIn(dir) {
  try {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    return { kinds: new Map(entries.map((e) => [e.name, e])), names: new Set(entries.map((e) => e.name.toLowerCase())) };
  } catch (err) {
    return /^(?:ENOENT|ENOTDIR)$/.test(err.code) ? { kinds: new Map(), names: new Set() } : null;
  }
}
const PLAIN_NAME = /^[\w@$()[\]+,=&!# .-]*[\w@$()[\]+,=&!#-]$/;
function listedFile(abs) {
  const name = path.basename(abs);
  if (!folders || !PLAIN_NAME.test(name)) return undefined;
  const dir = path.dirname(abs);
  if (!folders.has(dir)) folders.set(dir, namesIn(dir));
  const listed = folders.get(dir);
  if (!listed) return undefined;
  if (!listed.names.has(name.toLowerCase())) return false;
  const entry = listed.kinds.get(name);
  return entry?.isFile() ? true : entry?.isDirectory() ? false : undefined;
}
function isFile(abs) {
  let v = listedFile(abs) ?? statCache.get(abs);
  if (v === undefined) {
    try {
      v = fs.statSync(abs).isFile();
    } catch {
      v = false;
    }
    statCache.set(abs, v);
  }
  return v;
}

export function libraryPackage(root, mods) {
  let json;
  try {
    json = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  } catch {
    return false;
  }
  if (!json || typeof json !== 'object') return false;
  const peer = json.peerDependencies && typeof json.peerDependencies === 'object' && 'react' in json.peerDependencies;
  const own = json.dependencies && typeof json.dependencies === 'object' && 'react' in json.dependencies;
  if (peer && !own) return true;
  const targets = [];
  const collect = (v, depth = 0) => {
    if (depth > 4 || !v) return;
    if (typeof v === 'string') targets.push(v);
    else if (typeof v === 'object') for (const x of Object.values(v)) collect(x, depth + 1);
  };
  collect(json.main);
  collect(json.module);
  collect(json.exports);
  const components = (m) => m && (m.reexports.length > 0 || [...m.cands.values()].some((c) => c.exportNames.length));
  return targets.some((t) => {
    const rel = t.replace(/^\.\//, '');
    const stem = rel.replace(/\.[cm]?[jt]sx?$/, '');
    return [rel, ...PROBE_EXT.map((e) => stem + e), ...PROBE_EXT.map((e) => `${rel.replace(/\/$/, '')}/index${e}`)].some((x) => components(mods.get(x)));
  });
}

function loadTsconfig(root, rel, depth = 0) {
  const got = safeRead(root, rel);
  if (!got.text) return null;
  const json = parseJsonc(got.text);
  if (!json || typeof json !== 'object') return null;
  const dir = path.posix.dirname(rel);
  const own = json.compilerOptions || {};
  let baseUrl = typeof own.baseUrl === 'string' ? path.posix.join(dir, own.baseUrl) : null;
  let paths = own.paths && typeof own.paths === 'object' ? own.paths : null;
  let pathsDir = dir;
  if (typeof json.extends === 'string' && json.extends.startsWith('.') && depth < 3) {
    const parentRel = path.posix.join(dir, json.extends.endsWith('.json') ? json.extends : `${json.extends}.json`);
    const parent = loadTsconfig(root, parentRel, depth + 1);
    if (parent) {
      if (baseUrl === null) baseUrl = parent.baseUrl;
      if (!paths) {
        paths = parent.paths;
        pathsDir = parent.pathsDir;
      }
    }
  }
  return { baseUrl, paths, pathsDir, dir };
}

function evalPath(n, env, depth = 0) {
  if (!n || depth > 10) return null;
  const rec = (x) => evalPath(x, env, depth + 1);
  switch (n.type) {
    case 'Literal':
      return typeof n.value === 'string' ? n.value : null;
    case 'TemplateLiteral': {
      let out = '';
      for (let i = 0; i < n.quasis.length; i++) {
        out += n.quasis[i].value?.cooked ?? '';
        if (i < n.expressions.length) {
          const v = rec(n.expressions[i]);
          if (v === null) return null;
          out += v;
        }
      }
      return out;
    }
    case 'Identifier': {
      if (n.name === '__dirname') return env.dir;
      if (n.name === '__filename') return env.file;
      const init = env.consts.get(n.name);
      return init ? rec(init) : null;
    }
    case 'MemberExpression': {
      const o = n.object;
      if (o.type === 'MetaProperty') {
        const p = n.property.name;
        return p === 'dirname' ? env.dir : p === 'url' || p === 'filename' ? env.file : null;
      }
      if (n.property.name === 'pathname' || n.property.name === 'href') return rec(o);
      return null;
    }
    case 'BinaryExpression': {
      if (n.operator !== '+') return null;
      const a = rec(n.left);
      const b = rec(n.right);
      return a === null || b === null ? null : a + b;
    }
    case 'ParenthesizedExpression':
    case 'TSAsExpression':
    case 'TSSatisfiesExpression':
    case 'TSNonNullExpression':
      return rec(n.expression);
    case 'NewExpression': {
      if (n.callee.type !== 'Identifier' || n.callee.name !== 'URL') return null;
      const a = rec(n.arguments[0]);
      const base = n.arguments[1] ? rec(n.arguments[1]) : env.file;
      return a === null || base === null ? null : path.resolve(path.dirname(base), a);
    }
    case 'CallExpression': {
      const nm = calleeName(n.callee);
      if (nm === 'cwd') return env.dir;
      const args = [];
      for (const a of n.arguments) {
        const v = rec(a);
        if (v === null) return null;
        args.push(v);
      }
      if (nm === 'resolve') return path.resolve(env.dir, ...args);
      if (nm === 'join') return path.resolve(env.dir, path.join(...args));
      if (nm === 'dirname' && args.length === 1) return path.dirname(args[0]);
      if (nm === 'fileURLToPath' && args.length === 1) return args[0];
      return null;
    }
    default:
      return null;
  }
}

function readBundlerAliases(root, rel, skipped) {
  const out = [];
  const got = safeRead(root, rel, MAX_PARSE_BYTES);
  if (!got.text) {
    skipped.push({ path: rel, reason: got.skipped || 'could not be read' });
    return out;
  }
  let parsed;
  try {
    parsed = parseSync(rel, got.text);
  } catch {
    skipped.push({ path: rel, reason: 'could not be parsed' });
    return out;
  }
  const dir = path.resolve(root, path.dirname(rel));
  const consts = new Map();
  for (const st of parsed.program.body) {
    const d = st.type === 'ExportNamedDeclaration' && st.declaration ? st.declaration : st;
    if (d.type === 'VariableDeclaration') for (const dec of d.declarations) if (dec.id.type === 'Identifier' && dec.init) consts.set(dec.id.name, dec.init);
  }
  const env = { dir, file: path.resolve(root, rel), consts };
  const toAbs = (v) => {
    if (v === null) return null;
    const inRoot = (abs) => {
      const r = path.relative(root, abs);
      return !r.startsWith('..') && !path.isAbsolute(r);
    };
    const first = path.isAbsolute(v) ? v : path.resolve(dir, v);
    if (inRoot(first)) return first;
    const second = path.resolve(dir, v.replace(/^[\\/]+/, ''));
    return inRoot(second) ? second : null;
  };
  const addAlias = (find, replacementNode, findLabel) => {
    const v = evalPath(replacementNode, env);
    const abs = toAbs(v);
    if (!abs) {
      skipped.push({ path: rel, reason: `alias ${findLabel} is computed at runtime or points outside the folder` });
      return;
    }
    out.push({ find, abs, from: rel, label: findLabel });
  };
  walkAst(parsed.program, (n) => {
    if (n.type !== 'Property' || propName(n.key) !== 'resolve' || n.value.type !== 'ObjectExpression') return;
    for (const p of n.value.properties) {
      if (p.type !== 'Property' || propName(p.key) !== 'alias') continue;
      const v = p.value;
      if (v.type === 'ObjectExpression') {
        for (const e of v.properties) {
          if (e.type !== 'Property') {
            skipped.push({ path: rel, reason: 'an alias spread from another object cannot be read' });
            continue;
          }
          const find = propName(e.key);
          if (find === null) {
            skipped.push({ path: rel, reason: 'an alias with a computed name cannot be read' });
            continue;
          }
          addAlias(find, e.value, `"${find}"`);
        }
      } else if (v.type === 'ArrayExpression') {
        for (const e of v.elements) {
          if (!e || e.type !== 'ObjectExpression') {
            skipped.push({ path: rel, reason: 'an alias entry that is not a plain object cannot be read' });
            continue;
          }
          let findNode = null;
          let repNode = null;
          for (const q of e.properties) {
            if (q.type !== 'Property') continue;
            if (propName(q.key) === 'find') findNode = q.value;
            else if (propName(q.key) === 'replacement') repNode = q.value;
          }
          if (!findNode || !repNode) continue;
          if (findNode.type === 'Literal' && findNode.regex) {
            try {
              addAlias(new RegExp(findNode.regex.pattern, findNode.regex.flags), repNode, `/${findNode.regex.pattern}/${findNode.regex.flags}`);
            } catch {
              skipped.push({ path: rel, reason: `alias /${findNode.regex.pattern}/ is not a valid pattern` });
            }
          } else if (findNode.type === 'Literal' && typeof findNode.value === 'string') addAlias(findNode.value, repNode, `"${findNode.value}"`);
          else skipped.push({ path: rel, reason: 'an alias whose "find" is computed at runtime (new RegExp(...)) cannot be read' });
        }
      } else skipped.push({ path: rel, reason: 'resolve.alias is not an object or array literal' });
    }
    return false;
  });
  return out;
}

function federatedModules(root, tree) {
  const out = [];
  const renamed = [];
  for (const rel of tree.files) {
    if (!CONFIG_FILE.test(rel) && !/federation[^/]*\.[cm]?[jt]s$/i.test(rel)) continue;
    const text = safeRead(root, rel, MAX_PARSE_BYTES).text ?? '';
    if (!/\b(?:exposes|remotes)\b/.test(text)) continue;
    let program;
    try {
      program = parseSync(rel, text).program;
    } catch {
      continue;
    }
    walkAst(program, (n) => {
      if (n.type !== 'ObjectExpression') return;
      const at = (key) => n.properties.find((p) => p.type === 'Property' && propName(p.key) === key)?.value;
      const entries = (o) => (o?.type === 'ObjectExpression' ? o.properties : []).flatMap((p) => (p.type === 'Property' && propName(p.key) ? [[propName(p.key), p.value.type === 'ObjectExpression' ? p.value.properties.find((q) => propName(q.key) === 'import')?.value?.value : p.value.value]] : []));
      const name = at('name')?.value;
      if (typeof name === 'string') for (const [key, value] of entries(at('exposes'))) if (typeof value === 'string') out.push({ find: path.posix.join(name, key), abs: path.resolve(root, path.dirname(rel), value) });
      for (const [key, value] of entries(at('remotes'))) if (typeof value === 'string' && value.includes('@') && value.split('@')[0] !== key) renamed.push([value.split('@')[0], key]);
    });
  }
  return [...out, ...renamed.flatMap(([from, to]) => out.filter((a) => a.find.startsWith(`${from}/`)).map((a) => ({ ...a, find: to + a.find.slice(from.length) })))];
}

export function buildResolver(root, tree, skip) {
  const relOf = (abs) => posix(path.relative(root, abs));
  const insideRoot = (abs) => {
    const r = path.relative(root, abs);
    return r !== '' && !r.startsWith('..') && !path.isAbsolute(r) && !r.split(path.sep).some((s) => s === 'node_modules' || s === '.git');
  };

  const pkgs = [];
  for (const rel of tree.pkgs.slice(0, 400)) {
    const got = safeRead(root, rel);
    if (!got.text) continue;
    let json;
    try {
      json = JSON.parse(got.text);
    } catch {
      skip(rel, 'package.json is not valid JSON');
      continue;
    }
    if (!json || typeof json !== 'object') continue;
    const dir = path.posix.dirname(rel) === '.' ? '' : path.posix.dirname(rel);
    pkgs.push({ dir, name: typeof json.name === 'string' ? json.name : '', json, deferred: dir.split('/').some((s) => DEFERRED_DIRS.has(s)) });
  }
  const deps = new Map();
  for (const p of pkgs) {
    if (p.deferred) continue;
    for (const f of ['dependencies', 'devDependencies', 'peerDependencies']) for (const [k, v] of Object.entries(p.json[f] || {})) if (!deps.has(k)) deps.set(k, String(v));
  }
  const workspace = new Map();
  for (const p of pkgs) if (p.name && p.dir !== '' && !workspace.has(p.name)) workspace.set(p.name, p);
  const nearestPkgDir = (rel) => {
    let best = null;
    for (const p of pkgs) if (p.dir && rel.startsWith(`${p.dir}/`) && (!best || p.dir.length > best.length)) best = p.dir;
    return best;
  };

  const aliasRules = [];
  const baseUrls = [];
  const shortcuts = [];
  for (const rel of tree.tsconfigs) {
    const t = loadTsconfig(root, rel);
    if (!t) {
      skip(rel, 'could not be read as JSON');
      continue;
    }
    const scopeDir = t.dir === '.' ? '' : t.dir;
    const base = t.baseUrl !== null ? t.baseUrl : t.pathsDir;
    if (t.baseUrl !== null) baseUrls.push({ dir: path.resolve(root, t.baseUrl), scope: scopeDir });
    for (const [pattern, targets] of Object.entries(t.paths || {})) {
      if (!Array.isArray(targets) || !targets.length) continue;
      const star = pattern.indexOf('*');
      const prefix = star < 0 ? pattern : pattern.slice(0, star);
      const suffix = star < 0 ? '' : pattern.slice(star + 1);
      const dirs = targets.filter((x) => typeof x === 'string').map((x) => path.posix.join(base === '.' ? '' : base, x));
      if (!dirs.length || dirs.every((d) => d.split('/').includes('node_modules'))) continue;
      aliasRules.push({
        scope: scopeDir,
        map: (spec) => {
          if (star < 0 ? spec !== pattern : !(spec.startsWith(prefix) && spec.endsWith(suffix) && spec.length >= prefix.length + suffix.length)) return null;
          const mid = star < 0 ? '' : spec.slice(prefix.length, spec.length - suffix.length);
          return dirs.map((d) => path.resolve(root, star < 0 ? d : d.replace('*', mid)));
        },
      });
    }
  }
  for (const rel of tree.bundlerConfigs) {
    for (const a of readBundlerAliases(root, rel, { push: (s) => skip(s.path, s.reason) })) {
      if (a.find instanceof RegExp) {
        const re = new RegExp(a.find.source, a.find.flags.replace('g', ''));
        aliasRules.push({ scope: '', map: (spec) => (re.test(spec) ? [a.abs] : null) });
      } else {
        const find = a.find;
        shortcuts.push({ scope: '', find, to: relOf(a.abs) || '.' });
        aliasRules.push({
          scope: '',
          map: (spec) => (spec === find ? [a.abs] : spec.startsWith(`${find}/`) ? [path.join(a.abs, spec.slice(find.length + 1))] : null),
        });
      }
    }
  }

  for (const a of federatedModules(root, tree)) aliasRules.push({ scope: '', find: a.find, abs: a.abs, map: (spec) => (spec === a.find ? [a.abs] : null) });

  const probe = (abs) => {
    if (!insideRoot(abs)) return null;
    if (isFile(abs)) return abs;
    for (const e of PROBE_EXT) if (isFile(abs + e)) return abs + e;
    const m = /\.(m?jsx?)$/.exec(abs);
    if (m) {
      const stem = abs.slice(0, -m[0].length);
      for (const e of ['.ts', '.tsx', '.mts', '.js', '.jsx']) if (isFile(stem + e)) return stem + e;
    }
    for (const e of PROBE_EXT) if (isFile(path.join(abs, `index${e}`))) return path.join(abs, `index${e}`);
    return null;
  };
  const conditionTarget = (v, depth = 0) => {
    if (typeof v === 'string') return v;
    if (!v || typeof v !== 'object' || depth > 5) return null;
    if (Array.isArray(v)) {
      for (const x of v) {
        const r = conditionTarget(x, depth + 1);
        if (r) return r;
      }
      return null;
    }
    for (const k of ['source', 'import', 'module', 'default', 'require', 'types']) {
      const r = conditionTarget(v[k], depth + 1);
      if (r && !/\.d\.[cm]?ts$/.test(r)) return r;
    }
    return null;
  };
  for (const rule of aliasRules) if (rule.find && probe(rule.abs)) shortcuts.push({ scope: '', find: rule.find, to: relOf(probe(rule.abs)) });
  for (const p of pkgs) for (const [key, value] of Object.entries(p.json.imports ?? {})) {
    const target = conditionTarget(value);
    if (!target?.startsWith('./')) continue;
    const [before, after = null] = key.split('*');
    aliasRules.push({
      scope: p.dir,
      map: (spec) => {
        if (after === null ? spec !== key : !(spec.startsWith(before) && spec.endsWith(after) && spec.length > before.length + after.length)) return null;
        return [path.resolve(root, p.dir, after === null ? target : target.replaceAll('*', spec.slice(before.length, spec.length - after.length)))];
      },
    });
  }
  const sourceOfBuilt = (abs) => {
    const rel = relOf(abs);
    const alt = rel.replace(/(^|\/)(dist|lib|build|out)\//, '$1src/');
    return alt !== rel ? probe(path.resolve(root, alt)) : null;
  };
  const wsEntry = (pkg, sub) => {
    const dir = path.resolve(root, pkg.dir);
    const exp = pkg.json.exports;
    const key = sub ? `./${sub}` : '.';
    let target = null;
    if (typeof exp === 'string' && !sub) target = exp;
    else if (exp && typeof exp === 'object') {
      const subpaths = Object.keys(exp).some((k) => k.startsWith('.'));
      if (!subpaths && !sub) target = conditionTarget(exp);
      else if (subpaths) {
        if (exp[key] !== undefined) target = conditionTarget(exp[key]);
        else {
          for (const k of Object.keys(exp)) {
            const star = k.indexOf('*');
            if (star < 0 || !key.startsWith(k.slice(0, star)) || !key.endsWith(k.slice(star + 1))) continue;
            const mid = key.slice(star, key.length - (k.length - star - 1));
            const t = conditionTarget(exp[k]);
            if (t) {
              target = t.replace('*', mid);
              break;
            }
          }
        }
      }
    }
    const tries = [];
    if (target) tries.push(path.resolve(dir, target));
    if (!sub) for (const f of ['module', 'main']) if (typeof pkg.json[f] === 'string') tries.push(path.resolve(dir, pkg.json[f]));
    for (const t of tries) {
      const hit = probe(t) || sourceOfBuilt(t);
      if (hit) return hit;
    }
    const fallbacks = sub ? [path.join(dir, 'src', sub), path.join(dir, sub)] : [path.join(dir, 'src', 'index'), path.join(dir, 'index')];
    for (const f of fallbacks) {
      const hit = probe(f);
      if (hit) return hit;
    }
    return null;
  };
  const packageNameOf = (spec) => {
    const parts = spec.split('/');
    return spec.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0];
  };

  const resolveImport = (fromRel, spec) => {
    if (!spec || spec.startsWith('node:') || spec.startsWith('data:') || spec.startsWith('virtual:') || /^https?:/.test(spec)) return null;
    const fromAbs = path.resolve(root, fromRel);
    if (spec.startsWith('.')) {
      const hit = probe(path.resolve(path.dirname(fromAbs), spec));
      return hit ? { kind: 'file', file: relOf(hit) } : null;
    }
    let matched = false;
    for (const rule of aliasRules) {
      if (rule.scope && !fromRel.startsWith(`${rule.scope}/`)) continue;
      const targets = rule.map(spec);
      if (!targets) continue;
      matched = true;
      for (const t of targets) {
        const hit = probe(t);
        if (hit) return { kind: 'file', file: relOf(hit) };
      }
    }
    const name = packageNameOf(spec);
    const ws = workspace.get(name);
    if (ws) {
      matched = true;
      const hit = wsEntry(ws, spec.slice(name.length + 1));
      if (hit) return { kind: 'file', file: relOf(hit) };
    }
    for (const b of baseUrls) {
      if (b.scope && !fromRel.startsWith(`${b.scope}/`)) continue;
      const hit = probe(path.join(b.dir, spec));
      if (hit && !deps.has(name)) return { kind: 'file', file: relOf(hit) };
    }
    return { kind: 'package', name, ...(matched ? { missing: true } : {}) };
  };
  const learn = ({ scope, find, to }) =>
    aliasRules.push({
      scope,
      map: (spec) => (spec === find ? [path.resolve(root, to)] : spec.startsWith(`${find}/`) ? [path.resolve(root, to, spec.slice(find.length + 1))] : null),
    });
  return { deps, nearestPkgDir, resolveImport, learn, shortcuts };
}

export const resolvers = new WeakMap();

export function resolverFor(scan) {
  let resolve = resolvers.get(scan);
  if (!resolve) {
    const root = path.resolve(scan.root);
    const built = buildResolver(root, walkTree(root), () => {});
    for (const s of scan.learned || []) built.learn(s);
    resolve = built.resolveImport;
    resolvers.set(scan, resolve);
  }
  return resolve;
}
