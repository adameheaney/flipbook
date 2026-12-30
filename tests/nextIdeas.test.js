import './setup.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ideaAfter, ideaAt, nextIdeas } from '../src/flipbook/activity/nextIdeas.ts';

const item = (kind, name, more = {}) => ({ kind, name, hasCode: true, stale: [], dir: '', spec: {}, ...more });
const full = { tokens: { flat: [{ path: 'color.bg' }] }, standards: [{ id: 'a' }], designBrief: 'Calm and warm.', product: 'A plant care app.', artifacts: [item('component', 'Button'), item('page', 'OrderDesk')] };
const pinned = { pins: [{ id: 'p' }] };
const ids = (project = {}, more = {}) => nextIdeas({ project: { ...full, ...project }, runs: [], board: pinned, hidden: false, ...more }).map((i) => i.id);
const ANY = ['next-scene', 'next-component', 'fresh', 'more-ideas'];

test('with everything in place, only the ideas for any time are left', () => {
  assert.deepEqual(ids(), ANY);
});

test('what is missing in Direction comes first, in the order of the checklist', () => {
  assert.deepEqual(ids({ designBrief: '', standards: [], product: '' }, { board: { pins: [] } }), ['ideas', 'brief', 'rules', 'product', 'next-scene', 'next-component', 'fresh']);
  assert.deepEqual(ids({ designBrief: '# Design brief\n' }).slice(0, 1), ['brief'], 'a title alone is not a brief');
  assert.deepEqual(ids({ designBrief: '', product: '' }, { hidden: true }), ANY, 'a hidden checklist stays quiet here too');
  assert.deepEqual(ids({}, { board: null }), ANY, 'a board that did not load is not called empty');
  assert.deepEqual(ids({}, { board: { pins: [], broken: true } }), ['next-scene', 'next-component', 'fresh'], 'a broken board takes no new ideas');
  assert.deepEqual(ids({ product: '' }, { sample: true }), ANY, 'the sample store is not your product');
  assert.ok(!ids({ artifacts: [item('component', 'Button'), item('page', 'OrderDesk', { inApp: 'gone' })] }).includes('fresh'));
});

test('a first component or page is asked for once, not twice', () => {
  assert.deepEqual(ids({ artifacts: [item('shell', 'Frame')] }), ['component', 'scene', 'more-ideas']);
});

test('designs that changed come before anything else, and unbuilt ones after the gaps', () => {
  const changed = item('page', 'OrderDesk', { stale: [{ type: 'token', id: 'color-bg', text: '' }], inApp: 'waiting' });
  const linked = item('component', 'Button', { spec: { link: { file: 'Button.tsx' } } });
  assert.deepEqual(ids({ designBrief: '', artifacts: [linked, changed] }).slice(0, 3), ['looks', 'brief', 'build/page/OrderDesk']);
  assert.ok(!ids({ artifacts: [item('component', 'Button'), item('page', 'OrderDesk', { inApp: 'waiting' })] }).some((id) => id.startsWith('build')), 'nothing to build into without an app');
  const [look] = nextIdeas({ project: { ...full, artifacts: [changed] }, runs: [], board: pinned, hidden: false });
  assert.equal(look.title, 'Look at Order desk again');
  assert.equal(look.line, 'The page color changed.');
});

test('saving it as a design system is suggested until it is saved, and never for the sample', () => {
  assert.ok(ids({}, { saved: false }).includes('save-system'));
  assert.ok(!ids({}, { saved: false, sample: true }).includes('save-system'));
  assert.ok(!ids({ tokens: { flat: [] } }, { saved: false }).includes('save-system'));
});

test('every idea has exactly one thing its button does', () => {
  const all = nextIdeas({ project: { ...full, designBrief: '', standards: [], product: '', tokens: { flat: [] }, artifacts: [item('shell', 'Frame', { inApp: 'waiting', spec: { link: { file: 'Frame.tsx' } } })] }, runs: [], board: { pins: [] }, hidden: false });
  for (const i of [...all, ...nextIdeas({ project: full, runs: [], board: pinned, hidden: false })]) assert.equal([i.href, i.ask, i.make].filter(Boolean).length, 1, i.id);
});

test('something missing always shows first; otherwise each visit has another idea', () => {
  const gaps = nextIdeas({ project: { ...full, designBrief: '' }, runs: [], board: pinned, hidden: false });
  assert.equal(ideaAt(gaps, '', 'fresh').id, 'brief');
  const any = nextIdeas({ project: full, runs: [], board: pinned, hidden: false });
  assert.deepEqual(['', ...ANY].map((last) => ideaAt(any, '', last).id), [...ANY, ANY[0]]);
  assert.equal(ideaAt(any, 'fresh', '').id, 'fresh');
  assert.equal(ideaAt(any, 'brief', 'next-scene').id, 'next-component', 'an idea that is done gives way');
  assert.equal(ideaAfter(any, 'more-ideas').id, 'next-scene');
});
