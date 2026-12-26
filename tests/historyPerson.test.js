import { ROOT, read, resetRoot, wait } from './setup.js';
import { test, describe, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import * as S from '../server/store.js';
import * as H from '../server/history/history.js';
import { apiHandlers } from '../server/api.js';
import { answer } from '../server/mcp/server.js';

const flipbook = apiHandlers();
const handler = flipbook.handle;
after(() => flipbook.close());

function api(method, url, body) {
  const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]);
  Object.assign(req, { method, url, headers: { host: 'localhost' } });
  return new Promise((resolve) => {
    const res = {
      statusCode: 200,
      setHeader: () => {},
      end: (text) => resolve({ status: res.statusCode, body: text ? JSON.parse(text) : null }),
    };
    handler(req, res, () => resolve({ status: 404, body: null }));
  });
}

let nextId = 1;
async function tool(name, args = {}) {
  const out = await answer({ jsonrpc: '2.0', id: nextId++, method: 'tools/call', params: { name, arguments: args } });
  assert.ok(out.result, `${name} answered ${JSON.stringify(out.error)}`);
  const text = out.result.content.find((c) => c.type === 'text').text;
  assert.notEqual(out.result.isError, true, text);
  return text;
}

const steps = () => S.readJson(path.join(ROOT, 'runs', '.history', 'index.json'), { entries: [] }).entries.length;
const bg = () => JSON.parse(read('tokens.json')).color.bg.$value;
const tokensWith = (value) => ({ ...S.getTokens().raw, color: { ...S.getTokens().raw.color, bg: { $value: value, $type: 'color' } } });

beforeEach(() => {
  resetRoot();
  S.forget();
});

describe('who goes into the undo history', () => {
  test('the agent\'s tools write the files and add no undo step, and their answers promise no Undo', async () => {
    const answers = [
      await tool('flipbook_set_tokens', { patch: { set: { 'color.bg': { $value: '#fafafa', $type: 'color' } } } }),
      await tool('flipbook_rules', { action: 'add', title: 'Calm motion', rule: 'Keep motion short.', said: 'keep the motion calm' }),
      await tool('flipbook_rules', { action: 'change', id: 'calm-motion', rule: 'Keep motion short and soft.', said: 'soft too' }),
      await tool('flipbook_rules', { action: 'remove', id: 'calm-motion' }),
      await tool('flipbook_rules', { action: 'replace', rules: S.getStandards().slice(0, 1), leaveOut: S.getStandards().slice(1).map((r) => r.id) }),
      await tool('flipbook_start_round', { kind: 'component', name: 'Ticket', brief: 'A support ticket card.', count: 1 }),
    ];
    fs.writeFileSync(path.join(ROOT, 'product.md'), '# Ledgerly\n\nBookkeeping for small studios.\n');
    assert.equal(bg(), '#fafafa');
    assert.deepEqual(S.getStandards().map((r) => r.id), ['focus-visible']);
    assert.match(read('product.md'), /Ledgerly/);
    assert.ok(fs.existsSync(path.join(ROOT, 'components', 'Ticket', 'spec.json')));
    assert.equal(steps(), 0);
    assert.equal(H.history().canUndo, false);
    for (const text of answers) assert.doesNotMatch(text, /undo/i);
  });

  test('the person\'s changes in the app are undo steps', async () => {
    assert.equal((await api('PUT', '/api/product', { product: 'Mine.' })).status, 200);
    assert.equal(steps(), 1);
    assert.equal((await api('PUT', '/api/tokens', { raw: { ...S.getTokens().raw, brand: { main: { $value: '#123456', $type: 'color' } } }, note: 'added' })).status, 200);
    assert.equal(steps(), 2);
    H.undo();
    assert.equal(S.getTokens().flat.some((t) => t.path === 'brand.main'), false);
  });
});

describe('an agent write that fails halfway', () => {
  test('is put back whole and adds no undo step', async () => {
    const was = read('tokens.json');
    await assert.rejects(H.atomically(() => {
      S.saveTokens(tokensWith('#000000'));
      S.saveProduct('Half.');
      throw new Error('stopped');
    }), /stopped/);
    assert.equal(read('tokens.json'), was);
    assert.equal(fs.existsSync(path.join(ROOT, 'product.md')), false);
    assert.equal(steps(), 0);
  });
});

describe('a step of the person, then a change of the agent', () => {
  test('Undo refuses when the agent changed the same file since, and changes nothing', async () => {
    await api('PUT', '/api/tokens', { raw: tokensWith('#eeeeee') });
    await tool('flipbook_set_tokens', { patch: { set: { 'color.accent': { $value: '#ff0000', $type: 'color' } } } });
    const agents = read('tokens.json');
    assert.throws(() => H.undo(), (e) => e.status === 409 && /tokens\.json changed since, outside the undo history \(your agent/.test(e.message) && /nothing was changed/.test(e.message));
    assert.equal(read('tokens.json'), agents);
    assert.equal(H.history().canUndo, true, 'the step stays, for after the agent puts the file back');
  });

  test('Undo still takes back the person\'s step when the agent changed other files', async () => {
    await api('PUT', '/api/product', { product: 'Mine.' });
    await tool('flipbook_set_tokens', { patch: { set: { 'color.bg': { $value: '#fafafa', $type: 'color' } } } });
    H.undo();
    assert.equal(fs.existsSync(path.join(ROOT, 'product.md')), false);
    assert.equal(bg(), '#fafafa', 'the agent\'s change stays');
  });

  test('Redo refuses when the agent changed the file after the Undo', async () => {
    await api('PUT', '/api/tokens', { raw: tokensWith('#eeeeee') });
    H.undo();
    assert.equal(bg(), '#ffffff');
    await tool('flipbook_set_tokens', { patch: { set: { 'color.bg': { $value: '#fafafa', $type: 'color' } } } });
    assert.equal(H.history().canRedo, true, 'an agent change does not clear the redo');
    assert.throws(() => H.redo(), (e) => e.status === 409 && /Can't redo/.test(e.message));
    assert.equal(bg(), '#fafafa');
  });
});

describe('undoing a rename after the round moved on', () => {
  const round = async (args = { count: 2 }) => {
    const { runId } = JSON.parse(await tool('flipbook_start_round', { kind: 'component', name: 'Ticket', brief: 'A support ticket card.', ...args }));
    const run = S.getStoredRun(runId);
    for (const v of run.variants) {
      const dir = S.variantDir(runId, v.id);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'Ticket.tsx'), 'export const Ticket = () => <b>Hi</b>;\n');
      Object.assign(v, { status: 'ready', codeHash: S.codeHash(S.readCode(dir)), agentWrites: 1 });
    }
    S.saveStoredRun(run);
    return runId;
  };
  const rename = async (to = 'Pass') => assert.equal((await api('POST', '/api/artifact/rename', { kind: 'component', name: 'Ticket', to })).status, 200);
  const step = async (which) => {
    const { status, body } = await api('POST', `/api/history/${which}`, {});
    return status === 200 ? 'ok' : `${status} ${body.error}`;
  };

  test('a check Flipbook stored since does not block it, twice over', async () => {
    const id = await round();
    await rename();
    await api('PUT', '/api/tokens', { raw: tokensWith('#eeeeee') });
    const run = S.getStoredRun(id);
    Object.assign(run.variants[0], { checked: 'x', checkedTokens: 'y', shape: { a: 1 }, contentWidths: [1], warnings: [{ file: S.RENDERED, rule: 'overflow', text: 'Wide' }] });
    S.saveStoredRun(run);
    assert.deepEqual([await step('undo'), await step('undo')], ['ok', 'ok']);
    assert.equal(S.getStoredRun(id).name, 'Ticket');
    assert.equal(await step('redo'), 'ok');
  });

  test('a pick made since does not block it, and stays', async () => {
    const id = await round({ decisions: [{ name: 'Layout', options: 2 }, { name: 'Header', options: 2 }] });
    await rename();
    assert.equal((await api('POST', '/api/round-choice', { runId: id, decision: 1, variant: '1a' })).status, 200);
    assert.equal((await api('POST', '/api/round-note', { runId: id, variant: '1a', note: 'Smaller' })).status, 200);
    const { chosen } = S.getStoredRun(id);
    assert.equal(await step('undo'), 'ok');
    assert.deepEqual([S.getStoredRun(id).name, S.getStoredRun(id).chosen], ['Ticket', chosen]);
    assert.equal(await step('redo'), 'ok');
    assert.deepEqual([S.getStoredRun(id).name, S.getStoredRun(id).chosen, S.getStoredRun(id).yourNotes], ['Pass', chosen, { '1a': 'Smaller' }]);
  });

  test('the agent\'s new code still blocks it', async () => {
    const id = await round();
    await rename();
    const run = S.getStoredRun(id);
    run.variants[0].codeHash = 'new';
    S.saveStoredRun(run);
    assert.match(await step('undo'), /^409/);
  });

  test('Redo does not take an item away from under a round the agent started since', async () => {
    const id = await round();
    assert.equal((await api('POST', '/api/dismiss', { runId: id })).status, 200);
    await wait(5);
    const next = await round();
    assert.equal(await step('undo'), 'ok');
    assert.match(await step('redo'), new RegExp(`^409 .*${next}`));
    assert.ok(fs.existsSync(path.join(ROOT, 'components', 'Ticket', 'spec.json')));
  });

  test('an item deleted with its rounds left can be put back and deleted again', async () => {
    await round();
    assert.equal((await api('POST', '/api/artifact/delete', { kind: 'component', name: 'Ticket' })).status, 200);
    assert.deepEqual([await step('undo'), await step('redo')], ['ok', 'ok']);
  });
});
