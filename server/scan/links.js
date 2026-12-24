import { AT, FROM, PATH, pathOf, pathRef } from './analyze.js';
import { GLOBAL_OBJECTS, HOOK_WRAPPERS, KEEP_TS, calleeName, loaderSpec, propName } from './ast.js';

export function moduleLinks(mods, resolveImport) {
  const fileOf = (mod, spec) => {
    const r = mod.resolved.get(spec);
    return r && r.kind === 'file' ? r.file : null;
  };
  const resolveExport = (file, name, seen = new Set()) => {
    const key = `${file}\0${name}`;
    if (seen.has(key)) return null;
    seen.add(key);
    const mod = mods.get(file);
    if (!mod) return null;
    if (mod.exportsLocal.has(name)) {
      const named = mod.exportsLocal.get(name) || (name === 'default' ? '*default*' : null);
      const local = named && !mod.cands.has(named) && mod.cands.has(mod.aliasTo.get(named)) ? mod.aliasTo.get(named) : named;
      if (local && mod.cands.has(local)) return { file, local };
      const b = local && mod.bindings.get(local);
      if (b) {
        const target = fileOf(mod, b.spec);
        if (target && b.imported !== '*') return resolveExport(target, b.imported, seen);
      }
      return { file, local };
    }
    for (const re of mod.reexports) {
      if (re.imported !== null && re.imported !== '*' && re.exported === name) {
        const target = fileOf(mod, re.spec);
        return target ? resolveExport(target, re.imported, seen) : null;
      }
    }
    if (name !== 'default') {
      for (const re of mod.reexports) {
        if (re.imported !== null) continue;
        const target = fileOf(mod, re.spec);
        const r = target && resolveExport(target, name, seen);
        if (r) return r;
      }
    }
    return null;
  };

  const namespaceOf = (file, name, seen = new Set()) => {
    const mod = mods.get(file);
    if (!mod || seen.has(file)) return null;
    seen.add(file);
    const bound = mod.bindings.get(mod.exportsLocal.get(name));
    if (bound?.imported === '*') return fileOf(mod, bound.spec);
    for (const re of mod.reexports) {
      if (re.imported === '*' && re.exported === name) return fileOf(mod, re.spec);
      const target = re.imported === null || re.exported === name ? fileOf(mod, re.spec) : null;
      const hit = target && namespaceOf(target, re.imported ?? name, seen);
      if (hit) return hit;
    }
    return null;
  };
  const exportFor = (file, imported, member) => {
    if (imported === '*') return member ? resolveExport(file, member) : null;
    if (member) {
      const at = imported === 'default' ? resolveExport(file, 'default')?.file ?? file : file;
      const attached = [...(mods.get(at)?.via ?? [])].find(([, access]) => access === `${imported}.${member}`)?.[0];
      if (attached) return resolveExport(at, attached);
      const space = namespaceOf(file, imported);
      if (space) return resolveExport(space, member);
    }
    return resolveExport(file, imported);
  };

  const followed = new Map();
  const follow = (mod, chain) => {
    const key = `${mod.rel}\0${chain.join('\n')}`;
    if (!followed.has(key)) followed.set(key, walkPath(mod, chain, new Set()));
    return followed.get(key);
  };
  const globals = [...mods.values()].flatMap((mod) => mod.globals.map((g) => ({ ...g, mod })));
  const known = (r) => Boolean(r?.local) && ['cands', 'low', 'bare'].some((k) => mods.get(r.file)?.[k].has(r.local));
  const walkPath = (mod, chain, seen) => {
    const [head, ...rest] = chain;
    const key = `${mod.rel}\0${chain.join('\n')}`;
    if (seen.has(key)) return null;
    seen.add(key);
    if (head.startsWith(AT)) return { file: head.slice(AT.length), local: rest[0] };
    if (head.startsWith(FROM)) return fromFile(resolveImport(mod.rel, head.slice(FROM.length))?.file, rest.length ? rest : ['default'], seen);
    if (!rest.length && known({ file: mod.rel, local: head })) return { file: mod.rel, local: head };
    const b = mod.bindings.get(head);
    if (b) return b.isType ? null : fromFile(fileOf(mod, b.spec), b.imported === '*' ? rest : [b.imported, ...rest], seen);
    const set = rest.length ? mod.assigned.get(head)?.get(rest[0]) : null;
    const hit = (set && valueAt(mod, set, rest.slice(1), seen)) || (mod.values.has(head) && valueAt(mod, mod.values.get(head), rest, seen));
    if (hit) return hit;
    return mod.values.has(head) ? null : fromGlobals(GLOBAL_OBJECTS.has(head) ? rest : chain, seen);
  };
  const attachedAt = (mod, key) => {
    const name = [...mod.via].find(([, access]) => access.endsWith(`.${key}`))?.[0];
    return name && known({ file: mod.rel, local: name }) ? { file: mod.rel, local: name } : null;
  };
  const eachIn = (mod, refs) => refs.flatMap((ref) => {
    if (!ref.root.startsWith(PATH) || !ref.root.endsWith('\n*')) return [ref];
    const seen = new Set();
    seen.all = [];
    walkPath(mod, pathOf(ref.root), seen);
    return seen.all.map((hit) => ({ ...ref, root: pathRef([AT + hit.file, hit.local]) }));
  });
  const fromGlobals = (chain, seen) => {
    for (const g of globals) {
      if (g.at.length > chain.length || g.at.some((x, i) => x !== chain[i])) continue;
      const hit = valueAt(g.mod, g.node, chain.slice(g.at.length), seen);
      if (hit) return hit;
    }
    return null;
  };
  const fromFile = (file, chain, seen) => {
    if (!file || !chain.length || !mods.has(file)) return null;
    const [name, ...rest] = chain;
    const direct = exportFor(file, name, rest[0]);
    if (rest.length < 2 && known(direct) && (!rest.length || direct.local !== resolveExport(file, name)?.local)) return direct;
    const r = resolveExport(file, name);
    if (r?.local) return walkPath(mods.get(r.file), [r.local, ...rest], seen);
    return name === 'default' && rest.length ? fromFile(file, rest, seen) : null;
  };
  const valueAt = (mod, node, rest, seen) => {
    let e = node;
    while (KEEP_TS.has(e?.type) || /^(?:ParenthesizedExpression|ChainExpression|AwaitExpression)$/.test(e?.type)) e = e.expression ?? e.argument;
    if (e?.type === 'Identifier') return walkPath(mod, [e.name, ...rest], seen);
    if (e?.type === 'MemberExpression' && !e.computed) return valueAt(mod, e.object, [e.property.name, ...rest], seen);
    if (e?.type === 'ImportExpression') return typeof e.source.value === 'string' ? walkPath(mod, [FROM + e.source.value, ...rest], seen) : null;
    if (e?.type === 'LogicalExpression') return valueAt(mod, e.left, rest, seen) || valueAt(mod, e.right, rest, seen);
    if (e?.type === 'ConditionalExpression') return valueAt(mod, e.consequent, rest, seen) || valueAt(mod, e.alternate, rest, seen);
    if (e?.type === 'ObjectExpression' && rest[0] === '*') {
      for (const p of e.properties) {
        const hit = p.type === 'SpreadElement' ? valueAt(mod, p.argument, rest, seen) : valueAt(mod, p.value, [], new Set());
        if (hit) seen.all?.push(hit);
      }
      return null;
    }
    if (/Function/.test(e?.type) && !rest.length) return seen.key ? attachedAt(mod, seen.key) : null;
    if (e?.type === 'ObjectExpression' && rest.length) {
      if (rest.length === 1) seen.key = rest[0];
      for (const p of [...e.properties].reverse()) {
        const hit = p.type === 'SpreadElement' ? valueAt(mod, p.argument, rest, seen) : propName(p.key) === rest[0] ? valueAt(mod, p.value, rest.slice(1), seen) : null;
        if (hit) return hit;
      }
    }
    if (e?.type !== 'CallExpression') return null;
    const name = calleeName(e.callee);
    const loads = loaderSpec(e.arguments[0]);
    if (name === 'require' && typeof e.arguments[0]?.value === 'string') return walkPath(mod, [FROM + e.arguments[0].value, ...rest], seen);
    if (loads) return walkPath(mod, [FROM + loads, 'default', ...rest], seen);
    if (name === 'assign') return [...e.arguments].reverse().reduce((hit, a) => hit || valueAt(mod, a, rest, seen), null);
    return name === 'freeze' || HOOK_WRAPPERS.has(name) ? valueAt(mod, e.arguments[0], rest, seen) : null;
  };
  const locate = (mod, root_, member) => {
    if (root_.startsWith(PATH)) return follow(mod, pathOf(root_));
    const own = [root_, mod.aliasTo.get(root_)].find((local) => known({ file: mod.rel, local }));
    if (own) return { file: mod.rel, local: own };
    const b = mod.bindings.get(root_);
    if (b?.isType) return null;
    const file = b && fileOf(mod, b.spec);
    const r = file && exportFor(file, b.imported, member);
    return known(r) ? r : follow(mod, member ? [root_, member] : [root_]);
  };
  return { fileOf, resolveExport, locate, eachIn };
}
