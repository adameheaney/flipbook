import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { listsStage, stageOf } from '../src/flipbook/item/stage.ts';

const item = (inApp, more = {}) => ({ kind: 'component', name: 'Badge', inApp, ...more });
const round = (id, statuses = ['ready'], more = {}) => ({ id, kind: 'component', name: 'Badge', createdAt: id, picks: [], variants: statuses.map((status, i) => ({ id: 'abcd'[i], status })), ...more });
const stage = (artifact, runs = []) => stageOf(artifact, runs)?.stage ?? null;

describe('the stage of a design', () => {
  test('what the app has is in the app, however it is drawn', () => {
    for (const inApp of ['live', 'standIn', 'built', 'parts']) assert.equal(stage(item(inApp)), 'built');
  });

  test('approved and not in the app is not built, also a redesign of a linked component', () => {
    assert.deepEqual(stageOf(item('waiting'), []), { stage: 'unbuilt', word: 'Not built', why: 'approved, but not in your app yet' });
    assert.equal(stage(item('waiting'), [round('2', ['ready'], { approved: 'a' })]), 'unbuilt');
  });

  test('a file that is gone from the app is not built, and says so', () => {
    assert.deepEqual(stageOf(item('gone'), []), { stage: 'unbuilt', word: 'Not built', why: 'your app no longer has its file' });
  });

  test('a round that is not decided wins over everything, and says whether it waits', () => {
    for (const inApp of ['live', 'built', 'waiting', 'gone', undefined]) assert.equal(stage(item(inApp), [round('2')]), 'designing');
    assert.equal(stageOf(item('live'), [round('2')]).why, 'its round is waiting for you');
    assert.equal(stageOf(item('live'), [round('2', ['generating', 'generating'])]).why, 'its round is being drawn');
    assert.equal(stageOf(item('live'), [round('2', ['ready', 'generating'])]).why, 'its round is waiting for you');
    assert.equal(stage(item('live'), [round('2', ['stopped'])]), 'designing', 'a round that never finished is still to settle');
  });

  test('a round that is approved, dismissed or of another design does not count', () => {
    assert.equal(stage(item('live'), [round('2', ['ready'], { approved: 'a' }), round('1')]), 'built');
    assert.equal(stage(item('live'), [round('2', ['ready'], { dismissed: 1 })]), 'built');
    assert.equal(stage(item('live'), [round('2', ['ready'], { kind: 'page' }), round('1', ['ready'], { name: 'Button' })]), 'built');
  });

  test('a first draft is being designed until its round is dismissed, and never not built', () => {
    assert.equal(stage(item(undefined), [round('1')]), 'designing');
    assert.equal(stage(item(undefined), [round('1', ['ready'], { dismissed: 1 })]), null);
  });

  test('with no app linked only a round shows', () => {
    assert.equal(stage(item(undefined)), null);
    assert.equal(stage(item(undefined), [round('1')]), 'designing');
  });

  test('a list names what is in the app only for scenes', () => {
    const shown = (kind, inApp, runs) => listsStage(kind, stageOf(item(inApp, { kind }), runs ?? []));
    assert.deepEqual(['page', 'component', 'shell'].map((kind) => shown(kind, 'live')), [true, false, false]);
    assert.deepEqual(['page', 'component', 'shell'].map((kind) => shown(kind, 'waiting')), [true, true, true]);
    assert.equal(shown('component', 'live', [round('1')]), true);
  });
});
