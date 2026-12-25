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
});

test('a first component or page is asked for once, not twice', () => {
  assert.deepEqual(ids({ artifacts: [item('shell', 'Frame')] }), ['component', 'scene', 'more-ideas']);
});

test('designs that changed come before anything else, and unbuilt ones after the gaps', () => {
  const changed = item('page', 'OrderDesk', { stale: [{ type: 'token', id: 'color.bg', text: '' }], inApp: 'waiting' });
  assert.deepEqual(ids({ designBrief: '', artifacts: [item('component', 'Button'), changed] }).slice(0, 3), ['looks', 'brief', 'build/page/OrderDesk']);
  const [look] = nextIdeas({ project: { ...full, artifacts: [changed] }, runs: [], board: pinned, hidden: false });
  assert.equal(look.title, 'Look at Order desk again');
  assert.equal(look.line, 'A token changed since you approved it.');
});

test('every idea has exactly one thing its button does', () => {
  const all = nextIdeas({ project: { ...full, designBrief: '', standards: [], product: '', tokens: { flat: [] }, artifacts: [item('shell', 'Frame', { inApp: 'waiting' })] }, runs: [], board: { pins: [] }, hidden: false });
  for (const i of [...all, ...nextIdeas({ project: full, runs: [], board: pinned, hidden: false })]) assert.equal([i.href, i.ask, i.make].filter(Boolean).length, 1, i.id);
});

test('something missing always shows first; otherwise each visit has another idea', () => {
  const gaps = nextIdeas({ project: { ...full, designBrief: '' }, runs: [], board: pinned, hidden: false });
  assert.equal(ideaAt(gaps, '', 3).id, 'brief');
  const any = nextIdeas({ project: full, runs: [], board: pinned, hidden: false });
  assert.deepEqual([0, 1, 2, 3, 4].map((n) => ideaAt(any, '', n).id), [...ANY, ANY[0]]);
  assert.equal(ideaAt(any, 'fresh', 0).id, 'fresh');
  assert.equal(ideaAt(any, 'brief', 1).id, 'next-component', 'an idea that is done gives way');
  assert.equal(ideaAfter(any, 'more-ideas').id, 'next-scene');
});
