import fs from 'node:fs';
import path from 'node:path';
import * as S from '../store.js';
import { libraryNow, libraryReady } from '../app/library.js';
import { fontsOf } from '../fonts.js';
import { folderSlug } from '../folderSlug.js';
import { ITEM_KINDS, dirOf } from '../kinds.js';
import { realPath, staysIn } from '../paths.js';
import { SAMPLE_NAME, productTitle } from '../workspace.js';
import { copyLinked, onlyLinked } from './copyLinked.js';
import { aboutSystem, isFinished, isOpen, isSaved, itemKey, itemOf, itemsIn, needsOf, systemFolder, systemsDir, withNeeds, writeAbout } from './folder.js';

const MAX_NAME = 100;
const NOT_KEPT = ['builtAgainst', 'approvedFrom', 'replaces', 'link', 'builtInApp', 'imported', 'specDirty'];
const portableSpec = (spec) => Object.fromEntries(Object.entries(spec).filter(([k]) => !NOT_KEPT.includes(k)));
const projectName = () => productTitle(S.getProduct()) || (S.repoRoot() ? path.basename(S.repoRoot()) : SAMPLE_NAME);
const finished = () => new Map([...itemsIn(S.getRoot())].filter(([, item]) => isFinished(item)));

export function whatToSave() {
  const items = finished();
  return {
    name: projectName(),
    tokens: S.getTokens().flat.length,
    rules: S.getStandards().length,
    product: S.hasProductText(),
    items: [...items.values()].map((i) => ({ kind: i.kind, name: i.name, linked: Boolean(i.spec.link), needs: i.needs.filter((k) => items.has(k)) })),
  };
}

function withoutAppNames(node) {
  if (!S.isObject(node)) return node;
  if ('$value' in node) return S.withFrom(node, null);
  return Object.fromEntries(Object.entries(node).map(([k, v]) => [k, k.startsWith('$') ? v : withoutAppNames(v)]));
}

export function copyFonts(fonts, from, to) {
  const lost = [];
  const kept = fonts.filter((font) => {
    const missing = (font.src ?? []).find((src) => {
      const file = realPath(path.join(from, src));
      return !file || !staysIn(realPath(from) ?? from, file) || !fs.statSync(file).isFile();
    });
    if (missing) lost.push(font.family);
    return !missing;
  });
  const names = new Map();
  const placed = kept.map((font) => {
    if (!font.src) return font;
    return {
      ...font,
      src: font.src.map((src) => {
        const data = fs.readFileSync(path.join(from, src));
        const { name, ext } = path.parse(src);
        const dest = `${S.DS_DIR}/fonts/${name}-${S.hash(data.toString('base64')).slice(0, 6)}${ext}`;
        names.set(dest, data);
        return dest;
      }),
    };
  });
  for (const [dest, data] of names) {
    const file = path.join(to, dest);
    if (fs.existsSync(file)) continue;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, data);
  }
  return { fonts: placed, lost: [...new Set(lost)] };
}

async function portable(chosen, all, compiler) {
  const linked = [...chosen].map((k) => all.get(k)).filter((i) => i.spec.link);
  let app = null;
  if (linked.length) {
    await libraryReady();
    const { repo, scan } = libraryNow();
    const linkedNames = Object.fromEntries([...all.values()].filter((i) => i.kind === 'component' && i.spec.link).map((i) => [scan.components.find((c) => c.id.toLowerCase() === `${i.spec.link.file}#${i.spec.link.export}`.toLowerCase())?.id, i.name]).filter(([id]) => id));
    app = { repo, linkedNames, scan: onlyLinked(scan, linkedNames), whole: scan };
  }
  const made = new Map();
  const leftOut = [];
  const take = async (key) => {
    const item = all.get(key);
    if (!item.spec.link) {
      if (Object.values(item.files).some((text) => /["']@app\//.test(text))) return { why: "it uses the app's own files" };
      return { files: item.files, spec: portableSpec(item.spec) };
    }
    const scan = item.kind === 'component' ? app.scan : { ...app.scan, components: [...app.scan.components, ...app.whole.components.filter((c) => c.id.toLowerCase() === `${item.spec.link.file}#${item.spec.link.export}`.toLowerCase()).map((c) => ({ ...c, uses: (c.uses ?? []).filter((id) => Object.hasOwn(app.linkedNames, id)) }))] };
    try {
      return await copyLinked(item, { repo: app.repo, scan, linkedNames: app.linkedNames, compiler });
    } catch (e) {
      return { why: String(e?.message || e).split('\n')[0].slice(0, 200) };
    }
  };
  const queue = [...chosen];
  const seen = new Set(queue);
  for (const key of queue) {
    const { kind, name } = all.get(key);
    const got = await take(key);
    if (got.why) {
      leftOut.push({ kind, name, why: got.why });
      continue;
    }
    const item = { kind, name, files: got.files, spec: { ...portableSpec(got.spec), status: 'approved' }, lost: got.lost ?? [], byName: Boolean(got.byName) };
    made.set(key, { ...item, needs: needsOf(item) });
    for (const need of made.get(key).needs) {
      if (seen.has(need) || !all.has(need)) continue;
      seen.add(need);
      queue.push(need);
    }
  }
  for (let again = true; again; ) {
    again = false;
    for (const [key, item] of made) {
      const gone = item.needs.find((n) => !made.has(n));
      if (!gone) continue;
      made.delete(key);
      leftOut.push({ kind: item.kind, name: item.name, why: `it uses ${gone.split('/')[1]}, which was left out` });
      again = true;
    }
  }
  return { made, leftOut };
}

function moveInto(from, to) {
  for (let tries = 0; ; tries++) {
    try {
      return fs.renameSync(from, to);
    } catch (e) {
      if (tries >= 20 || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
    }
  }
}

const REPLACED = ['tokens.json', 'tokens.css', 'tokens.ts', 'standards.json', 'product.md', ...ITEM_KINDS.map(dirOf)].map((n) => path.join(S.DS_DIR, n));
const filesIn = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir) : []);
function putInPlace(temp, folder) {
  if (!fs.existsSync(folder)) return moveInto(temp, folder);
  const old = `${temp}-old`;
  const moved = [];
  const move = (from, to) => {
    if (!fs.existsSync(from)) return;
    fs.mkdirSync(path.dirname(to), { recursive: true });
    moveInto(from, to);
    moved.push([from, to]);
  };
  const fonts = path.join(S.DS_DIR, 'fonts');
  try {
    for (const name of filesIn(path.join(temp, fonts))) if (!fs.existsSync(path.join(folder, fonts, name))) move(path.join(temp, fonts, name), path.join(folder, fonts, name));
    for (const name of [...REPLACED, 'system.json']) {
      move(path.join(folder, name), path.join(old, name));
      move(path.join(temp, name), path.join(folder, name));
    }
  } catch (e) {
    for (const [from, to] of moved.reverse()) moveInto(to, from);
    fs.rmSync(old, { recursive: true, force: true });
    throw e;
  }
  try {
    fs.rmSync(old, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  } catch {}
}

export async function saveSystem({ name, items, tokens = true, rules = true, product = false, replace = false } = {}, { compiler } = {}) {
  const title = typeof name === 'string' ? name.replace(/[\s\p{Cc}]+/gu, ' ').trim() : '';
  if (!title) throw new S.HttpError(400, 'Give the design system a name.');
  if (title.length > MAX_NAME) throw new S.HttpError(400, `That name is too long. Use at most ${MAX_NAME} characters.`);
  S.assertTokensReadable();
  S.assertStandardsReadable();
  const id = folderSlug(title);
  if (isSaved(id) && isOpen(id)) throw new S.HttpError(409, `${aboutSystem(id).name} is the project that is open, so what you change here is already in it.`);
  const known = isSaved(id);
  if (known && replace !== true) throw new S.HttpError(409, `You already saved a design system named ${aboutSystem(id).name}. Use another name, or replace it.`);
  if (!known && fs.existsSync(systemFolder(id))) throw new S.HttpError(409, `${systemFolder(id)} already exists and is not a design system. Use another name.`);

  const all = finished();
  const asked = items === undefined ? [...all.keys()] : (Array.isArray(items) ? items : []).map((k) => itemKey(itemOf(k)));
  const missing = asked.find((k) => !all.has(k));
  if (missing) throw new S.HttpError(404, `There is no approved ${missing.replace('/', ' ')} here.`);
  if (!asked.length && !tokens && !rules) throw new S.HttpError(400, 'Pick something to save.');

  const root = S.getRoot();
  const repo = S.repoRoot();
  const from = { name: projectName(), ...(repo ? { path: repo } : {}) };
  const raw = tokens || asked.length ? withoutAppNames(S.getTokens().raw) : {};
  const standards = rules ? S.getStandards() : [];
  const about = product ? S.getProduct().trim() : '';
  const { made, leftOut } = await portable(withNeeds(asked, all), all, compiler);
  if (S.getRoot() !== root) throw new S.HttpError(409, 'Another project was opened while this was being saved, so nothing was saved. Open the first one and try again.');
  if (asked.length && !made.size && !tokens && !rules) throw new S.HttpError(409, `Nothing could be saved. ${leftOut[0].name}: ${leftOut[0].why}.`);

  fs.mkdirSync(systemsDir(), { recursive: true });
  const temp = path.join(systemsDir(), `.saving-${id}-${Date.now().toString(36)}`);
  let lostFonts = [];
  try {
    const to = path.join(temp, S.DS_DIR);
    S.prepareRoot(to, { connected: true });
    if (fontsOf(raw).length) {
      const placed = copyFonts(fontsOf(raw), repo ?? root, temp);
      raw.$extensions = { ...raw.$extensions, fonts: placed.fonts };
      lostFonts = placed.lost;
    }
    S.writeJson(path.join(to, 'tokens.json'), raw);
    const names = new Set([...made.values()].map((i) => i.name));
    S.writeJson(path.join(to, 'standards.json'), standards.map((r) => (r?.items?.length ? { ...r, items: r.items.filter((n) => names.has(n)) } : r)).filter((r) => !r?.items || r.items.length));
    S.writeText(path.join(to, 'product.md'), about ? `${about.replace(/^\s*#[ \t]+[^\r\n]*/, `# ${title}`)}\n` : `# ${title}\n`);
    for (const item of made.values()) {
      const dir = path.join(to, dirOf(item.kind), item.name);
      S.replaceCode(dir, item.files);
      S.writeJson(path.join(dir, 'spec.json'), { ...item.spec, name: item.name, kind: item.kind });
    }
    writeAbout(temp, { name: title, savedAt: new Date().toISOString(), from });
    putInPlace(temp, systemFolder(id));
  } finally {
    fs.rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    S.forgetTree(temp);
    S.forgetTree(systemFolder(id));
  }
  return {
    id,
    name: title,
    replaced: known,
    saved: [...made.values()].map(({ kind, name: n }) => ({ kind, name: n })),
    leftOut,
    ...(lostFonts.length ? { lostFonts } : {}),
    unstyled: [...made.values()].filter((i) => i.lost.length || i.byName).map((i) => ({ name: i.name, missing: i.lost, ...(i.byName ? { byName: true } : {}) })),
  };
}
