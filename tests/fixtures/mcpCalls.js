import '../setup.js';
import assert from 'node:assert/strict';
import { answer } from '../../server/mcp/server.js';
import { putSample } from './folder.js';

let nextId = 1;
export const rpc = (method, params) => answer({ jsonrpc: '2.0', id: nextId++, method, ...(params ? { params } : {}) });
export async function call(name, args = {}) {
  const out = await rpc('tools/call', { name, arguments: args });
  assert.ok(out.result, `tools/call ${name} answered ${JSON.stringify(out.error)}`);
  return out.result;
}
export const textOf = (result) => result.content.filter((c) => c.type === 'text').map((c) => c.text).join('\n');
export const jsonOf = (result) => JSON.parse(result.content.find((c) => c.type === 'text').text);

export const NOTE = 'A plain take for the test.';
export const writeSample = (runId, variant, name, index = 0, extra = {}) => {
  putSample(runId, variant, name, index);
  return call('flipbook_write_variant', { runId, variant, notes: NOTE, ...extra });
};
