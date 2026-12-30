import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NOW, liveOnes, nowCard } from '../src/flipbook/flip/cards.ts';
import { becameLine, cardOfVersion, dayOf, historyOf, plainLabel, roundPlace, roundSays, timelineOf, unsettledIn, versionCards, versionSays, versionTitle } from '../src/flipbook/item/history.ts';
import { shellRows } from '../src/flipbook/item/shellChoice.ts';
import { createTunes, tuningOf } from '../src/flipbook/item/tunes.ts';
import { placeOf } from '../src/flipbook/shell/address.ts';
import { createTeller } from '../src/flipbook/shell/teller.ts';

const run = (id, more = {}) => ({ id, kind: 'page', name: 'HomeFeed', brief: '', variants: [{ id: 'a', status: 'ready' }], ...more });
const version = (n, more = {}) => ({ id: `v${n}`, n, at: '2026-12-16T12:00:00', hash: `h${n}`, label: `Look ${n} (variant A)`, source: { type: 'approved' }, parent: null, changes: [], live: false, ...more });
const home = (spec = {}) => ({ kind: 'page', name: 'HomeFeed', dir: 'pages/HomeFeed', hasCode: true, stale: [], spec: { states: [], ...spec } });

test('days read the way a person says them', () => {
  const now = new Date(2026, 11, 23, 9).getTime();
  assert.equal(dayOf(new Date(2026, 11, 23, 1).toISOString(), now), 'Today');
  assert.equal(dayOf(new Date(2026, 11, 22, 23, 59).toISOString(), now), 'Yesterday');
  assert.equal(dayOf(new Date(2026, 11, 16).toISOString(), now), 'Dec 16');
  assert.equal(dayOf(new Date(2025, 11, 16).toISOString(), now), 'Dec 16, 2025');
  assert.equal(dayOf(undefined, now), '');
  assert.equal(dayOf('soon', now), '');
});

test('the rounds of a design are newest first, with dismissed ones last and without a number', () => {
  const runs = [run('r3'), run('r1'), run('r2', { name: 'Other' })];
  const past = [run('r0', { dismissed: true }), run('r4', { dismissed: true }), run('r1', { variants: [] }), run('r5', { dismissed: true, name: 'Other' }), run('r3', { dismissed: true })];
  assert.deepEqual(historyOf(runs, past, { kind: 'page', name: 'HomeFeed' }).map((r) => [r.run.id, r.n, r.gone]), [['r3', 2, false], ['r1', 1, false], ['r4', 0, true], ['r0', 0, true]]);
});

test('a round says what came of it', () => {
  const won = run('r1', { approved: 'a' });
  const picks = run('r2', { decisions: [{ n: 1, name: 'Top', options: ['1a', '1b'] }, { n: 2, name: 'End', options: ['2a', '2b'] }], variants: ['1a', '1b', '2a', '2b'].map((id) => ({ id, status: 'ready' })), chosen: { 1: '1b', 2: '2a' } });
  const left = run('r3');
  const open = run('r4');
  const runs = [open, left, picks, won];
  const says = (r, versions = []) => roundSays({ run: r, n: 1, gone: false }, unsettledIn(runs), versions);
  assert.equal(says(won), 'Approved');
  assert.equal(says(won, [version(2, { source: { type: 'approved', run: 'r1', variant: 'a' } }), version(3, { source: { type: 'approved', run: 'r1', variant: 'b' } })]), 'Approved, became version 2');
  assert.equal(says(picks), 'You picked 1B and 2A');
  assert.equal(says(left), 'Nothing approved');
  assert.equal(says(open), 'Waiting for you');
  assert.equal(roundSays({ run: open, n: 0, gone: true }, unsettledIn(runs), []), 'Dismissed');
});

test('a dismissed round opens on its own design, also from Activity', () => {
  assert.equal(roundPlace(placeOf('activity'), run('r1')).room, 'activity');
  assert.equal(roundPlace(placeOf('activity'), run('r1', { dismissed: true })).room, 'scenes');
});

test('the history is one list, newest first, with a version under the round it came from', () => {
  const row = (id, n, day, gone = false) => ({ run: run(id, { createdAt: `2026-12-${day}T12:00:00` }), n, gone });
  const approved = (n, id, variant, more) => version(n, { source: { type: 'approved', run: id, variant }, ...more });
  const edit = version(2, { source: { type: 'edit' }, at: '2026-12-12T12:00:00' });
  const lost = approved(4, 'r9', 'a', { at: '2026-12-16T12:00:00' });
  const moments = timelineOf([row('r2', 2, 14), row('r1', 1, 10), row('r9', 0, 15, true)], [approved(1, 'r1', 'a'), edit, approved(3, 'r1', 'b'), lost]);
  assert.deepEqual(moments.map((m) => ('row' in m ? [m.id, m.made.map((v) => v.n)] : m.version.n)), [4, ['r2', []], 2, ['r1', [3, 1]]]);
});

test('a round says which version it became', () => {
  assert.equal(becameLine(version(2, { source: { type: 'approved', variant: 'b' }, live: true })), 'B became version 2, what you have now');
  assert.equal(becameLine(version(1)), 'Became version 1');
  assert.equal(becameLine(version(1, { title: 'The calm one' })), 'Became version 1, The calm one');
});

test('versions line up oldest first, and what you have now is last', () => {
  const list = [version(3), version(2, { live: true }), version(1, { title: 'The calm one' })];
  const cards = versionCards(list, home(), 'page', 'HomeFeed');
  assert.deepEqual(cards.map((c) => [c.id, c.name]), [['v1', 'The calm one'], ['v3', 'Look 3'], [NOW, 'What you have now']]);
  assert.equal(cards[0].dir, 'versions/.view/pages/HomeFeed/v1');
  const once = versionCards([version(1, { size: 'phone' }), version(2)], home(), 'page', 'HomeFeed');
  assert.deepEqual(once.map((c) => c.size), ['phone', undefined], 'each at the size it was made for then');
  assert.deepEqual([cardOfVersion(list[0]), cardOfVersion(list[1]), cardOfVersion(undefined)], ['v3', NOW, '']);
  assert.equal(plainLabel('One measure (variant A), tuned Rail width: 4'), 'One measure, tuned Rail width: 4');
  assert.equal(versionTitle(version(1)), 'Look 1');
  assert.equal(versionSays(version(1), new Date(2026, 11, 17).getTime()), 'Approved from a round, yesterday');
});

test('a scene can follow the default shell, name one, or have none', () => {
  const shell = (name, more = {}) => ({ kind: 'shell', name, spec: { states: [], slots: [{ prop: 'current' }], ...more } });
  const shells = [shell('Blog', { default: true }), shell('Shop', { slots: [] })];
  const rows = (spec) => shellRows({ states: [], ...spec }, shells).map((r) => [r.id, r.on, r.shell]);
  assert.deepEqual(rows({ shell: { props: { current: 'home' } } }), [
    ['default', true, { props: { current: 'home' } }],
    ['shell:Blog', false, { name: 'Blog', props: { current: 'home' } }],
    ['shell:Shop', false, { name: 'Shop', props: {} }],
    ['none', false, 'none'],
  ]);
  assert.deepEqual(rows({ shell: 'none' }).filter((r) => r[1]).map((r) => r[0]), ['none']);
  assert.deepEqual(rows({ shell: { name: 'Shop' } }).filter((r) => r[1]).map((r) => r[0]), ['shell:Shop']);
  assert.deepEqual(shellRows({ states: [] }, []), []);
  const bare = [shell('Blog', { default: true }), shell('Shop', { slots: ['current', null] })];
  assert.deepEqual(shellRows({ states: [], shell: { props: { current: 'home' } } }, bare).find((r) => r.id === 'shell:Shop').shell.props, { current: 'home' }, 'a slot written as a bare name keeps its value');
});

test('a tuned value is drawn, can be put back, and is only kept on what you have now', () => {
  const knob = { id: 'gap', type: 'range', min: 0, max: 40, unit: 'px', default: 8 };
  const art = home({ knobs: [{ ...knob, default: 12 }], approvedFrom: { run: 'r1', variant: 'a' } });
  const option = (id) => ({ ...nowCard(art), id });
  const tunes = createTunes();
  const at = (card, spec) => tuningOf(card, spec, art, 'r1', tunes.get());
  const now = at(nowCard(art), art.spec);
  assert.deepEqual([now.key, now.vars, now.changed, now.keeps], ['r1/a', {}, false, true]);
  tunes.set(now.key, 'gap', 20);
  assert.deepEqual([at(nowCard(art), art.spec).vars, at(nowCard(art), art.spec).changed], [{ '--knob-gap': '20px' }, true]);
  tunes.clear(now.key);
  assert.deepEqual(at(option('a'), { knobs: [knob] }).vars, { '--knob-gap': '12px' }, 'the approved option is drawn as it was kept');
  assert.equal(at(option('a'), { knobs: [knob] }).changed, false);
  tunes.set('r1/b', 'gap', 9);
  assert.deepEqual([at(option('b'), { knobs: [knob] }).vars, at(option('b'), { knobs: [knob] }).keeps], [{ '--knob-gap': '9px' }, false]);
});

test('the agent hears what you tuned', () => {
  let due;
  const sent = [];
  const t = createTeller(async (b) => sent.push(b), (fn) => (due = fn), () => (due = null));
  t.tell({ screen: 'home' });
  due();
  t.tuning([{ runId: 'r1', variant: 'a', knobs: { gap: 9 } }]);
  due();
  assert.deepEqual(sent.map((b) => b.tuned.length), [0, 1]);
});

test('a tuning you changed while it was being saved is not thrown away', () => {
  const tunes = createTunes();
  tunes.set('r1/a', 'gap', 9);
  tunes.drop('r1/a', { gap: 8 });
  assert.deepEqual(tunes.get()['r1/a'], { gap: 9 });
  tunes.drop('r1/a', { gap: 9 });
  assert.deepEqual(tunes.get()['r1/a'], {});
});

test('a long history only draws what is close by, what you came from and what you have now', () => {
  const ids = [...Array.from({ length: 20 }, (_, i) => `v${i + 1}`), NOW];
  assert.deepEqual(liveOnes(ids, 'v10', 'v3'), ['v3', 'v9', 'v10', 'v11', NOW]);
  assert.deepEqual(liveOnes(['a', 'b', 'c', 'd', NOW], 'a', ''), ['a', 'b', 'c', 'd', NOW]);
});
