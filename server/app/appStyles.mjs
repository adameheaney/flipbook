import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const slash = (p) => p.replace(/\\/g, '/');
const conditionOf = (entry) => {
  if (typeof entry === 'string') return entry;
  if (Array.isArray(entry)) return entry.map(conditionOf).find(Boolean) ?? null;
  if (!entry || typeof entry !== 'object') return null;
  return ['import', 'module-sync', 'node', 'module', 'default'].map((k) => conditionOf(entry[k])).find(Boolean) ?? null;
};
const locate = (from) => (name) => {
  try {
    return createRequire(from).resolve(name);
  } catch (err) {
    const parts = name.split('/');
    const pkg = parts.splice(0, name.startsWith('@') ? 2 : 1).join('/');
    for (let dir = path.dirname(from); ; dir = path.dirname(dir)) {
      const at = path.join(dir, 'node_modules', pkg);
      if (fs.existsSync(path.join(at, 'package.json'))) {
        const { exports, module, main } = JSON.parse(fs.readFileSync(path.join(at, 'package.json'), 'utf8'));
        const listed = parts.length ? exports?.[`./${parts.join('/')}`] : (exports?.['.'] ?? exports);
        const file = conditionOf(listed) ?? (parts.length ? null : (module ?? main ?? 'index.js'));
        if (file && fs.existsSync(path.join(at, file))) return path.join(at, file);
        throw err;
      }
      if (path.dirname(dir) === dir) throw err;
    }
  }
};
const load = async (at) => {
  const mod = await import(`${pathToFileURL(at).href}?at=${fs.statSync(at).mtimeMs}`);
  return mod.default ?? mod;
};
const packages = new Map();
const loadPackage = (at) => {
  if (!packages.has(at)) packages.set(at, import(pathToFileURL(at).href).then((mod) => mod.default ?? mod));
  return packages.get(at);
};

const loadModule = (at) => {
  const key = `all:${at}`;
  if (!packages.has(key)) packages.set(key, import(pathToFileURL(at).href).then((mod) => (mod.default && typeof mod.default === 'object' ? { ...mod.default, ...mod } : mod)));
  return packages.get(key);
};
const TAILWIND4 = /@import\s+(?:url\()?["']tailwindcss|@(?:theme|apply|utility|variant|custom-variant|reference|source|plugin|config|tailwind)\b/;

function packageFolders(from) {
  const out = [];
  for (let at = from; ; at = path.dirname(at)) {
    const dir = path.join(at, 'node_modules');
    if (fs.existsSync(dir)) out.push(dir);
    if (path.dirname(at) === at) return out;
  }
}

async function styles({ file, app, flipbook, sassBefore, sassAliases, postcssAt }) {
  const fromFile = locate(file);
  const fromApp = locate(path.join(app, 'package.json'));
  const firstOf = (names) => names.map((n) => path.join(app, n)).find((p) => fs.existsSync(p));
  const uses = (name) => {
    try {
      return Boolean(fromApp(name));
    } catch {
      return false;
    }
  };
  const deps = new Set([file]);
  const dirs = new Set();

  const sassText = async () => {
    const sass = await loadPackage(fromApp('sass'));
    const findFileUrl = (url) => {
      const alias = Object.keys(sassAliases ?? {}).find((a) => url.startsWith(`${a}/`));
      if (alias) return pathToFileURL(path.join(sassAliases[alias], url.slice(alias.length)));
      try {
        return pathToFileURL(fromFile(url));
      } catch {
        return null;
      }
    };
    const before = sassBefore && !path.basename(file).startsWith('_') ? sassBefore : '';
    const out = sass.compileString(`${before}\n${fs.readFileSync(file, 'utf8')}`, { url: pathToFileURL(file), importers: [{ findFileUrl }], loadPaths: [path.dirname(file), ...packageFolders(path.dirname(file))], syntax: file.endsWith('.sass') ? 'indented' : 'scss' });
    for (const u of out.loadedUrls) if (u.protocol === 'file:') deps.add(path.resolve(decodeURIComponent(u.pathname).replace(/^\/([A-Za-z]:)/, '$1')));
    return out.css;
  };

  const tailwind3 = async (plugin, options) => {
    const places = [app, ...(postcssAt ? [path.dirname(postcssAt)] : [])];
    const names = typeof options?.config === 'string' ? [options.config] : ['tailwind.config.js', 'tailwind.config.cjs', 'tailwind.config.mjs', 'tailwind.config.ts'];
    const looked = places.flatMap((dir) => names.map((name) => path.resolve(dir, name)));
    for (const place of looked) deps.add(place);
    const at = looked.find((place) => fs.existsSync(place));
    if (!at) return plugin();
    const bases = [...new Set([app, ...(postcssAt && path.dirname(at) === path.dirname(postcssAt) ? [path.dirname(at)] : [])].map((dir) => path.normalize(dir)))];
    const loaded = (await loadPackage(fromApp('tailwindcss/loadConfig')))(at);
    const config = loaded.default ?? loaded;
    const listed = Array.isArray(config.content) ? config.content : (config.content?.files ?? []);
    return plugin({ ...config, content: [...new Set(listed.flatMap((c) => (typeof c === 'string' ? bases.map((dir) => slash(path.resolve(dir, c))) : [c]))), `${slash(flipbook)}/**/*.{tsx,jsx}`] });
  };

  const throughPostcss = async (css) => {
    const at = postcssAt;
    if (!at) return css;
    deps.add(at);
    const fromConfig = (name) => {
      try {
        return locate(at)(name);
      } catch {
        return fromApp(name);
      }
    };
    const config = await load(at);
    const listed = Array.isArray(config.plugins) ? config.plugins.map((p) => (Array.isArray(p) ? p : [p, {}])) : Object.entries(config.plugins ?? {});
    const plugins = [];
    let text = css;
    for (const [name, options] of listed) {
      if (typeof name !== 'string') {
        plugins.push(name);
        continue;
      }
      const plugin = await loadPackage(fromConfig(name));
      if (name === 'tailwindcss') plugins.push(await tailwind3(plugin, options));
      else if (name === '@tailwindcss/postcss') {
        plugins.push(plugin({ base: app, ...options }));
        if (/@import\s+["']tailwindcss/.test(text)) text += `\n@source "${slash(path.relative(path.dirname(file), flipbook))}/**/*.tsx";\n`;
      } else plugins.push(plugin(options));
    }
    let postcss;
    try {
      postcss = await loadPackage(fromConfig('postcss'));
    } catch {
      postcss = await loadPackage(locate(import.meta.filename)('postcss'));
    }
    const out = await postcss(plugins).process(text, { from: file, map: false });
    for (const m of out.messages) {
      if (m.type === 'dependency' && m.file) deps.add(path.resolve(m.file));
      if (m.type === 'dir-dependency' && m.dir) dirs.add(path.resolve(m.dir));
      if (/tailwind/.test(m.plugin ?? '')) for (const dir of [app, flipbook]) dirs.add(dir);
    }
    return out.css;
  };

  const throughTailwindVite = async (css) => {
    const fromPlugin = locate(fromApp('@tailwindcss/vite'));
    const { compile } = await loadModule(fromPlugin('@tailwindcss/node'));
    const { Scanner } = await loadModule(fromPlugin('@tailwindcss/oxide'));
    const compiler = await compile(css, { from: file, base: path.dirname(file), shouldRewriteUrls: true, onDependency: (at) => deps.add(path.resolve(at)) });
    const own = compiler.root === 'none' ? [] : [compiler.root === null ? { base: app, pattern: '**/*', negated: false } : { ...compiler.root, negated: false }];
    const scanner = new Scanner({ sources: [...own, ...compiler.sources, { base: flipbook, pattern: '**/*.{tsx,jsx}', negated: false }] });
    const out = compiler.build(scanner.scan());
    for (const dir of [app, flipbook]) dirs.add(dir);
    return out;
  };

  const inApp = postcssAt && path.dirname(postcssAt) === path.normalize(app);
  const viaVite = !inApp && TAILWIND4.test(fs.readFileSync(file, 'utf8')) && uses('@tailwindcss/vite');
  const text = /\.s[ac]ss$/i.test(file) ? await sassText() : fs.readFileSync(file, 'utf8');
  const css = await throughPostcss(viaVite ? await throughTailwindVite(text) : text);
  return { css, deps: [...deps], dirs: [...dirs] };
}

async function vanilla({ file, app }) {
  const fromApp = locate(path.join(app, 'package.json'));
  let at;
  try {
    at = fromApp('@vanilla-extract/integration');
  } catch {
    at = locate(fromApp('@vanilla-extract/vite-plugin'))('@vanilla-extract/integration');
  }
  const { compile, processVanillaFile } = await import(pathToFileURL(at).href);
  const { source, watchFiles } = await compile({ filePath: file, cwd: app, identOption: 'debug' });
  const sheets = [];
  const code = await processVanillaFile({
    source,
    filePath: file,
    identOption: 'debug',
    serializeVirtualCssPath: ({ fileName, source: css }) => {
      sheets.push({ name: fileName, css });
      return '';
    },
  });
  return { code, sheets, deps: [file, ...watchFiles], dirs: [] };
}

async function warm({ app }) {
  const fromApp = locate(path.join(app, 'package.json'));
  const soft = async (load) => {
    try {
      await load();
    } catch {
      return;
    }
  };
  const { dependencies, devDependencies } = JSON.parse(fs.readFileSync(path.join(app, 'package.json'), 'utf8'));
  const has = { ...dependencies, ...devDependencies };
  if ('@tailwindcss/vite' in has) {
    await soft(async () => {
      const fromPlugin = locate(fromApp('@tailwindcss/vite'));
      await Promise.all(['@tailwindcss/node', '@tailwindcss/oxide'].map((n) => loadModule(fromPlugin(n))));
    });
  }
  for (const name of ['postcss', 'tailwindcss', '@tailwindcss/postcss', 'autoprefixer', 'sass']) if (name in has) await soft(() => loadPackage(fromApp(name)));
  return {};
}

let last = Promise.resolve();
process.on('message', ({ id, job, ...args }) => {
  const run = () => (job === 'vanilla' ? vanilla(args) : job === 'warm' ? warm(args) : styles(args)).then(
    (value) => process.send({ id, value }),
    (err) => process.send({ id, error: String(err?.message || err) }),
  );
  last = last.then(run);
});
process.on('disconnect', () => process.exit(0));
