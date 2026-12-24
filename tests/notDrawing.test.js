import { put, resetRoot } from './setup.js';
import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../server/store.js';
import * as T from '../server/mcp/tools.js';
import { setAgentEvents } from '../server/mcp/agentState.js';

beforeEach(() => setAgentEvents({ count: () => 1, broadcast() {} }));
after(() => setAgentEvents(null));

test('flipbook_checks says nothing draws, not that the design is at fault', async () => {
  resetRoot();
  S.createArtifact('component', 'Chip', 'A chip.');
  for (const [file, text] of [['Chip.tsx', 'export function Chip() { return null; }\n'], ['Chip.css', ''], ['Chip.demo.tsx', 'export default function Demo() { return null; }\n'], ['spec.json', { states: [{ id: 'default' }] }]]) put(`runs/t1/a/${file}`, text);
  S.saveRun({ id: 't1', kind: 'component', name: 'Chip', engine: 'agent', chat: 'c0', createdAt: new Date().toISOString(), picks: [], variants: [{ id: 'a', status: 'ready', warnings: [] }] });
  const started = Date.now();
  const answer = JSON.parse((await T.callTool('flipbook_checks', { runId: 't1' })).content[0].text);
  assert.ok(Date.now() - started < 4000, 'it does not wait for what cannot draw');
  assert.match(answer.note, /^Not rendered yet: a\. Nothing draws the designs now/);
  assert.match(answer.note, /not at fault: do not rewrite them/);
  assert.deepEqual(answer.variants[0].rendered, []);
  const { app } = JSON.parse((await T.callTool('flipbook_overview', {})).content[0].text);
  assert.match(app, /^open in 1 tab\(s\)\. Nothing draws designs now/);
});
