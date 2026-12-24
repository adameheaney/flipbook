import { CONFIG_DIR, TMP, wait } from './setup.js';
import { test, describe, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as S from '../server/store.js';
import * as H from '../server/history/history.js';
import { openWorkspace } from '../server/workspace.js';
import { configFile } from '../server/agents/config.js';
import { forgetLink, linkJob, linkedOver, startLink, stopLink } from '../server/agents/link.js';
import { answer } from '../server/mcp/server.js';
import { mergeTokens, stillDiffers, takeFromApp, whatIsHere } from '../server/app/merge.js';
import { addToLibrary } from '../server/app/library.js';
import { ASK_TO_SYNC, addedLine, createSync, endTitle, isColor, quickLines, sameNameLine, syncView } from '../src/flipbook/sync/syncing.ts';

const app = path.join(TMP, 'sync-app');
const home = path.join(TMP, 'sync-home');
let ran;

const put = (rel, text) => {
  const file = path.join(app, ...rel.split('/'));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};
const place = {
  platform: 'linux', env: { PATH: '/bin' }, home, origin: 'http://127.0.0.1:5199',
  disk: { isFile: (f) => f === '/bin/claude', folders: () => [] },
  start: (file, args, options) => {
    const run = { args, options };
    run.done = new Promise((resolve) => (run.end = resolve));
    ran.push(run);
    return { done: run.done, stop: () => {} };
  },
};
const after_ = (flag) => ran[0].args[ran[0].args.indexOf(flag) + 1];
const key = () => JSON.parse(fs.readFileSync(after_('--mcp-config'), 'utf8')).mcpServers.flipbook.headers['x-flipbook-job'];
const call = async (name, args, jobKey) => {
  const { result } = await answer({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, { jobKey });
  const text = result.content.map((c) => c.text).join('\n');
  return { bad: Boolean(result.isError), text, json: () => JSON.parse(text) };
};
const token = (p) => S.getTokens().flat.find((t) => t.path === p);
const color = ($value) => ({ $type: 'color', $value });

beforeEach(() => {
  forgetLink();
  ran = [];
  fs.rmSync(app, { recursive: true, force: true });
  put('package.json', '{ "dependencies": { "react": "19" } }');
  put('src/ui/Button.tsx', 'export function Button({ label }: { label: string }) { return <button>{label}</button>; }\n');
  put('src/ui/Badge.tsx', 'export function Badge({ text }: { text: string }) { return <i>{text}</i>; }\n');
  put('src/ui/Logo.tsx', 'export function Logo() { return <b>App</b>; }\n');
  put('src/App.tsx', "import { Button } from './ui/Button';\nimport { Badge } from './ui/Badge';\nimport { Logo } from './ui/Logo';\nexport function App() { return <main><Logo /><Button label=\"Pay\" /><Badge text=\"New\" /></main>; }\n");
  put('.flipbook/app/preview.tsx', 'export function Preview({ children }: any) { return children; }\n');
  put('.flipbook/tokens.json', JSON.stringify({ color: { accent: { ...color('#E53935'), $extensions: { mode: { dark: '#FF8A80' } } }, bg: color('#fff'), text: color('#111111') } }));
  put('.flipbook/components/Logo/Logo.tsx', 'export function Logo() { return <b>Mine</b>; }\n');
  put('.flipbook/components/Logo/Logo.demo.tsx', "import { Logo } from './Logo';\nexport default function Demo() { return <Logo />; }\n");
  put('.flipbook/components/Logo/spec.json', '{ "status": "approved", "description": "Our logo." }');
  const file = configFile('claude-code', { home, env: {} });
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ mcpServers: { flipbook: { type: 'http', url: 'http://127.0.0.1:5199/mcp' } } }));
  openWorkspace(app);
});
after(() => {
  forgetLink();
  S.setWorkspace(null);
});

describe('starting a sync', () => {
  test('what is here is off limits to the agent, and it is told so', async () => {
    startLink('claude-code', place);
    const { deny } = JSON.parse(fs.readFileSync(after_('--settings'), 'utf8')).permissions;
    for (const p of ['tokens.*', 'design-brief.md', 'standards.json', 'pages/**', 'components/Logo/**']) assert.ok(deny.includes(`Edit(.flipbook/${p})`), p);
    assert.equal(deny.some((d) => d.includes('/app/')), false);
    assert.match(ran[0].options.input, /this is a sync[^]*cannot be edited: Logo/);
    stopLink();
    assert.deepEqual(fs.readdirSync(CONFIG_DIR).filter((f) => f.startsWith('link-')), []);
  });

  test('a linked component is open until someone edits it', async () => {
    await addToLibrary({ ids: ['Button', 'Badge'] });
    const file = path.join(S.artifactDir('component', 'Badge'), 'spec.json');
    fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), description: 'Says what is new.' }));
    S.forget(file);
    assert.deepEqual(whatIsHere().locked.map((l) => l.name).sort(), ['Badge', 'Logo']);
  });

  test('a stopped job can write nothing more', async () => {
    startLink('claude-code', place);
    const k = key();
    stopLink();
    const late = await call('flipbook_set_tokens', { patch: { set: { 'color.new': color('#123456') } } }, k);
    assert.equal(late.bad, true);
    assert.equal(token('color.new'), undefined);
  });
});

describe('merging tokens', () => {
  const patch = {
    set: { 'color.accent': color('#1565C0'), 'color.bg': color('#FFFFFF'), 'color.border': color('#cccccc') },
    dark: { 'color.bg': '#000000', 'color.accent': '#82B1FF', 'color.border': '#333333' },
    from: { 'color.accent': ['--brand'], 'color.bg': ['--page'], 'color.border': ['--line'] },
    remove: ['color.text', 'color'],
  };

  test('missing ones are added, the ones here keep their value, and what differs is listed', async () => {
    startLink('claude-code', place);
    const out = (await call('flipbook_set_tokens', { patch }, key())).json();
    assert.match(out.keptTheirs, /^3 differ/);
    assert.deepEqual([token('color.accent').value, token('color.accent').dark, token('color.accent').from], ['#E53935', '#FF8A80', undefined]);
    assert.deepEqual([token('color.bg').value, token('color.bg').dark, token('color.bg').from], ['#fff', undefined, ['--page']]);
    assert.deepEqual([token('color.border').value, token('color.border').dark, token('color.border').from], ['#cccccc', '#333333', ['--line']]);
    assert.ok(token('color.text'));
    const { sync } = linkJob();
    assert.equal(sync.tokens, 1);
    assert.deepEqual(sync.differs.map((d) => [d.mode, d.yours, d.app]), [['light', '#E53935', '#1565C0'], ['dark', '#fff', '#000000'], ['dark', '#FF8A80', '#82B1FF']]);
    assert.equal((await call('flipbook_set_tokens', { tokens: { color: {} } }, key())).bad, true);
  });

  test('what the sync added itself it may still correct', async () => {
    startLink('claude-code', place);
    await call('flipbook_set_tokens', { patch: { set: { 'color.border': color('#cccccc') } } }, key());
    await call('flipbook_set_tokens', { patch: { set: { 'color.border': color('#dddddd') } } }, key());
    assert.equal(token('color.border').value, '#dddddd');
  });

  test('another path with the same name is the same token, and a corrected value replaces the first', async () => {
    startLink('claude-code', place);
    await call('flipbook_set_tokens', { patch: { set: { 'color-accent': color('#000002') } } }, key());
    assert.equal(token('color-accent'), undefined);
    assert.deepEqual(linkJob().sync.differs.map((d) => [d.path, d.app]), [['color.accent', '#000002']]);
    await call('flipbook_set_tokens', { patch: { set: { 'color.accent': color('#e53935') } } }, key());
    assert.deepEqual(linkJob().sync.differs, []);
  });

  test('a token the person adds or changes while it runs is theirs too', async () => {
    startLink('claude-code', place);
    await call('flipbook_set_tokens', { patch: { set: { 'color.border': color('#cccccc') } } }, key());
    const { raw } = S.getTokens();
    S.saveTokens({ color: { ...raw.color, mine: color('#abcabc'), border: color('#101010') } });
    await call('flipbook_set_tokens', { patch: { set: { 'color.mine': color('#000001'), 'color.border': color('#dddddd') } } }, key());
    assert.deepEqual([token('color.mine').value, token('color.border').value], ['#abcabc', '#101010']);
  });

  test('an alias with the same color is no difference, and a token deleted meanwhile stays deleted', () => {
    const here = whatIsHere();
    const same = mergeTokens(here, S.getTokens().raw, { set: { 'color.accent': color('{color.red}'), 'color.red': color('#e53935') } });
    assert.deepEqual(same.differs, []);
    const { color: { bg: _bg, ...rest } } = S.getTokens().raw;
    const gone = mergeTokens(here, { color: rest }, patch);
    assert.equal('color.bg' in gone.patch.set || 'color.bg' in gone.patch.dark || 'color.bg' in gone.patch.from, false);
  });

  test('taking the app’s value is one step the person can undo', async () => {
    startLink('claude-code', place);
    await call('flipbook_set_tokens', { patch }, key());
    stopLink();
    const { raw, names } = takeFromApp(linkedOver(), ['light color.accent']);
    assert.deepEqual(names, ['color-accent']);
    let step;
    await H.track('Took it', () => S.saveTokens(raw), [], { onStep: (id) => (step = id) });
    assert.deepEqual([token('color.accent').value, token('color.accent').dark, token('color.accent').from], ['#1565C0', '#FF8A80', ['--brand']]);
    assert.deepEqual(stillDiffers(linkedOver()).map((d) => d.mode), ['dark', 'dark']);
    assert.throws(() => takeFromApp(linkedOver(), ['light color.accent']), { status: 409 });
    await H.undo(step);
    assert.equal(token('color.accent').value, '#E53935');
    assert.equal(stillDiffers(linkedOver()).length, 3);
  });

  test('any other chat still changes tokens as it is asked to', async () => {
    startLink('claude-code', place);
    await call('flipbook_set_tokens', { patch: { set: { 'color.accent': color('#00ff00') } } });
    assert.equal(token('color.accent').value, '#00ff00');
  });
});

describe('merging components', () => {
  test('a design of the same name stays, and the summary says what came in', async () => {
    startLink('claude-code', place);
    const out = (await call('flipbook_library', { action: 'add', ids: ['Button', 'Logo'] }, key())).json();
    assert.deepEqual(out.names, ['Button']);
    assert.match(S.readCode(S.artifactDir('component', 'Logo'))['Logo.tsx'], /Mine/);
    ran[0].options.onText(`${JSON.stringify({ type: 'result', subtype: 'success', is_error: false, result: 'Everything draws.' })}\n`);
    ran[0].end({ ok: true, timedOut: false });
    await wait(0);
    const { state, sync } = linkJob();
    assert.equal(state, 'done');
    assert.deepEqual(sync.components, ['Button']);
    assert.deepEqual(sync.sameName, [{ name: 'Logo', file: 'src/ui/Logo.tsx' }]);
  });

  test('a design cannot be sent back to the app, and a stop holds for a call under way', async () => {
    startLink('claude-code', place);
    assert.equal((await call('flipbook_library', { action: 'built', ids: ['Logo'] }, key())).bad, true);
    assert.match(S.readCode(S.artifactDir('component', 'Logo'))['Logo.tsx'], /Mine/);
    const late = call('flipbook_library', { action: 'add', ids: ['Button', 'Badge'] }, key());
    stopLink();
    assert.equal((await late).bad, true);
    assert.equal(S.listArtifacts().some((a) => a.name === 'Button'), false);
  });

  test('an app shell that was never finished is still the agent’s to finish', () => {
    put('.flipbook/shells/AppShell/AppShell.tsx', 'export function AppShell({ children }: any) { return <div>{children}</div>; }\n');
    put('.flipbook/shells/AppShell/spec.json', '{ "description": "The frame." }');
    S.forgetTree(S.artifactDir('shell', 'AppShell'));
    startLink('claude-code', place);
    assert.doesNotMatch(ran[0].options.input, /The app shell is here/);
    assert.equal(fs.readFileSync(after_('--settings'), 'utf8').includes('AppShell'), false);
  });

  test('an empty workspace gets a summary too', async () => {
    fs.rmSync(path.join(app, '.flipbook'), { recursive: true });
    openWorkspace(null);
    openWorkspace(app);
    startLink('claude-code', place);
    assert.equal(ran[0].args.includes('--settings'), false);
    assert.deepEqual(linkJob().sync.components, []);
  });

  test('one that was left out stays out', async () => {
    await addToLibrary({ exclude: ['Badge'] });
    startLink('claude-code', place);
    const out = await call('flipbook_library', { action: 'add', ids: ['Badge', 'Button'] }, key());
    assert.equal(out.bad, true);
    assert.match(out.text, /Badge/);
    assert.equal((await call('flipbook_library', { action: 'add', shell: 'Badge' }, key())).bad, true);
    assert.deepEqual((await call('flipbook_library', { action: 'add', ids: ['Button'] }, key())).json().names, ['Button']);
  });
});

describe('the sync window', () => {
  const synced = { components: ['Button'], shells: [], tokens: 3, sameName: [], differs: [] };
  const link = { agent: 'claude-code', name: 'Claude Code', state: 'done', step: 'draw', file: '', said: '', startedAt: 5, sync: synced };
  const library = { shown: 4, new: 0, changed: 0, gone: 0 };

  test('it shows the run, then its end once, then what can be done now', () => {
    const at = { library, ready: true, known: true, seen: 0 };
    assert.equal(syncView({ ...at, link: { ...link, state: 'working' } }), 'run');
    assert.equal(syncView({ ...at, link }), 'ended');
    assert.equal(syncView({ ...at, link, seen: 5 }), 'quick');
    assert.equal(syncView({ ...at, known: false }), 'wait');
    assert.equal(syncView({ ...at, ready: false }), 'first');
    assert.equal(syncView({ ...at, library: { ...library, shown: 0 } }), 'first');
    assert.equal(syncView({ ...at, library: { ...library, shown: 0, scenes: 1 } }), 'quick');
    const store = createSync();
    store.open();
    store.close({ ...link, state: 'working' });
    assert.deepEqual(store.get(), { open: false, seen: 0 });
    store.close(link);
    assert.equal(store.get().seen, 5);
  });

  test('its words', () => {
    assert.equal(addedLine(synced), 'Added 1 component and 3 tokens.');
    assert.equal(addedLine({ ...synced, components: [], tokens: 0 }), 'Nothing was added.');
    assert.match(sameNameLine({ ...synced, sameName: [{ name: 'Logo', file: 'a' }] }), /^Logo stayed yours/);
    assert.match(endTitle({ state: 'failed', name: 'Claude Code' }), /^Claude Code couldn/);
    assert.deepEqual(quickLines(0, library), ['Every linked component matches your app.']);
    const lines = quickLines(2, { ...library, new: 1, gone: 2, goneNames: ['Tag', 'Pill'] });
    assert.deepEqual(lines.map((l) => l.split(/ (?:brought|in|are)/)[0]), ['2 components', '1 new component', 'Tag and Pill']);
    assert.equal(isColor('#fff') && isColor('oklch(50% 0.1 20)'), true);
    assert.equal(isColor('12px'), false);
    assert.match(ASK_TO_SYNC, /^Use Flipbook: sync/);
  });
});
