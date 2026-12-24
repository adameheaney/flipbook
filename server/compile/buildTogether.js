import { AsyncLocalStorage } from 'node:async_hooks';
import { CHANGED } from '../fileStamp.js';

export function inputsByModule() {
  const here = new AsyncLocalStorage();
  const stamps = new Map();
  const everywhere = new Set();
  const read = new Map();
  const mine = () => {
    const id = here.getStore();
    if (id === undefined) return everywhere;
    if (!read.has(id)) read.set(id, new Set());
    return read.get(id);
  };
  return {
    inputs: {
      has(file) {
        if (!stamps.has(file)) return false;
        mine().add(file);
        return true;
      },
      set(file, at) {
        stamps.set(file, stamps.has(file) && stamps.get(file) !== at ? CHANGED : at);
        mine().add(file);
      },
    },
    during: (id, fn) => (id === undefined ? fn() : here.run(id, fn)),
    module: () => here.getStore(),
    modules: () => [...read.keys()],
    of(ids) {
      const out = new Map();
      for (const files of [everywhere, ...ids.map((id) => read.get(id) ?? [])]) for (const f of files) out.set(f, stamps.get(f));
      return out;
    },
  };
}

export const namedIn = (err) => [err, ...(Array.isArray(err?.errors) ? err.errors : [])].flatMap((e) => [e?.id, e?.loc?.file]).filter((f) => typeof f === 'string');

export function apart(jobs, files) {
  const folder = (file) => file.replace(/\\/g, '/').toLowerCase().replace(/[^/]*$/, '');
  const named = new Set(files.map(folder));
  const broken = jobs.filter((j) => named.has(folder(j.file)));
  if (broken.length && broken.length < jobs.length) return [jobs.filter((j) => !broken.includes(j)), ...broken.map((j) => [j])];
  const half = Math.ceil(jobs.length / 2);
  return [jobs.slice(0, half), jobs.slice(half)];
}

export function reachedFrom(entry, nextOf) {
  const seen = new Set([entry]);
  const out = new Set();
  const left = [{ id: entry, next: nextOf(entry), at: 0 }];
  while (left.length) {
    const top = left.at(-1);
    if (top.at < top.next.length) {
      const id = top.next[top.at++];
      if (seen.has(id)) continue;
      seen.add(id);
      left.push({ id, next: nextOf(id), at: 0 });
    } else {
      out.add(top.id);
      left.pop();
    }
  }
  return out;
}

function chunksOf(entry, byName) {
  const out = [];
  const seen = new Set();
  const visit = (chunk) => {
    if (!chunk || seen.has(chunk)) return;
    seen.add(chunk);
    for (const name of chunk.imports) visit(byName.get(name));
    out.push(chunk);
    for (const name of chunk.dynamicImports) visit(byName.get(name));
  };
  visit(entry);
  return out;
}

export function assembled(entry, output) {
  const chunks = chunksOf(entry, new Map(output.filter((o) => o.type === 'chunk').map((o) => [o.fileName, o])));
  if (chunks.length === 1) return entry.code;
  const name = (chunk) => JSON.stringify(`./${chunk.fileName}`);
  return `const flipbookParts = {
${chunks.map((c) => `${name(c)}: function (module, exports, require) {\n${c.code}\n}`).join(',\n')}
};
const flipbookMade = {};
const flipbookPart = (name) => {
  if (!Object.hasOwn(flipbookParts, name)) return require(name);
  if (!flipbookMade[name]) {
    flipbookMade[name] = { exports: {} };
    flipbookParts[name](flipbookMade[name], flipbookMade[name].exports, flipbookPart);
  }
  return flipbookMade[name].exports;
};
module.exports = flipbookPart(${name(entry)});
`;
}

export function noting(plugin, noted) {
  const next = new Map();
  return {
    next,
    plugin: {
      ...plugin,
      resolveId: {
        ...plugin.resolveId,
        handler(source, importer, extra) {
          return noted.during(importer, () => plugin.resolveId.handler.call(this, source, importer, extra));
        },
      },
      load(id) {
        return noted.during(id, () => plugin.load.call(this, id));
      },
      buildEnd() {
        for (const id of this.getModuleIds()) {
          const info = this.getModuleInfo(id);
          next.set(id, [...(info?.importedIds ?? []), ...(info?.dynamicallyImportedIds ?? [])]);
        }
      },
    },
  };
}
