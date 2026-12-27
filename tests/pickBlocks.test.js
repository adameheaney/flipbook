import { TMP } from './setup.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import * as S from '../server/store.js';
import { apiHandlers } from '../server/api.js';
import { callTool } from '../server/mcp/tools.js';
import { createCompiler, setActiveCompiler } from '../server/compile/compiler.js';
import { clearScanCache } from '../server/scan/scan.js';
import { libraryNow, madeUp } from '../server/app/library.js';
import { leftOutGroups } from '../src/flipbook/item/linked.ts';

const APP = path.join(TMP, 'closed-app');
const at = (rel) => path.join(APP, ...rel.split('/'));
const put = (rel, text) => {
  fs.mkdirSync(path.dirname(at(rel)), { recursive: true });
  fs.writeFileSync(at(rel), text);
};
const flipbook = apiHandlers();
const api = (method, url, body) => {
  const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]);
  Object.assign(req, { method, url, headers: { host: 'localhost' } });
  return new Promise((resolve) => {
    const res = { statusCode: 200, setHeader: () => {}, end: (text) => resolve({ status: res.statusCode, body: text ? JSON.parse(text) : null }) };
    flipbook.handle(req, res, () => resolve({ status: 404, body: null }));
  });
};
const library = async (args) => {
  const out = await callTool('flipbook_library', args);
  const text = out.content.map((c) => c.text ?? '').join('\n');
  return { error: Boolean(out.isError), text, said: out.isError ? null : JSON.parse(text) };
};
const linked = () => S.listArtifacts().map((a) => a.name).sort();
const lines = (said) => Object.values(said.candidates).flat();

before(() => {
  put('package.json', '{ "name": "desk", "dependencies": { "react": "19" } }');
  put('src/main.tsx', "import { createRoot } from 'react-dom/client';\nimport { Shell } from './shell/Shell';\ncreateRoot(document.body).render(<Shell tools={{ user: 'Ada' }} />);\n");
  put('src/shell/tools.ts', "import { createContext, useContext } from 'react';\nexport type Tools = { user: string };\nexport const ToolsContext = createContext<Tools | null>(null);\nexport const useTools = () => useContext(ToolsContext)!;\n");
  put('src/shell/Shell.tsx', "import { useState } from 'react';\nimport { Rail } from './Rail';\nimport { TitleBar } from './TitleBar';\nimport { Inbox } from '../inbox/Inbox';\nimport { ToolsContext, type Tools } from './tools';\nexport function Shell({ tools }: { tools: Tools }) {\n  const [room, go] = useState('inbox');\n  return <ToolsContext value={tools}><div className=\"shell\"><TitleBar title={room} /><Rail at={room} go={go} /><main>{room === 'inbox' && <Inbox />}</main></div></ToolsContext>;\n}\n");
  put('src/shell/Rail.tsx', "import { Button } from '../ui/Button';\nexport const Rail = ({ at, go }: { at: string; go: (room: string) => void }) => <nav aria-label={at}><Button onClick={() => go('inbox')}>Inbox</Button><Button onClick={() => go('done')}>Done</Button></nav>;\n");
  put('src/shell/TitleBar.tsx', 'export const TitleBar = ({ title }: { title: string }) => <header><b>{title}</b></header>;\n');
  put('src/ui/Button.tsx', "export const Button = ({ look = 'plain', onClick, children }: { look?: 'plain' | 'main'; onClick?: () => void; children: React.ReactNode }) => <button data-look={look} onClick={onClick}>{children}</button>;\n");
  put('src/ui/Dialog.tsx', 'export const Dialog = ({ title, children }: { title: string; children?: React.ReactNode }) => <dialog open aria-label={title}>{children}</dialog>;\n');
  put('src/inbox/Inbox.tsx', "import { Button } from '../ui/Button';\nimport { CloseTicketDialog, OutLink } from './CloseTicketDialog';\nimport { useTools } from '../shell/tools';\nexport const Inbox = () => { const { user } = useTools(); return <section><h1>{user}</h1><Button look=\"main\">Reply to Pine Street</Button><OutLink href=\"/help\">Help</OutLink><CloseTicketDialog /></section>; };\n");
  put('src/inbox/CloseTicketDialog.tsx', "import { Button } from '../ui/Button';\nimport { Dialog } from '../ui/Dialog';\nimport { useTools } from '../shell/tools';\nexport const OutLink = ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>;\nexport const CloseTicketDialog = () => { const { user } = useTools(); return <Dialog title=\"Close the ticket\"><Button>Close as {user}</Button></Dialog>; };\n");
  put('.flipbook/app/preview.tsx', 'export const Preview = ({ children }) => children;\n');
  S.setWorkspace(APP);
  S.init();
  clearScanCache();
});
after(() => {
  flipbook.close();
  S.setWorkspace(null);
});

test('add without ids links nothing and answers with the components to pick from', async () => {
  const { said, text } = await library({ action: 'add' });
  assert.deepEqual(linked(), []);
  assert.equal(fs.existsSync(at('.flipbook/library.json')), false);
  assert.deepEqual(said.candidates['building block'].map((l) => l.split(':')[0]), ['Button', 'Dialog']);
  assert.match(said.candidates['building block'][0], /^Button: src\/ui\/Button\.tsx, \d+ places; props look\? 'plain' \| 'main', onClick\?, children$/);
  assert.match(said.candidates['one job'].join('\n'), /^CloseTicketDialog: .*uses the app's useTools$/m);
  assert.match(said.next, /Nothing new was linked.*ids/);
  assert.equal(said.appShell.name, 'Shell');
  assert.deepEqual(said.appShell.builtFrom.sort(), ['Inbox', 'Rail', 'TitleBar']);
  assert.ok(!lines(said).some((l) => l.startsWith('Shell:')));
  assert.ok(text.length < 6000);
});

test('the app\'s closed shell is never linked, whoever asks', async () => {
  for (const args of [{ ids: ['Shell'] }, { shell: 'Shell' }, { ids: ['src/shell/Shell.tsx#Shell'] }]) {
    const { said } = await library({ action: 'add', ...args });
    assert.equal(said.added, 0);
    assert.match(said.leftAsTheyWere[0], /^Shell: the app's own frame/);
  }
  assert.equal((await api('POST', '/api/library/add', { id: 'src/shell/Shell.tsx#Shell' })).status, 409);
  assert.deepEqual(linked(), []);
});

test('picks link only those, and the rest is remembered as left out', async () => {
  const { said } = await library({ action: 'add', ids: ['Button', 'src/ui/Dialog.tsx'] });
  assert.deepEqual(said.names.sort(), ['Button', 'Dialog']);
  assert.deepEqual(linked(), ['Button', 'Dialog']);
  assert.ok(!libraryNow().entries.some((e) => e.state === 'new'));
  put('src/ui/Badge.tsx', 'export const Badge = ({ text }: { text: string }) => <i>{text}</i>;\n');
  put('src/inbox/Late.tsx', "import { Badge } from '../ui/Badge';\nexport const Late = () => <p><Badge text=\"Late\" /></p>;\n");
  clearScanCache();
  const now = (await library({ action: 'status', waitSeconds: 0 })).said;
  assert.deepEqual(now.new.sort(), ['Badge', 'Late']);
  await library({ action: 'add' });
  assert.deepEqual(linked(), ['Button', 'Dialog'], 'a new one is reported, not added');
  await library({ action: 'add', ids: ['Badge'], exclude: ['Late'] });
  assert.deepEqual(linked(), ['Badge', 'Button', 'Dialog']);
});

test('words Flipbook made up are named until the agent writes real ones', () => {
  assert.deepEqual(madeUp().map((m) => m.name).sort(), ['Badge', 'Button', 'Dialog']);
  const spec = S.getArtifact('component', 'Button').spec;
  S.saveSpec('component', 'Button', { ...spec, description: 'Starts an action, such as replying to a customer.', examples: [{ id: 'reply', label: 'Reply', kind: 'use', when: 'The one thing to do next on a ticket.', props: { look: 'main', children: 'Reply to Pine Street' } }] });
  put('.flipbook/components/Button/Button.demo.tsx', "import { Button } from './Button';\nexport default (props) => <Button {...props}>{props.children ?? 'Reply to Pine Street'}</Button>;\n");
  S.forget();
  assert.deepEqual(madeUp().map((m) => m.name).sort(), ['Badge', 'Dialog']);
  S.saveSpec('component', 'Button', { ...S.getArtifact('component', 'Button').spec, description: 'A button in the toolbar that saves.' });
  assert.ok(!madeUp().some((m) => m.name === 'Button'));
});

test('a shell the agent wrote from the app\'s parts is accepted without a round and becomes the default', async () => {
  const dir = '.flipbook/shells/AppShell';
  put(`${dir}/AppShell.tsx`, "import { Rail } from '@app/src/shell/Rail';\nimport { TitleBar } from '@app/src/shell/TitleBar';\nimport './AppShell.css';\nexport interface AppShellProps { current?: string; title?: string; children?: React.ReactNode }\nexport function AppShell({ current = 'inbox', title = 'Inbox', children }: AppShellProps) {\n  return <div className=\"shell\"><TitleBar title={title} /><Rail at={current} go={() => {}} /><main>{children}</main></div>;\n}\n");
  put(`${dir}/AppShell.css`, '\n');
  put(`${dir}/AppShell.demo.tsx`, "import { AppShell } from './AppShell';\nexport default function Demo(props) { return <AppShell {...props} />; }\n");
  const spec = { description: 'The desk around every screen: title bar on top, rail on the left.', slots: [{ prop: 'current', type: 'string', description: 'The room that is open', options: ['inbox', 'done'] }], states: [{ id: 'default', label: 'Default' }], examples: [] };
  put(`${dir}/spec.json`, JSON.stringify({ ...spec, description: '' }));
  assert.match((await library({ action: 'add', shell: 'AppShell' })).text, /Write a description/);
  put(`${dir}/spec.json`, JSON.stringify(spec));
  assert.match((await library({ action: 'add', shell: 'AppShell' })).text, /passes children on\. One of them does not/);
  put(`${dir}/AppShell.demo.tsx`, "import { AppShell } from './AppShell';\nexport default function Demo({ children, ...props }) { return <AppShell {...props}>{children}</AppShell>; }\n");
  const compiler = createCompiler({ root: S.getRoot(), app: APP, base: '/ws' });
  const stop = setActiveCompiler(compiler);
  const code = fs.readFileSync(at(`${dir}/AppShell.tsx`), 'utf8');
  put(`${dir}/AppShell.tsx`, code.replace('shell/Rail', 'shell/Rial'));
  const broken = await library({ action: 'add', shell: 'AppShell' });
  assert.ok(broken.error);
  assert.match(broken.text, /cannot be drawn yet: .*Rial/);
  assert.notEqual(S.getArtifact('shell', 'AppShell').spec.status, 'approved');
  put(`${dir}/AppShell.tsx`, code);
  const { said, text } = await library({ action: 'add', shell: 'AppShell' });
  stop();
  compiler.close();
  assert.equal(said?.shell, 'AppShell', text);
  assert.match(said.default, /Scenes are drawn in it/);
  const shell = S.getArtifact('shell', 'AppShell');
  assert.equal(shell.spec.status, 'approved');
  assert.equal(shell.spec.default, true);
  assert.equal(shell.spec.slots[0].prop, 'current');
  assert.equal(S.shellFor({}).name, 'AppShell');
  assert.equal((await library({ action: 'add', shell: 'AppShell' })).said.shell, 'AppShell', 'and again after a change');
  assert.equal(S.getArtifact('shell', 'AppShell').spec.default, true);
  const status = (await library({ action: 'status', waitSeconds: 0 })).said;
  assert.equal(status.appShell, undefined);
});

test('a shell that is not built from the app\'s parts needs a round', async () => {
  const dir = '.flipbook/shells/OtherShell';
  put(`${dir}/OtherShell.tsx`, "export function OtherShell({ children }: { children?: React.ReactNode }) { return <main>{children}</main>; }\n");
  put(`${dir}/OtherShell.demo.tsx`, "import { OtherShell } from './OtherShell';\nexport default ({ children }) => <OtherShell>{children}</OtherShell>;\n");
  put(`${dir}/spec.json`, '{ "description": "Another frame." }');
  const out = await library({ action: 'add', shell: 'OtherShell' });
  assert.ok(out.error);
  assert.match(out.text, /imports nothing from "@app/);
  fs.rmSync(at(dir), { recursive: true });
  S.forget();
});

test('the person adds one from Left out as one step, and Undo takes it back whole', async () => {
  const left = (await api('GET', '/api/library')).body.leftOut;
  assert.ok(left.some((c) => c.name === 'OutLink' && !c.fresh));
  assert.ok(!left.some((c) => ['Shell', 'Button'].includes(c.name)));
  const { id } = left.find((c) => c.name === 'OutLink');
  const before = fs.readFileSync(at('.flipbook/library.json'), 'utf8');
  const { status, body } = await api('POST', '/api/library/add', { id });
  assert.equal(status, 200, JSON.stringify(body));
  assert.deepEqual(body.added, ['OutLink']);
  assert.ok(linked().includes('OutLink'));
  assert.ok(!(await api('GET', '/api/library')).body.leftOut.some((c) => c.name === 'OutLink'));
  S.saveChecks('component', 'OutLink', [], true);
  assert.equal((await api('POST', '/api/history/undo', { step: body.step })).status, 200);
  assert.ok(!linked().includes('OutLink'));
  assert.equal(fs.existsSync(at('.flipbook/components/OutLink')), false);
  assert.equal(fs.readFileSync(at('.flipbook/library.json'), 'utf8'), before);
  assert.equal((await api('POST', '/api/library/add', {})).status, 400);
});

test('a long Left out list is grouped, and a search finds a name', () => {
  const one = (name, hint, fresh = false) => ({ id: name, name, file: `src/${name}.tsx`, hint, places: 1, fresh });
  const all = [...Array.from({ length: 12 }, (_, i) => one(`Part${i}`, 'page part')), one('PinDialog', 'one job'), one('Chip', 'building block', true)];
  assert.deepEqual(leftOutGroups(all, '').map((g) => [g.title, g.items.length]), [['Building blocks', 1], ['Parts of a page', 12], ['For one job', 1]]);
  assert.deepEqual(leftOutGroups(all, 'pin d').map((g) => g.items.map((c) => c.name)), [['PinDialog']]);
  assert.deepEqual(leftOutGroups(all, 'zebra'), []);
});
