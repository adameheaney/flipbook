import './setup.js';
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { anyConnected, anyInstalled, lastHeard, rowOf, signedIn } from '../src/flipbook/agents/connect.ts';
import { BEGIN, createSetup, firstStart, isMaking, lastOpen, staysOpen, stepOf } from '../src/flipbook/setup/begin.ts';
import { foundLine, slugHint, trailOf, whyNotApp } from '../src/flipbook/setup/folders.ts';
import { QUIET, askForLooks, linkAt, linkedLine, lookOf, lookRound, lookSettled, needsLook, phaseOf } from '../src/flipbook/setup/look.ts';
import { introOf, withIntro } from '../src/flipbook/setup/product.ts';
import { folderSlug } from '../server/folderSlug.js';

const memory = (from = {}) => {
  const at = new Map(Object.entries(from));
  return { getItem: (k) => at.get(k) ?? null, setItem: (k, v) => void at.set(k, String(v)), removeItem: (k) => void at.delete(k), at };
};
const space = (more = {}) => ({ current: { path: null, name: 'Sample', isDefault: true, root: '/sample' }, recent: [], missing: null, ...more });

describe('where you are in Setup', () => {
  test('the later steps wait until there is a folder to work in', () => {
    const at = { ...BEGIN, path: 'new', step: 4 };
    assert.deepEqual(stepOf(at, true), { id: 'product', step: 2 });
    assert.deepEqual(stepOf(at, false), { id: 'look', step: 4 });
    assert.deepEqual(stepOf({ ...BEGIN, path: 'app', step: 9 }, false), { id: 'link', step: 3 });
    assert.deepEqual(stepOf(BEGIN, true), { id: 'hello', step: 0 });
    assert.equal(lastOpen('app', false), 3);
  });

  test('a new product is asked what to start from only when there is something saved', () => {
    const at = { ...BEGIN, path: 'new', step: 2 };
    assert.equal(stepOf(at, true, true).id, 'start');
    assert.deepEqual(stepOf({ ...at, step: 9 }, true, true), { id: 'product', step: 3 });
    assert.equal(stepOf(at, true, false).id, 'product');
    assert.equal(stepOf({ ...at, step: 3 }, false).id, 'feeling');
    assert.equal(stepOf({ ...at, path: 'app' }, true, true).id, 'folder');
    assert.equal(lastOpen('app', true, true), 2);
  });

  test('Setup fills the window only on a real first start', () => {
    assert.equal(firstStart(space(), false), true);
    assert.equal(firstStart(space(), true), false);
    assert.equal(firstStart(space({ recent: [{ path: '/a', name: 'A' }] }), false), false);
    assert.equal(firstStart(space({ missing: { path: '/a', name: 'A' } }), false), false);
    assert.equal(isMaking(BEGIN, space()), true);
    assert.equal(isMaking(BEGIN, space({ current: { path: '/a', name: 'A', isDefault: false, root: '/a/.flipbook' } })), false);
  });

  test('it is kept per workspace, and a move carries it to the next one only', () => {
    const tab = memory();
    let root = '/sample';
    const first = createSetup(tab, memory(), () => root);
    first.set({ path: 'new', step: 2, name: 'Told' });
    first.carry({ step: 3, name: '' });
    assert.equal(createSetup(tab, memory(), () => '/sample').get().step, 2);
    root = '/told';
    const second = createSetup(tab, memory(), () => root);
    assert.deepEqual([second.get().step, second.get().path, second.get().name], [3, 'new', '']);
    for (const left of ['/sample', '/other', '']) assert.deepEqual(createSetup(tab, memory(), () => left).get(), BEGIN, left);
  });

  test('a move that failed leaves nothing behind, and odd kept data starts over', () => {
    const tab = memory();
    const s = createSetup(tab, memory(), () => '/a');
    s.set({ path: 'app', step: 2 });
    s.carry({ step: 3 });
    s.stay();
    assert.equal(createSetup(tab, memory(), () => '/b').get().path, '');
    const odd = createSetup(memory({ 'flipbook.setup//a': '{"path":"toString","step":"x"}' }), memory({ 'flipbook.begun': 'no' }), () => '/a');
    assert.deepEqual(odd.get(), BEGIN);
    assert.equal(odd.seen(), false);
    odd.see();
    assert.equal(odd.seen(), true);
  });
});

const flat = [{ path: 'color.bg' }];
const project = (more = {}) => ({ artifacts: [], tokens: { flat: [] }, ...more });
const NOW = 100 * QUIET;

describe('the first look', () => {
  test('a workspace needs one while it has no tokens, no designs and no other rounds', () => {
    assert.equal(needsLook(project(), []), true);
    assert.equal(needsLook(project(), [{ kind: 'tokens' }]), true);
    assert.equal(needsLook(project(), [{ kind: 'page' }]), false);
    assert.equal(needsLook(project({ tokens: { flat } }), []), false);
    assert.equal(needsLook(project({ tokens: { flat: [], broken: true } }), []), false);
    assert.equal(needsLook(project({ artifacts: [{}] }), []), false);
  });

  test('it is settled when your agent approved it, and setup closes', () => {
    const at = { ...BEGIN, full: true, path: 'new', step: 4 };
    assert.equal(lookSettled(at, false, false), true);
    assert.equal(lookSettled(at, false, true), false, 'no look yet');
    assert.equal(lookSettled(at, true, false), false, 'the workspace is not made yet');
    assert.equal(lookSettled({ ...at, step: 3 }, false, false), false, 'still choosing the feeling');
    assert.equal(lookSettled({ ...at, path: 'app' }, false, false), false);
  });

  test('nothing waits before the agent was heard after you asked', () => {
    const of = (more) => phaseOf({ asked: 0, waited: 0, heard: 0, now: NOW, ...more });
    assert.equal(of({}), 'ask');
    assert.equal(of({ asked: NOW - 10, heard: NOW - 20 }), 'ask');
    assert.equal(of({ asked: NOW - 10, heard: NOW - 5 }), 'busy');
    assert.equal(of({ asked: 1, heard: NOW - QUIET }), 'quiet');
    assert.equal(of({ asked: 1, heard: NOW - QUIET, waited: NOW - 1 }), 'busy');
  });

  test('looks show as soon as one is ready', () => {
    const of = (states, more) => phaseOf({ asked: 0, waited: 0, heard: 0, now: NOW, cards: states.map((state) => ({ state })), ...more });
    assert.equal(of(['ready', 'drawing']), 'pick');
    assert.equal(of(['drawing', 'broken']), 'busy');
    assert.equal(of(['drawing'], { quiet: true }), 'quiet');
    assert.equal(of(['drawing'], { quiet: true, waited: NOW - 1 }), 'busy');
    assert.equal(of(['cut', 'broken']), 'cut');
  });

  test('the round it shows is one still open, with something in it', () => {
    const run = (id, more) => ({ id, kind: 'tokens', name: 'tokens', picks: [], variants: [{ id: 'a', status: 'ready' }], createdAt: id, ...more });
    assert.equal(lookRound([run('3', { dismissed: 1 }), run('2', { approved: 'a' }), run('1')]).id, '1');
    assert.equal(lookRound([run('1', { variants: [{ id: 'a', status: 'ready', dismissed: 1 }] })]), undefined);
  });

  test('a look is drawn from what the option sets, and still reads when it sets little', () => {
    assert.equal(lookOf({ 'color-bg': '#111', 'color-text': '#eee' }).surface, '#111');
    assert.equal(lookOf({}).heading, lookOf({}).body);
    assert.match(askForLooks('  '), /for this product\./);
    assert.equal(linkedLine([{ kind: 'component' }, { kind: 'component' }, { kind: 'shell' }]), '2 components and 1 app shell, drawn from your own files.');
  });
});

describe('linking your app', () => {
  const of = (more) => linkAt({ link: null, shown: 0, asked: 0, phase: 'ask', can: true, ...more });
  const link = (state) => ({ agent: 'claude-code', name: 'Claude Code', state, step: 'read', file: '', said: '', startedAt: 10 });
  test('one click when an agent can be started, a request to copy when not', () => {
    assert.equal(of({}), 'link-offer');
    assert.equal(of({ can: false }), 'link-ask');
    assert.equal(of({ asked: 5 }), 'link-ask');
    assert.equal(of({ asked: 5, phase: 'busy' }), 'link-busy');
    assert.equal(of({ asked: 5, phase: 'quiet' }), 'link-quiet');
  });

  test('the run stays in view while components arrive, then they are the answer', () => {
    assert.equal(of({ link: link('working') }), 'link-run');
    assert.equal(of({ link: link('working'), shown: 3 }), 'link-run');
    for (const state of ['done', 'failed', 'stopped']) assert.equal(of({ link: link(state), shown: 3 }), 'linked', state);
  });

  test('Setup stays while an app is being linked, also once tokens and components are there', () => {
    assert.equal(staysOpen(BEGIN), false);
    assert.equal(staysOpen({ ...BEGIN, path: 'app' }), false);
    assert.equal(staysOpen({ ...BEGIN, path: 'app', linking: true }), true);
    assert.equal(staysOpen({ ...BEGIN, path: 'app', asked: 5 }), true);
  });

  test('a failure shows until you try again or ask yourself', () => {
    assert.equal(of({ link: link('failed') }), 'link-failed');
    assert.equal(of({ link: link('failed'), asked: 11 }), 'link-ask');
    assert.equal(of({ link: link('stopped') }), 'link-offer');
  });
});

describe('what you say about the product', () => {
  test('reads the name and words, wherever they stand', () => {
    assert.deepEqual(introOf('# The Margin\n\n## What it is\n\nA blog.\n'), { name: 'The Margin', words: 'A blog.' });
    assert.deepEqual(introOf('# Product\n\nA blog.\n\n## Who it is for\n\nReaders.\n'), { name: '', words: 'A blog.' });
    assert.deepEqual(introOf(''), { name: '', words: '' });
  });

  test('writes them back and leaves the rest alone', () => {
    const rest = '## Who it is for\n\nReaders.\n';
    assert.equal(withIntro('', { name: 'Told', words: 'A blog.' }), '# Told\n\n## What it is\n\nA blog.\n');
    assert.equal(withIntro(`# Old\n\nA blog.\n\n${rest}`, { name: 'New', words: 'A diary.' }), `# New\n\nA diary.\n\n${rest}`);
    assert.equal(withIntro(`# Old\n\n${rest}`, { name: 'Old', words: 'A diary.' }), `# Old\n\n## What it is\n\nA diary.\n\n${rest}`);
    assert.equal(withIntro(rest, { name: 'New', words: '' }), `# New\n\n${rest}`);
    const same = `# Old  \n\n\n## What it is\nA blog.\n`;
    assert.equal(withIntro(same, introOf(same)), same);
    for (const text of ['', rest, `# Old\n\nTop.\n\n${rest}`, `# Old\n\n## What it is\n\nX\n\n${rest}`]) {
      const intro = { name: 'New', words: 'Two\n\nparts.' };
      assert.deepEqual(introOf(withIntro(text, intro)), intro, text);
    }
  });
});

describe('folders', () => {
  test('the way to a folder, on every system', () => {
    assert.deepEqual(trailOf('C:\\Users\\you').map((s) => s.path), ['C:\\', 'C:\\Users', 'C:\\Users\\you']);
    assert.deepEqual(trailOf('/home/you').map((s) => s.path), ['/', '/home', '/home/you']);
    assert.deepEqual(trailOf('\\\\nas\\work\\app').map((s) => s.path), ['\\\\nas\\work\\', '\\\\nas\\work\\app']);
    assert.deepEqual(trailOf(''), []);
  });

  test('a folder without a React app says why', () => {
    const of = (more) => ({ exists: true, isFlipbook: false, repoLike: false, componentCount: 0, components: [], tooBig: false, ...more });
    assert.match(whyNotApp(of({ exists: false })), /no folder/);
    assert.match(whyNotApp(of()), /package\.json/);
    assert.match(whyNotApp(of({ repoLike: true })), /no React components/);
    for (const more of [{ componentCount: 3 }, { isFlipbook: true }, { tooBig: true, componentCount: null }]) assert.equal(whyNotApp(of(more)), '');
    assert.equal(foundLine(of({ componentCount: 1 })), 'A React app, with 1 component');
  });

  test('the folder it promises is the one the server makes', () => {
    for (const name of ['Night Market', 'Café "Zoë"', '夜市', '...', '', 'Aux', '❤️', 'a very long name '.repeat(6)]) assert.equal(slugHint('/work/', name), `/work/${folderSlug(name)}`);
    assert.equal(slugHint('C:\\', 'A b'), 'C:\\a-b');
  });
});

describe('connecting an agent', () => {
  const agent = (more) => ({ id: 'codex', name: 'Codex', installed: true, connected: false, heard: 0, active: false, command: '', removeCommand: '', ...more });
  test('each agent says where it stands and what you can do', () => {
    const of = (more, doing, first = false) => {
      const { at, does } = rowOf(agent(more), doing, first);
      return `${at} ${does}`;
    };
    assert.equal(of({}), 'ready connect');
    assert.equal(of({ installed: false }), 'none get');
    assert.equal(of({ connected: true }), 'added disconnect');
    assert.equal(of({ connected: true, heard: 5 }), 'hello disconnect');
    assert.equal(of({ replaces: 'program' }), 'ready replace');
    assert.equal(of({ turnedOff: true }), 'ready connect');
    assert.equal(of({}, { what: 'adding' }), 'busy ');
    assert.equal(of({}, { what: 'failed' }), 'failed connect');
    assert.equal(of({ connected: true, heard: 5 }, { what: 'failed' }), 'hello disconnect');
    assert.match(rowOf(agent({}), undefined, true).line, /^Recommended/);
    assert.match(rowOf(agent({ otherAddress: 'http://127.0.0.1:5199/mcp' }), undefined, false).line, /5199/);
  });

  test('a row says which account the agent is signed in to, unless it is busy or failed', () => {
    const of = (more, doing) => signedIn(agent(more), rowOf(agent(more), doing, false));
    const account = { email: 'me@example.com' };
    for (const more of [{}, { connected: true }, { connected: true, heard: 5 }]) assert.equal(of({ ...more, account }), 'Signed in as me@example.com');
    assert.equal(of({ account: { key: true } }), 'Signed in with an API key');
    assert.equal(of({}), '');
    assert.equal(of({ account }, { what: 'adding' }), '');
    assert.equal(of({ account }, { what: 'failed' }), '');
  });

  test('while an agent links your app, its row offers to stop it', () => {
    const row = rowOf(agent({ connected: true, heard: 5 }), undefined, false, true);
    assert.deepEqual([row.at, row.does], ['busy', 'stop']);
  });

  test('any agent that spoke counts, also one Flipbook does not know', () => {
    const status = { client: null, heard: 0, connected: false };
    assert.equal(anyConnected(null), false);
    assert.equal(anyConnected({ agents: [agent()], status }), false);
    assert.equal(anyConnected({ agents: [agent()], status: { ...status, heard: 1 } }), true);
    assert.equal(lastHeard({ agents: [agent({ heard: 7 })], status: { ...status, heard: 9 } }), 9);
    assert.equal(anyInstalled({ agents: [agent({ installed: false })], status }), false);
  });
});
