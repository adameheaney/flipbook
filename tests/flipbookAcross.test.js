import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cardsOf, NOW } from '../src/flipbook/flip/cards.ts';
import { fixAsk, foundInShell, foundOn, oldLine } from '../src/flipbook/flip/found.ts';
import { notesRequest, picksIn, picksNow } from '../src/flipbook/flip/picks.ts';
import { askHit, askText, atRest, entriesOf, find } from '../src/flipbook/search/find.ts';
import { buildPrompt } from '../src/askAgent.ts';
import { shouldForwardKey } from '../src/preview/previewFrame.ts';
import { createTeller } from '../src/flipbook/shell/teller.ts';
import { createUndoing, inWords } from '../src/flipbook/shell/undoing.ts';
import { createToasts } from '../src/flipbook/ui/toasts.ts';

const run = (id, name, more = {}) => ({ id, kind: 'page', name, brief: '', createdAt: '2026-12-01T00:00:00Z', picks: [], variants: ['a', 'b'].map((v) => ({ id: v, status: 'ready' })), ...more });
const item = (name, kind = 'page', spec = {}) => ({ kind, name, dir: `${kind}s/${name}`, hasCode: true, stale: [], spec: { examples: [], states: [], ...spec } });
const data = {
  project: {
    artifacts: [item('HomeFeed'), item('PostCard', 'component', { description: 'One post in a list', examples: [{ id: 'long', label: 'Long title' }] }), item('AppFrame', 'shell')],
    tokens: { flat: [{ path: 'color.accent', name: '--color-accent', value: '#111', description: '', type: 'color' }] },
    standards: [{ id: 'dash', title: 'Empty cells show a dash', rule: 'Never a blank.' }],
  },
  runs: [run('r2', 'HomeFeed', { brief: 'A calmer front page' }), run('r1', 'PostCard', { approved: 'a' })],
};
const titles = (sections) => sections.map((s) => s.title);
const first = (query) => find(entriesOf(data), query)[0]?.hits[0];

test('search finds a thing by its spoken name, its file name and what it is for', () => {
  assert.equal(first('post card').id, 'design:component/PostCard');
  assert.equal(first('postcard').id, 'design:component/PostCard');
  assert.equal(first('one post').id, 'design:component/PostCard');
  assert.equal(first('zebra'), undefined);
  assert.deepEqual(find(entriesOf(data), '   '), []);
});

test('search opens the right place for each kind of thing', () => {
  assert.equal(first('home feed').href, '#/activity/r2');
  assert.equal(first('accent').token, 'color.accent');
  assert.equal(first('dash').href, '#/direction/rules/dash');
  assert.equal(first('shortcuts').href, '#/help/keys');
  assert.equal(first('teammate').href, '#/help/together');
  assert.equal(first('dark light').href, '#/settings/app');
  assert.equal(first('long title').note, 'Component, has Long title');
});

test('search works before the workspace is read, and never shows what it searched in', () => {
  assert.deepEqual(titles(find(entriesOf(null), 'tokens')), ['Pages']);
  assert.ok(find(entriesOf(data), 'post').flatMap((s) => s.hits).every((h) => !('more' in h) && !('parts' in h)));
});

test('an empty search offers what waits first, and any search can go to the agent', () => {
  assert.deepEqual(titles(atRest(entriesOf(data), [{ id: 'do:theme', group: 'Do', label: 'Dark', note: '', more: '' }])), ['Waiting for you', 'Do', 'Pages']);
  assert.equal(askHit(' a  date picker ').hits[0].label, 'Ask your agent: a date picker');
  assert.equal(askText(' a  date picker '), 'Use Flipbook: a date picker');
});

const undoer = (now, more = {}) => {
  const sent = [];
  const toasts = createToasts({ set: () => 0, clear() {}, now: () => 0 });
  const undoing = createUndoing({
    get: async () => now,
    post: async (path, body) => (sent.push([path, body]), { did: path.endsWith('undo') ? now.undoLabel : now.redoLabel }),
    toasts,
    names: () => ['PostCard'],
    refresh: async () => sent.push('refresh'),
    renamed: (from, to) => sent.push([from, to]),
    ...more,
  });
  return { sent, toasts, undoing };
};
const past = { canUndo: true, canRedo: true, undoId: 's9', undoLabel: 'Approved variant B of PostCard', redoLabel: 'Renamed PostCard to Story' };

test('undo takes back the newest step, says which in plain words, and offers it again', async () => {
  const { sent, toasts, undoing } = undoer(past);
  await undoing.undo();
  assert.deepEqual(sent, [['history/undo', { step: 's9' }], 'refresh']);
  assert.equal(toasts.get().text, 'Undid: Approved option B of Post card');
  assert.equal(toasts.get().action.label, 'Redo');
});

test('redo follows a design to the name it gets', async () => {
  const { sent, undoing } = undoer(past);
  await undoing.redo();
  assert.deepEqual(sent.at(-1), ['PostCard', 'Story']);
});

test('while the message for that step is up, undo does what its button does', async () => {
  const { sent, toasts, undoing } = undoer(past);
  let ran = 0;
  toasts.show({ text: 'Approved B', action: { label: 'Undo', step: 's9', run: async () => ++ran > 0 } });
  await undoing.undo();
  assert.deepEqual([ran, sent], [1, []]);
  assert.match(toasts.get().text, /^Undid: /);
  toasts.show({ text: 'Older', action: { label: 'Undo', step: 's1', run: async () => ++ran } });
  await undoing.undo();
  assert.equal(ran, 1);
  assert.deepEqual(sent[0], ['history/undo', { step: 's9' }]);
});

test('undo first saves what is still on its way, says when there is nothing, and says why it failed', async () => {
  const order = [];
  const none = undoer({ canUndo: false, canRedo: false, undoId: '', undoLabel: '', redoLabel: '' }, { get: async () => (order.push('read'), { canUndo: false }) });
  const off = none.undoing.before(async () => (order.push('saved'), true));
  await none.undoing.undo();
  assert.deepEqual(order, ['saved', 'read']);
  assert.equal(none.toasts.get().text, 'There is nothing to undo');
  off();
  const down = undoer(past, { post: async () => Promise.reject(new TypeError('fetch')) });
  await down.undoing.undo();
  assert.deepEqual([down.toasts.get().bad, down.toasts.get().text], [true, 'Flipbook didn’t answer, so that may not have happened.']);
  assert.equal(inWords('Changed rule Button', []), 'Changed rule Button');
});

test('a noted option, or a picked one, is what the agent refines', () => {
  const plain = run('r3', 'HomeFeed', { yourNotes: { b: 'Keep the header', z: 'gone' } });
  assert.deepEqual(picksIn(plain), [{ runId: 'r3', variant: 'b', note: 'Keep the header' }]);
  const decisions = [{ n: 1, name: 'Top', fidelity: 'design', options: ['1a', '1b'] }, { n: 2, name: 'End', fidelity: 'design', options: ['2a', '2b'] }];
  const asks = run('r4', 'HomeFeed', { decisions, chosen: { 1: '1b' }, yourNotes: { '1a': 'not this', '1b': 'smaller' }, variants: ['1a', '1b', '2a', '2b'].map((id) => ({ id, status: 'ready' })) });
  assert.deepEqual(picksIn(asks), [{ runId: 'r4', variant: '1b', note: 'smaller' }]);
  assert.deepEqual(picksNow([{ ...plain, approved: 'a' }]), []);
  assert.equal(notesRequest({ kind: 'tokens', name: 'Tokens' }, 2), 'Draw the next round of tokens from my notes on round 2.');
});

test('the agent hears a new pick without anything else changing', () => {
  let due;
  const sent = [];
  const t = createTeller(async (b) => sent.push(b.picks), (fn) => (due = fn), () => (due = null));
  t.tell({ screen: 'home' });
  due();
  t.picking([{ runId: 'r3', variant: 'b', note: 'x' }]);
  due();
  assert.deepEqual(sent, [[], [{ runId: 'r3', variant: 'b', note: 'x' }]]);
});

test('a scene says when its app shell leaves it too little of a phone', () => {
  const card = { id: NOW, state: 'ready' };
  const shells = (left) => [item('AppFrame', 'shell', { contentWidths: { 390: left } })];
  const said = (spec, left, kind = 'page') => foundInShell(kind, card, spec, shells(left)).map((f) => f.text);
  assert.match(said({}, 142)[0], /only 142px.*Fix it in the app shell AppFrame, not in this scene$/);
  assert.deepEqual([said({}, 358), said({ shell: 'none' }, 142), said({}, 142, 'component'), said(null, 142)], [[], [], [], []]);
});

test('what the checks found belongs to the design on show, with a way to ask for a fix', () => {
  const r = run('r5', 'HomeFeed', { variants: [{ id: 'a', status: 'ready', warnings: [{ file: 'rendered', rule: 'overflow', text: 'Too wide' }] }] });
  const [a, now] = cardsOf(r, item('HomeFeed'));
  const checks = { checked: true, current: false, changed: ['tokens', 'shell'], findings: [{ text: 'Cut off' }] };
  assert.equal(now.id, NOW);
  assert.deepEqual([foundOn(a, checks)[0].text, foundOn(now, checks)[0].text, foundOn(now, null)], ['Too wide', 'Cut off', []]);
  assert.match(fixAsk(r, a, 'HomeFeed', foundOn(a, checks), false).text, /variant A of HomeFeed, round r5:\n- Too wide/);
  assert.match(fixAsk(r, now, 'HomeFeed', foundOn(now, checks), true).text, /from the approved design/);
  assert.equal(fixAsk(r, { ...a, away: 'dismissed' }, 'HomeFeed', foundOn(a, checks), false), null);
  assert.equal(oldLine(checks), 'Checked before your tokens and its app shell changed, so this may be out of date.');
  assert.equal(oldLine({ ...checks, current: true }), '');
});

test('undo stops when the change on its way was refused', async () => {
  const { sent, undoing } = undoer(past);
  undoing.before(async () => false);
  await undoing.undo();
  assert.deepEqual(sent, []);
});

test('a copied request names the exact round, whatever is picked elsewhere', () => {
  const text = buildPrompt({ request: 'Again', open: null, picks: picksIn(run('r3', 'HomeFeed', { yourNotes: { b: 'Keep it' } })), named: true });
  assert.match(text, /pass exactly these as picks, not usePicks\):\n- runId r3, variant b: Keep it/);
});

test('search and undo reach the app from a control inside a design, but not from its text fields', () => {
  const inside = (tag) => ({ closest: (list) => list.split(', ').includes(tag) });
  const key = (k, target) => shouldForwardKey({ key: k, ctrlKey: true, defaultPrevented: false, target });
  assert.deepEqual([key('k', inside('input')), key('z', inside('button')), key('z', inside('input')), key('b', inside('button'))], [true, true, false, false]);
});
