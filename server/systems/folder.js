import fs from 'node:fs';
import path from 'node:path';
import * as S from '../store.js';
import { configDir } from '../brand.js';
import { folderSlug } from '../folderSlug.js';
import { ITEM_KINDS, dirOf, isItemKind } from '../kinds.js';
import { samePath, staysIn } from '../paths.js';

export const systemsDir = () => path.join(configDir(), 'systems');
export const systemFolder = (id) => path.join(systemsDir(), id);
export const systemRoot = (id) => path.join(systemFolder(id), S.DS_DIR);
const aboutFile = (id) => path.join(systemFolder(id), 'system.json');

const isId = (id) => typeof id === 'string' && id !== '' && folderSlug(id) === id && staysIn(systemsDir(), systemFolder(id));
export const isSaved = (id) => isId(id) && fs.existsSync(path.join(systemRoot(id), 'tokens.json')) && fs.existsSync(aboutFile(id));
export const isOpen = (id) => Boolean(S.repoRoot()) && samePath(path.resolve(S.repoRoot()), path.resolve(systemFolder(id)));

export function openSystem() {
  const id = S.repoRoot() ? path.basename(S.repoRoot()) : '';
  return isSaved(id) && isOpen(id) ? id : null;
}

export function checkSystem(id) {
  if (!isSaved(id)) throw new S.HttpError(404, 'There is no saved design system with that name.');
  return id;
}

export const itemKey = ({ kind, name }) => `${kind}/${name}`;
export function itemOf(key) {
  const [kind, name, ...rest] = String(key).split('/');
  if (rest.length || !isItemKind(kind) || !S.NAME_RE.test(name ?? '')) throw new S.HttpError(400, `"${key}" is not an item. Write it as component/Button, page/Checkout or shell/Main.`);
  return { kind, name };
}

const IMPORTED = /["']@ds\/([A-Za-z0-9]+)\/\1["']/g;
export function needsOf({ kind, name, spec, files }) {
  const out = new Set(Object.values(files).flatMap((text) => [...text.matchAll(IMPORTED)].map((m) => `component/${m[1]}`)));
  if (kind === 'page' && S.isObject(spec.shell) && typeof spec.shell.name === 'string') out.add(`shell/${spec.shell.name}`);
  out.delete(itemKey({ kind, name }));
  return [...out];
}

export function withNeeds(keys, byKey, follow = () => true) {
  const out = new Set();
  const visit = (key) => {
    if (out.has(key) || !byKey.has(key)) return;
    out.add(key);
    if (follow(key)) byKey.get(key).needs.forEach(visit);
  };
  keys.forEach(visit);
  return out;
}

export const isFinished = (item) => item?.spec.status === 'approved' || Boolean(item?.spec.link);

export function itemsIn(root) {
  const out = new Map();
  for (const kind of ITEM_KINDS) {
    for (const name of S.listDir(path.join(root, dirOf(kind)))) {
      const dir = path.join(root, dirOf(kind), name);
      const spec = S.NAME_RE.test(name) ? S.readJson(path.join(dir, 'spec.json'), null) : null;
      const files = S.isObject(spec) ? S.readCode(dir) : {};
      if (!files[`${name}.tsx`]) continue;
      out.set(itemKey({ kind, name }), { kind, name, spec, files });
    }
  }
  const shells = [...out.values()].filter((i) => i.kind === 'shell');
  const usual = shells.find((i) => i.spec.default === true) ?? shells[0];
  const known = new Set(shells.map((i) => i.name));
  for (const [key, item] of out) {
    const { shell } = item.spec;
    const spec = item.kind === 'page' && shell !== 'none' && !known.has(shell?.name) && isFinished(usual) ? { ...item.spec, shell: { ...(S.isObject(shell) ? shell : {}), name: usual.name } } : item.spec;
    out.set(key, { ...item, spec, needs: needsOf({ ...item, spec }) });
  }
  return out;
}

export function aboutSystem(id) {
  const about = S.readJson(aboutFile(id), null);
  return { id, name: typeof about?.name === 'string' && about.name ? about.name : id, savedAt: about?.savedAt ?? null, from: about?.from ?? null };
}
export const writeAbout = (folder, about) => S.writeJson(path.join(folder, 'system.json'), about);

export function readSystem(id) {
  const root = systemRoot(checkSystem(id));
  const file = path.join(root, 'tokens.json');
  S.assertParses(file);
  const raw = S.readJson(file, {});
  const rules = S.readJson(path.join(root, 'standards.json'), []);
  return { ...aboutSystem(id), root, raw, flat: S.flattenTokens(raw), rules: (Array.isArray(rules) ? rules : []).filter((r) => r?.id), items: itemsIn(root) };
}

const COLORS = ['bg', 'surface', 'text', 'accent', 'border'].map((n) => `color.${n}`);
const MOST_COLORS = 8;
const PLAIN_COLOR = /^(#[0-9a-f]{3,8}|(?:rgb|hsl|hwb|lab|lch|oklab|oklch|color)a?\([\w\s.,%/+-]*\)|[a-z]+)$/i;

function colorsOf(flat) {
  const [light, dark] = [S.resolveTokens(flat), S.resolveTokens(flat, 'dark')];
  const plain = flat.filter((t) => t.type === 'color' && PLAIN_COLOR.test(light[t.name].trim()) && PLAIN_COLOR.test(dark[t.name].trim()));
  const first = COLORS.map((p) => plain.find((t) => t.path === p)).filter(Boolean);
  const seen = new Set();
  return [...first, ...plain.filter((t) => !first.includes(t))]
    .map((t) => ({ name: t.name, light: light[t.name], dark: dark[t.name] }))
    .filter((c) => !seen.has(c.light.toLowerCase()) && seen.add(c.light.toLowerCase()))
    .slice(0, MOST_COLORS);
}

const LOOK = ['color-bg', 'color-surface', 'color-text', 'color-text-muted', 'color-accent', 'color-on-accent', 'color-border', 'surface-radius', 'control-radius', 'font-family-heading', 'font-family-sans'];
const PLAIN_VALUE = /^(?!.*(?:url|image|image-set|src)\()[^;{}<>\\]{1,300}$/i;
function lookOf(flat) {
  const of = (mode) => {
    const values = S.resolveTokens(flat, mode);
    return Object.fromEntries(LOOK.filter((n) => typeof values[n] === 'string' && PLAIN_VALUE.test(values[n])).map((n) => [n, values[n]]));
  };
  return { light: of('light'), dark: of('dark') };
}

const GENERIC = /^(?:ui-)?(?:serif|sans-serif|monospace|rounded)$|^(?:system-ui|cursive|fantasy|math|emoji|inherit|initial)$/i;
const familiesOf = (flat) => {
  const values = S.resolveTokens(flat);
  return [...new Set(flat.filter((t) => t.type === 'fontFamily').map((t) => values[t.name].split(',')[0].trim().replace(/^["']|["']$/g, '')).filter((f) => f && !GENERIC.test(f)))];
};

export const savedIds = () => S.listDir(systemsDir()).filter(isSaved);

export function listSystems() {
  const used = S.isObject(usedHere()) ? usedHere() : {};
  return savedIds().map((id) => {
    let system;
    try {
      system = readSystem(id);
    } catch (e) {
      return { ...aboutSystem(id), path: systemFolder(id), broken: e.message, colors: [], fonts: [], items: [], tokens: 0, rules: 0, open: isOpen(id) };
    }
    return {
      ...aboutSystem(id),
      path: systemFolder(id),
      colors: colorsOf(system.flat),
      look: lookOf(system.flat),
      fonts: familiesOf(system.flat),
      items: [...system.items.values()].map(({ kind, name, spec }) => ({ kind, name, description: typeof spec.description === 'string' ? spec.description : '' })),
      tokens: system.flat.length,
      rules: system.rules.length,
      open: isOpen(id),
      ...(used[id]?.at ? { usedHere: used[id].at } : {}),
    };
  }).sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true }));
}

const usedFile = () => path.join(S.getRoot(), 'systems.json');
export const usedHere = () => S.readJson(usedFile(), {});
export const noteUsed = (id, record) => {
  S.assertParses(usedFile());
  S.writeJson(usedFile(), { ...usedHere(), [id]: record });
};

export function deleteSystem(id) {
  checkSystem(id);
  if (isOpen(id)) throw new S.HttpError(409, 'That design system is open. Switch to another project first.');
  const { name } = aboutSystem(id);
  fs.rmSync(systemFolder(id), { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  S.forgetTree(systemFolder(id));
  const config = S.readConfig();
  S.saveConfig({ ...config, recent: config.recent.filter((p) => !samePath(path.resolve(p), path.resolve(systemFolder(id)))) });
  return { deleted: name };
}
