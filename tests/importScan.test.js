import './setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { clearScanCache, scanRepo } from '../server/scan/scan.js';
import { resolverFor } from '../server/scan/resolve.js';
import { plainSource } from '../server/scan/source.js';
import { FLIPBOOK_DIR, TMP } from './setup.js';

const FIXTURES = path.join(FLIPBOOK_DIR, 'tests', 'fixtures');

function repoWith(files) {
  const dir = fs.mkdtempSync(path.join(TMP, 'scan-'));
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), typeof text === 'string' ? text : JSON.stringify(text));
  }
  return dir;
}

const byName = (scan, name) => scan.components.find((c) => c.name === name);
const prop = (c, name) => c.props.find((p) => p.name === name);

test('the Tailwind app: components, props and defaults', () => {
  clearScanCache();
  const scan = scanRepo(path.join(FIXTURES, 'tw-app'));
  assert.deepEqual(scan.components.map((c) => c.name).sort(), ['App', 'AppLayout', 'Avatar', 'Badge', 'Button', 'Card', 'Settings', 'Tasks']);

  const button = byName(scan, 'Button');
  assert.equal(button.id, 'src/components/ui/Button.tsx#Button');
  assert.equal(prop(button, 'variant').default, "'primary'");
  assert.equal(prop(button, 'size').default, "'md'");
  assert.equal(prop(button, 'loading').default, 'false');
  assert.equal(prop(button, 'variant').type, 'keyof typeof buttonVariants');
  assert.equal(prop(button, 'icon').type, 'ReactNode');
  assert.equal(prop(button, 'icon').optional, true);

  const card = byName(scan, 'Card');
  assert.deepEqual(card.props.map((p) => p.name), ['title', 'status', 'children', 'onOpen']);
  assert.equal(prop(card, 'title').optional, false);
  assert.equal(prop(card, 'status').type, "'open' | 'done'");
  assert.equal(prop(card, 'status').default, "'open'");
  assert.equal(prop(card, 'onOpen').type, '() => void');

  assert.deepEqual(byName(scan, 'Avatar').props.map((p) => [p.name, p.type, p.optional]), [['name', 'string', false], ['src', 'string', true]]);
  const badge = byName(scan, 'Badge');
  assert.equal(badge.exportName, 'default');
  assert.equal(badge.id, 'src/components/ui/Badge.tsx#default');
  assert.equal(prop(badge, 'tone').type, 'Tone');
  assert.equal(prop(badge, 'tone').default, "'neutral'");
});

test('the Tailwind app: uses and usage, through the alias and the tsconfig path', () => {
  clearScanCache();
  const scan = scanRepo(path.join(FIXTURES, 'tw-app'));
  const id = (n) => byName(scan, n).id;
  const card = byName(scan, 'Card');
  assert.deepEqual(card.uses, [id('Badge'), id('Button')].sort());
  assert.equal(byName(scan, 'Button').usage, 2);
  assert.deepEqual(scan.components.filter((c) => c.uses.includes(id('Button'))).map((c) => c.id).sort(), [id('Card'), id('Settings')].sort());
  assert.deepEqual(byName(scan, 'Tasks').uses, [id('Card')]);
  assert.deepEqual(byName(scan, 'AppLayout').uses, [id('Avatar')]);
  assert.deepEqual(resolverFor(scan)('src/components/ui/Card.tsx', '@/components/ui/Button'), { kind: 'file', file: 'src/components/ui/Button.tsx' });
  assert.deepEqual(resolverFor({ root: scan.root })('src/components/ui/Card.tsx', '@/lib/utils'), { kind: 'file', file: 'src/lib/utils.ts' }, 'a scan made elsewhere gets the same resolver');

});

test('the Tailwind app: routes and the shell', () => {
  clearScanCache();
  const scan = scanRepo(path.join(FIXTURES, 'tw-app'));
  const tasks = byName(scan, 'Tasks');
  const settings = byName(scan, 'Settings');
  assert.equal(tasks.role, 'page');
  assert.equal(tasks.route, '/');
  assert.equal(settings.role, 'page');
  assert.equal(settings.route, '/settings');
  assert.equal(scan.shell, byName(scan, 'AppLayout').id);
  assert.equal(byName(scan, 'AppLayout').role, 'shell');
  assert.equal(byName(scan, 'Card').role, 'component');
  assert.equal(byName(scan, 'App').role, 'component');


  const button = byName(scan, 'Button');

  assert.equal(scan.truncated, false);
  assert.deepEqual(scan.skipped, []);
});

test('a secret file is never read, and a file that does not parse is skipped', () => {
  clearScanCache();
  const repo = repoWith({
    'package.json': { name: 'x', dependencies: { react: '^19.0.0' } },
    'src/Good.tsx': 'export function Good() { return <div>ok</div>; }',
    'src/.env.tsx': 'export const LEAK = "sk-live-123"; export function Leak() { return <b>{LEAK}</b>; }',
    'src/Broken.tsx': 'export function Broken( { return <div>',
  });
  const scan = scanRepo(repo);
  assert.deepEqual(scan.components.map((c) => c.name), ['Good']);
  assert.ok(scan.skipped.some((s) => s.path === 'src/.env.tsx' && /secret/.test(s.reason)));
  assert.ok(scan.skipped.some((s) => s.path === 'src/Broken.tsx' && /parse/.test(s.reason)));
  assert.doesNotMatch(JSON.stringify(scan), /sk-live/);
});

test('a vendored package is read when an import reaches it, through a computed alias or the package name', () => {
  clearScanCache();
  const repo = repoWith({
    'package.json': { name: 'app', dependencies: { react: '^19.0.0' } },
    'vite.config.js': "import { defineConfig } from 'vite';\nconst names = ['ui'];\nexport default defineConfig({ resolve: { alias: [{ find: new RegExp(`^@lib/(${names.join('|')})$`), replacement: `${process.env.LIB}/$1/src/index.ts` }] } });",
    'src/App.tsx': "import { Chip } from '@lib/ui';\nexport default function App() { return <Chip label=\"hi\" />; }",
    'vendor/lib/packages/ui/package.json': { name: '@lib/ui', exports: { '.': './src/index.ts' } },
    'vendor/lib/packages/ui/src/index.ts': "export * from './Chip';\nexport { Pill } from './Pill';\nexport { default as Badge } from './Badge';",
    'vendor/lib/packages/ui/src/Chip.tsx': "import { Pill } from './Pill';\nexport function Chip({ label }: { label: string }) { return <Pill>{label}</Pill>; }",
    'vendor/lib/packages/ui/src/Pill.tsx': "export const Pill = ({ children }: { children?: React.ReactNode }) => <span>{children}</span>;",
    'vendor/lib/packages/ui/src/Badge.tsx': 'export default function Badge() { return <i />; }',
    'node_modules/@lib/ui/Fake.tsx': 'export function Fake() { return <u />; }',
    'vendor/other/Unreached.tsx': 'export function Unreached() { return <u />; }',
  });
  const scan = scanRepo(repo);
  assert.deepEqual(scan.components.map((c) => c.name).sort(), ['App', 'Badge', 'Chip', 'Pill']);
  assert.ok(scan.skipped.some((s) => s.path === 'vite.config.js' && /computed/.test(s.reason)));
  const app = byName(scan, 'App');
  assert.deepEqual(app.uses, ['vendor/lib/packages/ui/src/Chip.tsx#Chip']);
  assert.equal(byName(scan, 'Pill').usage, 1);
  assert.equal(byName(scan, 'Badge').exportName, 'default');
});

test('Vite aliases written as string forms are read without running the config', () => {
  clearScanCache();
  const repo = repoWith({
    'package.json': { name: 'app', dependencies: { react: '^19.0.0' } },
    'vite.config.ts': "import path from 'node:path';\nimport { fileURLToPath, URL } from 'node:url';\nconst here = path.dirname(fileURLToPath(import.meta.url));\nexport default { resolve: { alias: { '~': fileURLToPath(new URL('./app', import.meta.url)), '@ui': path.resolve(here, 'ui'), '#x': '/shared' } } };",
    'app/Main.tsx': "import { A } from '~/A';\nimport { B } from '@ui/B';\nimport { C } from '#x/C';\nexport function Main() { return <><A /><B /><C /></>; }",
    'app/A.tsx': 'export function A() { return <a />; }',
    'ui/B.tsx': 'export function B() { return <b />; }',
    'shared/C.tsx': 'export function C() { return <i />; }',
  });
  const scan = scanRepo(repo);
  assert.equal(byName(scan, 'Main').uses.length, 3);
  assert.deepEqual(scan.skipped, []);
});

test('react-router object routes, lazy pages, nested paths and the shell', () => {
  clearScanCache();
  const repo = repoWith({
    'package.json': { name: 'app', dependencies: { react: '^19.0.0', 'react-router-dom': '^7.0.0' } },
    'src/router.tsx': "import { createBrowserRouter } from 'react-router-dom';\nimport { lazy } from 'react';\nimport { Shell } from './Shell';\nimport Home from './Home';\nconst Account = lazy(() => import('./Account'));\nexport const router = createBrowserRouter([{ path: '/', element: <Shell />, children: [{ index: true, element: <Home /> }, { path: 'account/:id', element: <Account /> }] }]);",
    'src/Shell.tsx': "import { Outlet, NavLink } from 'react-router-dom';\nexport function Shell() { return <div><nav><NavLink to=\"/\">Home</NavLink></nav><Outlet /></div>; }",
    'src/Home.tsx': 'export default function Home() { return <h1>Home</h1>; }',
    'src/Account.tsx': 'export default function Account() { return <h1>Account</h1>; }',
  });
  const scan = scanRepo(repo);
  assert.equal(scan.shell, 'src/Shell.tsx#Shell');
  assert.deepEqual([byName(scan, 'Home').role, byName(scan, 'Home').route], ['page', '/']);
  assert.deepEqual([byName(scan, 'Account').role, byName(scan, 'Account').route], ['page', '/account/:id']);
});

test('a table of page loaders: each loaded page at the path its id has, the picker a layout, its frame the shell', () => {
  clearScanCache();
  const repo = repoWith({
    'package.json': { name: 'hub', dependencies: { react: '^19.0.0', 'react-router-dom': '^7.0.0' } },
    'src/main.jsx': "import { BrowserRouter, Routes, Route } from 'react-router-dom';\nimport App from './App';\nexport function Root() { return <BrowserRouter><Routes><Route path=\"/*\" element={<App />} /></Routes></BrowserRouter>; }",
    'src/pages.js': "export const PAGES = [\n  { id: 'home', path: '/home/:tab?', label: 'Home' },\n  { id: 'readiness', path: '/readiness', label: 'Readiness' },\n  { id: 'admin', path: '/admin', label: 'Admin' },\n];",
    'src/App.jsx': "import { lazy } from 'react';\nimport { PAGES } from './pages';\nimport { AppShell } from './shell/AppShell';\nconst loaders = {\n  home: () => import('./home/HomeTabs'),\n  readiness: () => import('./readiness/ReadinessPage'),\n  admin: () => import('./admin/AdminPage').then((m) => m),\n  extra: () => import('./extra/ExtraPage'),\n};\nconst LAZY = Object.fromEntries(Object.entries(loaders).map(([id, load]) => [id, lazy(load)]));\nexport default function App() { const Page = LAZY[PAGES[0].id]; return <AppShell><Page /></AppShell>; }",
    'src/shell/AppShell.jsx': "import { Sidebar } from './Sidebar';\nexport function AppShell({ children }) { return <div><Sidebar /><main>{children}</main></div>; }",
    'src/shell/Sidebar.jsx': 'export function Sidebar() { return <nav>links</nav>; }',
    'src/home/HomeTabs.jsx': "import { TabbedPage } from '../TabbedPage';\nimport HomePage from './HomePage';\nimport ReviewPage from './ReviewPage';\nexport default function HomeTabs() { return <TabbedPage><HomePage /><ReviewPage /></TabbedPage>; }",
    'src/home/HomePage.jsx': 'export default function HomePage() { return <h1>Today</h1>; }',
    'src/home/ReviewPage.jsx': 'export default function ReviewPage() { return <h1>Review</h1>; }',
    'src/TabbedPage.jsx': 'export function TabbedPage({ children }) { return <section>{children}</section>; }',
    'src/readiness/ReadinessPage.jsx': "import { TabbedPage } from '../TabbedPage';\nexport default function ReadinessPage() { return <TabbedPage><h1>Ready?</h1></TabbedPage>; }",
    'src/admin/AdminPage.jsx': 'export default function AdminPage() { return <h1>Admin</h1>; }',
    'src/extra/ExtraPage.jsx': 'export default function ExtraPage() { return <h1>Extra</h1>; }',
    'src/Chart.jsx': "import { useEffect } from 'react';\nexport function Chart() { useEffect(() => { import('./heavy/Plot'); }, []); return <canvas />; }",
    'src/heavy/Plot.jsx': 'export default function Plot() { return <svg />; }',
  });
  const scan = scanRepo(repo);
  const roleOf = (name) => [byName(scan, name).role, byName(scan, name).route];
  assert.deepEqual(roleOf('HomeTabs'), ['page', '/home/:tab?']);
  assert.deepEqual(roleOf('ReadinessPage'), ['page', '/readiness']);
  assert.deepEqual(roleOf('AdminPage'), ['page', '/admin']);
  assert.deepEqual(roleOf('ExtraPage'), ['page', undefined]);
  assert.equal(byName(scan, 'App').role, 'component');
  assert.equal(scan.shell, 'src/shell/AppShell.jsx#AppShell');
  assert.deepEqual(byName(scan, 'App').uses, ['src/shell/AppShell.jsx#AppShell']);
  assert.equal(byName(scan, 'HomePage').role, 'component');
  assert.equal(byName(scan, 'Plot').role, 'component');
});

test('a map of loaders with no addresses is not pages, and a layout that is a shell wins over a frame inside an earlier one', () => {
  clearScanCache();
  const repo = repoWith({
    'package.json': { name: 'app', dependencies: { react: '^19.0.0', 'react-router-dom': '^7.0.0' } },
    'src/App.jsx': "import { Routes, Route } from 'react-router-dom';\nimport { AuthLayout } from './AuthLayout';\nimport { AppLayout } from './AppLayout';\nimport Settings from './Settings';\nimport Login from './Login';\nexport default function App() { return <Routes><Route element={<AuthLayout />}><Route path=\"/login\" element={<Login />} /></Route><Route element={<AppLayout />}><Route path=\"/settings\" element={<Settings />} /></Route></Routes>; }",
    'src/AuthLayout.jsx': "import { Outlet } from 'react-router-dom';\nimport { CenteredFrame } from './CenteredFrame';\nexport function AuthLayout() { return <CenteredFrame><Outlet /></CenteredFrame>; }",
    'src/CenteredFrame.jsx': 'export function CenteredFrame({ children }) { return <div><header>Logo</header>{children}</div>; }',
    'src/AppLayout.jsx': "import { Outlet } from 'react-router-dom';\nexport function AppLayout() { return <div><nav>links</nav><Outlet /></div>; }",
    'src/Login.jsx': 'export default function Login() { return <h1>Login</h1>; }',
    'src/Settings.jsx': "import { useState } from 'react';\nconst icons = { sun: () => import('./icons/Sun'), moon: () => import('./icons/Moon') };\nexport default function Settings() { return <h1>Settings</h1>; }",
    'src/icons/Sun.jsx': 'export default function Sun() { return <svg />; }',
    'src/icons/Moon.jsx': 'export default function Moon() { return <svg />; }',
  });
  const scan = scanRepo(repo);
  assert.deepEqual([byName(scan, 'Settings').role, byName(scan, 'Settings').route], ['page', '/settings']);
  assert.equal(byName(scan, 'Sun').role, 'component');
  assert.equal(scan.shell, 'src/AppLayout.jsx#AppLayout');
});

test('a route file that only wraps one page component does not make it a tab', () => {
  clearScanCache();
  const repo = repoWith({
    'package.json': { name: 'site', dependencies: { next: '^15.0.0', react: '^19.0.0' } },
    'app/page.jsx': "import HomePage from '../screens/HomePage';\nexport default function Page() { return <HomePage />; }",
    'screens/HomePage.jsx': 'export default function HomePage() { return <h1>Home</h1>; }',
  });
  const scan = scanRepo(repo);
});

test('Next.js: pages from app folders, the root layout as the shell', () => {
  clearScanCache();
  const repo = repoWith({
    'package.json': { name: 'site', dependencies: { next: '^15.0.0', react: '^19.0.0' } },
    'app/layout.tsx': 'export default function RootLayout({ children }: { children: React.ReactNode }) { return <html><body><nav /> {children}</body></html>; }',
    'app/page.tsx': 'export default function Page() { return <h1>Home</h1>; }',
    'app/settings/page.tsx': 'export default function Page() { return <h1>Settings</h1>; }',
    'app/(shop)/cart/[id]/page.tsx': 'export default function Page() { return <h1>Cart</h1>; }',
    'pages/legacy.tsx': 'export default function Legacy() { return <h1>Legacy</h1>; }',
  });
  const scan = scanRepo(repo);
  assert.equal(scan.shell, 'app/layout.tsx#default');
  const routes = scan.components.filter((c) => c.role === 'page').map((c) => c.route).sort();
  assert.deepEqual(routes, ['/', '/cart/[id]', '/legacy', '/settings']);
  const names = scan.components.map((c) => c.name);
  assert.equal(new Set(names).size, names.length);
  assert.ok(names.includes('SettingsPage'));
});

test('an import cycle does not stop the scan', () => {
  clearScanCache();
  const repo = repoWith({
    'package.json': { name: 'app', dependencies: { react: '^19.0.0' } },
    'src/Tree.tsx': "import { Leaf } from './Leaf';\nexport function Tree() { return <Node />; }\nexport function Node() { return <div><Tree /><Leaf /></div>; }",
    'src/Leaf.tsx': 'export function Leaf() { return <i />; }',
  });
  const scan = scanRepo(repo);
});

test('wrappers and intersections', () => {
  clearScanCache();
  const repo = repoWith({
    'package.json': { name: 'app', dependencies: { react: '^19.0.0', 'styled-components': '^6.0.0' } },
    'src/Input.tsx': "import { forwardRef, memo } from 'react';\nimport styled from 'styled-components';\ntype Base = { label: string };\ninterface Extra extends Base { hint?: string }\nconst Wrap = styled.div`color: red;`;\nexport const Input = forwardRef<HTMLInputElement, Extra & { size?: 'sm' | 'lg' }>(({ label, hint, size = 'sm' }, ref) => <Wrap><input ref={ref} aria-label={label} /></Wrap>);\nexport const Memo = memo(function Memo({ n = 1 }: { n?: number }) { return <b>{n}</b>; });\nexport const helper = () => 1;\nexport const NOT_JSX = () => 2;",
  });
  const scan = scanRepo(repo);
  assert.deepEqual(scan.components.map((c) => c.name).sort(), ['Input', 'Memo']);
  const input = byName(scan, 'Input');
  assert.deepEqual(input.props.map((p) => p.name), ['label', 'hint', 'size']);
  assert.equal(prop(input, 'size').default, "'sm'");
  assert.equal(prop(input, 'label').optional, false);
  assert.equal(prop(byName(scan, 'Memo'), 'n').default, '1');
});

test('Flipbook itself: its own components and screens are found', () => {
  clearScanCache();
  const started = Date.now();
  const scan = scanRepo(FLIPBOOK_DIR);
  const took = Date.now() - started;
  assert.ok(took < 60000, `scanning Flipbook took ${took} ms`);
  const button = scan.components.find((c) => c.file === 'src/flipbook/ui/Button.tsx' && c.exportName === 'Button');
  assert.ok(button, 'its Button');
  assert.ok(button.props.some((p) => p.name === 'look'));
  assert.ok(scan.components.some((c) => c.file.startsWith('src/') && c.uses.includes(button.id)), 'the app uses it');
  assert.ok(scan.components.some((c) => c.file === 'src/flipbook/settings/Settings.tsx'), 'a screen');
  assert.ok(!scan.components.some((c) => c.file.startsWith('tests/')));
  assert.ok(!scan.components.some((c) => c.file.includes('node_modules')));
  assert.equal(scan.truncated, false);
  const named = (name) => scan.components.find((c) => c.name === name);
  assert.equal(scanRepo(FLIPBOOK_DIR), scan);
});

test('a file created after a scan resolves once the cache is cleared (the stat cache does not outlive a scan)', () => {
  const dir = repoWith({
    'package.json': { dependencies: { react: '18' } },
    'src/App.tsx': "import { Late } from './Late';\nexport default function App() { return <Late />; }\n",
  });
  clearScanCache();
  const first = scanRepo(dir);
  assert.equal(byName(first, 'Late'), undefined);
  fs.writeFileSync(path.join(dir, 'src/Late.tsx'), 'export function Late() { return <b>late</b>; }\n');
  clearScanCache();
  const second = scanRepo(dir);
  assert.ok(byName(second, 'Late'));
  assert.deepEqual(byName(second, 'App').uses, [byName(second, 'Late').id]);
});

test('edges through wrapped names, component maps, static members and components passed as props', () => {
  clearScanCache();
  const repo = repoWith({
    'package.json': { name: 'edges', dependencies: { react: '19.0.0' } },
    'src/Icon.tsx': 'export function Icon({ name }: { name: string }) { return <svg data-name={name} />; }\n',
    'src/Badge.tsx': 'export function Badge() { return <span>badge</span>; }\n',
    'src/ColorForm.tsx': 'export function ColorForm() { return <form>color</form>; }\n',
    'src/SizeForm.tsx': 'export function SizeForm() { return <form>size</form>; }\n',
    'src/Screen.tsx': 'export function Screen() { return <main>screen</main>; }\n',
    'src/Shell.tsx': "import { memo } from 'react';\nimport { Screen } from './Screen';\nconst ScreenView = memo(Screen);\nexport function Shell() { return <div><ScreenView /></div>; }\n",
    'src/TokenForm.tsx': "import { ColorForm } from './ColorForm';\nimport { SizeForm } from './SizeForm';\nconst FORMS = { color: ColorForm, size: SizeForm };\nexport function TokenForm({ kind }: { kind: 'color' | 'size' }) {\n  const Form = FORMS[kind];\n  return <section><Form /></section>;\n}\n",
    'src/Accordion.tsx': "import { Icon } from './Icon';\nfunction AccordionItem() { return <div><Icon name=\"chevron\" /></div>; }\nexport function Accordion({ children }: { children?: React.ReactNode }) { return <div>{children}</div>; }\nAccordion.Item = AccordionItem;\n",
    'src/Row.tsx': "import { Badge } from './Badge';\nimport { Icon } from './Icon';\nexport function Row({ as: As = 'li' }: { as?: any }) { return <As><Pill as={Badge} /></As>; }\nfunction Pill({ as: C }: { as: any }) { return <C />; }\nexport const Lead = () => <Row as={Icon} />;\n",
    'src/Card.tsx': "import { memo } from 'react';\nimport { Badge } from './Badge';\nfunction CardImpl() { return <article><Badge /></article>; }\nexport const Card = memo(CardImpl);\n",
    'src/Page.tsx': "import { Card } from './Card';\nexport function Page() { return <Card />; }\n",
  });
  const scan = scanRepo(repo);
  const uses = (name) => byName(scan, name).uses.map((id) => id.split('#').pop()).sort();
  assert.deepEqual(uses('Shell'), ['Screen'], 'a memo() of an imported component counts');
  assert.deepEqual(uses('TokenForm'), ['ColorForm', 'SizeForm'], 'every component in the map a tag is picked from counts');
  assert.deepEqual(uses('Accordion'), ['Icon'], 'a static member component counts for its owner');
  assert.deepEqual(uses('Row'), ['Badge'], 'a component passed as a prop counts');
  assert.ok(uses('Page').some((n) => /Card/.test(n)), 'an exported memo() of a local component resolves to it');
});

test('folders the repository ignores in .gitignore are not scanned for components', () => {
  clearScanCache();
  const repo = repoWith({
    'package.json': { name: 'ignored', dependencies: { react: '19.0.0' } },
    '.gitignore': 'workspace/\n',
    'src/Button.tsx': 'export function Button() { return <button>ok</button>; }\n',
    'workspace/runs/1/a/Banner.tsx': 'export function Banner() { return <div>old round</div>; }\n',
  });
  const scan = scanRepo(repo);
  assert.deepEqual(scan.components.map((c) => c.name), ['Button']);
});

const HASH_APP = {
  'package.json': { name: 'hash-app', dependencies: { react: '19.0.0', 'react-dom': '19.0.0' } },
  'src/main.tsx': "import { StrictMode } from 'react';\nimport { createRoot } from 'react-dom/client';\nimport { ThemeProvider } from './theme';\nimport { App } from './App';\ncreateRoot(document.getElementById('root')!).render(<StrictMode><ThemeProvider><App /></ThemeProvider></StrictMode>);\n",
  'src/theme.tsx': "import { createContext } from 'react';\nconst Theme = createContext('light');\nexport function ThemeProvider({ children }: { children: React.ReactNode }) { return <Theme.Provider value=\"light\">{children}</Theme.Provider>; }\n",
  'src/Sidebar.tsx': "export function Sidebar() { return <nav><a href=\"#/\">Home</a></nav>; }\n",
  'src/Button.tsx': 'export function Button() { return <button>ok</button>; }\n',
  'src/LiveSync.ts': "import { useEffect } from 'react';\nexport function LiveSync() { useEffect(() => {}, []); return null; }\n",
  'src/screens/Home.tsx': "import { Button } from '../Button';\nexport function Home() { return <main><Button /></main>; }\n",
  'src/screens/Settings.tsx': 'export function Settings() { return <main>settings</main>; }\n',
  'src/screens/Tasks.tsx': 'export function Tasks() { return <main>tasks</main>; }\n',
  'src/App.tsx': [
    "import { useState } from 'react';",
    "import { Sidebar } from './Sidebar';",
    "import { LiveSync } from './LiveSync';",
    "import { Home } from './screens/Home';",
    "import { Settings } from './screens/Settings';",
    "import { Tasks } from './screens/Tasks';",
    "function Missing() { return <p>No such screen</p>; }",
    "function Banner() { return <header>Hash app</header>; }",
    'export function App() {',
    "  const [route] = useState(location.hash.slice(2));",
    '  return (',
    '    <div className="app">',
    '      <LiveSync />',
    '      <Banner />',
    '      <Sidebar />',
    "      <section>{route === 'settings' ? <Settings /> : route === 'tasks' ? <div className=\"pad\"><Tasks /></div> : route === '' ? <Home /> : <Missing />}</section>",
    '    </div>',
    '  );',
    '}',
  ].join('\n'),
};

test('a hash-routed app: the component the entry mounts is the shell, and the screens it switches between are pages', () => {
  clearScanCache();
  const scan = scanRepo(repoWith(HASH_APP));
  assert.equal(scan.shell, 'src/App.tsx#App');
  assert.equal(scan.shellFrom, 'entry');
  const role = (name) => byName(scan, name).role;
  assert.deepEqual(['Home', 'Settings', 'Tasks', 'Missing'].map(role), ['page', 'page', 'page', 'page']);
  assert.equal(byName(scan, 'Missing').route, undefined, 'a switched screen has no route');
  assert.deepEqual(['Sidebar', 'Button', 'Banner'].map(role), ['component', 'component', 'component']);
  assert.equal(byName(scan, 'Banner').id, 'src/App.tsx#Banner');
  assert.equal(byName(scan, 'Banner').local, true, 'a component only its file uses is listed, so a plan can name it');
  assert.ok(byName(scan, 'App').uses.includes('src/LiveSync.ts#LiveSync'), 'glue the shell renders is in its uses');
});

test('a screen switch is also found in && groups, a switch statement and a table of screens', () => {
  const variant = (app) => {
    clearScanCache();
    return scanRepo(repoWith({ ...HASH_APP, 'src/App.tsx': app }));
  };
  const head = "import { Sidebar } from './Sidebar';\nimport { Home } from './screens/Home';\nimport { Settings } from './screens/Settings';\nimport { Tasks } from './screens/Tasks';\n";
  const pages = (scan) => scan.components.filter((c) => c.role === 'page').map((c) => c.name).sort();
  const logical = variant(`${head}export function App({ tab = 'home' }) {\n  return <div><Sidebar />{tab === 'home' && <Home />}{tab === 'settings' && <Settings />}{tab === 'tasks' && <Tasks />}</div>;\n}\n`);
  assert.equal(logical.shell, 'src/App.tsx#App');
  assert.deepEqual(pages(logical), ['Home', 'Settings', 'Tasks']);
  const switched = variant(`${head}function Screen({ name }: { name: string }) {\n  switch (name) {\n    case 'settings': return <Settings />;\n    case 'tasks': return <Tasks />;\n    case 'home': return <Home />;\n    default: return null;\n  }\n}\nexport function App() { return <div><Sidebar /><Screen name={location.hash} /></div>; }\n`);
  assert.equal(switched.shell, 'src/App.tsx#App');
  assert.deepEqual(pages(switched), ['Home', 'Settings', 'Tasks']);
  assert.equal(byName(switched, 'Screen').role, 'component');
  const table = variant(`${head}const SCREENS = { home: Home, settings: Settings, tasks: Tasks };\nexport function App({ view }: { view: keyof typeof SCREENS }) {\n  const Screen = SCREENS[view];\n  return <div><Sidebar /><Screen /></div>;\n}\n`);
  assert.equal(table.shell, 'src/App.tsx#App');
  assert.deepEqual(pages(table), ['Home', 'Settings', 'Tasks']);
});

test('no shell is made up: a router app keeps its layout, a library and an app with no chrome get none', () => {
  clearScanCache();
  const routed = path.join(TMP, 'routed-app');
  fs.cpSync(path.join(FIXTURES, 'tw-app'), routed, { recursive: true });
  fs.writeFileSync(path.join(routed, 'src', 'main.tsx'), "import { createRoot } from 'react-dom/client';\nimport App from './App';\ncreateRoot(document.getElementById('root')!).render(<App />);\n");
  const scan = scanRepo(routed);
  assert.equal(byName(scan, 'AppLayout').role, 'shell');
  assert.equal(scan.shellFrom, undefined);
  assert.equal(byName(scan, 'App').role, 'component');

  clearScanCache();
  const library = scanRepo(repoWith({
    'package.json': { name: 'lib', dependencies: { react: '19.0.0' } },
    'src/Icons.tsx': "export const Check = () => <svg />;\nexport const Cross = () => <svg />;\nexport const Dot = () => <svg />;\n",
    'src/Status.tsx': "import { Check, Cross, Dot } from './Icons';\nexport function Status({ tone }: { tone: string }) { return <nav>{tone === 'ok' ? <Check /> : tone === 'bad' ? <Cross /> : tone === 'idle' ? <Dot /> : null}</nav>; }\n",
  }));
  assert.equal(library.shell, null);
  assert.ok(library.components.every((c) => c.role === 'component' && !c.local));

  clearScanCache();
  const plain = scanRepo(repoWith({
    ...HASH_APP,
    'src/App.tsx': "import { Home } from './screens/Home';\nimport { Settings } from './screens/Settings';\nimport { Tasks } from './screens/Tasks';\nexport function App({ step }: { step: string }) { return <div>{step === 'a' ? <Home /> : step === 'b' ? <Settings /> : <Tasks />}</div>; }\n",
  }));
  assert.equal(plain.shell, null, 'a switch with no navigation or frame around it is not an app shell');
  assert.ok(plain.components.every((c) => c.role !== 'page'));
});

test('a component built with createElement, or one that returns what it is given, is a component', () => {
  clearScanCache();
  const scan = scanRepo(repoWith({
    'package.json': { name: 'icons', dependencies: { react: '19.0.0' } },
    'src/Icon.ts': "import { createElement } from 'react';\nconst ICONS = { add: 'svg' };\nexport const Icon = ({ name }: { name: 'add' }) => createElement(ICONS[name], { width: 16 });\n",
    'src/Pass.ts': "export function Pass({ children }: { children: any }) { return children; }\n",
    'src/Sync.ts': "import { useEffect } from 'react';\nexport function Sync() { useEffect(() => { return () => {}; }, []); return null; }\n",
    'src/Bar.tsx': "import { Icon } from './Icon';\nimport { Pass } from './Pass';\nimport { Sync } from './Sync';\nexport function Bar() { return <div><Sync /><Pass><Icon name=\"add\" /></Pass></div>; }\n",
  }));
  assert.ok(byName(scan, 'Bar').uses.includes('src/Icon.ts#Icon'));
});

test('a playground under demo/ is not taken for the app shell', () => {
  clearScanCache();
  const { 'src/main.tsx': entry, ...library } = HASH_APP;
  assert.ok(entry);
  const scan = scanRepo(repoWith({
    ...library,
    'demo/main.tsx': "import { createRoot } from 'react-dom/client';\nimport { App } from '../src/App';\ncreateRoot(document.body).render(<App />);\n",
  }));
  assert.equal(scan.shell, null);
  assert.ok(scan.components.every((c) => c.role === 'component'));
});

const LIB_APP = {
  'package.json': { name: 'lib-app', dependencies: { react: '19.0.0', 'react-dom': '19.0.0' } },
  'src/main.tsx': "import { createRoot } from 'react-dom/client';\nimport { App } from './App';\ncreateRoot(document.getElementById('root')!).render(<App />);\n",
  'src/App.tsx': "import { Button, Card } from '../vendor/lib/src/index';\nexport function App() { return <div><Card><Button>Go</Button></Card><Button>Stop</Button></div>; }\n",
  'vendor/lib/package.json': { name: 'lib' },
  'vendor/lib/src/index.ts': "export * from './Button';\nexport * from './Card';\nexport * from './Orb';\nexport * from './VoiceBar';\nexport * from './VoicePanel';\n",
  'vendor/lib/src/Button.tsx': 'export function Button({ children }: { children?: React.ReactNode }) { return <button>{children}</button>; }\n',
  'vendor/lib/src/Card.tsx': 'export function Card({ children }: { children?: React.ReactNode }) { return <section>{children}</section>; }\n',
  'vendor/lib/src/Orb.tsx': 'export function Orb() { return <span className="orb" />; }\n',
  'vendor/lib/src/VoiceBar.tsx': "import { Orb } from './Orb';\nimport { Button } from './Button';\nexport function VoiceBar() { return <div><Orb /><Button>Talk</Button><Button>Stop</Button></div>; }\n",
  'vendor/lib/src/VoicePanel.tsx': "import { Orb } from './Orb';\nexport function VoicePanel() { return <aside><Orb /></aside>; }\n",
};

test('an app with a library: "used" counts what the app renders, and what nothing the app renders reaches is outside the app', () => {
  clearScanCache();
  const scan = scanRepo(repoWith(LIB_APP));
  assert.equal(scan.app, true);
  assert.deepEqual(scan.components.filter((c) => c.outsideApp).map((c) => c.name).sort(), ['Orb', 'VoiceBar', 'VoicePanel']);
  assert.equal(byName(scan, 'Orb').usage, 0, 'two library components render it, the app does not');
  assert.equal(byName(scan, 'Button').usage, 2, 'only the app\'s own two count, not VoiceBar\'s');
  assert.equal(byName(scan, 'Card').usage, 1);
  assert.equal(byName(scan, 'App').outsideApp, undefined);

  clearScanCache();
  const library = Object.fromEntries(Object.entries(LIB_APP).filter(([f]) => f.startsWith('vendor/lib/')).map(([f, t]) => [f.replace('vendor/lib/', ''), t]));
  const alone = scanRepo(repoWith(library));
  assert.equal(alone.app, false, 'a library on its own has no app');
  assert.ok(alone.components.every((c) => !c.outsideApp));
  assert.equal(byName(alone, 'Orb').usage, 2, 'with no app, every reference counts');
  assert.equal(byName(alone, 'Button').usage, 2);
});

test('the routed app reaches its pages, layout and what they render', () => {
  clearScanCache();
  const scan = scanRepo(path.join(FIXTURES, 'tw-app'));
  assert.equal(scan.app, true);
  assert.deepEqual(scan.components.filter((c) => c.outsideApp).map((c) => c.name), []);
});

test('props from a union, an intersection with one, and props taken whole', () => {
  clearScanCache();
  const scan = scanRepo(repoWith({
    'package.json': { name: 'props', dependencies: { react: '19.0.0' } },
    'src/Chips.tsx': [
      "interface Base { options: string[]; size?: 'sm' | 'md' }",
      "interface Multi extends Base { selection?: 'multiple'; value?: string[]; onChange?: (v: string[]) => void }",
      "interface Single extends Base { selection: 'single'; value?: string | null; onChange?: (v: string | null) => void; clearable: boolean }",
      'export type ChipsProps = Multi | Single;',
      "export function Chips(props: ChipsProps) {\n  const { options, size = 'md' } = props;\n  return <div className={size}>{options.map((o) => <b key={o}>{o}</b>)}</div>;\n}",
    ].join('\n'),
    'src/Mixed.tsx': "type A = { kind: 'a'; a: string };\ntype B = { kind: 'b'; b: number };\nexport const Mixed = (p: (A | B) & { id: string }) => <i>{p.id}</i>;\n",
    'src/Loose.jsx': 'export function Loose(props) { return <p title={props.hint}>{props.text}</p>; }\n',
    'src/Opaque.tsx': "import type { ExternalProps } from 'somewhere';\nexport function Opaque(props: ExternalProps) { return <ul>{props['items'].map((i) => <li key={i}>{i}</li>)}</ul>; }\n",
    'src/Bare.tsx': 'export function Bare() { return <hr />; }\n',
  }));
  const chips = byName(scan, 'Chips');
  assert.deepEqual(chips.props.map((p) => [p.name, p.type, p.optional]), [
    ['options', 'string[]', false],
    ['size', "'sm' | 'md'", true],
    ['selection', "'multiple' | 'single'", true],
    ['value', 'string[] | string | null', true],
    ['onChange', '((v: string[]) => void) | ((v: string | null) => void)', true],
    ['clearable', 'boolean', true],
  ]);
  assert.equal(prop(chips, 'size').default, "'md'", 'a default from destructuring inside the body');
  assert.equal(chips.propsUnread, undefined);
  const mixed = byName(scan, 'Mixed');
  assert.deepEqual(mixed.props.map((p) => [p.name, p.type, p.optional]), [['kind', "'a' | 'b'", false], ['a', 'string', true], ['b', 'number', true], ['id', 'string', false]]);
  assert.deepEqual(byName(scan, 'Loose').props.map((p) => p.name), ['hint', 'text']);
  assert.equal(byName(scan, 'Opaque').props.length, 0);
  assert.equal(byName(scan, 'Opaque').propsUnread, true, 'it takes props the scan could not read');
  assert.equal(byName(scan, 'Bare').propsUnread, undefined, 'it takes none');
});

const btn = (n) => `export function ${n}({ label }: { label: string }) { return <button>{label}</button>; }\n`;
const ENTRY = "import { createRoot } from 'react-dom/client';\nimport { App } from './App';\ncreateRoot(document.getElementById('r')!).render(<App />);\n";
const DOM = { name: 'x', dependencies: { react: '18', 'react-dom': '18' } };
const outside = (scan) => scan.components.filter((c) => c.outsideApp).map((c) => c.name).sort();

test('Next.js: nested layouts, loading, not-found and pages/_app are where the app starts', () => {
  const next = { name: 'n', dependencies: { next: '14', react: '18', 'react-dom': '18' } };
  clearScanCache();
  const nested = scanRepo(repoWith({
    'package.json': next,
    'app/layout.tsx': 'export default function RootLayout({ children }: { children: React.ReactNode }) { return <html><body>{children}</body></html>; }\n',
    'app/page.tsx': 'export default function Home() { return <p>home</p>; }\n',
    'app/dashboard/layout.tsx': "import { Sidebar } from '../../components/Sidebar';\nexport default function DashLayout({ children }: { children: React.ReactNode }) { return <div><Sidebar label=\"s\" />{children}</div>; }\n",
    'app/dashboard/page.tsx': 'export default function Dash() { return <p>d</p>; }\n',
    'app/dashboard/loading.tsx': "import { Spinner } from '../../components/Spinner';\nexport default function Loading() { return <Spinner label=\"l\" />; }\n",
    'app/not-found.tsx': "import { Empty } from '../components/Empty';\nexport default function NotFound() { return <Empty label=\"e\" />; }\n",
    'components/Sidebar.tsx': btn('Sidebar'), 'components/Spinner.tsx': btn('Spinner'), 'components/Empty.tsx': btn('Empty'), 'components/Unused.tsx': btn('Unused'),
  }));
  assert.equal(nested.app, true);
  assert.deepEqual(outside(nested), ['Unused']);
  clearScanCache();
  const pages = scanRepo(repoWith({
    'package.json': next,
    'pages/_app.tsx': "import { Nav } from '../components/Nav';\nexport default function MyApp({ Component, pageProps }: any) { return <><Nav label=\"n\" /><Component {...pageProps} /></>; }\n",
    'pages/index.tsx': 'export default function Home() { return <p>home</p>; }\n',
    'components/Nav.tsx': btn('Nav'),
  }));
  assert.deepEqual(outside(pages), []);
  assert.equal(byName(pages, 'Nav').usage, 1);
});

test('routes kept in another file are followed, and an entry that only mounts a library leaf or a router it cannot follow is not an app', () => {
  const routerPkg = { name: 'x', dependencies: { react: '18', 'react-dom': '18', 'react-router-dom': '6' } };
  const files = {
    'package.json': routerPkg,
    'src/main.tsx': "import { createRoot } from 'react-dom/client';\nimport { RouterProvider, createBrowserRouter } from 'react-router-dom';\nimport { routes } from './routes';\nimport { Toaster } from './Toaster';\nconst router = createBrowserRouter(routes);\ncreateRoot(document.getElementById('r')!).render(<><RouterProvider router={router} /><Toaster label=\"t\" /></>);\n",
    'src/routes.tsx': "import { Home } from './Home';\nimport { About } from './About';\nexport const routes = [{ path: '/', element: <Home /> }, { path: '/about', element: <About /> }];\n",
    'src/Home.tsx': "import { Card } from './Card';\nexport function Home() { return <Card label=\"h\" />; }\n",
    'src/About.tsx': 'export function About() { return <p>about</p>; }\n',
    'src/Card.tsx': btn('Card'), 'src/Toaster.tsx': btn('Toaster'),
  };
  clearScanCache();
  const scan = scanRepo(repoWith(files));
  assert.equal(scan.app, true);
  assert.deepEqual(outside(scan), []);
  assert.equal(byName(scan, 'Home').role, 'page');
  assert.equal(byName(scan, 'Home').route, '/');
  assert.equal(byName(scan, 'Card').usage, 1);
  clearScanCache();
  const lost = scanRepo(repoWith({ ...files, 'src/routes.tsx': "import { Home } from './Home';\nimport { About } from './About';\nexport const routes = makeRoutes(Home, About);\n" }));
  assert.equal(lost.app, false, 'RouterProvider hides the app, so nothing is called unused');
  assert.ok(lost.components.every((c) => !c.outsideApp));
  clearScanCache();
  const leaf = scanRepo(repoWith({ 'package.json': DOM, 'src/main.tsx': "import { createRoot } from 'react-dom/client';\nimport { Button } from './Button';\ncreateRoot(document.body).render(<Button label=\"x\" />);\n", 'src/Button.tsx': btn('Button'), 'src/Card.tsx': btn('Card') }));
  assert.equal(leaf.app, false);
});

test('a lazy page picked from a named export and a createElement call are edges the app follows', () => {
  clearScanCache();
  const scan = scanRepo(repoWith({
    'package.json': DOM,
    'src/main.tsx': ENTRY,
    'src/App.tsx': "import React, { lazy, Suspense } from 'react';\nimport { Card } from './Card';\nconst Settings = lazy(() => import('./Settings').then((m) => ({ default: m.Settings })));\nexport function App() { return <Suspense><Settings />{React.createElement(Card, { label: 'x' })}</Suspense>; }\n",
    'src/Settings.tsx': "import { Panel } from './Panel';\nexport function Settings() { return <Panel label=\"p\" />; }\n",
    'src/Panel.tsx': btn('Panel'), 'src/Card.tsx': btn('Card'), 'src/Unused.tsx': btn('Unused'),
  }));
  assert.deepEqual(outside(scan), ['Unused']);
  assert.ok(byName(scan, 'App').uses.includes('src/Settings.tsx#Settings'));
  assert.equal(byName(scan, 'Card').usage, 1);
});

test('a library is not an app: a dev entry, an examples router, react as a peer, or a main that points at its components', () => {
  const lib = { 'src/Button.tsx': btn('Button'), 'src/Card.tsx': btn('Card'), 'src/index.ts': "export * from './Button';\nexport * from './Card';\n" };
  const libOf = (extra) => {
    clearScanCache();
    return scanRepo(repoWith({ ...lib, ...extra }));
  };
  const dev = libOf({ 'package.json': DOM, 'dev/main.tsx': "import { createRoot } from 'react-dom/client';\nimport { Card } from '../src/Card';\nimport { Button } from '../src/Button';\nfunction Demo() { return <div><Card label=\"c\" /><Button label=\"b\" /></div>; }\ncreateRoot(document.body).render(<Demo />);\n" });
  assert.equal(dev.app, false);
  const examples = libOf({ 'package.json': { name: 'lib', dependencies: { react: '18', 'react-router-dom': '6' } }, 'examples/Demo.tsx': "import { Routes, Route, Outlet } from 'react-router-dom';\nimport { Button } from '../src/Button';\nexport function Frame() { return <div><Button label=\"x\" /><Outlet /></div>; }\nexport function Demo() { return <Routes><Route path=\"/\" element={<Frame />}><Route path=\"a\" element={<Frame />} /></Route></Routes>; }\n" });
  assert.equal(examples.app, false);
  const template = { 'src/main.tsx': ENTRY, 'src/App.tsx': "import { Button } from './Button';\nexport function App() { return <Button label=\"hi\" />; }\n" };
  assert.equal(libOf({ ...template, 'package.json': { name: 'ui', peerDependencies: { react: '18' }, devDependencies: { 'react-dom': '18' } } }).app, false, 'react only as a peer');
  assert.equal(libOf({ ...template, 'package.json': { name: 'ui', main: './src/index.ts', dependencies: { react: '18', 'react-dom': '18' } } }).app, false, 'main points at its components');
  assert.equal(libOf({ ...template, 'package.json': DOM }).app, true, 'the same entry in an app');
});

test('a component that only passes its props on is not marked as unread, and a union member Flipbook cannot read leaves every prop optional', () => {
  clearScanCache();
  const scan = scanRepo(repoWith({
    'package.json': DOM,
    'src/Pass.tsx': [
      "import * as React from 'react';",
      "import * as P from '@radix-ui/react-dialog';",
      'export function Dialog({ ...props }: React.ComponentProps<typeof P.Root>) { return <P.Root data-slot="dialog" {...props} />; }',
      'export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>((props, ref) => <input ref={ref} {...props} />);',
      'export function Hooked(props: Other) { const v = useThing(props); return <p>{v}</p>; }',
    ].join('\n'),
    'src/Link.tsx': "import * as React from 'react';\ntype P = { as: 'button'; onClick: () => void } | React.AnchorHTMLAttributes<HTMLAnchorElement>;\nexport function Link(p: P) { return <a>{p.as}</a>; }\n",
  }));
  assert.equal(byName(scan, 'Dialog').propsUnread, undefined);
  assert.equal(byName(scan, 'Input').propsUnread, undefined);
  assert.equal(byName(scan, 'Hooked').propsUnread, undefined);
  assert.deepEqual(byName(scan, 'Link').props.map((p) => [p.name, p.optional]), [['as', true], ['onClick', true]]);
});

test('JSX in a lowercase helper the app calls still counts as the app using it', () => {
  clearScanCache();
  const scan = scanRepo(repoWith({
    'package.json': DOM,
    'src/main.tsx': ENTRY,
    'src/App.tsx': "import { Modal } from './Modal';\nexport function App() { return <div>{renderModal()}</div>; }\nfunction renderModal() { return <Modal label=\"m\" />; }\n",
    'src/Modal.tsx': btn('Modal'),
  }));
  assert.equal(scan.app, true);
  assert.equal(byName(scan, 'Modal').outsideApp, undefined);
  assert.equal(byName(scan, 'Modal').usage, 1);
});

test('a component made with styled is found in the file that carries its name', () => {
  const from = "import styled from 'styled-components';\n";
  const made = (file, code) => plainSource(file, from + code).text.slice(from.length);
  assert.match(made('src/Button.tsx', 'export const Button = styled.button<{ $wide?: boolean }>`color: red;`;\nexport const Inner = styled.i`x`;'), /Button = \(props: \{ \$wide\?: boolean \}\) => createElement\("button", props\);\nexport const Inner = styled\.i`x`/);
  assert.match(made('src/text-tile.jsx', 'const TextTile = styled(Box).attrs({ a: 1 })`x`;\nexport default TextTile;'), /const TextTile = \(props\) => createElement\(Box, props\)/);
  assert.match(made('src/Tile/index.jsx', "export default styled('section', { label: 'x' })(({ theme }) => ({ gap: 4 }));"), /export default \(props\) => createElement\("section", props\)/);
  for (const [file, code] of [['src/styles.ts', 'export const Wrapper = styled.div`x`;'], ['src/Button/styles.ts', 'export const Button = styled.button({ gap: 4 });'], ['src/Button/Button.styles.ts', 'export const ButtonStyles = styled.button({ gap: 4 });'], ['src/Tile.jsx', 'const Tile = styled.div`x`;\nexport const Other = () => <Tile />;']]) assert.equal(made(file, code), code);
});
