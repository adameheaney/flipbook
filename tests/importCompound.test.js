import { put, resetRoot, TMP } from './setup.js';
import { before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { parseSync } from 'oxc-parser';
import { clearScanCache, scanRepo } from '../server/scan/scan.js';
import { flipbookPartName } from '../server/scan/compounds.js';
import { transplant } from '../server/port/transplant.js';
import { composeParts } from '../server/port/compound.js';
import { propsSection } from '../server/rounds/context.js';
import { lintFiles } from '../server/checks/lint.js';
import { renameArtifact } from '../server/artifacts.js';
import * as S from '../server/store.js';
import { sourceOf } from '../server/port/source.js';

const prepareSource = async (repo, scan, ids, _index, options) => ids.map((id) => sourceOf(repo, scan, id, options));

const { getArtifact } = S;

const PACKAGE = { dependencies: { react: '19.0.0', 'react-dom': '19.0.0', 'react-router-dom': '7.0.0', '@radix-ui/react-dialog': '1.0.0' } };

function repoWith(files) {
  clearScanCache();
  const dir = fs.mkdtempSync(path.join(TMP, 'compound-'));
  for (const [name, text] of Object.entries({ 'package.json': JSON.stringify(PACKAGE), ...files })) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), text);
  }
  return dir;
}

const names = (scan) => scan.components.map((c) => c.name).sort();
const item = (scan, name) => scan.components.find((c) => c.name === name);
const partsOf = (scan, name) => item(scan, name)?.parts?.map((p) => p.name).sort();

const PANEL = `export const Panel = ({ className, ...props }) => <section className={className} {...props} />;
export const PanelHeader = (props) => <header {...props} />;
export const PanelTitle = ({ level = 2, ...props }) => <h2 data-level={level} {...props} />;
export function PanelContent({ children }) { return <div>{children}</div>; }
`;

const WINDOW = `import * as Primitive from '@radix-ui/react-dialog';
const Window = Primitive.Root;
const WindowTrigger = Primitive.Trigger;
const WindowClose = Primitive.Close;
const WindowContent = ({ children, ...props }) => (
  <Primitive.Portal>
    <Primitive.Content {...props}>{children}</Primitive.Content>
  </Primitive.Portal>
);
const WindowTitle = (props) => <Primitive.Title {...props} />;
export { Window, WindowTrigger, WindowClose, WindowContent, WindowTitle };
`;

async function port(repo, name, rename = {}) {
  const scan = scanRepo(repo);
  const flipbookNames = Object.fromEntries(scan.components.map((c) => [c.id, rename[c.name] || c.name]));
  const parts = Object.fromEntries(scan.components.filter((c) => c.parts).map((c) => [c.id, c.parts.map((p) => ({ id: `${c.file}#${p.exportName}`, exportName: p.exportName, flipbook: flipbookPartName(flipbookNames[c.id], p) }))]));
  const component = item(scan, name);
  const [input] = await prepareSource(repo, scan, [component.id], new Map(), { flipbookNames, partsOf: parts });
  const result = transplant({ ...input, repo }, { name: flipbookNames[component.id], component, flipbookNames, partsOf: parts });
  const flipbook = flipbookNames[component.id];
  for (const f of [`${flipbook}.tsx`, `${flipbook}.demo.tsx`]) assert.deepEqual(parseSync(f, result.files[f]).errors, [], f);
  return { ...result, tsx: result.files[`${flipbook}.tsx`], demo: result.files[`${flipbook}.demo.tsx`] };
}

const exported = (tsx) => parseSync('x.tsx', tsx).module.staticExports.flatMap((e) => e.entries).filter((e) => !e.isType).map((e) => e.exportName.name).sort();

describe('the scan groups the parts of a component', () => {
  test('one row for the root, carrying its parts', () => {
    const scan = scanRepo(repoWith({ 'src/Panel.jsx': PANEL }));
    assert.deepEqual(names(scan), ['Panel']);
    assert.deepEqual(partsOf(scan, 'Panel'), ['PanelContent', 'PanelHeader', 'PanelTitle']);
    assert.deepEqual(item(scan, 'Panel').parts.find((p) => p.name === 'PanelTitle').props.map((p) => p.name), ['level']);
  });

  test('aliases of a package belong to it, the root included', () => {
    const scan = scanRepo(repoWith({ 'src/Window.jsx': WINDOW }));
    assert.deepEqual(names(scan), ['Window']);
    assert.equal(item(scan, 'Window').id, 'src/Window.jsx#Window');
    assert.deepEqual(partsOf(scan, 'Window'), ['WindowClose', 'WindowContent', 'WindowTitle', 'WindowTrigger']);
    assert.deepEqual(item(scan, 'Window').parts.filter((p) => p.alias).map((p) => p.name).sort(), ['WindowClose', 'WindowTrigger']);
  });

  test('what stands on its own stays its own component', () => {
    const scan = scanRepo(repoWith({
      'src/Field.jsx': `export const Field = (props) => <input {...props} />;
export const FieldGroup = ({ children, label }) => <label>{label}{children}</label>;
export const FieldHint = (props) => <p {...props} />;
export const Notes = (props) => <textarea {...props} />;`,
      'src/Bone.jsx': `export const Bone = (props) => <div {...props} />;
export const BoneCard = () => <Bone className="card" />;
const Line = () => <BoneCard />;
export const BoneList = () => <div><Line /></div>;`,
      'src/Push.jsx': `export const Push = ({ children }) => <button>{children}</button>;
export const PushGroup = ({ children }) => <div>{children}</div>;
export const Pushy = () => <b>x</b>;`,
    }));
    assert.deepEqual(names(scan), ['Bone', 'BoneCard', 'BoneList', 'Field', 'FieldGroup', 'FieldHint', 'Notes', 'Push', 'PushGroup', 'Pushy']);
    assert.ok(scan.components.every((c) => !c.parts));
  });

  test('the longest family goes to its outermost root, and a page never becomes one', () => {
    const scan = scanRepo(repoWith({
      'src/Menu.jsx': `export const Menu = ({ children }) => <div>{children}</div>;
export const MenuSub = ({ children }) => <div>{children}</div>;
export const MenuSubItem = ({ children }) => <div>{children}</div>;`,
      'src/Home.jsx': `export const Home = ({ children }) => <main>{children}</main>;
export const HomeHero = () => <h1>Hi</h1>;`,
      'src/main.jsx': `import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import { Home } from './Home';
const router = createBrowserRouter([{ path: '/', element: <Home /> }]);
createRoot(document.body).render(<RouterProvider router={router} />);`,
    }));
    assert.deepEqual(names(scan), ['Home', 'HomeHero', 'Menu']);
    assert.deepEqual(partsOf(scan, 'Menu'), ['MenuSub', 'MenuSubItem']);
    assert.equal(item(scan, 'Home').role, 'page');
  });

  test('a use of any part is a use of the component, counted once per place', () => {
    const scan = scanRepo(repoWith({
      'src/Panel.jsx': PANEL,
      'src/Box.jsx': `import { Panel, PanelHeader, PanelTitle } from './Panel';
export const Box = () => <Panel><PanelHeader><PanelTitle>A</PanelTitle></PanelHeader></Panel>;`,
      'src/Bare.jsx': `import { PanelTitle } from './Panel';
export const Bare = () => <PanelTitle>B</PanelTitle>;`,
    }));
    assert.deepEqual(item(scan, 'Box').uses, ['src/Panel.jsx#Panel']);
    assert.deepEqual(item(scan, 'Bare').uses, ['src/Panel.jsx#Panel']);
    assert.equal(item(scan, 'Panel').usage, 2);
  });
});

describe('a page and its parts', () => {
  const main = (routes) => `import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import { Home, HomeHero } from './Home';
import { Panel, PanelTitle } from './Panel';
import { Spinner } from './Spinner';
import { InfoPage } from './InfoPage';
createRoot(document.body).render(<RouterProvider router={createBrowserRouter(${routes})} />);`;
  const files = { 'src/Panel.jsx': PANEL, 'src/Home.jsx': 'export const Home = ({ children }) => <main>{children}</main>; export const HomeHero = () => <h1>Hi</h1>;', 'src/Spinner.jsx': 'export const Spinner = () => <i>wait</i>;', 'src/InfoPage.jsx': 'export const InfoPage = ({ children }) => <>{children}</>;' };

  test('the page of a route is the one that wraps its content', () => {
    const scan = scanRepo(repoWith({ ...files, 'src/main.jsx': main(`[{ path: '/', element: <Home><Panel /></Home> }, { path: 'info', element: <InfoPage><Spinner /></InfoPage> }]`) }));
    assert.deepEqual(scan.components.filter((c) => c.role === 'page').map((c) => c.name).sort(), ['Home', 'InfoPage']);
    assert.equal(partsOf(scan, 'Panel').length, 3);
    assert.ok(!item(scan, 'Spinner').outsideApp);
  });

  test('a screen the app switches to keeps its rows apart, so they still come in', () => {
    const scan = scanRepo(repoWith({
      'src/main.jsx': "import { createRoot } from 'react-dom/client'; import { App } from './App'; createRoot(document.body).render(<App />);",
      'src/App.jsx': `import { useState } from 'react';
import { Inbox, InboxRow } from './Inbox';
const Start = () => <div><InboxRow /></div>;
const Setup = () => <p>Setup</p>;
export function App() {
  const [view] = useState('start');
  return <div><nav>Go</nav>{view === 'start' && <Start />}{view === 'inbox' && <Inbox />}{view === 'setup' && <Setup />}</div>;
}`,
      'src/Inbox.jsx': 'export const Inbox = ({ children }) => <div>{children}<InboxRow /></div>; export const InboxRow = () => <p>row</p>;',
    }));
    assert.equal(item(scan, 'Inbox').role, 'page');
    assert.equal(item(scan, 'InboxRow').role, 'component');
  });
});

describe('routes kept in a file of their own', () => {
  const app = (element, frame) => repoWith({
    'src/main.jsx': `import { createRoot } from 'react-dom/client';
import App from './App';
createRoot(document.body).render(<App />);`,
    'src/App.jsx': `import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import routes from './routes';
const router = createBrowserRouter(routes);
export default function App() { return <RouterProvider router={router} />; }`,
    'src/routes.jsx': `import { lazy } from 'react';
import Guard from './Guard';
import Frame from './Frame';
const Home = lazy(() => import('./Home'));
const routes = [{ path: '/', element: ${element}, children: [{ path: 'home', element: (<Home />) }] }];
export default routes;`,
    'src/Guard.jsx': 'export default function Guard({ children }) { return children || <p>No</p>; }',
    'src/SideNav.jsx': "import { Tag } from './Tag'; export default function SideNav() { return <nav><Tag /></nav>; }",
    'src/Tag.jsx': 'export const Tag = () => <b>tag</b>; export const Spare = () => <i>spare</i>;',
    'src/Frame.jsx': frame || `import { Outlet } from 'react-router-dom';
import SideNav from './SideNav';
export default function Frame() { return <div><SideNav /><Outlet /></div>; }`,
    'src/Home.jsx': 'export default function Home() { return <h1>Home</h1>; }',
  });
  const outside = (scan) => scan.components.filter((c) => c.outsideApp).map((c) => c.name);

  for (const [what, element] of [['in parentheses', '(<Frame />)'], ['inside a guard', '<Guard><Frame /></Guard>'], ['both', '(\n<Guard>\n<Frame />\n</Guard>\n)']]) {
    test(`the shell is found ${what}, and what it renders is used`, () => {
      const scan = scanRepo(app(element));
      assert.equal(scan.shell, 'src/Frame.jsx#default');
      assert.deepEqual(outside(scan).filter((n) => n !== 'Guard'), ['Spare']);
      assert.equal(outside(scan).includes('Guard'), !element.includes('Guard'));
      assert.equal(item(scan, 'Home').route, '/home');
    });
  }

  test('the shell is found when a helper in its file holds the outlet', () => {
    const scan = scanRepo(app('(<Guard><Frame /></Guard>)', `import { Outlet } from 'react-router-dom';
import SideNav from './SideNav';
function Inside() { return <div><SideNav /><Outlet /></div>; }
export default function Frame() { return <Inside />; }`));
    assert.equal(scan.shell, 'src/Frame.jsx#default');
  });
});

describe('a compound is ported into one file', () => {
  before(() => resetRoot());

  test('every part is exported and the demo draws them together', async () => {
    const r = await port(repoWith({ 'src/Panel.jsx': PANEL }), 'Panel');
    assert.deepEqual(exported(r.tsx), ['Panel', 'PanelContent', 'PanelHeader', 'PanelTitle']);
    assert.match(r.demo, /import \{ Panel, PanelHeader, PanelTitle, PanelContent, type Props \}/);
    assert.match(r.demo, /<PanelHeader>\s*<PanelTitle>/);
    assert.deepEqual(r.spec.parts.map((p) => p.name), ['PanelHeader', 'PanelTitle', 'PanelContent']);
    assert.deepEqual(r.spec.parts[1].props.map((p) => [p.name, p.default]), [['level', '2']]);
    assert.deepEqual(r.flags.filter((f) => f.blocks), []);
  });

  test('aliases are exported from the same file, and the demo opens it', async () => {
    const r = await port(repoWith({ 'src/Window.jsx': WINDOW }), 'Window');
    assert.deepEqual(exported(r.tsx), ['Window', 'WindowClose', 'WindowContent', 'WindowTitle', 'WindowTrigger']);
    assert.match(r.tsx, /export const Window = Primitive\.Root/);
    assert.doesNotMatch(r.tsx, /Primitive\.Portal/, 'a portal would open over Flipbook');
    assert.match(r.tsx, /<InPlace2?>\s*<Primitive\.Content/);
    assert.ok(r.flags.some((f) => f.rule === 'portal-inline' && !f.blocks));
    assert.match(r.demo, /<Window\n\s*defaultOpen\n\s*modal=\{false\}/);
    assert.match(r.demo, /<WindowTrigger>Open<\/WindowTrigger>\s*<WindowContent>\s*<WindowTitle>/);
  });

  test('the export list survives when the file holds something else too', async () => {
    const text = WINDOW.replace('const WindowTitle', 'const Heading').replace('WindowTitle };', 'Heading as WindowTitle, Other };').replace('export {', 'const Other = () => <hr />;\nexport {');
    const repo = repoWith({ 'src/Window.jsx': text });
    const r = await port(repo, 'Window');
    assert.deepEqual(exported(r.tsx), ['Window', 'WindowClose', 'WindowContent', 'WindowTitle', 'WindowTrigger']);
    assert.doesNotMatch(r.tsx, /Other/);
    assert.deepEqual(exported((await port(repo, 'Window', { Window: 'Modal' })).tsx), ['Modal', 'ModalClose', 'ModalContent', 'ModalTitle', 'ModalTrigger']);
  });

  test('a root exported as the default keeps its parts', async () => {
    const list = PANEL.replace('export const Panel =', 'const Panel =') + 'export const Other = () => <hr />;\nexport default Panel;\n';
    const inline = PANEL.replace(/export const Panel =[^\n]*/, 'export default function Panel(props) { return <section {...props} />; }') + 'export const Other = () => <hr />;\n';
    for (const text of [list, inline]) {
      const repo = repoWith({ 'src/Panel.jsx': text, 'src/Box.jsx': "import P, { PanelTitle } from './Panel'; export const Box = () => <P><PanelTitle>A</PanelTitle></P>;" });
      assert.equal(item(scanRepo(repo), 'Panel').id, 'src/Panel.jsx#default');
      const r = await port(repo, 'Panel');
      assert.deepEqual(exported(r.tsx), ['Panel', 'PanelContent', 'PanelHeader', 'PanelTitle']);
      assert.deepEqual(r.flags.filter((f) => f.blocks), []);
      assert.match((await port(repo, 'Box')).tsx, /import \{ Panel as P, PanelTitle \} from '@ds\/Panel\/Panel'/);
    }
  });

  test('a new name goes in front of the parts too', async () => {
    const repo = repoWith({ 'src/Panel.jsx': PANEL, 'src/Window.jsx': WINDOW, 'src/Box.jsx': `import { Panel, PanelTitle } from './Panel'; export const Box = () => <Panel><PanelTitle>A</PanelTitle></Panel>;` });
    const rename = { Panel: 'Surface', Window: 'Modal' };
    assert.deepEqual(exported((await port(repo, 'Panel', rename)).tsx), ['Surface', 'SurfaceContent', 'SurfaceHeader', 'SurfaceTitle']);
    assert.deepEqual(exported((await port(repo, 'Window', rename)).tsx), ['Modal', 'ModalClose', 'ModalContent', 'ModalTitle', 'ModalTrigger']);
    assert.match((await port(repo, 'Box', rename)).tsx, /import \{ Surface as Panel, SurfaceTitle as PanelTitle \} from '@ds\/Surface\/Surface'/);
  });

  test('another port imports the parts it renders, and only those, through a barrel', async () => {
    const repo = repoWith({
      'src/ui/Panel.jsx': PANEL,
      'src/ui/index.js': "export { helper } from './helper';\nexport { Panel, PanelHeader, PanelTitle, PanelContent } from './Panel';",
      'src/ui/helper.js': 'export const helper = () => 1;',
      'src/Box.jsx': `import { PanelTitle, PanelHeader, helper } from './ui'; export const Box = () => <PanelHeader><PanelTitle>{helper()}</PanelTitle></PanelHeader>;`,
    });
    const { tsx } = await port(repo, 'Box');
    const line = tsx.split('\n').find((l) => l.includes('@ds/'));
    assert.match(line, /from '@ds\/Panel\/Panel'/);
    assert.deepEqual(line.match(/\{([^}]*)\}/)[1].split(',').map((s) => s.trim()).sort(), ['PanelHeader', 'PanelTitle']);
    assert.doesNotMatch(tsx, /<header|<h2/);
  });

  test('a component of the same file imports the compound it renders', async () => {
    const { tsx } = await port(repoWith({ 'src/Window.jsx': WINDOW.replace('export {', 'const ConfirmWindow = () => <Window><WindowContent>Sure?</WindowContent></Window>;\nexport { ConfirmWindow,') }), 'ConfirmWindow');
    assert.match(tsx, /import \{ Window, WindowContent \} from '@ds\/Window\/Window'/);
    assert.deepEqual(exported(tsx), ['ConfirmWindow']);
  });

  test('parts Flipbook cannot put together go to the agent, not into an empty demo', async () => {
    const r = await port(repoWith({ 'src/Orbit.jsx': `export const Orbit = ({ children }) => <div>{children}</div>;
export const OrbitMoon = ({ children }) => <i>{children}</i>;` }), 'Orbit');
    assert.ok(r.flags.some((f) => f.rule === 'demo-incomplete' && f.blocks && /OrbitMoon/.test(f.text)));
  });

  test('a root that only adds its provider still gets its parts, under any name', async () => {
    const text = `import * as P from '@radix-ui/react-dialog';
export const HintProvider = (props) => <P.Provider {...props} />;
export function Hint(props) { return <HintProvider><P.Root {...props} /></HintProvider>; }
export const HintTrigger = (props) => <P.Trigger {...props} />;
export const HintContent = (props) => <P.Content {...props} />;`;
    assert.match((await port(repoWith({ 'src/Hint.jsx': text }), 'Hint')).demo, /<HintTrigger>Open<\/HintTrigger>\s*<HintContent>/);
    const folds = `import * as P from '@radix-ui/react-dialog';
export const Accordion = P.Root;
export const AccordionItem = (props) => <P.Item {...props} />;
export const AccordionTrigger = (props) => <P.Trigger {...props} />;
export const AccordionContent = (props) => <P.Content {...props} />;`;
    const { demo } = await port(repoWith({ 'src/Accordion.jsx': folds }), 'Accordion', { Accordion: 'Folds' });
    assert.match(demo, /<FoldsItem value="access">\s*<FoldsTrigger>/);
    assert.doesNotMatch(demo, /defaultOpen/);
  });

  test('a root that draws its own parts keeps its plain demo', async () => {
    const r = await port(repoWith({ 'src/Grid.jsx': `export const GridRow = () => <p>row</p>;
export const Grid = (props) => <div {...props}><GridRow /></div>;` }), 'Grid');
    assert.doesNotMatch(r.demo, /GridRow/);
    assert.deepEqual(r.flags.filter((f) => f.blocks), []);
  });
});

test('parts with values and required props', () => {
  const part = (suffix, props = []) => ({ suffix, props });
  const tabs = composeParts('Tabs', ['List', 'Trigger', 'Content'].map((s) => part(s)));
  assert.equal(tabs.body.attrs.defaultValue, 'overview');
  assert.deepEqual(tabs.body.kids.map((k) => k.part), ['List', 'Content', 'Content']);
  assert.equal(composeParts('Card', [part('Title', [{ name: 'tone', optional: false }])]).body, null);
  assert.deepEqual([composeParts('Tooltip', [part('Provider')])].map((c) => [c.provider, c.body]), [[true, null]]);
});

describe('a landed compound', () => {
  before(() => {
    S.setWorkspace(null, S.DEFAULT_ROOT);
    resetRoot();
    put('components/Panel/Panel.tsx', 'export type Props = {};\nexport type PanelTone = string;\nexport function Panel() { return <div />; }\nconst PanelTitle = () => <h2 />;\nexport { PanelTitle };\n');
    put('components/Panel/Panel.demo.tsx', "import { Panel } from './Panel';\nexport default function Demo() { return <Panel />; }\n");
    put('components/Panel/spec.json', JSON.stringify({ name: 'Panel', kind: 'component', status: 'approved', props: [], parts: [{ name: 'PanelTitle' }] }));
  });

  test('the linter knows its parts and reports one it does not export', () => {
    const lint = (names) => lintFiles({ 'Box.tsx': `import { ${names} } from "@ds/Panel/Panel";\nexport function Box() { return null; }\n` }, { kind: 'component', name: 'Box' }).filter((w) => w.rule === 'unknown-part');
    assert.deepEqual(lint('Panel, PanelTitle as T, type Props'), []);
    assert.deepEqual(lint('Panel, PanelTone'), [], 'a type may be imported without the word type');
    assert.match(lint('Panel, PanelFooter')[0].text, /does not export PanelFooter.*It exports Panel, PanelTitle/);
  });

  test('the linter reports a written value that a component\'s prop does not offer, and only that', () => {
    put('components/Note/Note.tsx', 'export type Props = {};\nexport function Note(props: any) { return <div />; }\n');
    put('components/Note/spec.json', JSON.stringify({ name: 'Note', kind: 'component', status: 'approved', props: [{ name: 'tone', type: "'info' | 'critical' | undefined" }, { name: 'title', type: 'string' }, { name: 'size', type: "'sm' | number" }] }));
    const lint = (jsx, own = '') => lintFiles({ 'Box.tsx': `import { Note as N } from "@ds/Note/Note";\n${own}export function Box({ on, tone }: any) { return ${jsx}; }\n` }, { kind: 'component', name: 'Box' }).filter((w) => w.rule === 'unknown-choice').map((w) => w.text);
    assert.deepEqual(lint('<N tone="danger" />'), ['Note has no tone "danger", so it may not render or look as meant. Its spec.json lists: info, critical']);
    assert.equal(lint("<p><N tone={on ? 'info' : 'bad'} /></p>").length, 1);
    assert.deepEqual(lint('<N tone="critical" title="danger" size="xl" />'), []);
    assert.deepEqual(lint("<><N tone={tone} /><N {...{ tone: 'x' }} /></>"), [], 'a value it cannot read is left alone');
    assert.deepEqual(lint('<N tone="danger" {...{ tone: "info" }} />'), []);
    put('components/Note/Note.tsx', "const TONES = { 'danger': 1 };\nexport function Note(props: any) { return <div />; }\n");
    assert.deepEqual(lint('<N tone="danger" />'), [], 'a value the component\'s own code names is newer than its spec.json');
    put('components/Note/spec.json', JSON.stringify({ name: 'Note', kind: 'component', status: 'approved', props: { tone: {} } }));
    assert.deepEqual(lint('<N tone="bad" />'), [], 'props that are not a list are left alone');
    assert.deepEqual(lint('<Note tone="danger" />', 'const Note = (p: any) => null;\n'), [], 'a component of the design itself is not the approved one');
  });

  test('the brief names its parts, and a rename takes them along', () => {
    assert.match(propsSection([{ name: 'Panel', spec: getArtifact('component', 'Panel').spec }]).text, /with its parts, from the same import: PanelTitle/);
    renameArtifact('component', 'Panel', 'Surface');
    assert.deepEqual(getArtifact('component', 'Surface').spec.parts, [{ name: 'SurfaceTitle' }]);
  });
});
