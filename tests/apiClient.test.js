import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { api, getWorkspace } from '../src/api.ts';

function fakeFetch() {
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push(`${init.method || 'GET'} ${url}`);
    await new Promise((r) => setTimeout(r, 20));
    return new Response(JSON.stringify({ n: calls.length }), { status: 200, headers: { 'Content-Type': 'application/json', ETag: `"e${calls.length}"` } });
  };
  return calls;
}

describe('api(): GETs on their way are shared', () => {
  test('two views asking for the same thing at once send one request and get the same answer', async () => {
    const calls = fakeFetch();
    const [a, b, c] = await Promise.all([api('GET', 'workspace'), api('GET', 'workspace'), api('GET', 'providers')]);
    assert.equal(calls.filter((c) => c.endsWith('/api/workspace')).length, 1);
    assert.equal(a, b, 'the very same object');
    assert.notEqual(a, c);
  });

  test('once it is answered, the next GET asks again', async () => {
    const calls = fakeFetch();
    await api('GET', 'history');
    await api('GET', 'history');
    assert.equal(calls.length, 2);
  });

  test('changes are never shared', async () => {
    const calls = fakeFetch();
    await Promise.all([api('POST', 'approve', { runId: 'r', variant: 'a' }), api('POST', 'approve', { runId: 'r', variant: 'a' })]);
    assert.equal(calls.length, 2);
  });

  test('a failed GET is not kept: the next one tries again', async () => {
    let n = 0;
    globalThis.fetch = async () => {
      n += 1;
      return n === 1 ? new Response(JSON.stringify({ error: 'down' }), { status: 500 }) : new Response(JSON.stringify({ ok: true }), { status: 200 });
    };
    await assert.rejects(() => api('GET', 'overview'), /down/);
    assert.deepEqual(await api('GET', 'overview'), { ok: true });
  });
});

describe('getWorkspace(): once per page', () => {
  test('asked once however many views want it, also one after another', async () => {
    const calls = fakeFetch();
    const a = await getWorkspace();
    const b = await getWorkspace();
    await Promise.all([getWorkspace(), getWorkspace()]);
    assert.equal(calls.filter((c) => c.endsWith('/api/workspace')).length, 1);
    assert.equal(a, b);
  });
});
