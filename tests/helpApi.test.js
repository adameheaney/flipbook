import { resetRoot, ROOT, TMP, TOKENS } from './setup.js';
import { test, describe, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as S from '../server/store.js';
import { iconsReady } from '../server/checks/lint.js';
import { answer } from '../server/mcp/server.js';
import { TOOLS, instructions as instructionsText, callTool } from '../server/mcp/tools.js';
import { manual } from '../server/mcp/guide.js';
import { DESIGN_FORMAT } from '../server/rounds/context.js';
import { agentText, briefPreview, PREVIEW_BRIEF } from '../server/helpApi.js';
import { recordCall, loggedCall, activityList, activityCall, clearCalls, summarize, setCallEvents, LOG_MAX, RESULT_MAX, ARGS_MAX } from '../server/mcp/agentLog.js';
import { openWorkspace } from '../server/workspace.js';

before(async () => {
  resetRoot();
  await iconsReady;
});

const listFiles = (dir) => {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { recursive: true }).map(String).sort();
};

describe('what the agent is told', () => {
  const hello = async () => (await answer({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } })).result.instructions;

  test('the Help page shows exactly what the agent gets', async () => {
    const { instructions, tools, format } = agentText();
    assert.equal(instructions, instructionsText());
    assert.equal(await hello(), instructions);
    assert.equal(format, manual());
    assert.equal(format, DESIGN_FORMAT);
    assert.deepEqual(tools.map((t) => t.name), TOOLS.map((t) => t.name));
  });

  test('it also shows what a tokens round sends', async () => {
    const { tokenManual } = await import('../server/mcp/guide.js');
    const { tokens } = agentText();
    assert.equal(tokens, tokenManual());
    assert.equal((await callTool('flipbook_guide', { topic: 'tokens' })).content[0].text, tokens);
  });

  test('the size of the tools is the size of what tools/list sends', async () => {
    const { tools, toolsChars } = agentText();
    const sent = (await answer({ jsonrpc: '2.0', id: 1, method: 'tools/list' })).result.tools;
    assert.deepEqual(tools, sent);
    assert.equal(toolsChars, JSON.stringify(sent).length);
  });

  test('it stays short', () => {
    const { instructions, tools, format } = agentText();
    assert.ok(instructions.length < 1000, `the instructions are ${instructions.length} characters`);
    for (const t of tools) assert.ok(t.description.length <= 320, `${t.name} is ${t.description.length} characters`);
    assert.ok(format.length < 5000, `the format is ${format.length} characters`);
    assert.doesNotMatch(instructions + format, /manual|design taste|canvas checklist/i);
    assert.doesNotMatch(instructions + format + tools.map((t) => t.description).join(''), /\u2014/);
  });
});

describe('the brief preview', () => {
  test('builds the brief for an item without starting a round or writing a file', () => {
    S.createArtifact('component', 'PreviewButton', 'A button for the preview test.');
    const before = listFiles(ROOT);
    const out = briefPreview({ kind: 'component', name: 'PreviewButton' });
    assert.equal(out.kind, 'component');
    assert.equal(out.name, 'PreviewButton');
    assert.ok(out.text.includes(PREVIEW_BRIEF));
    assert.ok(out.text.includes('PreviewButton'));
    assert.equal(out.chars, out.text.length);
    assert.ok(out.note && !out.note.includes('\n'));
    assert.deepEqual(listFiles(ROOT), before);
    assert.equal(S.listAllRuns().length, 0);
  });

  test('refuses an unknown kind, a bad name and a missing item', () => {
    assert.throws(() => briefPreview({ kind: 'banana', name: 'PreviewButton' }), (e) => e.status === 400);
    assert.throws(() => briefPreview({ kind: 'component', name: 'not a name' }), (e) => e.status === 400);
    assert.throws(() => briefPreview({ kind: 'component', name: 'NoSuchThing' }), (e) => e.status === 404);
    assert.throws(() => briefPreview({ kind: 'scene', name: 'PreviewButton' }), (e) => e.status === 404);
  });
});

describe('switching workspace', () => {
  test('forgets the calls made in the one before', () => {
    clearCalls();
    recordCall({ tool: 'flipbook_overview', args: {}, result: { content: [{ type: 'text', text: 'x' }] }, ms: 1 });
    assert.equal(activityList().calls.length, 1);
    const other = path.join(TMP, 'other-workspace');
    fs.mkdirSync(other, { recursive: true });
    openWorkspace(other);
    assert.equal(activityList().calls.length, 0);
  });
});

describe('the call log', () => {
  const ok = (text) => ({ content: [{ type: 'text', text }] });

  test('keeps the last calls, newest first, and forgets the oldest', () => {
    clearCalls();
    for (let i = 0; i < LOG_MAX + 5; i++) recordCall({ tool: 'flipbook_overview', args: { n: i }, result: ok(`r${i}`), ms: 1 });
    const { calls, max } = activityList();
    assert.equal(max, LOG_MAX);
    assert.equal(calls.length, LOG_MAX);
    assert.equal(activityCall(calls[0].id).args.n, LOG_MAX + 4);
    assert.equal(activityCall(calls.at(-1).id).args.n, 5);
    assert.ok(!('args' in calls[0]) && !('result' in calls[0]));
    assert.equal(new Set(calls.map((c) => c.id)).size, calls.length);
  });

  test('records an error result and a thrown error with their text', () => {
    clearCalls();
    recordCall({ tool: 'flipbook_read', args: {}, result: { isError: true, content: [{ type: 'text', text: 'Say what to read.' }] }, ms: 2 });
    recordCall({ tool: 'flipbook_checks', args: {}, error: new Error('boom'), ms: 3 });
    const [thrown, failed] = activityList().calls;
    assert.equal(failed.ok, false);
    assert.equal(failed.error, 'Say what to read.');
    assert.equal(thrown.ok, false);
    assert.equal(thrown.error, 'boom');
    assert.throws(() => activityCall('nope'), (e) => e.status === 404);
  });

  test('caps a stored result but counts all of it', () => {
    clearCalls();
    const big = 'x'.repeat(RESULT_MAX + 10);
    const call = recordCall({ tool: 'flipbook_guide', args: {}, result: ok(big), ms: 1 });
    assert.equal(call.resultChars, big.length);
    assert.equal(activityCall(call.id).result.length, RESULT_MAX);
  });

  test('sums up the arguments in one short line, never the code', () => {
    const line = summarize('flipbook_start_round', { kind: 'component', name: 'Button', count: 3, flavors: ['editorial'], brief: 'A button '.repeat(40) });
    assert.ok(line.startsWith('component Button, 3 variants, flavors: editorial'));
    assert.ok(line.length <= 120);
    const write = summarize('flipbook_write_variant', { runId: 'r1', variant: 'a', notes: 'A flat button with a quiet hover.' });
    assert.match(write, /notes, 33 chars/);
    assert.doesNotMatch(summarize('flipbook_write_variant', { runId: 'r1', variant: 'a' }), /notes/);
  });

  test('every tools/call through the MCP server is logged and announced', async () => {
    clearCalls();
    const sent = [];
    setCallEvents(() => ({ broadcast: (e) => sent.push(e) }));
    try {
      await answer({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'flipbook_guide', arguments: { topic: 'formats' } } });
      const [call] = activityList().calls;
      assert.equal(call.tool, 'flipbook_guide');
      assert.equal(call.ok, true);
      assert.equal(call.summary, 'topic formats');
      assert.ok(call.resultChars > 0);
      assert.deepEqual(sent, [{ agentCall: { id: call.id } }]);
    } finally {
      setCallEvents(null);
    }
  });

  test('names the round of a call from its runId argument, or from the first block of a start_round answer', () => {
    clearCalls();
    const started = {
      content: [
        { type: 'text', text: JSON.stringify({ runId: 'r-start', kind: 'component', name: 'Button', variants: ['a'], next: 'Write the variant.' }, null, 2) },
        { type: 'text', text: 'The brief: a button for the round.' },
        { type: 'text', text: '\n\n=== The designer\'s manual ===\n\n{ "runId": "not-this-one" }' },
      ],
    };
    const start = recordCall({ tool: 'flipbook_start_round', args: { kind: 'component', name: 'Button' }, result: started, ms: 1 });
    const write = recordCall({ tool: 'flipbook_write_variant', args: { runId: 'r-write', variant: 'a' }, result: ok(JSON.stringify({ runId: 'other' })), ms: 1 });
    const plain = recordCall({ tool: 'flipbook_overview', args: {}, result: ok('Not JSON at all'), ms: 1 });
    const thrown = recordCall({ tool: 'flipbook_checks', args: { runId: 'r-thrown' }, error: new Error('boom'), ms: 1 });
    assert.equal(start.runId, 'r-start');
    assert.equal(write.runId, 'r-write');
    assert.equal('runId' in plain, false);
    assert.equal(thrown.runId, 'r-thrown');
    const listedCalls = Object.fromEntries(activityList().calls.map((c) => [c.tool, c]));
    assert.equal(listedCalls.flipbook_start_round.runId, 'r-start');
    assert.equal(listedCalls.flipbook_write_variant.runId, 'r-write');
    assert.equal(activityCall(start.id).runId, 'r-start');
  });

  test('a real flipbook_start_round through the MCP server is logged with its round', async () => {
    clearCalls();
    S.saveTokens(TOKENS);
    const out = await answer({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'flipbook_start_round', arguments: { kind: 'component', name: 'LoggedRound', brief: 'A card for the log test.', count: 1, description: 'A card.' } } });
    const blocks = out.result.content;
    assert.ok(blocks.length >= 2);
    const runId = JSON.parse(blocks[0].text).runId;
    assert.ok(runId);
    const [call] = activityList().calls;
    assert.equal(call.tool, 'flipbook_start_round');
    assert.equal(call.runId, runId);
  });

  test('clips arguments too large to keep, with a note', () => {
    clearCalls();
    const small = recordCall({ tool: 'flipbook_write_variant', args: { runId: 'r1', reply: 'short' }, result: ok('done'), ms: 1 });
    assert.deepEqual(activityCall(small.id).args, { runId: 'r1', reply: 'short' });
    const reply = 'y'.repeat(ARGS_MAX + 50);
    const big = recordCall({ tool: 'flipbook_write_variant', args: { runId: 'r1', variant: 'a', reply }, result: ok('done'), ms: 1 });
    const stored = activityCall(big.id).args;
    assert.equal(typeof stored, 'string');
    assert.ok(stored.length < ARGS_MAX + 200);
    assert.ok(stored.startsWith('{"runId":"r1"'));
    assert.match(stored, new RegExp(`Clipped: the arguments were ${JSON.stringify({ runId: 'r1', variant: 'a', reply }).length} characters`));
    assert.match(big.summary, /round r1, variant A/);
  });

  test('a log that fails to record never turns a good call into an error or records it twice', async () => {
    clearCalls();
    const args = { get kind() { throw new Error('cannot read'); } };
    const result = ok('fine');
    assert.equal(await loggedCall('flipbook_overview', args, async () => result), result);
    assert.equal(activityList().calls.length, 0);
    await assert.rejects(loggedCall('flipbook_overview', args, async () => { throw new Error('real failure'); }), /real failure/);
    assert.equal(activityList().calls.length, 0);
  });
});

describe('the other brief stays short', () => {
  test('the tokens round manual', async () => {
    const { tokenManual } = await import('../server/mcp/guide.js');
    const tokens = tokenManual();
    assert.ok(tokens.length < 2500, `the tokens manual is ${tokens.length} characters`);
    assert.match(tokens, /tokens\.json[^]*showcase\.txt[^]*notes, an argument of flipbook_write_variant/);
    assert.doesNotMatch(tokens, /\u2014/);
  });
});
