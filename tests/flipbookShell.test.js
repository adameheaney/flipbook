import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { TABS, addressOf, fromToday, parsePlace, placeOf, placeOfRound, placeOfTarget, toldOf } from '../src/flipbook/shell/address.ts';
import { createTrail, drawingRounds, initialsOf, shortPath, itemsOf, roundLine, sameShown, settledRounds, shownAt, spoken, titleOf, waitingRounds } from '../src/flipbook/shell/places.ts';
import { DOWN_AFTER, GATHER, createLive } from '../src/flipbook/shell/live.ts';
import { comboOf, createShortcuts, pressTurn, turnOf } from '../src/flipbook/shell/shortcuts.ts';
import { createSingleKeys } from '../src/flipbook/shell/singleKeys.ts';
import { designKeys } from '../src/flipbook/help/words.ts';
import { comesUpItself } from '../src/flipbook/shell/started.ts';
import { createTheme } from '../src/flipbook/shell/theme.ts';
import { createKept } from '../src/flipbook/shell/kept.ts';
import { createTeller } from '../src/flipbook/shell/teller.ts';

const ID = '20261214215257-apv9';

describe('addresses of the new app', () => {
  const places = [
    ...Object.keys(TABS).map((room) => placeOf(room)),
    ...Object.entries(TABS).flatMap(([room, tabs]) => tabs.map((tab) => placeOf(room, { tab }))),
    placeOf('activity', { round: ID }),
    placeOf('scenes', { item: 'HomeFeed' }),
    placeOf('scenes', { item: 'HomeFeed', round: ID }),
    placeOf('scenes', { item: 'HomeFeed', version: '3' }),
    placeOf('scenes', { flow: 'getting-started' }),
    placeOf('system', { item: 'Button', round: ID }),
    placeOf('system', { tab: 'shells', item: 'A/B é%', version: '2' }),
    placeOf('system', { tab: 'tokens', item: 'type' }),
    placeOf('system', { tab: 'tokens', round: ID }),
    placeOf('direction', { tab: 'rules', item: 'no-shadows' }),
  ];
  test('every place reads back from its own address', () => {
    for (const p of places) assert.deepEqual(parsePlace(addressOf(p)), { place: p, unknown: '' }, addressOf(p));
    assert.equal(new Set(places.map(addressOf)).size, new Set(places.map((p) => JSON.stringify(p))).size);
  });

  test('an address that is not a page says so and lands somewhere near', () => {
    assert.deepEqual(parsePlace(''), { place: placeOf('activity'), unknown: '' });
    assert.deepEqual(parsePlace('#/nowhere/x'), { place: placeOf('activity'), unknown: 'nowhere/x' });
    assert.deepEqual(parsePlace('#/constructor'), { place: placeOf('activity'), unknown: 'constructor' });
    assert.deepEqual(parsePlace('#/system/widgets'), { place: placeOf('system'), unknown: 'system/widgets' });
    assert.deepEqual(parsePlace('#/scenes/Home/round'), { place: placeOf('scenes', { item: 'Home' }), unknown: 'scenes/Home/round' });
    assert.equal(parsePlace('#/scenes/%E0%A4%A').place.item, '%E0%A4%A');
    assert.deepEqual(parsePlace('#/scenes/flow'), { place: placeOf('scenes'), unknown: 'scenes/flow' });
    assert.deepEqual(placeOfTarget({ flow: 'website' }), placeOf('scenes', { flow: 'website' }));
    assert.deepEqual(toldOf(placeOf('scenes', { flow: 'website' })), { flow: 'website' });
  });

  test("today's addresses open the same thing", () => {
    const now = (hash) => addressOf(fromToday(hash));
    assert.equal(now('#/components/Button/round/r1'), '#/system/components/Button/round/r1');
    assert.equal(now('#/components'), '#/system');
    assert.equal(now('#/shells/AppShell/versions/4'), '#/system/shells/AppShell/version/4');
    assert.equal(now('#/scenes/Home/play'), '#/scenes/Home');
    assert.equal(now('#/standards/tokens/round/r1'), '#/system/tokens/round/r1');
    assert.equal(now('#/standards/rules'), '#/direction/rules');
    assert.equal(now('#/standards/rules/explore'), '#/direction/rules/explore');
    assert.equal(now('#/board'), '#/direction/mood');
    assert.equal(now('#/standards'), '#/direction');
    assert.equal(now('#/inspiration/libraries'), '#/direction/mood/explore');
    assert.equal(now('#/settings/workspace'), '#/settings/space');
    assert.equal(now('#/inbox'), '#/activity');
    assert.equal(fromToday('#/nowhere'), null);
  });

  test('what the agent opens and what it is told agree', () => {
    for (const t of [{ kind: 'component', name: 'Button', round: ID }, { kind: 'page', name: 'Home' }, { kind: 'shell', name: 'AppShell' }, { screen: 'tokens', round: ID }, { screen: 'rules' }]) assert.deepEqual(toldOf(placeOfTarget(t)), t);
    assert.equal(placeOfTarget({ kind: 'component' }), null);
    assert.equal(placeOfTarget({ kind: 'widget', name: 'X' }), null);
    assert.equal(placeOfTarget({ screen: 'tokens', round: '../x' }).round, '');
    assert.equal(placeOfTarget(null), null);
    assert.deepEqual(toldOf(placeOf('activity', { round: ID }), { id: ID, kind: 'page', name: 'Home' }), { kind: 'page', name: 'Home', round: ID });
    assert.deepEqual(toldOf(placeOf('activity')), { screen: 'home' });
    assert.equal(addressOf(placeOfRound({ id: ID, kind: 'tokens', name: 'tokens' })), `#/system/tokens/round/${ID}`);
  });
});

const v = (status, more = {}) => ({ id: 'a', status, ...more });
const run = (id, name, variants, more = {}) => ({ id, kind: 'component', name, variants, picks: [], createdAt: id, ...more });
const art = (name, kind = 'component') => ({ kind, name, dir: name, spec: {}, hasCode: true, stale: [] });
const dataOf = (artifacts, runs) => ({ project: { artifacts, standards: [], tokens: { flat: [], raw: {}, hash: 'x' }, product: '', designBrief: '' }, runs });

describe('what a place shows', () => {
  const runs = [run('r3', 'Select', [v('ready'), v('generating', { id: 'b' })]), run('r2', 'Button', [v('ready')], { approved: 'a' }), run('r1', 'Button', [v('ready')])];
  const data = dataOf([art('Select'), art('Button'), art('Home', 'page')], runs);

  test('a round waits only while it is the newest of its item and not approved', () => {
    assert.deepEqual(waitingRounds(runs).map((r) => r.id), ['r3']);
    assert.deepEqual(waitingRounds([{ ...runs[0], dismissed: 1 }]), []);
    const cut = (id, more) => ({ ...runs[0], id, name: 'Cut', variants: runs[0].variants.map((x) => ({ ...x, status: 'stopped' })), ...more });
    assert.deepEqual(waitingRounds([cut('c')]).map((r) => r.id), ['c']);
    assert.equal(roundLine(cut('c')), 'It never finished');
    assert.deepEqual(waitingRounds([cut('c', { approved: 'a' })]), []);
    const older = (approvedAt) => ({ ...runs[0], id: 'older', name: 'Cut', approved: 'a', createdAt: '2020-01-01T00:00:00.000Z', requestedAt: 100, approvedAt });
    assert.deepEqual(waitingRounds([cut('c', { requestedAt: 500 }), older(200)]).map((r) => r.id), ['c']);
    assert.deepEqual(waitingRounds([cut('c', { requestedAt: 500 }), older(900)]), []);
    assert.deepEqual(settledRounds([{ ...older(200), id: 'x' }, { ...older(900), id: 'y' }]).map((r) => r.id), ['y', 'x']);
    assert.deepEqual(waitingRounds([cut('c'), { ...runs[0], id: 'older', name: 'Cut' }]).map((r) => r.id), ['older']);
  });

  test('a round with nothing to look at yet is on the way, not waiting', () => {
    const drawing = [run('r9', 'Button', [v('generating')]), ...runs];
    assert.deepEqual(waitingRounds(drawing).map((r) => r.id), ['r3']);
    assert.deepEqual(drawingRounds(drawing).map((r) => r.id), ['r9']);
    assert.equal(shownAt(placeOf('activity'), dataOf([], drawing)).run.id, 'r3');
    assert.equal(shownAt(placeOf('activity'), dataOf([], [drawing[0]])).run.id, 'r9');
  });

  test('without a name it shows what waits first', () => {
    assert.equal(shownAt(placeOf('system'), data).place.item, 'Select');
    assert.equal(shownAt(placeOf('scenes'), data).artifact.name, 'Home');
    assert.equal(shownAt(placeOf('activity'), data).run.id, 'r3');
    assert.equal(shownAt(placeOf('system', { tab: 'tokens' }), data).place.item, 'color');
    assert.deepEqual(itemsOf(data, 'component').rest.map((a) => a.name), ['Button']);
  });

  test('it says when a thing is gone, or when there is nothing yet', () => {
    assert.equal(shownAt(placeOf('system', { item: 'DatePicker' }), data).lost, 'Date picker');
    assert.equal(shownAt(placeOf('scenes', { item: 'Button' }), data).lost, 'Button');
    assert.equal(shownAt(placeOf('activity', { round: 'zz' }), data).lost, 'That round');
    assert.equal(shownAt(placeOf('system', { tab: 'shells' }), data).empty, true);
    assert.equal(shownAt(placeOf('activity'), dataOf([], [])).empty, true);
  });

  test('titles and lines read as plain words', () => {
    assert.equal(titleOf(shownAt(placeOf('system', { tab: 'tokens' }), data)), 'Tokens');
    assert.equal(titleOf(shownAt(placeOf('system', { tab: 'shells' }), data)), 'System');
    assert.equal(titleOf(shownAt(placeOf('direction', { tab: 'brief' }), data)), 'Design brief');
    assert.equal(spoken('HTMLPreview2Card'), 'HTML preview2 card');
    assert.equal(roundLine(runs[0]), '1 ready, 1 still being drawn');
    assert.equal(roundLine(run('x', 'A', [v('ready'), v('ready')])), '2 directions to choose from');
    assert.equal(roundLine(run('x', 'A', [v('ready'), v('stopped')])), '1 ready, 1 never finished');
    assert.equal(roundLine(run('x', 'A', [v('ready')], { decisions: [{ n: 1, options: ['a'] }, { n: 2, options: ['b'] }] })), '2 questions to settle');
    assert.equal(roundLine(run('x', 'A', [v('ready')], { approved: 'a', plan: [{ id: 'a', name: 'Front page' }] })), 'Approved Front page');
  });

  test('a room goes back to where you were, unless that is gone', () => {
    const trail = createTrail();
    assert.equal(trail.hrefOf('system', data), '#/system');
    trail.note(placeOf('system', { item: 'Button' }));
    assert.equal(trail.hrefOf('system', data), '#/system/components/Button');
    assert.equal(trail.hrefOf('system', dataOf([art('Select')], [])), '#/system');
  });

  test('Activity opens an approved round only when asked for it by name', () => {
    const done = { ...runs[0], id: 'done', approved: 'a', approvedAt: 5 };
    const settled = dataOf([art('Button')], [done]);
    assert.equal(shownAt(placeOf('activity'), settled).empty, true);
    assert.equal(shownAt(placeOf('activity', { round: 'done' }), settled).run.id, 'done');
    const trail = createTrail();
    trail.note(placeOf('activity', { round: 'done' }));
    assert.equal(trail.hrefOf('activity', settled), '#/activity');
    assert.equal(trail.hrefOf('activity', dataOf([], [{ ...runs[0], id: 'done' }])), '#/activity/done');
  });

  test('Activity does not come back to a round that a later one replaced', () => {
    const old = { ...runs[0], id: 'old' };
    const trail = createTrail();
    trail.note(placeOf('activity', { round: 'old' }));
    assert.equal(trail.hrefOf('activity', dataOf([], [old])), '#/activity/old');
    assert.equal(trail.hrefOf('activity', dataOf([], [{ ...old, id: 'newer' }, old])), '#/activity');
    assert.equal(trail.hrefOf('activity', dataOf([], [{ ...old, id: 'newer', approved: 'a', approvedAt: 5 }, old])), '#/activity');
    assert.equal(trail.hrefOf('activity', dataOf([], [{ ...old, id: 'other', name: 'Other' }, old])), '#/activity/old');
  });

  test('a room comes back to the item, not to a round or version that is over', () => {
    const open = { ...runs[0], id: 'open' };
    const item = placeOf('system', { item: 'Button' });
    const trail = createTrail();
    trail.note({ ...item, round: 'open' });
    assert.equal(trail.hrefOf('system', dataOf([art('Button')], [open])), addressOf({ ...item, round: 'open' }));
    assert.equal(trail.hrefOf('system', dataOf([art('Button')], [{ ...open, approved: 'a', approvedAt: 5 }])), addressOf(item));
    assert.equal(trail.hrefOf('system', dataOf([art('Button')], [{ ...open, id: 'newer' }, open])), addressOf(item));
    trail.note({ ...item, version: '2' });
    assert.equal(trail.hrefOf('system', dataOf([art('Button')], [])), addressOf(item));
    trail.note({ ...item, version: 'design' });
    assert.equal(trail.hrefOf('system', dataOf([art('Button')], [])), addressOf({ ...item, version: 'design' }), 'a comparison with the design is not over');
  });

  test('a workspace has initials', () => {
    assert.deepEqual(['The Margin', 'Sample workspace', 'studio', 'x', 'The House of Cards', '', 'été-café'].map(initialsOf), ['TM', 'SW', 'ST', 'X', 'HC', '?', 'ÉC']);
  });
});

test('the address a page settles on shows the very same thing, so nothing is drawn again', () => {
  const data = dataOf([art('Button'), art('Card')], []);
  const opened = shownAt(placeOf('system'), data);
  assert.equal(sameShown(null, opened), opened);
  assert.equal(sameShown(opened, shownAt(opened.place, data)), opened);
  const others = [
    shownAt(placeOf('system', { item: 'Card' }), data),
    shownAt(placeOf('system', { item: 'Button', version: '2' }), data),
    shownAt(opened.place, dataOf([art('Button'), art('Card')], [])),
    shownAt(placeOf('system', { item: 'Gone' }), data),
  ];
  for (const other of others) assert.equal(sameShown(opened, other), other);
});

test('an answer that is still the same tells nobody, and a failure, a new one or a new day does', async (t) => {
  let answer = { n: 1 };
  let told = 0;
  const kept = createKept(async () => {
    if (answer instanceof Error) throw answer;
    return answer;
  });
  kept.subscribe(() => told++);
  await kept.load();
  await kept.load();
  assert.equal(told, 1);
  const same = answer;
  answer = new Error('No');
  await kept.load();
  assert.deepEqual([told, kept.get().error, kept.get().data], [2, 'No', same]);
  answer = same;
  await kept.load();
  assert.deepEqual([told, kept.get().error], [3, '']);
  answer = { n: 1 };
  await kept.load();
  assert.equal(told, 4);
  assert.equal(kept.get().data, answer);
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 864e5 });
  await kept.load();
  await kept.load();
  assert.equal(told, 5, 'Today and Yesterday are drawn again once the day changed');
});

test('a long path keeps its end, which is the part that tells folders apart', () => {
  assert.equal(shortPath('C:\\Repos\\margin'), 'C:\\Repos\\margin');
  assert.equal(shortPath('C:\\Users\\someone\\Repos\\scratch\\deep\\the-margin'), '…\\Repos\\scratch\\deep\\the-margin');
  assert.equal(shortPath('/home/someone/' + 'x'.repeat(40)), '…/' + 'x'.repeat(40));
});

function world() {
  const timers = new Map();
  let id = 0;
  const w = {
    answers: { workspace: { current: { path: '/a', name: 'A', root: '/a/.flipbook' }, recent: [], missing: null }, project: dataOf([art('Button')], []).project, runs: { version: '1', runs: [] } },
    down: false,
    asked: [],
    left: 0,
    handlers: null,
    async pass(ms) {
      for (const [k, t] of [...timers]) if (t.ms <= ms && timers.delete(k)) t.fn();
      await new Promise((r) => setImmediate(r));
    },
    env: {
      async get(path) {
        w.asked.push(path);
        if (w.down) throw new TypeError('Failed to fetch');
        const a = w.answers[path.split('?')[0]];
        if (a instanceof Error) throw a;
        return structuredClone(a);
      },
      async post(path, body) {
        w.asked.push(`${path} ${JSON.stringify(body)}`);
        w.onPost?.(body);
      },
      subscribe: (h) => ((w.handlers = h), () => (w.handlers = null)),
      leave: () => w.left++,
      set: (fn, ms) => (timers.set(++id, { fn, ms }), id),
      clear: (k) => timers.delete(k),
    },
  };
  return w;
}
async function opened(change = () => {}) {
  const w = world();
  change(w);
  const live = createLive(w.env);
  const off = live.start();
  await w.pass(0);
  return { w, live, off };
}

describe('live data', () => {
  test('it opens, then reads again only what changed', async () => {
    const { w, live } = await opened();
    assert.equal(live.get().phase, 'ready');
    const { project } = live.get();
    w.handlers.onOpen();
    await w.pass(GATHER);
    w.asked.length = 0;
    w.handlers.onMessage({ topics: ['made-up'] });
    w.handlers.onMessage({ topics: ['runs'] });
    await w.pass(0);
    assert.deepEqual(w.asked, ['workspace', 'runs?since=1'], 'the first change is asked for at once');
    w.asked.length = 0;
    w.handlers.onMessage({ topics: ['runs'] });
    w.handlers.onMessage({ topics: ['runs', 'made-up'] });
    await w.pass(0);
    assert.deepEqual(w.asked, [], 'those right after it are gathered');
    await w.pass(GATHER);
    assert.deepEqual(w.asked, ['workspace', 'runs?since=1']);
    await w.pass(GATHER);
    assert.equal(live.get().project, project);
    w.asked.length = 0;
    w.handlers.onMessage({ topics: ['board'] });
    await w.pass(GATHER);
    assert.deepEqual(w.asked, []);
  });

  test('the answer it already has is not compared again, and a new one is never missed', async () => {
    const { w, live } = await opened();
    const project = (note) => ({ ...dataOf([art('Button')], []).project, note });
    let reads = 0;
    const watched = new Proxy(project('one'), { ownKeys: (it) => (reads++, Reflect.ownKeys(it)) });
    const plain = w.env.get;
    let answer = watched;
    w.env.get = (path) => (path === 'project' ? (w.asked.push(path), Promise.resolve(answer)) : plain(path));
    await live.retry();
    const shown = live.get().project;
    assert.equal(shown.note, 'one');
    const once = reads;
    await live.retry();
    assert.equal(reads, once);
    assert.equal(live.get().project, shown);
    const two = project('two');
    answer = two;
    w.answers.runs = new Error('No rounds');
    assert.equal(await live.retry(), false);
    assert.equal(live.get().project, shown);
    w.answers.runs = { version: '1', runs: [] };
    assert.equal(await live.retry(), true);
    assert.equal(live.get().project.note, 'two', 'an answer that came with a failure still counts');
    answer = watched;
    await live.retry();
    assert.equal(live.get().project.note, 'one');
  });

  test('when Flipbook stops, what was open stays, and it comes back by itself', async () => {
    const { w, live } = await opened();
    w.handlers.onOpen();
    w.handlers.onError();
    w.handlers.onOpen();
    await w.pass(DOWN_AFTER);
    assert.equal(live.get().stopped, false);
    w.handlers.onError();
    w.handlers.onError();
    await w.pass(DOWN_AFTER);
    assert.equal(live.get().stopped, true);
    assert.equal(live.get().phase, 'ready');
    w.down = true;
    assert.equal(await live.retry(), false);
    assert.equal(live.get().stopped, true);
    w.down = false;
    assert.equal(await live.retry(), true);
    assert.equal(live.get().stopped, false);
    w.down = false;
    w.asked.length = 0;
    w.handlers.onOpen();
    await w.pass(GATHER);
    assert.equal(live.get().stopped, false);
    assert.ok(w.asked.includes('project'));
  });

  test('a page opened while Flipbook is off opens once it runs', async () => {
    const { w, live } = await opened((x) => (x.down = true));
    assert.equal(live.get().phase, 'closed');
    w.down = false;
    w.handlers.onOpen();
    await w.pass(GATHER);
    assert.equal(live.get().phase, 'ready');
  });

  test('a failed first read says why, a failed later one keeps what is shown', async () => {
    const { w, live } = await opened((x) => (x.answers.project = new Error('Bad JSON')));
    assert.deepEqual([live.get().phase, live.get().error], ['lost', 'Bad JSON']);
    w.answers.project = dataOf([], []).project;
    assert.equal(await live.retry(), true);
    w.answers.project = new Error('Bad again');
    assert.equal(await live.retry(), false);
    assert.deepEqual([live.get().phase, live.get().error], ['ready', 'Bad again']);
  });

  test('nothing may be saved once another workspace is open', async () => {
    const { w, live } = await opened();
    const now = w.answers.workspace;
    w.answers.workspace = { ...now, current: { ...now.current, root: 'elsewhere' } };
    assert.equal(await live.retry(), false);
    assert.equal(w.left, 1);
  });

  test('rounds read beside a project that failed are not lost', async () => {
    const { w, live } = await opened((x) => {
      x.answers.project = new Error('Bad');
      x.answers.runs = { version: '7', runs: [run('r1', 'Button', [v('ready')])] };
    });
    const get = w.env.get;
    w.env.get = async (path) => (path === 'runs?since=7' ? { version: '7', unchanged: true } : get(path));
    w.answers.project = dataOf([], []).project;
    await live.retry();
    assert.equal(live.get().runs.length, 1);
  });

  test('every connection is told, so what is open can be said again', async () => {
    const { w, live } = await opened();
    let n = 0;
    live.onConnect(() => n++);
    w.handlers.onOpen();
    w.handlers.onError();
    w.handlers.onOpen();
    assert.equal(n, 2);
  });

  test('a folder that is gone is said, and the sample opens in its place', async () => {
    const { w, live } = await opened((x) => (x.answers.workspace.missing = { path: '/b', name: 'B' }));
    assert.equal(live.get().phase, 'gone');
    w.onPost = () => (w.answers.workspace.missing = null);
    await live.switchTo(null);
    assert.equal(live.get().phase, 'ready');
    assert.equal(w.left, 0);
  });

  test('another workspace starts the page over, once', async () => {
    const { w, live } = await opened();
    w.handlers.onMessage({ workspace: { root: '/a/.flipbook' } });
    assert.equal(w.left, 0);
    w.answers.workspace.current.root = '/b/.flipbook';
    w.handlers.onMessage({ workspace: { root: '/b/.flipbook' } });
    await live.switchTo('/b');
    assert.equal(w.left, 1);
    assert.equal(live.get().workspace.current.root, '/a/.flipbook');
  });

  test('rounds it can no longer follow are read whole', async () => {
    const { w, live } = await opened();
    w.answers.runs = { version: '2', ids: ['r9'], changed: [] };
    w.env.get = ((get) => async (path) => (path === 'runs' ? { version: '3', runs: [run('r9', 'Button', [v('ready')])] } : get(path)))(w.env.get);
    await live.retry();
    assert.deepEqual(live.get().runs.map((r) => r.id), ['r9']);
  });

  test('news from the agent is passed on', async () => {
    const { w, live } = await opened();
    const heard = [];
    const off = live.onAgent((n) => heard.push(n));
    w.handlers.onMessage({ agent: { open: { screen: 'tokens' } } });
    w.handlers.onMessage({ agent: { status: {} } });
    w.handlers.onMessage(null);
    off();
    w.handlers.onMessage({ agent: { open: { screen: 'rules' } } });
    assert.deepEqual(heard, [{ open: { screen: 'tokens' } }, { status: {} }]);
  });
});

describe('keys', () => {
  const key = (k, more = {}) => ({ key: k, code: '', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, target: null, preventDefault() { this.defaultPrevented = true; }, ...more });
  test('a chord has one name on every keyboard', () => {
    assert.equal(comboOf(key('¡', { altKey: true, code: 'Digit1' })), 'Alt+1');
    assert.equal(comboOf(key('?', { shiftKey: true })), '?');
    assert.equal(comboOf(key('Z', { metaKey: true, shiftKey: true })), 'Ctrl+Shift+Z');
    assert.equal(comboOf(key('x')), 'X');
  });

  test('undo in a box with nothing unsaved is the undo of the app, not of the text', () => {
    const press = (k, more = {}) => key(k, { ctrlKey: true, ...more });
    assert.equal(turnOf(press('z'), null, '3px'), 'undo');
    assert.equal(turnOf(press('z'), '3px', '3px'), 'undo');
    assert.equal(turnOf(press('z'), '4px', '3px'), undefined);
    assert.equal(turnOf(press('y'), null, '3px'), 'redo');
    assert.equal(turnOf(press('y'), '3px', '3px'), undefined, 'text just taken back is what redo brings back');
    assert.equal(turnOf(press('z', { shiftKey: true }), null, '3px'), 'redo');
    assert.equal(turnOf(key('z'), null, '3px'), undefined);
  });

  test('Undo and Redo in the menu ask the box you are in first, as their keys do', () => {
    globalThis.KeyboardEvent = class extends Event {
      constructor(type, init) {
        super(type, init);
        for (const k of ['key', 'ctrlKey']) Object.defineProperty(this, k, { value: init[k] });
        Object.assign(this, { code: '', altKey: false, shiftKey: false, metaKey: false });
      }
    };
    const box = (text) => {
      const el = new EventTarget();
      const did = [];
      el.addEventListener('keydown', (e) => {
        const turn = turnOf(e, text, '3px');
        if (turn) {
          e.preventDefault();
          did.push(turn);
        }
      });
      return { el, did };
    };
    const saved = box(null);
    assert.equal(pressTurn(saved.el, 'undo'), true);
    assert.equal(pressTurn(saved.el, 'redo'), true);
    assert.deepEqual(saved.did, ['undo', 'redo']);
    const typed = box('4px');
    assert.equal(pressTurn(typed.el, 'undo'), false, 'the text is taken back instead');
    delete globalThis.KeyboardEvent;
  });
  test('keys rest while you type, while something covers the page, and while held down', () => {
    let covered = false;
    let n = 0;
    const s = createShortcuts(() => covered);
    const off = s.add([{ keys: 'X', label: '', run: () => n++ }]);
    assert.equal(s.press(key('x', { target: { tagName: 'INPUT', type: 'text' } })), false);
    assert.equal(s.press(key('x', { target: { isContentEditable: true } })), false);
    covered = true;
    assert.equal(s.press(key('x')), false);
    covered = false;
    assert.equal(s.press(key('x', { target: { tagName: 'INPUT', type: 'checkbox' } })), true);
    s.add([{ keys: 'ArrowRight', label: '', run: () => {} }]);
    assert.equal(s.press(key('ArrowRight')), true);
    assert.equal(s.press(key('ArrowRight', { target: { tagName: 'INPUT', type: 'range' } })), false);
    const behind = createShortcuts(() => false, () => true);
    behind.add([{ keys: 'X', label: '', stage: true, run: () => {} }, { keys: 'Escape', label: '', run: () => {} }]);
    assert.equal(behind.press(key('x')), false, 'a design behind the wall of scenes does not move');
    assert.equal(behind.press(key('Escape')), true);
    s.press(key('x', { repeat: true }));
    assert.equal(n, 1);
    const inner = s.add([{ keys: 'X', label: '', run: () => (n += 10) }]);
    s.press(key('x'));
    inner();
    s.press(key('x'));
    assert.equal(n, 12);
    off();
    assert.equal(s.press(key('x')), false);
  });

  test('keys that work on their own can rest, and the choice is kept', () => {
    const box = new Map();
    const store = { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, v) };
    const singles = createSingleKeys(store);
    const s = createShortcuts(undefined, undefined, singles);
    const pressed = [];
    s.add(['X', '1', '/', '?', '+', 'ArrowRight', 'Escape', 'Ctrl+K', 'Alt+1'].map((keys) => ({ keys, label: '', run: () => pressed.push(keys) })));
    assert.equal(s.get().length, 9, 'on until someone turns it off');
    let told = 0;
    s.subscribe(() => told++);
    singles.turn(false);
    assert.equal(told, 1, 'the designs hear which keys are left');
    assert.deepEqual(s.get().map((x) => x.keys), ['ArrowRight', 'Escape', 'Ctrl+K', 'Alt+1']);
    assert.equal(s.press(key('x')), false);
    assert.equal(s.press(key('?', { shiftKey: true })), false);
    assert.equal(s.press(key('Escape')), true);
    assert.equal(s.press(key('k', { ctrlKey: true })), true);
    assert.deepEqual(pressed, ['Escape', 'Ctrl+K']);
    assert.deepEqual(designKeys(false).map(([keys]) => keys), [['←', '→']]);
    assert.ok(designKeys(true).length > 5);
    assert.equal(createSingleKeys(store).get(), false);
    singles.turn(true);
    assert.equal(s.press(key('x')), true);
    box.set('flipbook.singleKeys', 'off');
    singles.reread('something.else');
    assert.equal(singles.get(), true);
    singles.reread('flipbook.singleKeys');
    assert.equal(singles.get(), false, 'another window turned it off');
    const shut = { getItem() { throw new Error('no storage'); }, setItem() { throw new Error('no storage'); } };
    const alone = createSingleKeys(shut);
    alone.turn(false);
    assert.equal(alone.get(), false);
  });
});

test('the theme follows the computer until one is chosen, and starts from the one already set', () => {
  const kept = new Map([['studio.mode', 'dark']]);
  const store = { getItem: (k) => kept.get(k) ?? null, setItem: (k, x) => kept.set(k, x) };
  const root = { dataset: {} };
  let changed;
  const screen = { matches: false, addEventListener: (_, fn) => (changed = fn) };
  const theme = createTheme(root, store, screen);
  assert.equal(root.dataset.theme, 'dark');
  theme.set('auto');
  assert.equal(root.dataset.theme, 'light');
  let told = 0;
  theme.subscribe(() => told++);
  assert.equal(theme.shown(), 'light');
  screen.matches = true;
  changed();
  assert.equal(root.dataset.theme, 'dark');
  assert.equal(theme.shown(), 'dark');
  assert.equal(told, 1);
  assert.equal(kept.get('studio.mode'), 'dark');
  assert.equal(kept.get('flipbook.theme'), 'auto');
  root.dataset.theme = 'light';
  theme.putBack();
  assert.equal(root.dataset.theme, 'dark', 'a design that changes the page\'s theme does not keep it changed');
});

test('the agent hears what is open once, again when asked, and again after a failed try', async () => {
  const sent = [];
  let due = null;
  const t = createTeller(async (b) => { sent.push(b.open); if (sent.length === 2) throw new Error('down'); }, (fn) => (due = fn), () => (due = null));
  t.tell({ screen: 'home' });
  t.tell({ screen: 'rules' });
  due();
  t.tell({ screen: 'rules' });
  due();
  assert.deepEqual(sent, [{ screen: 'rules' }]);
  t.again();
  due();
  assert.equal(sent.length, 2);
  await new Promise((r) => setImmediate(r));
  t.tell({ screen: 'rules' });
  due();
  assert.equal(sent.length, 3);
});

test('the agent hears which option is on screen, also on the page of its item', () => {
  let due;
  const sent = [];
  const t = createTeller(async (b) => sent.push(b.open), (fn) => (due = fn), () => (due = null));
  t.holding({ round: ID, variant: 'b' });
  t.tell({ kind: 'page', name: 'HomeFeed' });
  due();
  t.tell({ kind: 'page', name: 'HomeFeed', round: 'other' });
  due();
  t.tell({ screen: 'home' });
  due();
  assert.deepEqual(sent, [{ kind: 'page', name: 'HomeFeed', round: ID, variant: 'b' }, { kind: 'page', name: 'HomeFeed', round: 'other' }, { screen: 'home' }]);
});

describe('a round your agent starts', () => {
  const art = (name, kind = 'page') => ({ name, kind, spec: {} });
  const run = (id, name, status, more = {}) => ({ id, kind: 'page', name, brief: '', createdAt: '', variants: [{ id: 'a', status }], ...more });
  const dataOf = (artifacts, runs) => ({ project: { artifacts }, runs });
  const home = placeOf('scenes', { item: 'Home' });
  const started = placeOf('scenes', { item: 'Home', round: 'r2' });
  const quiet = dataOf([art('Feed'), art('Home')], []);

  test('is already there when its address is open', () => {
    assert.equal(comesUpItself(started, started, null), true);
    assert.equal(comesUpItself(home, started, null), false);
  });

  test('needs Open on the page of its item, which shows it only once an option is ready', () => {
    assert.equal(comesUpItself(home, started, quiet), false);
    assert.equal(comesUpItself({ ...home, version: '2' }, started, quiet), false);
  });

  test('needs Open from any other page', () => {
    assert.equal(comesUpItself(placeOf('scenes', { item: 'Feed' }), started, quiet), false);
    assert.equal(comesUpItself(placeOf('scenes'), started, quiet), false, 'the first scene is Feed');
    assert.equal(comesUpItself(placeOf('system', { item: 'Home' }), started, quiet), false);
    assert.equal(comesUpItself(placeOf('direction'), started, quiet), false);
    assert.equal(comesUpItself(placeOf('system', { tab: 'tokens' }), placeOf('system', { tab: 'tokens', round: 'r2' }), quiet), false);
  });

  test('comes up by itself in Activity when nothing waits there', () => {
    const tokens = placeOf('system', { tab: 'tokens', round: 'r2' });
    assert.equal(comesUpItself(placeOf('activity'), started, quiet), true);
    assert.equal(comesUpItself(placeOf('activity'), tokens, quiet), true);
    assert.equal(comesUpItself(placeOf('activity'), started, dataOf(quiet.project.artifacts, [run('r1', 'Feed', 'ready')])), false);
    assert.equal(comesUpItself(placeOf('activity', { round: 'r1' }), started, dataOf(quiet.project.artifacts, [run('r1', 'Feed', 'generating')])), false);
  });
});
