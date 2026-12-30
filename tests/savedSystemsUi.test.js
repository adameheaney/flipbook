import { ROOT, CONFIG_DIR, put, resetRoot } from './setup.js';
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as S from '../server/store.js';
import * as W from '../server/workspace.js';
import { addSystem, systemPlan } from '../server/systems/add.js';
import { listSystems } from '../server/systems/folder.js';
import { saveSystem, whatToSave } from '../server/systems/save.js';
import { BEGIN } from '../src/flipbook/setup/begin.ts';
import { addressOf, parsePlace, placeOf, placeOfTarget, toldOf } from '../src/flipbook/shell/address.ts';
import { createLive } from '../src/flipbook/shell/live.ts';
import { kindOfPlace, shownAt, titleOf } from '../src/flipbook/shell/places.ts';
import { ofProject, placeInside, tabsInside } from '../src/flipbook/system/inside.ts';
import { addRequest, addNotes, addedText, afterStart, bringsLine, byKind, canSave, changeLine, countsLine, hasNews, nothingToSave, pickEvery, saveNotes, saveRequest, savedAloud, savedLine, shadesOf, sideOf, startUse, stateLine, takeAll, takenBy, toggleItem, toggled, usedLine, valuesLine, willAdd, wayOut, withKeys } from '../src/flipbook/system/saved.ts';

const item = (key, state, ...needs) => ({ key, kind: key.split('/')[0], name: key.split('/')[1], needs, state });
const token = (path, state, theirs = '#fff', mine) => ({ key: `token/${path}`, path, name: path, type: 'color', theirs: { value: theirs }, ...(mine && { mine: { value: mine } }), state });
const planOf = (items, tokens = [], rules = []) => ({ id: 'kit', name: 'Kit', items, tokens, rules });
const sorted = (set) => [...set].sort();

const chain = [item('component/Button', 'new'), item('component/Card', 'new', 'component/Button'), item('page/HomeFeed', 'new', 'component/Card', 'shell/Frame'), item('shell/Frame', 'new')];
const all = new Set(chain.map((x) => x.key));

describe('picking designs to save', () => {
  test('a pick brings what it needs all the way down, and says so', () => {
    const change = toggled(chain, new Set(), 'page/HomeFeed');
    assert.deepEqual(sorted(change.on), sorted(all));
    assert.equal(changeLine(change), 'Also picked Card, Frame and Button, which Home feed needs.');
    assert.equal(bringsLine(chain, 'component/Card'), 'Brings Button');
    assert.equal(bringsLine(chain, 'component/Button'), '');
  });

  test('taking one off takes off everything that needs it', () => {
    const change = toggled(chain, all, 'component/Button');
    assert.deepEqual([...change.on], ['shell/Frame']);
    assert.equal(changeLine(change), 'Also took off Card and Home feed, which need Button.');
    assert.equal(changeLine(toggled(chain, all, 'page/HomeFeed')), '');
  });

  test('designs that need each other do not go round forever', () => {
    const ring = [item('component/A', 'new', 'component/B'), item('component/B', 'new', 'component/A')];
    assert.deepEqual(sorted(toggled(ring, new Set(), 'component/A').on), ['component/A', 'component/B']);
  });

  test('designs are grouped by kind, and tokens come along with any design', () => {
    assert.deepEqual(byKind(chain).map((g) => [g.title, g.items.length]), [['Components', 2], ['App shells', 1], ['Scenes', 1]]);
    const offer = { name: 'Kit', tokens: 4, rules: 0, product: false, items: [] };
    const choice = { name: ' Kit ', on: new Set(['component/Button']), tokens: false, rules: true, product: false };
    assert.deepEqual(saveRequest(choice, false), { name: 'Kit', items: ['component/Button'], tokens: true, rules: true, product: false, replace: false });
    assert.equal(canSave(choice, offer), true);
    assert.equal(canSave({ ...choice, name: ' ' }, offer), false);
    assert.equal(canSave({ ...choice, on: new Set() }, offer), false, 'no rules to save');
    assert.equal(nothingToSave({ ...offer, tokens: 0 }), true);
  });

  test('what was left out is said with its reason', () => {
    const saved = { id: 'kit', name: 'Kit', replaced: false, saved: [{ kind: 'component', name: 'Button' }], leftOut: [{ kind: 'page', name: 'HomeFeed', why: "it uses the app's own files." }], lostFonts: ['Inter'], unstyled: [{ name: 'Button', missing: ['--brand'] }] };
    assert.deepEqual(saveNotes(saved).map((n) => n.title), ['Left out', 'May look different', 'Fonts left out']);
    assert.equal(savedAloud({ ...saved, lostFonts: undefined, unstyled: [] }), "Saved Kit, with 1 component. Left out: Home feed (it uses the app's own files)");
  });
});

describe('using a saved design system', () => {
  test('new and changed designs come, and what is here stays', () => {
    const plan = planOf([item('component/New', 'new', 'component/Mine'), item('component/Newer', 'update'), item('component/Mine', 'clash', 'component/Deep'), item('component/Deep', 'new'), item('component/Gone', 'removed'), item('component/Taken', 'blocked'), item('component/Same', 'same')]);
    const choice = startUse(plan);
    assert.deepEqual(sorted(choice.on), ['component/Deep', 'component/New', 'component/Newer']);
    assert.deepEqual(addRequest(plan, choice), { id: 'kit', items: ['component/New', 'component/Newer', 'component/Deep', 'component/Same'], tokens: true, rules: true, take: [] });
    assert.equal(sideOf(plan, choice), 'mine');
  });

  test('a deleted design comes back only when it is picked or needed', () => {
    const gone = item('component/Gone', 'removed');
    assert.equal(startUse(planOf([gone])).on.size, 0);
    const plan = planOf([gone, item('component/Card', 'new', 'component/Gone')]);
    const { on } = startUse(plan);
    assert.ok(on.has('component/Gone'));
    assert.equal(stateLine(plan, gone, on), 'You deleted it here, but Card needs it');
    assert.equal(stateLine(plan, gone, new Set()), 'You deleted it here');
  });

  test('a design already here is not sent when that would bring back what was left out', () => {
    const plan = planOf([item('component/Card', 'same', 'component/Gone'), item('component/Gone', 'removed')]);
    assert.deepEqual(addRequest(plan, startUse(plan)).items, []);
    assert.deepEqual(addRequest(plan, { ...startUse(plan), on: new Set(['component/Gone']) }).items, ['component/Gone', 'component/Card']);
  });

  test('any one that differs, or all of them, can be the saved one', () => {
    const plan = planOf([item('component/Mine', 'edited', 'component/Deep'), item('component/Deep', 'removed')], [token('color.bg', 'clash'), token('color.text', 'removed'), token('color', 'blocked')], [{ key: 'rule/a', id: 'a', title: 'A', state: 'edited' }]);
    const start = startUse(plan);
    const every = takeAll(plan, start, true);
    assert.equal(sideOf(plan, every), 'theirs');
    assert.deepEqual(sorted(every.on), ['component/Deep', 'component/Mine']);
    assert.deepEqual(addRequest(plan, every).take, ['component/Mine', 'token/color.bg', 'rule/a']);
    assert.equal(sideOf(plan, { ...start, taken: new Set(['token/color.bg']) }), '');
    assert.equal(sideOf(plan, takeAll(plan, every, false)), 'mine');
    assert.deepEqual(addRequest(plan, { ...start, taken: new Set(['token/color.text', 'token/color']) }).take, ['token/color.text']);
    assert.deepEqual(addRequest(plan, { ...every, tokens: false }).take, ['component/Mine', 'rule/a']);
    assert.equal(sideOf(plan, { ...start, ...{ on: toggleItem(plan.items, start.on, 'component/Mine').on } }), '');
  });

  test('pick all leaves deleted ones out, and pick none keeps what you took', () => {
    const items = [item('component/A', 'new'), item('component/Gone', 'removed'), item('component/Mine', 'clash')];
    assert.deepEqual(sorted(pickEvery(items, new Set(['component/Mine']), true)), ['component/A', 'component/Mine']);
    assert.deepEqual([...pickEvery(items, new Set(['component/A', 'component/Mine']), false)], ['component/Mine']);
  });

  test('it says what will be added, and what is in the way', () => {
    const plan = planOf([item('component/A', 'same')], [token('color.bg', 'same')]);
    assert.equal(willAdd(plan, startUse(plan)), '');
    assert.equal(willAdd(planOf([item('page/A', 'new')], [token('a', 'new'), token('b', 'clash')]), { on: new Set(['page/A']), taken: new Set(['token/b']), tokens: true, rules: true }), '1 scene and 2 tokens');
    assert.equal(valuesLine([token('a', 'new'), token('b', 'clash'), token('c', 'blocked'), token('d', 'removed')]), '1 new, 1 differs from yours, 1 you deleted here, 1 can’t come along');
  });

  test('a color that points to another one is followed, in light and in dark', () => {
    const shades = shadesOf([{ path: 'color.blue', value: '#00f', dark: '#88f' }, { path: 'loop', value: '{loop}' }]);
    assert.deepEqual(shades({ value: '{color.blue}' }), { light: '#00f', dark: '#88f' });
    assert.deepEqual(shades({ value: '#fff', dark: '{color.blue}' }), { light: '#fff', dark: '#88f' });
    assert.equal(shades({ value: '{nope}' }).light, '{nope}');
    assert.equal(shades({ value: '{loop}' }).light, '{loop}');
  });

  test('after adding it says what came and what is still missing', () => {
    const added = { name: 'Kit', added: [{ kind: 'component', name: 'Button' }], updated: [], kept: [], tokens: 2, tokensKept: 0, rules: 0, fonts: [], packages: [] };
    assert.equal(addedText(added), 'Added 1 component and 2 tokens from Kit');
    assert.equal(hasNews(added), false);
    const more = { ...added, kept: [{ kind: 'component', name: 'Card', why: 'x' }], packages: ['recharts'], lostFonts: ['Inter'] };
    assert.equal(addedText(more), 'Added 1 component and 2 tokens from Kit. Card stayed as it is here. Install recharts to see everything drawn. No file was found for the font Inter');
    assert.equal(hasNews(more), true);
    assert.deepEqual(addNotes(more).map((n) => n.code), ['npm install recharts', '']);
    const many = { ...added, packages: ['a', 'b', 'c'] };
    assert.match(addedText(many), /Install a and 2 more to see/);
    assert.match(afterStart({ system: many }, {}).told, /Install a, b and c to see/);
  });
});

test('the lines on a card', () => {
  const now = Date.parse('2026-12-29T12:00:00');
  assert.equal(savedLine({ savedAt: '2026-12-29T09:00:00', from: { name: 'Night Market' } }, now), 'Saved today from Night Market');
  assert.equal(savedLine({ savedAt: null, from: null }, now), 'Saved');
  assert.equal(usedLine('2026-12-03T09:00:00', now), 'Used in this project, last on Dec 3');
  assert.equal(usedLine(undefined, now), '');
  assert.equal(countsLine({ items: chain, tokens: 1, rules: 2 }), '2 components, 1 app shell, 1 scene, 1 token and 2 rules');
  assert.equal(countsLine({ items: [], tokens: 0, rules: 0 }), 'Nothing in it');
});

test('its address is a page of its own and never a design', () => {
  const place = placeOf('saved', { item: 'night-market' });
  assert.equal(addressOf(place), '#/saved/night-market');
  assert.deepEqual(parsePlace('#/saved/night-market'), { place, unknown: '' });
  assert.equal(parsePlace('#/saved/x/round/r1').unknown, 'saved/x/round/r1');
  assert.equal(kindOfPlace(place), null);
  const shown = shownAt(place, { project: { artifacts: [], flows: [] }, runs: [] });
  assert.deepEqual([shown.lost, shown.empty, titleOf(shown)], ['', false, 'Saved design systems']);
  assert.deepEqual(toldOf(place), { screen: 'saved' });
  assert.deepEqual(placeOfTarget({ screen: 'saved' }), placeOf('saved'));
});

describe('inside a saved design system', () => {
  const holds = (kinds, tokens = 0, rules = 0) => ({ artifacts: kinds.map((kind) => ({ kind })), tokens: { flat: Array(tokens).fill({}) }, standards: Array(rules).fill({}) });
  const tabs = (project) => tabsInside(project).map((t) => t.id);

  test('there is a tab for each kind of thing it holds, and always one', () => {
    assert.deepEqual(tabs(holds(['component', 'component', 'shell', 'page'], 2, 1)), ['components', 'shells', 'scenes', 'tokens', 'rules']);
    assert.deepEqual(tabs(holds([], 3)), ['tokens']);
    assert.deepEqual(tabs(holds([])), ['components']);
  });

  test('the rest of the app is out of reach', () => {
    const project = holds(['page'], 1, 1);
    for (const at of ['#/scenes/Home', '#/scenes/flow/buy', '#/system/components/Button/round/r1', '#/system/tokens/color', '#/direction/rules']) {
      const { place } = parsePlace(at);
      assert.equal(placeInside(place, project), place, at);
    }
    for (const at of ['#/activity', '#/activity/r1', '#/saved', '#/help/keys', '#/settings', '#/direction', '#/direction/mood']) assert.deepEqual(placeInside(parsePlace(at).place, project), placeOf('scenes'), at);
    assert.deepEqual(['#/activity', '#/saved', '#/settings', '#/direction', '#/direction/rules', '#/scenes'].filter((at) => ofProject(parsePlace(at).place)), ['#/settings', '#/direction']);
  });
});

test('leaving one goes back to where you came from', () => {
  const recent = [{ path: '/a', name: 'A' }, { path: '/b', name: 'B' }, { path: '/gone', name: 'G', exists: false }];
  assert.deepEqual(wayOut({ recent }, '/b'), { path: '/b', name: 'B' });
  assert.deepEqual(wayOut({ recent }, null), { path: null, name: 'the sample workspace' });
  for (const from of [undefined, '/gone']) assert.deepEqual(wayOut({ recent }, from), { path: '/a', name: 'A' });
  assert.equal(wayOut({ recent: [] }, undefined).path, null);
});

describe('starting a product from one', () => {
  const onward = { step: 3, fresh: false };
  const system = { name: 'Kit', added: [], updated: [], kept: [], tokens: 3, tokensKept: 0, rules: 0, fonts: [], packages: [] };
  test('setup is over once there is a look, and goes on when only rules came', () => {
    assert.deepEqual(afterStart({ system }, onward), { ...BEGIN, told: 'Added 3 tokens from Kit', bad: false });
    assert.deepEqual(afterStart({ system: { ...system, tokens: 0, rules: 1 } }, onward), { ...onward, told: 'Added 1 rule from Kit', bad: false });
  });
  test('what went wrong is said', () => {
    const { told, bad, step } = afterStart({ systemError: 'tokens.json is damaged.' }, onward);
    assert.deepEqual([bad, step], [true, 3]);
    assert.match(told, /project is made.*wasn’t added\. tokens\.json is damaged\. You can try again/);
  });

  test('the page waits for the answer before it reloads into the new project', async () => {
    let hear;
    let left = 0;
    const root = { current: { path: null, name: 'A', isDefault: true, root: '/a' }, recent: [], missing: null };
    const live = createLive({ get: async (p) => (p === 'workspace' ? root : p.startsWith('runs') ? { runs: [], version: '1' } : {}), post: async () => ({}), put: async () => ({}), leave: () => left++, subscribe: (h) => ((hear = h), () => {}) });
    const stop = live.start();
    await live.retry();
    const got = await live.before(async () => {
      hear.onMessage({ workspace: { root: '/b' } });
      assert.equal(left, 0);
      return 'answer';
    });
    assert.equal(got, 'answer');
    assert.equal(left, 1);
    stop();
  });
});

test('what the screens send is what the server takes', async () => {
  const design = (name, code) => {
    put(`components/${name}/${name}.tsx`, code);
    put(`components/${name}/spec.json`, { status: 'approved', name, kind: 'component', props: [], states: [], uses: {} });
  };
  W.openWorkspace(null);
  resetRoot();
  design('Button', 'export const Button = () => <button>Go</button>;\n');
  design('Card', "import { Button } from '@ds/Button/Button';\nexport const Card = () => <Button />;\n");
  const offer = whatToSave();
  const items = withKeys(offer.items);
  const { on } = toggled(items, new Set(), 'component/Card');
  await saveSystem(saveRequest({ name: 'Kit', on, tokens: true, rules: true, product: false }, false));
  assert.equal(takenBy(listSystems(), ' kit ').name, 'Kit');
  assert.equal(takenBy(listSystems(), ''), undefined);

  resetRoot();
  put('tokens.json', {});
  put('standards.json', []);
  design('Button', 'export const Button = () => <b>Mine</b>;\n');
  const plan = systemPlan('kit');
  const { id, ...rest } = addRequest(plan, startUse(plan));
  const out = addSystem(id, rest);
  assert.deepEqual(out.added.map((x) => x.name), ['Card']);
  assert.match(S.readCode(S.artifactDir('component', 'Button'))['Button.tsx'], /Mine/);
  const again = systemPlan('kit');
  const { id: same, ...theirs } = addRequest(again, takeAll(again, startUse(again), true));
  addSystem(same, theirs);
  assert.match(S.readCode(S.artifactDir('component', 'Button'))['Button.tsx'], /<button>/);
  assert.equal(willAdd(systemPlan('kit'), startUse(systemPlan('kit'))), '');
  fs.rmSync(path.join(ROOT, 'systems.json'), { force: true });
  fs.rmSync(path.join(CONFIG_DIR, 'systems'), { recursive: true, force: true });
});
