import './setup.js';
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../server/store.js';
import { firstStep, inSetup, stepRows } from '../src/flipbook/activity/steps.ts';
import { BEGIN } from '../src/flipbook/setup/begin.ts';
import { isDescribed } from '../src/flipbook/setup/product.ts';

const item = (name, spec = {}, more = {}) => ({ kind: 'component', name, hasCode: true, stale: [], dir: '', spec, ...more });
const linked = [item('Button', { link: { file: 'src/Button.tsx', export: 'Button' } }), item('Field', { link: { file: 'src/Field.tsx', export: 'Field' } }), item('AppShell', { status: 'approved' }, { kind: 'shell' })];
const run = (status, more = {}) => ({ id: 'r', kind: 'page', name: 'Home', brief: '', instruction: '', engine: 'agent', picks: [], createdAt: '2026-12-01T00:00:00.000Z', variants: [{ id: 'a', status }], ...more });
const draft = item('Home', { status: 'draft' }, { kind: 'page', hasCode: false });

describe('the first steps after an app is linked', () => {
  test('they start with the ask, and wait for an approval once a round is in', () => {
    assert.equal(firstStep({ artifacts: linked }, []), 'ask');
    assert.equal(firstStep({ artifacts: [...linked, draft] }, [run('generating')]), 'ask');
    assert.equal(firstStep({ artifacts: [...linked, draft] }, [run('ready')]), 'approve');
    assert.equal(firstStep({ artifacts: [...linked, draft] }, [run('ready', { dismissed: 1 })]), 'ask', 'a dismissed round leaves nothing to approve');
  });

  test('a look is not a first design', () => {
    assert.equal(firstStep({ artifacts: linked }, [run('ready', { kind: 'tokens', name: 'tokens' })]), 'ask');
    assert.equal(firstStep({ artifacts: linked }, [run('ready', { kind: 'tokens', name: 'tokens', approved: 'a', approvedAt: 1 })]), 'ask');
  });

  test('they are gone after the first approval, also when its round was deleted', () => {
    assert.equal(firstStep({ artifacts: linked }, [run('ready', { approved: 'a', approvedAt: 1 })]), null);
    assert.equal(firstStep({ artifacts: [...linked, item('Card', { approvedFrom: { run: 'gone', variant: 'a' } })] }, []), null);
    assert.equal(firstStep({ artifacts: [...linked, item('Home', {}, { kind: 'page' })] }, []), null);
  });

  test('a round that broke or never finished has nothing to approve', () => {
    for (const status of ['error', 'stopped']) assert.equal(firstStep({ artifacts: [...linked, draft] }, [run(status)]), 'ask', status);
  });

  test('an approval on record ends them, also when the design is the app’s own again', () => {
    assert.equal(firstStep({ artifacts: linked, approvedOnce: true }, []), null);
  });

  test('Setup gives way once a round was approved in a workspace with designs', () => {
    const begin = { ...BEGIN, path: 'app', linking: true };
    const done = run('ready', { approved: 'a', approvedAt: 1 });
    assert.equal(inSetup(begin, { artifacts: linked }, []), true);
    assert.equal(inSetup(begin, { artifacts: linked }, [done]), false);
    assert.equal(inSetup(BEGIN, { artifacts: linked }, []), false);
  });

  test('a workspace with no linked app has none', () => {
    assert.equal(firstStep({ artifacts: [] }, []), null);
    assert.equal(firstStep({ artifacts: [item('Button')] }, []), null);
  });

  test('each step says where it stands', () => {
    const at = (step, runs = [], asked = false) => stepRows(step, [...linked, draft], runs, asked).map((r) => r.at);
    const ask = (runs, asked) => stepRows('ask', linked, runs, asked)[1].line;
    assert.deepEqual(at('ask'), ['done', 'now', 'next']);
    assert.deepEqual(at('approve', [run('ready')]), ['done', 'done', 'now']);
    assert.equal(stepRows('ask', [...linked, draft], [], false)[0].line, '2 components and 1 app shell');
    assert.equal(ask([], false), 'Say what you need, and your agent draws it');
    assert.equal(ask([], true), 'Waiting for your agent');
    assert.equal(ask([run('generating')], true), 'Your agent is drawing');
  });
});

test('a product is described once it says more than its name', () => {
  for (const text of ['', '# The Margin', '# The Margin\n\n## What it is\n']) assert.equal(isDescribed(text), false, text);
  for (const text of ['A blog.', '# The Margin\n\nA blog.', '## Who it is for\n\nReaders.']) assert.equal(isDescribed(text), true, text);
});

test('the record of an approval is read from decisions.jsonl', () => {
  assert.equal(S.hasApproved(), false);
  S.logDecision({ action: 'product-changed' });
  assert.equal(S.hasApproved(), false);
  S.logDecision({ action: 'approved', kind: 'component', name: 'Button', run: 'r', variant: 'a' });
  assert.equal(S.hasApproved(), true);
});
