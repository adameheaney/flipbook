import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import * as S from '../store.js';
import * as V from '../versions.js';
import { forgetOldScan } from './watch.js';
import { appHash, standInFor } from './files.js';
import { builtElsewhere } from './guide.js';
import { causeOf, sameCause } from './causes.js';
import { otherComponents } from '../scan/otherComponents.js';
import { buildIndex, searchIndex } from '../scan/search.js';
import { scanRepo, scanSoon } from '../scan/scan.js';
import { flipbookPartName } from '../scan/compounds.js';
import { forgetScans, sourceOf } from '../port/source.js';
import { buildDemo, buildSpec, findUsages, forgetSources } from '../port/spec.js';
import { forgetCleaned, transplant } from '../port/transplant.js';
import { slash } from '../paths.js';
import { nounOf } from '../kinds.js';
import { sharingLookups } from '../compile/packages.js';

const hashOf = (text) => createHash('sha256').update(text.replace(/\r\n/g, '\n')).digest('base64url').slice(0, 12);

const flipbookName = (raw) => {
  const name = String(raw).normalize('NFD').replace(/\p{M}/gu, '').split(/[^A-Za-z0-9]+/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join('');
  return /^[A-Z]/.test(name) ? name : `X${name}`;
};

const GROUPS = [
  ['Overlays', /(?:Dialog|Modal|Drawer|Sheet|Popover|Popup|Tooltip|Toast|Toaster|Snackbar|Lightbox|HoverCard|Overlay)$/],
  ['Navigation', /(?:Nav|NavBar|Navbar|Navigation|Sidebar|TopBar|Topbar|Header|Footer|Tabs?|Breadcrumbs?|Pagination|Stepper|NavLink|NavItem)$/],
  ['Inputs', /(?:Input|Field|Select|Checkbox|Radio|RadioGroup|Switch|Toggle|Slider|Textarea|TextArea|Combobox|Autocomplete|Picker|DatePicker|Upload|Upload(?:er)?|SearchBox|Form)$/],
  ['Actions', /(?:Button|ButtonGroup|IconButton|Menu|MenuItem|DropdownMenu|Dropdown|Fab|Link)$/],
  ['Display', /(?:Card|Badge|Chip|Tag|Avatar|Table|DataTable|List|Tile|Alert|Banner|Callout|EmptyState|Skeleton|Spinner|Loader|Progress|Divider|Separator|Accordion|Icon|Logo|Text|Heading|Title|Panel|Money)$/],
];
const PLAIN_FOLDER = /^(?:src|app|apps|packages|lib|libs|components?|common|shared|core|ui|base|primitives|atoms|molecules|organisms|elements|widgets|features?|modules?|domains?|client|frontend|web|index|internal|_components|\(.*\)|\[.*\]|@.*)$/i;
const sentence = (text) => {
  const words = text.replace(/([a-z\d])([A-Z])/g, '$1 $2').replace(/[-_.]+/g, ' ').trim().toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

export function groupOf(component) {
  const folders = component.file.split('/').slice(0, -1);
  const own = folders.filter((f) => !PLAIN_FOLDER.test(f) && f.toLowerCase() !== component.name.toLowerCase());
  const generic = folders.some((f) => /^(?:ui|common|shared|core|base|primitives|atoms|molecules|elements|design-system)$/i.test(f)) || !own.length;
  const kind = GROUPS.find(([, re]) => re.test(component.name))?.[0];
  if (generic && kind) return kind;
  return own.length ? sentence(own.at(-1)).slice(0, 40) : (kind ?? 'Other');
}

const A_PAGE = 'a page: ask for it as a scene';
const CLOSED = 'the app\'s own frame, which does not take its screen as children: write an app shell from its parts (flipbook_guide topic "app")';
const HTML_ROOT = { has: (c) => /(?:^|\/)app\/(?:root|(?:.*\/)?layout)\.[jt]sx?$/.test(c.file) };
const itemName = (raw) => (/^(?:Props|Demo)$/.test(flipbookName(raw)) ? `${flipbookName(raw)}Component` : flipbookName(raw));
const PAGES = /(?:^|\/)(?:pages|screens|views|routes)\//i;
const isPage = (c) => {
  const inPages = PAGES.test(c.file) && !c.partOfPage;
  return c.seen <= 1 && (/(?:Page|Screen)$/.test(c.name) ? inPages || c.uses.length > 1 : inPages && c.uses.length > 1);
};
const NO_LOOK = /(?:Provider|Context|Boundary|Providers)$/;
export function leftOut(component) {
  if ((component.role === 'page' && !(component.seen > 1 && !/(?:Page|Screen|View)$/.test(component.name))) || isPage(component)) return A_PAGE;
  if (HTML_ROOT.has(component)) return 'the page around the whole app';
  if (NO_LOOK.test(component.name)) return 'a provider, which draws nothing of its own: app/preview.tsx uses it';
  if ((component.mounted && component.uses.length && component.seen <= 1) || (/(?:^App|App|^Root|^Main)$/.test(component.exportName === 'default' ? component.name : component.exportName) && component.usage <= 1)) return 'the whole app';
  return null;
}

const withoutExt = (file) => file.replace(/\.[cm]?[jt]sx?$/, '');
export function linkCode(name, component) {
  const from = JSON.stringify(`@app/${withoutExt(component.file)}`);
  const parts = (component.parts ?? []).map((p) => ({ ...p, as: flipbookPartName(name, p) }));
  const attached = [{ as: name, access: component.access }, ...parts].filter((p) => p.access);
  const plain = parts.filter((p) => !p.access).map((p) => (p.exportName === p.as ? p.as : `${p.exportName} as ${p.as}`));
  const lines = ["import type { ComponentProps } from 'react';"];
  const sources = [...new Set(attached.map((p) => p.access.split('.')[0]))];
  const sourceOf = (access) => `Source${sources.indexOf(access.split('.')[0]) || ''}`;
  for (const s of sources) lines.push(s === 'default' ? `import ${sourceOf(s)} from ${from};` : `import { ${s} as ${sourceOf(s)} } from ${from};`);
  if (!component.access) lines.push(`import { ${component.exportName === name ? name : `${component.exportName} as ${name}`} } from ${from};`);
  lines.push('', ...(component.access ? [] : [`export { ${name} };`]), ...attached.map((p) => `export const ${p.as} = ${sourceOf(p.access)}.${p.access.split('.')[1]};`));
  if (plain.length) lines.push(`export { ${plain.join(', ')} } from ${from};`);
  lines.push(`export type Props = ComponentProps<typeof ${name}>;`);
  return `${lines.join('\n')}\n`;
}

const OPENS = /const \[open, setOpen\] = useState\(props\.open \?\? true\);/;
function closedAtFirst(demo, name) {
  if (!OPENS.test(demo)) return demo;
  const label = sentence(name);
  return demo
    .replace(OPENS, 'const [open, setOpen] = useState(props.open ?? false);')
    .replace(/return \(\n([\s\S]*)\n  \);\n\}\n$/, (_, body) => `return (\n    <>\n      <button type="button" onClick={() => setOpen(true)}>Open ${label.toLowerCase()}</button>\n${body.replace(/^/gm, '  ')}\n    </>\n  );\n}\n`);
}

const SEEN_TYPE = { string: 'string', number: 'number', boolean: 'boolean' };
function withSeenProps(props, usages) {
  const out = [...props];
  for (const u of usages) for (const [name, v] of Object.entries(u.props ?? {})) {
    if (out.some((p) => p.name === name) || !SEEN_TYPE[typeof v] || /^(?:className|style|id|key|ref|on[A-Z]|data-|aria-)/.test(name)) continue;
    out.push({ name, type: SEEN_TYPE[typeof v], optional: true });
  }
  return out;
}

export async function linkFiles(repo, scan, component, { name = component.name, kind = 'component' } = {}) {
  const standIn = component.other ? standInFor(path.join(repo, component.file), { app: repo, root: S.getRoot() }) : null;
  const usages = standIn ? [] : findUsages(repo, scan, component.id) || [];
  const known = { ...component, props: withSeenProps(component.props ?? [], usages) };
  let spec;
  let demo;
  let needs = [];
  try {
    if (standIn) {
      const tsx = fs.readFileSync(standIn, 'utf8');
      spec = buildSpec({ name, kind, component: known, tsx, usages });
      const missing = [];
      demo = closedAtFirst(buildDemo({ name, kind, spec, tsx: linkCode(name, component), sources: [{ path: component.file, text: tsx, role: 'component' }], missing }), name);
      needs = missing.length ? [`The demo has no value for ${missing.map((m) => m.name).join(', ')}: write ${name}.demo.tsx with real example values.`] : [];
      return finished();
    }
    const input = sourceOf(repo, scan, component.id, { maxBytes: 1024 * 1024 });
    const made = sharingLookups(() => transplant({ ...input, repo }, { name, kind, component: known, usages, link: true, flipbookNames: {}, partsOf: { [component.id]: (component.parts ?? []).map((p) => ({ ...p, flipbook: flipbookPartName(name, p) })) } }));
    spec = made.spec;
    demo = closedAtFirst(made.files[`${name}.demo.tsx`], name);
    needs = made.flags.filter((f) => /^(?:demo|spec)-/.test(f.rule)).map((f) => f.text);
  } catch (e) {
    spec = { description: '', props: component.props ?? [], examples: [], states: [{ id: 'default', label: 'Default', via: {} }], transitions: [] };
    demo = `import { ${name}, type Props } from './${name}';\n\nexport default function Demo(props: Partial<Props>) {\n  return <${name} {...(props as Props)} />;\n}\n`;
    needs = [`Flipbook could not write its examples (${e.message}): write ${name}.demo.tsx and spec.json.`];
  }
  return finished();

  function finished() {
  return { files: { [`${name}.tsx`]: linkCode(name, component), [`${name}.demo.tsx`]: demo }, spec: { ...spec, group: groupOf(component), link: { file: component.file, export: component.exportName, ...(component.access ? { access: component.access } : {}), hash: appHash(repo, { file: component.file }) } }, needs };
  }
}

const takesChildren = (c) => c.props.some((p) => p.name === 'children');
const FRAME = /(?:AppShell|Shell|AppLayout|MainLayout|Layout|AppFrame|PageFrame|Frame|Chrome|Scaffold)$/;
export function shellOf(scan) {
  const frames = scan.components.filter((c) => c.role !== 'page' && takesChildren(c) && FRAME.test(c.name) && !HTML_ROOT.has(c));
  const main = scan.components.find((c) => c.id === scan.shell);
  if (main && frames.includes(main)) return main;
  const inside = main ? frames.filter((c) => main.uses.includes(c.id)) : [];
  return [...inside, ...frames].sort((a, b) => b.uses.length - a.uses.length)[0] ?? null;
}

function closedFrameOf(scan, shell = shellOf(scan)) {
  const closed = (c) => c.role !== 'page' && !c.other && !takesChildren(c) && c.seen <= 1 && !HTML_ROOT.has(c);
  const main = scan.components.find((c) => c.id === scan.shell);
  if (main && closed(main)) return main;
  if (shell) return null;
  return scan.components.filter((c) => closed(c) && FRAME.test(c.name) && c.uses.length >= 3).sort((a, b) => b.uses.length - a.uses.length)[0] ?? null;
}

const itemsInFlipbook = () =>
  S.listArtifacts()
    .filter((a) => a.spec.link || a.spec.replaces)
    .map((a) => ({ kind: a.kind, name: a.name, link: a.spec.link ?? null, file: (a.spec.link ?? a.spec.replaces).file, export: (a.spec.link ?? a.spec.replaces).export, redesigned: !a.spec.link }));

function withPageParts(scan) {
  const routed = scan.components.some((c) => c.role === 'page');
  const inside = new Set(scan.components.filter((c) => PAGES.test(c.file)).flatMap((c) => c.uses.filter((id) => id !== c.id)));
  return { ...scan, components: scan.components.map((c) => (PAGES.test(c.file) && c.role !== 'page' && (routed || inside.has(c.id)) ? { ...c, partOfPage: true } : c)) };
}

export async function libraryReady(repo = S.repoRoot()) {
  for (let tries = 0; tries < 2; tries += 1) {
    forgetOldScan();
    await scanSoon(repo);
  }
}

let joined = null;
function scanWithOthers(repo) {
  forgetOldScan();
  const scan = scanRepo(repo);
  if (!scan) return null;
  if (joined?.from === scan) return joined.scan;
  const others = otherComponents(repo);
  const taken = new Set(scan.components.map((c) => c.name));
  const named = others.map((c) => ({ ...c, name: taken.has(c.name) ? `${flipbookName(path.extname(c.file).slice(1))}${c.name}` : c.name }));
  const ids = new Map(named.map((c) => [c.file, c.id]));
  const uses = new Map(named.map((c) => [c.id, []]));
  for (const c of named) for (const user of c.usedBy) uses.get(ids.get(user))?.push(c.id);
  joined = { from: scan, scan: withPageParts(others.length ? { ...scan, components: [...scan.components, ...named.map((c) => ({ ...c, uses: uses.get(c.id) }))] } : scan) };
  return joined.scan;
}

const idOf = (item) => `${item.file}#${item.export}`.toLowerCase();
const listFile = () => path.join(S.getRoot(), 'library.json');
const leftOutIds = () => {
  const ids = S.readJson(listFile(), null)?.leaveOut;
  return Array.isArray(ids) ? ids.filter((i) => typeof i === 'string') : [];
};
function setLeftOut(ids) {
  const next = [...new Set(ids)].sort();
  if (JSON.stringify(next) === JSON.stringify(leftOutIds())) return;
  S.writeText(listFile(), `${JSON.stringify({ leaveOut: next }, null, 2)}\n`);
}
export function leaveOutOfLibrary(link) {
  setLeftOut([...leftOutIds(), `${link.file}#${link.export}`]);
}

export function libraryNow(repo = S.repoRoot()) {
  const scan = scanWithOthers(repo);
  if (!scan) return null;
  const shell = shellOf(scan);
  const frame = closedFrameOf(scan, shell);
  const items = itemsInFlipbook();
  const byId = new Map(items.map((i) => [idOf(i), i]));
  const known = new Set(scan.components.map((c) => c.id.toLowerCase()));
  const lost = items.filter((i) => i.link && !known.has(idOf(i)));
  const exists = (i) => fs.existsSync(path.join(repo, i.file));
  const unread = lost.filter((i) => exists(i) && (scan.truncated || scan.skipped.some((s) => s.path.toLowerCase() === i.file.toLowerCase())));
  const without = new Set(leftOutIds().map((i) => i.toLowerCase()));
  const label = (exported, name) => (exported === 'default' ? name : exported);
  const loose = lost.filter((i) => !unread.includes(i));
  const movedTo = new Map();
  for (const i of loose) {
    const same = scan.components.filter((c) => !byId.has(c.id.toLowerCase()) && label(c.exportName, c.name) === label(i.export, i.name));
    const rivals = loose.filter((o) => label(o.export, o.name) === label(i.export, i.name));
    if (same.length === 1 && rivals.length === 1) movedTo.set(same[0].id, i);
  }
  const entries = scan.components.map((component) => {
    const reason = component === shell ? null : component === frame ? CLOSED : leftOut(component);
    const kind = component === shell ? 'shell' : component === frame ? 'frame' : reason === A_PAGE ? 'page' : 'component';
    const item = byId.get(component.id.toLowerCase()) ?? movedTo.get(component.id);
    const passedOver = without.has(component.id.toLowerCase());
    const waits = !item && !reason && needsStandIn(component, repo);
    const state = item
      ? item.redesigned
        ? 'redesigned'
        : movedTo.has(component.id) || item.link.hash !== appHash(repo, { file: component.file })
          ? 'changed'
          : 'shown'
      : reason || passedOver
        ? 'left out'
        : waits
          ? 'needs a stand-in'
          : 'new';
    return { component, kind, state, ...(item ? { item } : {}), ...(reason ? { why: reason } : {}), ...(passedOver ? { passedOver } : {}), ...(waits ? { needsStandIn: true } : {}) };
  });
  const moved = new Set(movedTo.values());
  return { repo, scan, shell, frame, entries, unread, gone: loose.filter((i) => !moved.has(i)) };
}

const needsStandIn = (component, repo) => Boolean(component.other) && !standInFor(path.join(repo, component.file), { app: repo, root: S.getRoot() });

const THEIRS = ['description', 'examples', 'states', 'transitions', 'knobs', 'parts'];
const EARLIER = ['description', 'examples', 'states', 'transitions', 'toggles', 'knobs', 'parts'];
const madeHash = (demo, spec, fields = THEIRS) => hashOf(JSON.stringify([demo.replace(/\r\n/g, '\n'), ...fields.map((k) => spec[k] ?? null)]));

export function isUntouched({ kind, name, spec }) {
  if (!spec.link) return false;
  const demo = S.readText(path.join(S.artifactDir(kind, name), `${name}.demo.tsx`)) ?? '';
  return [madeHash(demo, spec), madeHash(demo, spec, EARLIER)].includes(spec.link.made);
}

export function linkCodeFor(link, name, repo = S.repoRoot()) {
  const scan = repo ? scanWithOthers(repo) : null;
  const component = scan?.components.find((c) => c.id.toLowerCase() === idOf({ file: link.file, export: link.export })) ?? { file: link.file, exportName: link.export, ...(link.access ? { access: link.access } : {}) };
  return linkCode(name, component);
}

const OTHER_FOLDER = 'Another workspace was opened while this ran, so nothing was written. Call it again.';
const sameFolder = (root) => {
  if (S.getRoot() !== root) throw new S.HttpError(409, OTHER_FOLDER);
};
const asItIs = (kind, name) => {
  const dir = S.artifactDir(kind, name);
  const spec = S.readText(path.join(dir, 'spec.json'));
  return spec === null ? null : `${S.codeHash(S.readCode(dir))}\n${spec}`;
};

const pause = () => new Promise((done) => setImmediate(done));

export const hasShell = () => S.listArtifacts().some((a) => a.kind === 'shell');

const forgetLinking = () => {
  forgetSources();
  forgetScans();
  forgetCleaned();
};

export async function scannedHere(repo) {
  const root = S.getRoot();
  await libraryReady(repo);
  sameFolder(root);
}

export const planLibrary = (options) => planned(options).finally(forgetLinking);

async function planned({ ids = [], shell = '', exclude = [], settle = false, repo = S.repoRoot() } = {}) {
  const root = S.getRoot();
  await scannedHere(repo);
  const now = libraryNow(repo);
  if (!now) throw new Error('No app is connected.');
  const lower = (list) => new Set(list.map((i) => String(i).toLowerCase()));
  const frame = lower(shell ? [shell] : []);
  const asked = lower([...ids, ...frame]);
  const without = lower(exclude);
  const names = (e) => [e.component.id, e.component.name, e.component.file, e.item?.name ?? ''].map((x) => x.toLowerCase());
  const named = (e, set) => names(e).some((n) => set.has(n));
  const kept = [];
  const chosen = now.entries.filter((e) => {
    if (named(e, without)) return false;
    if (!asked.size) return e.state === 'changed';
    if (!named(e, asked)) return false;
    if (e.kind === 'page' && !e.item) kept.push(`${e.component.name}: a page; ask for it as a scene that imports ${e.component.file}`);
    else if (e.state === 'shown' || e.state === 'redesigned') kept.push(`${e.item.name}: it is already here`);
    else if (e.kind === 'frame' && !e.item) kept.push(`${e.component.name}: ${e.why}`);
    else if (named(e, frame) && !takesChildren(e.component)) kept.push(`${e.component.name}: it does not take its screen as children, so it cannot be the app shell`);
    else if (needsStandIn(e.component, repo)) kept.push(`${e.component.name}: ${e.component.file} is not React, so it needs a stand-in first (flipbook_guide topic "app")`);
    else return true;
    return false;
  });
  const undecided = (e) => e.state === 'new' && !named(e, asked) && (e.kind !== 'shell' || hasShell());
  const picks = lower(ids);
  let picked = false;
  const out = {
    root,
    writes: [],
    added: [],
    updated: [],
    kept,
    needs: [],
    clashes: [],
    unknown: [...asked].filter((i) => !now.entries.some((e) => names(e).includes(i))),
    leaveOut: now.entries.filter((e) => named(e, without)).map((e) => e.component.id),
    bringBack: asked.size ? chosen.map((e) => e.component.id) : [],
  };
  const taken = new Set(S.listArtifacts().map((a) => a.name.toLowerCase()));
  let first = !hasShell();
  for (const [i, e] of chosen.entries()) {
    if (i % 4 === 3) await pause();
    const kind = e.item?.kind ?? (e.kind === 'shell' || named(e, frame) ? 'shell' : 'component');
    const name = e.item?.name ?? itemName(e.component.name);
    const broken = S.unreadableSpec(kind, name);
    if (broken) {
      kept.push(`${name}: ${S.unreadableText(broken)}`);
      continue;
    }
    if (!e.item && taken.has(name.toLowerCase())) {
      out.clashes.push({ name, file: e.component.file });
      kept.push(`${name}: Flipbook already has a design with that name, so the app's ${e.component.file} was left out`);
      continue;
    }
    try {
      const made = await linkFiles(repo, now.scan, e.component, { name, kind });
      sameFolder(root);
      const was = asItIs(kind, name);
      const demo = made.files[`${name}.demo.tsx`];
      const link = { ...made.spec.link, made: madeHash(demo, made.spec) };
      if (e.item) {
        const { spec: had } = S.getArtifact(e.item.kind, name);
        if (!had.link) continue;
        const edited = !isUntouched({ kind: e.item.kind, name, spec: had });
        out.writes.push(
          edited
            ? { kind, name, was, files: { [`${name}.tsx`]: made.files[`${name}.tsx`] }, spec: { ...had, props: made.spec.props, link: { ...link, made: had.link.made } } }
            : { kind, name, was, files: made.files, spec: { ...had, ...made.spec, toggles: undefined, group: had.group, link } },
        );
        out.updated.push(name);
        if (edited) continue;
      } else {
        out.writes.push({ kind, name, was, files: made.files, spec: { status: 'approved', ...made.spec, ...(kind === 'shell' ? { slots: [], default: first, group: undefined } : {}), link } });
        if (kind === 'shell') first = false;
        taken.add(name.toLowerCase());
        out.added.push(name);
        if (named(e, picks)) picked = true;
      }
      if (made.needs.length) out.needs.push({ name, why: made.needs[0] });
    } catch (err) {
      if (err instanceof S.HttpError && err.message === OTHER_FOLDER) throw err;
      out.needs.push({ name, why: `Flipbook could not read ${e.component.file} (${String(err?.message || err).slice(0, 160)}), so it was left out. Call this again once it is fixed.` });
    }
  }
  if (settle && picked) out.leaveOut.push(...now.entries.filter((e) => undecided(e) && !out.leaveOut.includes(e.component.id)).map((e) => e.component.id));
  return out;
}

export function writeLibrary(plan) {
  sameFolder(plan.root);
  for (const { kind, name, was, files, spec } of plan.writes) {
    if (asItIs(kind, name) !== was) {
      for (const list of [plan.added, plan.updated]) if (list.includes(name)) list.splice(list.indexOf(name), 1);
      plan.kept.push(`${name}: it changed in Flipbook while this ran, so it was left as it is`);
      continue;
    }
    const dir = S.artifactDir(kind, name);
    fs.mkdirSync(dir, { recursive: true });
    for (const [file, text] of Object.entries(files)) S.writeText(path.join(dir, file), text);
    S.saveSpec(kind, name, spec);
  }
  const back = new Set(plan.bringBack.map((i) => i.toLowerCase()));
  setLeftOut([...leftOutIds().filter((i) => !back.has(i.toLowerCase())), ...plan.leaveOut]);
  if (plan.writes.length) S.logDecision({ action: 'library-filled', count: plan.added.length, updated: plan.updated.length });
  return plan;
}

export const addToLibrary = async (options = {}) => writeLibrary(await planLibrary(options));

export const backToTheApp = (names, { builtAt = {}, repo = S.repoRoot() } = {}) => linkedAgain(names, builtAt, repo).finally(forgetLinking);

function entryAt(place, item, now, repo) {
  const [given, wanted = ''] = String(place).trim().replace(/^@app\//, '').split('#');
  const file = slash(path.relative(repo, path.resolve(repo, given))).toLowerCase();
  const inFile = now.entries.filter((e) => [e.component.file, withoutExt(e.component.file)].some((f) => f.toLowerCase() === file));
  const found = wanted ? inFile.filter((e) => [e.component.exportName, e.component.name].includes(wanted) || e.component.id.endsWith(`#${wanted}`) || (wanted === 'default' && inFile.length === 1)) : inFile.length > 1 ? inFile.filter((e) => same(itemName(e.component.name), item.name)) : inFile;
  if (found.length !== 1) return { problem: inFile.length ? `name the one it is after a #: ${given} has ${inFile.map((e) => e.component.id).join(', ')}` : `Flipbook found no component in ${given}. Give the path from the app's folder, such as src/ui/Card.tsx#Card. ${builtElsewhere(repo)}` };
  const taken = takenBy(found[0], item);
  if (taken) return taken;
  const { why } = found[0];
  if (item.kind === 'page') {
    if (found[0].kind === 'shell' || (why && why !== A_PAGE)) return { problem: `${found[0].component.id} is ${why ?? 'the app\'s own frame'}. Name the view that draws the page inside the frame` };
  } else if (why && why !== CLOSED) return { problem: `${found[0].component.id} is ${why}. Name the file of the component itself` };
  return { entry: found[0] };
}

const takenBy = ({ component, item: by }, item) => by && (by.name !== item.name || by.kind !== item.kind) && { problem: `${component.id} is already shown as the ${nounOf(by.kind)} ${by.name}` };
const same = (a, b) => String(a ?? '').toLowerCase() === String(b ?? '').toLowerCase();

function entryFor(item, place, now, repo) {
  if (place) return entryAt(place, item, now, repo);
  const own = now.entries.find((e) => e.item && e.item.kind === item.kind && e.item.name === item.name);
  if (own) return { entry: own };
  const original = item.spec.replaces && now.entries.find((e) => e.component.id.toLowerCase() === idOf(item.spec.replaces));
  if (original) return takenBy(original, item) || { entry: original };
  if (item.kind === 'page') return { problem: 'say in builtAt which component draws the page: the view that takes its data as props, not the wrapper that fetches it' };
  const free = now.entries.filter((e) => !e.item && (e.kind === item.kind || (item.kind === 'shell' && e.kind === 'component')));
  const named = free.filter((e) => same(itemName(e.component.name), item.name));
  if (named.length === 1) return { entry: named[0] };
  const alike = named.length ? named : free.filter((e) => same(e.component.exportName, item.name));
  if (alike.length) return { problem: `say in builtAt which of these it is: ${alike.map((e) => e.component.id).join(', ')}` };
  return { problem: `${item.spec.replaces ? `the app no longer has ${item.spec.replaces.file} (${item.spec.replaces.export})` : 'no component of the app has that name'}. Say where you built it in builtAt` };
}

const KIND_WORD = /^(component|scene|app shell|shell)\s+(?=\S)/i;
const kindAsked = (asked) => ({ scene: 'page', component: 'component', shell: 'shell', 'app shell': 'shell' })[KIND_WORD.exec(asked)?.[1].toLowerCase()];

function designNamed(asked) {
  const kind = kindAsked(asked);
  const name = asked.replace(KIND_WORD, '');
  const found = S.listArtifacts().filter((a) => same(a.name, name) && (!kind || a.kind === kind));
  const open = found.filter((a) => !a.spec.link);
  if (open.length > 1) return { clash: `${name} is the name of ${open.map((a) => `a ${nounOf(a.kind)}`).join(' and ')}. Say which, such as "${nounOf(open[0].kind)} ${name}"` };
  return { item: open[0] ?? found[0] };
}

function keptWith(dir, start) {
  const seen = new Set([start]);
  for (const file of seen) {
    for (const [, near] of (S.readText(path.join(dir, file)) ?? '').matchAll(/["']\.\/([^"'?\n]+)["']/g)) {
      for (const f of [near, `${near}.tsx`, `${near}.ts`]) if (fs.statSync(path.join(dir, f), { throwIfNoEntry: false })?.isFile()) seen.add(f);
    }
  }
  return seen;
}

export function keepAsDesigned(names, builtAt, why, repo = S.repoRoot()) {
  const places = new Map(Object.entries(builtAt).map(([name, place]) => [name.toLowerCase(), String(place)]));
  const out = { kept: [], unknown: [] };
  for (const asked of names) {
    const item = S.listArtifacts().find((a) => a.kind === 'page' && same(a.name, kindAsked(asked) === 'page' ? asked.replace(KIND_WORD, '') : asked));
    const file = slash(path.relative(repo, path.resolve(repo, (places.get(asked.toLowerCase()) ?? '').trim().replace(/^@app\//, '').split('#')[0])));
    if (!item) out.unknown.push(`${asked}: only a scene can stay as it was designed, and Flipbook has no scene with that name`);
    else if (item.spec.link) out.unknown.push(`${item.name}: it already shows the app's own file`);
    else if (!item.hasCode || item.spec.status !== 'approved') out.unknown.push(`${item.name}: it is not approved`);
    else if (!file || file.startsWith('..') || path.isAbsolute(file) || !fs.statSync(path.join(repo, file), { throwIfNoEntry: false })?.isFile()) out.unknown.push(`${item.name}: say in builtAt which of the app's files has the page`);
    else {
      S.saveSpec('page', item.name, { ...item.spec, builtInApp: { file, why } });
      S.logDecision({ action: 'built-in-app', kind: 'page', name: item.name, kept: why });
      V.keepBooks('page', item.name);
      out.kept.push(item.name);
    }
  }
  return out;
}

async function linkedAgain(names, builtAt, repo) {
  const root = S.getRoot();
  await scannedHere(repo);
  const now = libraryNow(repo);
  if (!now) throw new Error('No app is connected.');
  const out = { linked: [], items: [], approved: {}, notes: [], unknown: [] };
  const places = new Map(Object.entries(builtAt).map(([name, place]) => [name.toLowerCase(), place]));
  for (const asked of names) {
    const { item, clash } = designNamed(asked);
    const { entry, problem } = item && !item.spec.link ? entryFor(item, places.get(asked.toLowerCase()) ?? places.get(item.name.toLowerCase()), now, repo) : {};
    if (clash) out.unknown.push(clash);
    else if (!item) out.unknown.push(`${asked}: Flipbook has no design with that name`);
    else if (item.spec.link) out.notes.push(`${item.name}: it already shows the app's own file`);
    else if (!item.hasCode || item.spec.status !== 'approved') out.unknown.push(`${item.name}: it is not approved yet`);
    else if (!entry) out.unknown.push(`${item.name}: ${problem}`);
    else if (needsStandIn(entry.component, repo)) out.notes.push(`${item.name}: ${entry.component.file} is not React, so its stand-in has to be written first`);
    else if (!entry.component.other && (item.kind === 'shell' || entry.kind === 'frame') && !takesChildren(entry.component)) out.notes.push(`${item.name}: ${entry.component.file} does not take its screen as children, so scenes could not be drawn in it. Keep this design, or write the shell from the app's parts (flipbook_guide topic "app", The app shell)`);
    else {
      const { kind, name } = item;
      const dir = S.artifactDir(kind, name);
      const made = await linkFiles(repo, now.scan, entry.component, { name, kind });
      sameFolder(root);
      const design = V.sync(kind, name)?.head;
      const { replaces, builtAgainst, approvedFrom, uses, knobs, builtInApp, ...had } = S.getArtifact(kind, name).spec;
      if (replaces && builtAgainst?.app === appHash(repo, { file: entry.component.file })) out.notes.push(`${name}: ${entry.component.file} is the same as when the redesign was approved. That is right only when the change is in another file, such as its styles. Otherwise Flipbook now shows the old code: put the approved design back with flipbook_restore_version. ${builtElsewhere(repo)}`);
      if (entry.component.other) out.notes.push(`${name}: Flipbook draws its stand-in, so bring that up to date with the new look too`);
      const demo = S.readText(path.join(dir, `${name}.demo.tsx`));
      S.writeText(path.join(dir, `${name}.tsx`), made.files[`${name}.tsx`]);
      if (!demo) S.writeText(path.join(dir, `${name}.demo.tsx`), made.files[`${name}.demo.tsx`]);
      const needed = keptWith(dir, `${name}.demo.tsx`);
      for (const f of fs.readdirSync(dir)) {
        if (!/\.(?:tsx|css)$/.test(f) || f === `${name}.tsx` || needed.has(f)) continue;
        fs.rmSync(path.join(dir, f));
        S.forget(path.join(dir, f));
      }
      S.saveSpec(kind, name, { ...had, ...(made.spec.uses ? { uses: made.spec.uses } : {}), props: made.spec.props, link: made.spec.link });
      S.logDecision({ action: 'built-in-app', kind, name });
      V.builtFrom(kind, name, design);
      out.linked.push(name);
      out.items.push({ kind, name });
      entry.item = { kind, name };
      if (approvedFrom && fs.existsSync(S.variantDir(approvedFrom.run, approvedFrom.variant))) out.approved[name] = { runId: approvedFrom.run, variant: approvedFrom.variant };
    }
  }
  return out;
}

export const isFromTheApp = (a) => (a.spec.link ? true : a.kind === 'shell' && a.hasCode && a.spec.status === 'approved' && !a.spec.approvedFrom && !a.spec.replaces);

const FILLER = /Revenue grew 12%|Everything about |Overview of the project|["'`>](?:Overview|Research|Engineering|Design|design|Monthly report|Project settings|Project name|Team members|Team access|Beta|Rename)["'`<]|this project|on the project team|project card|No projects yet|Create a project|Choose who can see|Spring launch|spring launch|churn and new sign-ups|match these filters|Waiting for approval from finance|Billing and invoices for every|Featherstonehaugh|leads for every region|replies to a thread I started|reach the payment provider/;
const EMPTY_WHEN = /^(?:Wherever an? .+ is needed|Content that calls for the .+)\.$/;
const PLAIN_LIST = /^(?: in (?!.*\b(?:the|an?|that|which|for|with|of|to|on|its|this)\b)[\w ,-]+)?\.$/;
const spaced = (name) => name.replace(/([a-z\d])([A-Z])/g, '$1 $2').replace(/([A-Z])([A-Z][a-z])/g, '$1 $2').toLowerCase();

function saysNothing(names, description) {
  const text = String(description ?? '').trim();
  const [, noun, rest] = text.match(/^An? (.+?)((?: in .*)?\.)$/) ?? [];
  return !text || (names.some((n) => spaced(n) === noun) && PLAIN_LIST.test(rest));
}

export function madeUp() {
  const out = [];
  for (const a of S.listArtifacts()) {
    if (a.kind === 'page' || !isFromTheApp(a)) continue;
    const demo = S.readText(path.join(S.artifactDir(a.kind, a.name), `${a.name}.demo.tsx`)) ?? '';
    const examples = a.spec.examples ?? [];
    const what = [
      ...(saysNothing([a.name, a.spec.link?.export ?? a.name], a.spec.description) ? ['description'] : []),
      ...(FILLER.test(JSON.stringify(examples.map((e) => e.props))) || examples.some((e) => EMPTY_WHEN.test(e.when ?? '')) ? ['examples'] : []),
      ...(FILLER.test(demo) ? ['demo'] : []),
    ];
    if (what.length) out.push({ name: a.name, what });
  }
  return out;
}

export const libraryProblems = (names = null) => sharingLookups(() => problemsNow(names));
function problemsNow(names) {
  const asked = names && new Set(names.map((n) => n.toLowerCase()));
  const linked = S.listArtifacts().filter((a) => isFromTheApp(a) && (!asked || asked.has(a.name.toLowerCase())));
  const causes = new Map();
  let waiting = 0;
  let again = 0;
  for (const a of linked) {
    const state = S.checksState(a.kind, a.name);
    if (S.drewBefore(state)) {
      again += 1;
      continue;
    }
    if (!state.checked || !state.current) {
      waiting += 1;
      continue;
    }
    for (const f of state.findings) {
      if (f.rule !== 'render-error' && f.rule !== 'blank') continue;
      const said = f.text.match(/could not render: ([\s\S]*)$/)?.[1] ?? f.text;
      const short = said.replace(/\s*\((?:an example renders|[^()]*, line \d+)[\s\S]*$/, '').trim().slice(0, 220);
      const found = f.rule === 'blank' ? { cause: 'It draws nothing', setup: false } : causeOf(said, short, a.spec.link);
      const at = causes.get(found.cause) ?? [...causes.values()].find((c) => sameCause(c.cause, found.cause)) ?? causes.set(found.cause, { ...found, names: new Set() }).get(found.cause);
      if (at.cause.endsWith('…') && at.cause.length < found.cause.length) at.cause = found.cause;
      at.names.add(a.name);
    }
  }
  return { linked: linked.length, waiting, again, causes: [...causes.values()].map((c) => ({ ...c, names: [...c.names] })).sort((a, b) => b.names.length - a.names.length) };
}

let indexed = null;
export function searchLibrary(query, { limit = 8, repo = S.repoRoot() } = {}) {
  const now = libraryNow(repo);
  if (!now) return null;
  if (indexed?.scan !== now.scan) {
    const about = new Map(now.entries.filter((e) => e.item && !e.item.redesigned).map((e) => [e.component.id, S.getArtifact(e.item.kind, e.item.name).spec.description ?? '']));
    indexed = { scan: now.scan, index: buildIndex(repo, now.scan, about) };
  }
  const entry = new Map(now.entries.map((e) => [e.component.id, e]));
  const names = new Map(now.scan.components.map((c) => [c.id, c.name]));
  const usedIn = (id) => now.scan.components.filter((c) => c.uses.includes(id)).map((c) => names.get(c.id));
  const plain = (text, max) => String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
  const describe = (d) => {
    const c = d.component;
    const e = entry.get(c.id);
    const used = usedIn(c.id);
    return {
      name: c.name,
      import: `import ${c.exportName === 'default' || c.access ? `${c.access ? 'Source' : c.name}` : `{ ${c.exportName} }`} from "@app/${withoutExt(c.file)}"${c.access ? `, then Source.${c.access.slice(8)}` : ''}`,
      ...(e?.item ? { flipbook: `${nounOf(e.item.kind)} ${e.item.name}` } : {}),
      ...(plain(d.doc, 160) ? { about: plain(d.doc, 160) } : {}),
      ...(c.props.length ? { props: c.props.filter((p) => p.name !== 'className').slice(0, 14).map((p) => `${p.name}${p.optional ? '?' : ''}${p.type ? `: ${plain(p.type, 70)}` : ''}`) } : {}),
      ...(c.parts?.length ? { parts: c.parts.map((p) => (p.access ? `${p.access.startsWith('default.') ? c.name : p.access.split('.')[0]}.${p.access.split('.')[1]}` : p.exportName)) } : {}),
      ...(plain(d.shown, 110) ? { shows: plain(d.shown, 110) } : {}),
      used: `${c.usage} ${c.usage === 1 ? 'place' : 'places'}${used.length ? `, in ${used.slice(0, 4).join(', ')}` : ''}`,
    };
  };
  const found = query ? searchIndex(indexed.index, query, limit) : [];
  return { matches: found.map(describe), catalog: () => catalogOf(indexed.index.docs) };
}

const MOST_CATALOG = 14000;
function catalogOf(docs) {
  const line = (d, long) => {
    const c = d.component;
    const hint = (d.doc || d.shown || c.props.map((p) => p.name).join(' ')).replace(/\s+/g, ' ').trim();
    return long && hint ? `${c.name}: ${hint.slice(0, 70)}` : c.name;
  };
  const byFolder = (long) => {
    const out = new Map();
    for (const d of [...docs].sort((a, b) => a.component.file.localeCompare(b.component.file))) {
      const dir = path.posix.dirname(d.component.file);
      (out.get(dir) ?? out.set(dir, []).get(dir)).push(line(d, long));
    }
    return [...out].map(([dir, names]) => `${dir}/\n${long ? names.map((n) => `  ${n}`).join('\n') : `  ${names.join(', ')}`}`).join('\n');
  };
  const long = byFolder(true);
  if (long.length <= MOST_CATALOG) return long;
  const short = byFolder(false);
  if (short.length <= MOST_CATALOG) return short;
  const cut = short.slice(0, short.lastIndexOf('\n', MOST_CATALOG));
  return `${cut}\n(The list is cut here: the app has ${docs.length} components. Search with a query for the rest.)`;
}
