import { TMP } from './setup.js';
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scanRepo } from '../server/scan/scan.js';
import { parseModule, sliceModule } from '../server/port/slice.js';
import { sourceOf } from '../server/port/source.js';

const prepareSource = async (repo, scan, ids, _index, options) => ids.map((id) => sourceOf(repo, scan, id, options));

const FILES = {
  'package.json': JSON.stringify({ name: 'plain-app', dependencies: { react: '^19.0.0' } }),
  'src/main.tsx': `import { createRoot } from 'react-dom/client';
import { IconProvider } from './ui/Icon';
import { appIcons } from './appIcons';
import { App } from './App';
import './styles/base.css';
createRoot(document.getElementById('root')!).render(<IconProvider extend={appIcons}><App /></IconProvider>);
`,
  'src/appIcons.ts': `import { Star } from 'lucide-react';
export const appIcons = { star: Star };
export const unused = 1;
`,
  'src/App.tsx': `import { List, Entry } from './ui/List';
import { NavBrand } from './ui/nav';
import { Shell } from './Shell';
export function App() {
  return <Shell><NavBrand name="A" /><List><Entry label="x" photo="p.png" /></List></Shell>;
}
`,
  'src/ui/Icon.tsx': `import { createContext, use, type ReactNode } from 'react';
import './icon.css';
const IconContext = createContext<Record<string, unknown>>({});
export function IconProvider({ extend, children }: { extend?: Record<string, unknown>; children?: ReactNode }) {
  return <IconContext value={extend || {}}>{children}</IconContext>;
}
export function Icon({ name }: { name: string }) {
  const extra = use(IconContext);
  return <svg className="k-icon" data-name={name} data-extra={Object.keys(extra).length} />;
}
`,
  'src/ui/icon.css': `.k-icon { width: 1em; }\n.k-unrelated { color: red; }\n`,
  'src/ui/Avatar.tsx': `import './avatar.css';
export const initialsOf = (name: string) => name.split(' ').map((w) => w[0]).join('');
export function Avatar({ name }: { name: string }) {
  return <span className="k-avatar">{initialsOf(name)}</span>;
}
`,
  'src/ui/avatar.css': `.k-avatar { border-radius: 50%; }\n`,
  'src/ui/List.tsx': `import { Avatar } from './Avatar';
import { Icon } from './Icon';
import { cx } from './cx';
const photoLead = (photo: string) => <Avatar name={photo} />;
function tileIcon(name: string) {
  return <Icon name={name} />;
}
const LEADS = { icon: tileIcon, photo: photoLead };
export function Entry({ label, photo, tone }: { label: string; photo?: string; tone?: string }) {
  return <li className={cx('k-row', \`k-row--\${tone}\`, 'active')}>{photo ? LEADS.photo(photo) : LEADS.icon('dot')}{label}</li>;
}
export function List({ children }: { children?: React.ReactNode }) {
  return <ul className="k-list">{children}</ul>;
}
`,
  'src/ui/cx.ts': `import { deep } from './deep';
export const cx = (...p: Array<string | false | undefined>) => deep(p.filter(Boolean).join(' '));
`,
  'src/ui/deep.ts': `export const deep = (s: string) => s;\n`,
  'src/ui/nav.tsx': `import { cx } from './cx';
import './nav.css';
export const NAV_SIZES = ['sm', 'md'];
export function NavMark({ name }: { name: string }) {
  return <i className="k-nav__mark">{name[0]}</i>;
}
export function NavBrand({ name }: { name: string }) {
  return <div className={cx('k-nav__brand')}><NavMark name={name} /><b>{name}</b></div>;
}
export function NavItem({ label }: { label: string }) {
  return <a className="k-nav__item">{label}{NAV_SIZES.join()}</a>;
}
`,
  'src/ui/nav.css': `.k-nav__brand { display: flex; }\n.k-nav__item { padding: 4px; }\n.k-nav__mark { font-weight: 700; }\n`,
  'src/ui/toastStore.ts': `const queue: string[] = [];
export function toast(text: string) {
  queue.push(text);
}
export const other = 2;
`,
  'src/ui/Toast.tsx': `export { toast } from './toastStore';
export function Toaster() {
  return <div className="k-toaster" />;
}
`,
  'src/ui/index.ts': `export * from './Toast';\nexport * from './List';\n`,
  'src/Shell.tsx': `import type { ReactNode } from 'react';
import { toast } from './ui';
import { initialsOf } from './ui/Avatar';
export function Shell({ children }: { children?: ReactNode }) {
  return <main className="app-shell is-wide" onClick={() => toast(initialsOf('A B'))}>{children}</main>;
}
`,
  'src/styles/base.css': `:root { --gap: 4px; }
.app-shell { display: grid; animation: rise 0.7s ease; }
.app-shell.is-wide { max-width: none; }
.app-shell .missing-thing { color: blue; }
.other .active { color: green; }
.k-row.active { font-weight: 600; }
.k-row--good { color: green; }
.app-shell .k-row { gap: 1px; }
@media (min-width: 600px) { .app-shell { padding: 8px; } .nothing-here { margin: 0; } }
@keyframes rise { from { opacity: 0; } }
@keyframes unused { from { opacity: 1; } }
`,
};

function makeRepo(name) {
  const dir = path.join(TMP, name);
  for (const [rel, text] of Object.entries(FILES)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), text);
  }
  return dir;
}

const REPO = makeRepo('slice-repo');
const scan = scanRepo(REPO);
const byName = (n) => scan.components.find((c) => c.name === n);
const prep = async (n, options = {}) => (await prepareSource(REPO, scan, [byName(n).id], new Map(), options))[0];

describe('scan: what a component renders through top-level helpers', () => {
  test('JSX inside a top-level function or object it calls counts as rendered', () => {
    const uses = byName('Entry').uses.map((u) => u.split('#')[1]).sort();
    assert.deepEqual(uses, ['Avatar', 'Icon']);
    assert.deepEqual(byName('List').uses, [], 'a sibling that does not call the helpers gets no edge');
  });

  test('a provider mounted with a value from a repository file is recorded on the items of its file', () => {
    const want = [{ provider: 'IconProvider', prop: 'extend', value: 'appIcons', file: 'src/appIcons.ts', name: 'appIcons', from: 'src/main.tsx' }];
    assert.deepEqual(byName('Icon').provided, want);
    assert.equal(byName('IconProvider'), undefined, 'the provider is a part of Icon');
    assert.equal(byName('Avatar').provided, undefined);
  });

});

describe('sliceModule', () => {
  test('keeps the roots, what they reference, and only the imports they use', () => {
    const mod = parseModule('a.tsx', `import { a, b } from './x';\nimport './s.css';\nconst k = a;\nexport function One() { return <i>{k}</i>; }\nexport function Two() { return <One />; }\nOne.displayName = 'One';\n`);
    const one = sliceModule(mod, ['One']);
    assert.equal(one.whole, false);
    assert.deepEqual(one.left, ['Two']);
    assert.match(one.text, /^import \{ a \} from '\.\/x';\nimport '\.\/s\.css';/);
    assert.match(one.text, /const k = a;/);
    assert.match(one.text, /One\.displayName/);
    assert.doesNotMatch(one.text, /function Two/);
    const two = sliceModule(mod, ['Two'], new Set(['One']));
    assert.doesNotMatch(two.text, /function One/, 'an excluded name is a dependency, not part of the slice');
    assert.equal(sliceModule(mod, ['One', 'Two']).whole, true);
  });
});

describe('briefs: slices, helpers from other modules, and CSS', () => {
  test('a file with several components ships only the one being ported', async () => {
    const nav = await prep('NavBrand');
    const own = nav.files.find((f) => f.role === 'component');
    assert.match(own.text, /function NavBrand/);
    assert.doesNotMatch(own.text, /function NavItem|NAV_SIZES/);
    assert.match(own.note, /the rest of the file \(NAV_SIZES, NavMark, NavItem\) was left out/);
    assert.match(own.note, /^only NavBrand and what it uses/);
  });

  test('a non-component export of another component\'s file comes as a slice to inline, through barrels and re-exports', async () => {
    const shell = await prep('Shell');
    const avatar = shell.files.find((f) => f.path === 'src/ui/Avatar.tsx');
    assert.match(avatar.text, /initialsOf/);
    assert.doesNotMatch(avatar.text, /function Avatar/);
    const store = shell.files.find((f) => f.path === 'src/ui/toastStore.ts');
    assert.match(store.text, /function toast/);
    assert.match(store.text, /const queue/);
    assert.doesNotMatch(store.text, /other = 2/);
    assert.ok(!shell.files.some((f) => f.path === 'src/ui/index.ts' || f.path === 'src/ui/Toast.tsx' || f.path === 'src/ui/avatar.css'));
    assert.deepEqual(shell.notes, [
      'toast is exported next to Toaster (src/ui/Toast.tsx); a port imports only components from the design system, so it is included below to inline.',
      'initialsOf is exported next to Avatar (src/ui/Avatar.tsx); a port imports only components from the design system, so it is included below to inline.',
    ]);
  });

  test('values the app hands a provider reach the items of the provider\'s file', async () => {
    const icon = await prep('Icon');
    const given = icon.files.find((f) => f.path === 'src/appIcons.ts');
    assert.match(given.text, /appIcons = \{ star: Star \}/);
    assert.doesNotMatch(given.text, /unused/);
    assert.deepEqual(icon.notes, ['The app passes IconProvider extend={appIcons} (in src/main.tsx), and appIcons comes from src/appIcons.ts, included below: the port must cover those values too.']);
  });

  test('the budget drops deeper helpers, then direct helpers, and names each', async () => {
    const all = await prep('Entry');
    assert.deepEqual(all.files.map((f) => f.path), ['src/ui/List.tsx', 'src/ui/cx.ts', 'src/ui/deep.ts']);
    const total = all.files.reduce((n, f) => n + Buffer.byteLength(f.text), 0);
    const sized = (p) => Buffer.byteLength(all.files.find((f) => f.path === p).text);
    const left = async (maxBytes) => (await prep('Entry', { maxBytes })).skipped.filter((s) => /left out/.test(s.reason)).map((s) => s.path);
    assert.deepEqual(await left(total - 1), ['src/ui/deep.ts']);
    assert.deepEqual(await left(total - sized('src/ui/deep.ts') - 1), ['src/ui/deep.ts', 'src/ui/cx.ts']);
    assert.deepEqual(await left(1), ['src/ui/deep.ts', 'src/ui/cx.ts']);
  });
});

const REVIEW = {
  'package.json': JSON.stringify({ name: 'review-app', dependencies: { react: '^19.0.0' } }),
  'src/main.tsx': `import { createRoot } from 'react-dom/client';
import { KitProvider } from './Kit';
import { icons } from './icons';
import { List } from './List';
createRoot(document.body).render(<KitProvider extend={icons}><List renderRow={() => null} /></KitProvider>);
`,
  'src/icons.ts': `export const icons = { star: 1 };\n`,
  'src/Avatar.tsx': `export function Avatar() {\n  return <span className="avatar" />;\n}\n`,
  'src/Badge.tsx': `export function Badge() {\n  return <b className="badge" />;\n}\n`,
  'src/List.tsx': `import { Avatar } from './Avatar';
import { Badge } from './Badge';
const renderRow = () => <Avatar />;
const label = <Badge />;
export function List(props: { renderRow: () => unknown }) {
  const label = 'x';
  return <ul>{String(props.renderRow())}{label}</ul>;
}
export function Rows({ items }: { items: string[] }) {
  return <ol>{items.map((x) => <li key={x}>{renderRow()}</li>)}</ol>;
}
export function Labeled() {
  return <p>{label}</p>;
}
`,
  'src/Kit.tsx': `import { createContext, use, type ReactNode } from 'react';
const KitContext = createContext<Record<string, number>>({});
export function KitProvider({ extend, children }: { extend: Record<string, number>; children?: ReactNode }) {
  return <KitContext value={extend}>{children}</KitContext>;
}
const useKit = () => use(KitContext);
export function Glyph() {
  return <i>{Object.keys(useKit()).length}</i>;
}
export function Button() {
  return <button className="btn" />;
}
`,
};

describe('review: scan edges and provided values', () => {
  const dir = path.join(TMP, 'review-repo');
  for (const [rel, text] of Object.entries(REVIEW)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), text);
  }
  const s = scanRepo(dir);
  const c = (n) => s.components.find((x) => x.name === n);
  const names = (n) => c(n).uses.map((u) => u.split('#')[1]).sort();

  test('a member property or an inner name that matches a top-level helper is not a call to it', () => {
    assert.deepEqual(names('List'), []);
    assert.deepEqual(names('Rows'), ['Avatar']);
    assert.deepEqual(names('Labeled'), ['Badge']);
  });

  test('provided values reach the provider and the components that read its context, not the rest of its file', () => {
    assert.equal(c('KitProvider').provided?.[0].value, 'icons');
    assert.equal(c('Glyph').provided?.[0].value, 'icons');
    assert.equal(c('Button').provided, undefined);
  });
});

describe('review: slices', () => {
  test('a lowercase JSX member tag keeps its import', () => {
    const mod = parseModule('a.tsx', `import { motion } from 'motion/react';\nexport function A() { return <motion.div />; }\nexport function B() { return null; }\n`);
    assert.match(sliceModule(mod, ['A']).text, /import \{ motion \} from 'motion\/react';/);
  });

  test('top-level statements that touch a kept name stay, and the others are named as left out', () => {
    const mod = parseModule('a.tsx', `import { register } from './reg';\nregister('a', A);\nif (import.meta.env.DEV) A.debug = true;\nconsole.log('other');\nexport function A() { return <div />; }\nexport function B() { return null; }\n`);
    const out = sliceModule(mod, ['A']);
    assert.match(out.text, /register\('a', A\);/);
    assert.match(out.text, /A\.debug = true/);
    assert.match(out.text, /import \{ register \}/);
    assert.doesNotMatch(out.text, /console\.log/);
    assert.deepEqual(out.left, ['B', '1 top-level statement']);
  });
});

test('parsed modules are kept for the scan they were read with', async () => {
  const dir = makeRepo('slice-cache');
  const s = scanRepo(dir);
  const id = s.components.find((x) => x.name === 'NavBrand').id;
  await prepareSource(dir, s, [id], new Map());
  fs.writeFileSync(path.join(dir, 'src/ui/cx.ts'), 'export const cx = (...p: string[]) => p.join("+");\n');
  const [again] = await prepareSource(dir, s, [id], new Map());
  assert.match(again.files.find((f) => f.path === 'src/ui/cx.ts').text, /deep\(/, 'the same scan reads each file once');
  const [fresh] = await prepareSource(dir, { ...s }, [id], new Map());
  assert.match(fresh.files.find((f) => f.path === 'src/ui/cx.ts').text, /join\("\+"\)/, 'a new scan reads it again');
});
