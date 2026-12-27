import { resetRoot, read, put, ROOT, FLIPBOOK_DIR } from './setup.js';
import { test, describe, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import * as S from '../server/store.js';
import * as H from '../server/history/history.js';
import { iconsReady } from '../server/checks/lint.js';
import { putFolder, putSample, putTokens, emptyFolder } from './fixtures/folder.js';
import { sampleFiles } from './fixtures/sample.js';
import { answer, mcpMiddleware } from '../server/mcp/server.js';
import { TOOLS } from '../server/mcp/tools.js';
import * as V from '../server/versions.js';
import { HEADLESS_SHOT } from '../server/mcp/guide.js';
import { setHost } from '../server/host.js';
import { setSelection, getSelection, setAgentEvents, openInAppConfirmed, setChecker } from '../server/mcp/agentState.js';

before(async () => {
  resetRoot();
  await iconsReady;
});

let nextId = 1;
const rpc = (method, params) => answer({ jsonrpc: '2.0', id: nextId++, method, ...(params ? { params } : {}) });
async function call(name, args = {}) {
  const out = await rpc('tools/call', { name, arguments: args });
  assert.ok(out.result, `tools/call ${name} answered ${JSON.stringify(out.error)}`);
  return out.result;
}
const textOf = (result) => result.content.filter((c) => c.type === 'text').map((c) => c.text).join('\n');
const jsonOf = (result) => JSON.parse(result.content.find((c) => c.type === 'text').text);

const NOTE = 'A plain take for the test.';
const writeSample = (runId, variant, name, index = 0, extra = {}) => {
  putSample(runId, variant, name, index);
  return call('flipbook_write_variant', { runId, variant, notes: NOTE, ...extra });
};

describe('the protocol', () => {
  test('initialize agrees on a version it knows, and says who it is and how to work', async () => {
    const known = await rpc('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
    assert.equal(known.jsonrpc, '2.0');
    assert.equal(known.result.protocolVersion, '2025-03-26');
    assert.equal(known.result.serverInfo.name, 'flipbook');
    assert.ok(known.result.serverInfo.version);
    assert.ok(known.result.capabilities.tools);
    assert.match(known.result.instructions, /flipbook_overview/);
    const unknown = await rpc('initialize', { protocolVersion: '1999-01-01' });
    assert.equal(unknown.result.protocolVersion, '2025-06-18');
  });

  test('a notification gets no answer', async () => {
    assert.equal(await answer({ jsonrpc: '2.0', method: 'notifications/initialized' }), null);
    assert.equal(await answer({ jsonrpc: '2.0', id: null, method: 'notifications/cancelled' }), null);
  });

  test('an unknown method is -32601, and a message that is not JSON-RPC is -32600', async () => {
    const out = await rpc('nothing/here');
    assert.equal(out.error.code, -32601);
    assert.equal((await answer({ id: 1, method: 'ping' })).error.code, -32600);
    assert.deepEqual((await rpc('ping')).result, {});
  });

  test('tools/list lists every tool with an input schema, and nothing of how it runs', async () => {
    const { tools } = (await rpc('tools/list')).result;
    assert.deepEqual(tools.map((t) => t.name), TOOLS.map((t) => t.name));
    assert.ok(tools.length >= 10);
    for (const t of tools) {
      assert.equal(t.inputSchema?.type, 'object', t.name);
      assert.ok(t.description, t.name);
      assert.equal('run' in t, false, t.name);
    }
    assert.ok(!tools.some((t) => t.name === 'flipbook_screenshot'), 'the agent takes its own screenshots of the view page');
  });

  test('calling a tool that does not exist is an error', async () => {
    const out = await rpc('tools/call', { name: 'flipbook_nothing', arguments: {} });
    assert.equal(out.error.code, -32602);
    assert.match(out.error.message, /flipbook_nothing/);
  });
});

describe('the tools', () => {
  let runId = '';

  test('flipbook_overview lists the items of the workspace and says the app is not open', async () => {
    S.createArtifact('component', 'Pill', 'A pill.');
    const out = jsonOf(await call('flipbook_overview'));
    assert.equal(out.workspace.root, ROOT);
    assert.ok(out.items.components.some((line) => line.startsWith('Pill (draft): A pill.')));
    assert.match(out.app, /^not open/);
    assert.ok(out.rules.some((r) => r.id === 'focus-visible'));
    assert.equal(out.tokens.count, S.getTokens().flat.length);
  });

  test('flipbook_start_round creates a new component and a round the agent writes', async () => {
    const result = await call('flipbook_start_round', { kind: 'component', name: 'Ticket', brief: 'A support ticket card.', count: 2, description: 'One support ticket.' });
    assert.notEqual(result.isError, true, textOf(result));
    const out = jsonOf(result);
    assert.equal(out.created, true);
    assert.deepEqual(out.variants, ['a', 'b']);
    const [, brief, sent] = result.content;
    assert.ok(brief.text.length > 100, 'the brief follows the answer');
    assert.match(out.brief, /then how to write a variant/);
    const manual = (await call('flipbook_guide')).content[0];
    assert.equal(sent.text, manual.text, 'how to write a variant comes with the first round');
    assert.match(manual.text, /^How to write a variant/);
    assert.doesNotMatch(brief.text, /Reply now|=== VARIANT/, 'the brief asks for tool calls, not one reply');
    assert.match(brief.text, /Now write the 2 variants of "Ticket": write each one's files in its folder, then call flipbook_write_variant, and again after each change\./);
    assert.ok(fs.existsSync(path.join(ROOT, 'components', 'Ticket', 'spec.json')));
    runId = out.runId;
    const run = S.getRun(runId);
    assert.equal(run.engine, 'agent');
    assert.deepEqual(run.variants.map((v) => v.status), ['generating', 'generating']);
  });

  test('flipbook_start_round names the approved scenes that show each option of a component', async () => {
    put('components/Stub/Stub.tsx', 'export const Stub = () => <i />;\n');
    put('components/Stub/spec.json', { name: 'Stub', kind: 'component', status: 'approved' });
    put('pages/Door/Door.tsx', "import { Stub } from '@ds/Stub/Stub';\nexport const Door = () => <Stub />;\n");
    put('pages/Door/spec.json', { name: 'Door', kind: 'page', status: 'approved' });
    const stub = await call('flipbook_start_round', { kind: 'component', name: 'Stub', brief: 'Bigger.', count: 1, fromCurrent: true });
    const door = await call('flipbook_start_round', { kind: 'page', name: 'Door', brief: 'Bigger.', count: 1, fromCurrent: true });
    const said = textOf(stub);
    assert.match(said, /inside these approved scenes that use Stub[^"]*: Door\. Start no scene round/);
    assert.doesNotMatch(textOf(door), /inScenes/);
    assert.doesNotMatch(said, /flipbook_screenshot in:/, 'only where Flipbook can take pictures');
    const off = setHost({ shoot: async () => ({}) });
    const again = await call('flipbook_start_round', { kind: 'component', name: 'Stub', brief: 'Smaller.', count: 1, fromCurrent: true });
    off();
    assert.match(jsonOf(again).inScenes, /To see one yourself, give flipbook_screenshot in: "Door"\.$/);
    for (const r of [stub, door, again]) fs.rmSync(path.join(ROOT, 'runs', jsonOf(r).runId), { recursive: true });
    for (const d of ['components/Stub', 'pages/Door']) fs.rmSync(path.join(ROOT, d), { recursive: true });
  });

  test('flipbook_start_round takes flavors, refuses requirements, and always sends how to write a variant', async () => {
    const overview = jsonOf(await call('flipbook_overview'));
    const flavors = Object.values(overview.flavors.groups).flat();
    assert.ok(flavors.length > 3);
    const two = flavors.slice(0, 2);
    const result = await call('flipbook_start_round', { kind: 'component', name: 'Flavored', brief: 'A quote block.', flavors: two });
    assert.notEqual(result.isError, true, textOf(result));
    const out = jsonOf(result);
    assert.equal(out.variants.length, 2, 'two flavors and no count: one variant each');
    assert.equal(result.content.length, 3, 'the brief, then how to write a variant');
    assert.match(result.content[2].text, /^How to write a variant\n/);
    const run = S.getRun(out.runId);
    assert.deepEqual(run.flavors.map((f) => f.id), two);
    assert.equal(run.constraints, undefined);
    const old = await call('flipbook_start_round', { kind: 'component', name: 'Flavored', brief: 'x', requirements: ['narrow'] });
    assert.equal(old.isError, true);
    assert.match(textOf(old), /flipbook_guide topic "rules"/);
    const bad = await call('flipbook_start_round', { kind: 'component', name: 'Flavored', brief: 'x', flavors: ['no-such-flavor'] });
    assert.equal(bad.isError, true);
    const guide = textOf(await call('flipbook_guide', { topic: 'flavors', ids: [two[0]] }));
    assert.match(guide, new RegExp(`\\(${two[0]}\\)`));
  });

  test('flipbook_start_round takes libraries and references beside flavors, three directions at most', async () => {
    const { FLAVORS: flavors } = await import('../server/directions/flavorData.js');
    const { LIBRARIES } = await import('../server/directions/libraryData.js');
    const { REFERENCES } = await import('../server/directions/referenceData.js');
    const libraries = LIBRARIES;
    const references = REFERENCES;
    const result = await call('flipbook_start_round', { kind: 'component', name: 'Directed', brief: 'A playlist row.', references: [references[0].id], libraries: [libraries[0].id], flavors: [flavors[0].id], haveManual: true });
    assert.notEqual(result.isError, true, textOf(result));
    const out = jsonOf(result);
    assert.equal(out.variants.length, 3, 'three directions and no count: one variant each');
    assert.deepEqual(out.directions, [`${flavors[0].name} (flavor)`, `${libraries[0].name} (library)`, `${references[0].name} (reference)`]);
    const run = S.getRun(out.runId);
    assert.deepEqual(run.flavors.map((f) => f.id), [flavors[0].id, libraries[0].id, references[0].id]);
    assert.deepEqual(run.flavors.map((f) => f.type), [undefined, 'library', 'reference']);
    assert.match(result.content[1].text, /## Directions/);
    const many = await call('flipbook_start_round', { kind: 'component', name: 'Directed', brief: 'x', flavors: flavors.slice(0, 3).map((f) => f.id), libraries: [libraries[0].id] });
    assert.equal(many.isError, true);
    assert.match(textOf(many), /at most 3 directions/);
    const unknown = await call('flipbook_start_round', { kind: 'component', name: 'Directed', brief: 'x', libraries: ['no-such-library'], references: ['nor-this'] });
    assert.equal(unknown.isError, true);
    assert.match(textOf(unknown), /Unknown libraries: no-such-library; references: nor-this/);
  });

  test('flipbook_start_round takes patterns beside flavors: each variant gets both, and the count is the longer list', async () => {
    const { PATTERNS } = await import('../server/directions/patternData.js');
    const { FLAVORS: flavors } = await import('../server/directions/flavorData.js');
    const result = await call('flipbook_start_round', { kind: 'component', name: 'Moving', brief: 'A site menu.', patterns: [PATTERNS[0].name], flavors: [flavors[0].id, flavors[1].id], haveManual: true });
    assert.notEqual(result.isError, true, textOf(result));
    const out = jsonOf(result);
    assert.equal(out.variants.length, 2, 'two flavors and one pattern: two variants');
    assert.deepEqual(out.directions, [`${flavors[0].name} (flavor)`, `${flavors[1].name} (flavor)`, `${PATTERNS[0].name} (pattern)`]);
    assert.deepEqual(S.getRun(out.runId).flavors.map((f) => f.type), [undefined, undefined, 'pattern']);
    assert.ok(result.content[1].text.includes(`Variant A: ${flavors[0].name} with ${PATTERNS[0].name}.`));
    assert.match(result.content[1].text, /Build the motion with/);
    const many = await call('flipbook_start_round', { kind: 'component', name: 'Moving', brief: 'x', flavors: flavors.slice(0, 3).map((f) => f.id), patterns: [PATTERNS[0].id] });
    assert.match(textOf(many), /at most 3 directions/);
    const unknown = await call('flipbook_start_round', { kind: 'component', name: 'Moving', brief: 'x', patterns: ['no-such-pattern'] });
    assert.match(textOf(unknown), /Unknown patterns: no-such-pattern/);
  });

  test('flipbook_overview counts patterns, and flipbook_guide lists them with ids, uses and guidance', async () => {
    const { PATTERNS, PATTERN_USES } = await import('../server/directions/patternData.js');
    const { patterns } = jsonOf(await call('flipbook_overview'));
    assert.equal(patterns.count, PATTERNS.length);
    for (const use of Object.keys(patterns.uses)) assert.ok(PATTERN_USES.includes(use), use);
    assert.match(patterns.more, /flipbook_guide topic "patterns"/);
    const all = textOf(await call('flipbook_guide', { topic: 'patterns' }));
    for (const p of PATTERNS) {
      assert.ok(all.includes(`## ${p.name} (${p.id})`), p.id);
      assert.ok(all.includes(`uses: ${p.uses.join(', ')}`), p.id);
      if (p.guidance) assert.ok(all.includes(p.guidance), p.id);
    }
    assert.match(all, /gentle curve/);
    const one = textOf(await call('flipbook_guide', { topic: 'patterns', ids: [PATTERNS[0].id] }));
    assert.ok(one.includes(`(${PATTERNS[0].id})`));
    if (PATTERNS.length > 1) assert.ok(!one.includes(`(${PATTERNS[1].id})`), 'only the ids given');
    const typo = await call('flipbook_guide', { topic: 'patterns', ids: ['no-such-pattern-zz'] });
    assert.equal(typo.isError, true);
    assert.match(textOf(typo), /Unknown patterns: no-such-pattern-zz/);
  });

  test('flipbook_overview counts libraries and references instead of listing them', async () => {
    const { libraries, references } = jsonOf(await call('flipbook_overview'));
    const { LIBRARIES } = await import('../server/directions/libraryData.js');
    const { REFERENCES } = await import('../server/directions/referenceData.js');
    assert.equal(libraries.count, LIBRARIES.length);
    assert.equal(references.count, REFERENCES.length);
    assert.equal(Object.values(libraries.kinds).reduce((a, b) => a + b, 0), LIBRARIES.length);
    assert.equal(Object.values(references.groups).reduce((a, b) => a + b, 0), REFERENCES.length);
    assert.match(libraries.more, /flipbook_guide topic "libraries"/);
    const text = JSON.stringify({ libraries, references });
    assert.ok(!text.includes(LIBRARIES[0].line) && !text.includes(REFERENCES[0].line), 'no built-in entry is listed');
  });

  test('flipbook_guide lists libraries and references by id, and gives the full guidance of the ids given', async () => {
    const { LIBRARIES: libraries } = await import('../server/directions/libraryData.js');
    const { REFERENCES: references } = await import('../server/directions/referenceData.js');
    const lib = textOf(await call('flipbook_guide', { topic: 'libraries', ids: [libraries[0].id] }));
    assert.match(lib, /not a package to install/);
    assert.ok(lib.includes(`## ${libraries[0].name} (${libraries[0].id})`));
    assert.match(lib, /license: /);
    assert.match(lib, /Read more:\n- .+: https:\/\//);
    if (libraries.length > 1) assert.ok(!lib.includes(`(${libraries[1].id})`), 'only the ids given');
    const refs = textOf(await call('flipbook_guide', { topic: 'references' }));
    for (const r of references) assert.ok(refs.includes(`- ${r.id}: ${r.name}.`), r.id);
    assert.ok(!refs.includes(references[0].guidance), 'the list has no full guidance');
    assert.match(refs, /never its logo/);
    const byName = textOf(await call('flipbook_guide', { topic: 'references', ids: [references[0].name] }));
    assert.ok(byName.includes(references[0].guidance));
  });

  test('flipbook_guide names unknown ids instead of answering with everything', async () => {
    const typo = await call('flipbook_guide', { topic: 'references', ids: ['spotifyy-typo-zz'] });
    assert.equal(typo.isError, true);
    assert.match(textOf(typo), /Unknown references: spotifyy-typo-zz/);
    const wrongTopic = await call('flipbook_guide', { topic: 'flavors', ids: ['no-such-flavor-zz'] });
    assert.equal(wrongTopic.isError, true);
    assert.match(textOf(wrongTopic), /Unknown flavors: no-such-flavor-zz/);
  });

  test('flipbook_start_round needs a brief', async () => {
    const result = await call('flipbook_start_round', { kind: 'component', name: 'Ticket', brief: '  ' });
    assert.equal(result.isError, true);
  });

  test('a brief too long to send with the format asks the agent to call flipbook_guide', async () => {
    const result = await call('flipbook_start_round', { kind: 'component', name: 'LongBrief', brief: 'A card. '.repeat(6000), count: 1 });
    assert.notEqual(result.isError, true, textOf(result));
    const out = jsonOf(result);
    assert.equal(result.content.length, 2, 'only the answer and the brief');
    assert.match(out.brief, /Call flipbook_guide for how to write a variant before you write/);
  });

  test('flipbook_write_variant reads a well-formed reply and the variant is ready, with its lint', async () => {
    const result = await writeSample(runId, 'a', 'Ticket', 0, { plan: 'A: Plain: a flat card. Leads with: density.\nB: Raised: a lifted card. Leads with: depth.' });
    assert.notEqual(result.isError, true, textOf(result));
    const out = jsonOf(result);
    assert.equal(out.status, 'ready');
    assert.ok(Array.isArray(out.lint));
    const run = S.getRun(runId);
    assert.equal(run.variants[0].status, 'ready');
    assert.equal(run.variants[1].status, 'generating');
    assert.equal(run.plan?.[0]?.name, 'Plain');
    for (const f of ['Ticket.tsx', 'Ticket.css', 'Ticket.demo.tsx', 'spec.json']) assert.ok(fs.existsSync(path.join(S.variantDir(runId, 'a'), f)), f);
    const again = jsonOf(await writeSample(runId, 'a', 'Ticket', 1));
    assert.equal(again.status, 'ready');
    assert.equal(S.getRun(runId).variants[0].agentWrites, 1);
    assert.equal(out.view, `http://127.0.0.1:5199/view/components/Ticket/round/${runId}/a`);
  });

  test('flipbook_overview gives the view page of each ready variant of an open round, and says what the address takes', async () => {
    const out = jsonOf(await call('flipbook_overview'));
    const round = out.recentRounds.find((r) => r.id === runId);
    assert.equal(round.variants.find((v) => v.id === 'a').view, `http://127.0.0.1:5199/view/components/Ticket/round/${runId}/a`);
    assert.equal(round.variants.find((v) => v.id === 'b').view, undefined, 'a variant not written yet has no page to see');
    assert.match(out.views.about, /theme=dark, width=<px>, state=<id> or shell=0/);
    assert.match(out.views.about, /flipbook_guide topic "screenshots"/);
    assert.equal(out.views.item, 'http://127.0.0.1:5199/view/<components|scenes|shells>/<Name>');
    assert.equal(out.views.variant, 'http://127.0.0.1:5199/view/<components|scenes|shells>/<Name>/round/<runId>/<variant>');
  });

  test('flipbook_open links only the ready variants of a round, by the round\'s own kind and name, and an item only when it has code', async () => {
    const round = textOf(await call('flipbook_open', { kind: 'page', name: 'Ticket', runId }));
    assert.ok(round.includes(`http://127.0.0.1:5199/view/components/Ticket/round/${runId}/a`), round);
    assert.ok(!round.includes(`/round/${runId}/b`), 'a variant not written yet has no page');
    assert.ok(!round.includes('/view/scenes/'), round);
    assert.equal(textOf(await call('flipbook_open', { runId })), round, 'its runId alone is enough');
    const item = textOf(await call('flipbook_open', { kind: 'component', name: 'Ticket' }));
    assert.ok(!item.includes('/view/'), `no approved code yet, so no page: ${item}`);
  });

  test('flipbook_guide topic "screenshots" gives the address, its options, the readiness contract and both ways to take one', async () => {
    const text = textOf(await call('flipbook_guide', { topic: 'screenshots' }));
    assert.match(text, /http:\/\/127\.0\.0\.1:5199\/view\/<components\|scenes\|shells>\/<Name>\/round\/<runId>\/<variant>/);
    for (const option of ['theme=dark', 'width=<px>', 'state=<id>', 'shell=0']) assert.ok(text.includes(option), option);
    assert.match(text, /data-ready="1"/);
    assert.match(text, /data-error/);
    assert.match(text, /full-page screenshot/);
    assert.ok(text.includes(HEADLESS_SHOT));
    assert.match(text, /without it, the page fills the window/);
    assert.match(text, /width=1440 for scenes and app shells, width=1180 for components \(light and dark\), and width=390/);
    assert.doesNotMatch(text, /\u2014/);
  });

  test('a missing file, a bad spec or a variant the round lacks is an error and saves nothing', async () => {
    const dir = emptyFolder(runId, 'b');
    const empty = await call('flipbook_write_variant', { runId, variant: 'b' });
    assert.equal(empty.isError, true);
    assert.match(textOf(empty), /is empty/);
    fs.writeFileSync(path.join(dir, 'Ticket.tsx'), 'export function Ticket() { return null; }\n');
    const missing = await call('flipbook_write_variant', { runId, variant: 'b' });
    assert.equal(missing.isError, true);
    assert.match(textOf(missing), /has no Ticket\.demo\.tsx/);
    putSample(runId, 'b', 'Ticket');
    fs.writeFileSync(path.join(dir, 'spec.json'), '{ not json');
    const badSpec = await call('flipbook_write_variant', { runId, variant: 'b' });
    assert.equal(badSpec.isError, true);
    assert.match(textOf(badSpec), /line 1, column 3, here: \{ not json/);
    assert.equal(S.getRun(runId).variants[1].status, 'generating');
    assert.equal((await call('flipbook_write_variant', { runId, variant: 'd' })).isError, true);
    assert.equal((await call('flipbook_write_variant', { runId, variant: 'z' })).isError, true);
  });

  test('flipbook_write_variant takes no reply', async () => {
    const out = await call('flipbook_write_variant', { runId, variant: 'b', reply: '=== FILE: Ticket.tsx ===\nx\n' });
    assert.equal(out.isError, true);
    assert.match(textOf(out), /^flipbook_write_variant takes no reply: /);
    assert.equal(S.getRun(runId).variants[1].status, 'generating');
  });

  test('flipbook_write_variant keeps a spec.json that writes undefined, and says where it was', async () => {
    const made = putSample(runId, 'a', 'Ticket');
    const dir = S.variantDir(runId, 'a');
    fs.writeFileSync(path.join(dir, 'spec.json'), JSON.stringify(made.spec, null, 2).replace('{', '{\n  "knobs": undefined,'));
    const out = await call('flipbook_write_variant', { runId, variant: 'a', notes: NOTE });
    assert.notEqual(out.isError, true, textOf(out));
    const answer = jsonOf(out);
    assert.equal(answer.status, 'ready');
    const fix = answer.lint.find((w) => w.rule === 'spec-undefined');
    assert.ok(fix, JSON.stringify(answer.lint));
    assert.match(fix.text, /knobs \(line 2 of spec\.json\)/);
  });

  test('a folder without the CSS is refused when the code imports it, and gets an empty one when it does not', async () => {
    const dir = S.variantDir(runId, 'a');
    putSample(runId, 'a', 'Ticket');
    const tsx = fs.readFileSync(path.join(dir, 'Ticket.tsx'), 'utf8');
    fs.rmSync(path.join(dir, 'Ticket.css'));
    const missing = await call('flipbook_write_variant', { runId, variant: 'a' });
    assert.match(tsx, /import '\.\/Ticket\.css'/);
    assert.equal(missing.isError, true);
    assert.match(textOf(missing), /Ticket\.tsx imports \.\/Ticket\.css, which the folder does not have/);
    fs.writeFileSync(path.join(dir, 'Ticket.tsx'), tsx.replace(/^import '\.\/Ticket\.css';\n/m, ''));
    assert.notEqual((await call('flipbook_write_variant', { runId, variant: 'a' })).isError, true);
    assert.ok(fs.existsSync(path.join(dir, 'Ticket.css')));
    assert.deepEqual(fs.readdirSync(dir).filter((f) => f.toLowerCase() === 'ticket.css'), ['Ticket.css']);
  });

  test('flipbook_read gives an item, a round and a variant as state, and refuses to read files', async () => {
    const item = jsonOf(await call('flipbook_read', { kind: 'component', name: 'Pill' }));
    assert.equal(item.kind, 'component');
    assert.equal(item.name, 'Pill');
    assert.ok(item.folder.endsWith('components/Pill'));
    assert.ok(Array.isArray(item.files));
    const round = jsonOf(await call('flipbook_read', { runId }));
    assert.deepEqual(Object.keys(round.folders), ['a', 'b']);
    assert.equal(round.folders.a, S.variantDir(runId, 'a').split(path.sep).join('/'));
    assert.ok(round.round && 'brief' in round && 'picks' in round && 'plan' in round);
    const v = jsonOf(await call('flipbook_read', { runId, variant: 'a' }));
    assert.equal(v.status, 'ready');
    assert.equal(v.notes, NOTE);
    assert.equal(v.folder, round.folders.a);
    assert.ok(v.files.includes('Ticket.tsx') && v.files.includes('spec.json'));
    assert.ok(Array.isArray(v.warnings));
    assert.equal(typeof v.checked, 'boolean');
    for (const what of ['tokens', 'rules', 'product', 'design-brief']) {
      const refused = await call('flipbook_read', { what });
      assert.equal(refused.isError, true, what);
      assert.match(textOf(refused), /Read the workspace files themselves/);
    }
    assert.equal((await call('flipbook_read', {})).isError, true);
  });

  test('flipbook_read of a name not there says the right kind or the closest name', async () => {
    S.createArtifact('shell', 'AppFrame', 'The frame.');
    S.createArtifact('component', 'Tooltip', 'A tip.');
    const wrongKind = await call('flipbook_read', { kind: 'scene', name: 'AppFrame' });
    assert.equal(wrongKind.isError, true);
    assert.equal(textOf(wrongKind), 'AppFrame is not a scene: it is an app shell. Read it with kind "shell".');
    const typo = await call('flipbook_read', { kind: 'component', name: 'Toltip' });
    assert.equal(textOf(typo), 'Toltip not found. If you meant the component Tooltip, read it with kind "component" and name "Tooltip"; a new item is made with flipbook_start_round.');
    const elsewhere = await call('flipbook_read', { kind: 'scene', name: 'Appframe' });
    assert.match(textOf(elsewhere), /If you meant the app shell AppFrame, read it with kind "shell" and name "AppFrame"/);
    S.createArtifact('component', 'Tab', 'A tab.');
    assert.match(textOf(await call('flipbook_read', { kind: 'component', name: 'Tag' })), /^Tag not found: no component/);
    assert.match(textOf(await call('flipbook_read', { kind: 'component', name: 'TAB' })), /If you meant the component Tab/);
    const none = await call('flipbook_read', { kind: 'component', name: 'Zebra' });
    assert.equal(textOf(none), 'Zebra not found: no component, scene or app shell has that name. flipbook_overview lists what the workspace has.');
    assert.notEqual((await call('flipbook_read', { kind: 'shell', name: 'AppFrame' })).isError, true);
  });

  test('flipbook_set_tokens takes the short forms a tokens round teaches, where the type is known', async () => {
    const before = read('tokens.json');
    const send = (patch) => call('flipbook_set_tokens', { patch });
    const at = (p) => p.split('.').reduce((n, k) => n[k], JSON.parse(read('tokens.json')));
    jsonOf(await send({ set: { 'color.bg': ['#fafafa', '#101012'], 'color.focus': ['#1d4ed8', '#93c5fd'], 'layer.overlay': 40 } }));
    assert.deepEqual([at('color.bg').$value, S.darkOf(at('color.bg')), at('color.bg').$type], ['#fafafa', '#101012', 'color']);
    assert.deepEqual([at('color.focus').$value, S.darkOf(at('color.focus')), at('color.focus').$type], ['#1d4ed8', '#93c5fd', 'color']);
    assert.deepEqual([String(at('layer.overlay').$value), at('layer.overlay').$type], ['40', 'number']);
    jsonOf(await send({ set: { 'color.bg': '#f5f5f5' } }));
    assert.deepEqual([at('color.bg').$value, S.darkOf(at('color.bg'))], ['#f5f5f5', '#101012'], 'a value alone leaves the dark value');
    const kept = read('tokens.json');
    for (const [set, why] of [[{ 'color.blue.950': ['#1d4ed8', '#93c5fd'], 'space.x': 4 }, /adds color\.blue\.950, space\.x as a value alone.*\$type/], [{ 'layer.overlay': ['1', '2'] }, /only a color or a shadow/], [{ 'color.bg': '16px' }, /not a color/], [{ 'color.bg': ' ' }, /empty value/], [{ 'color.bg': ['#fff', ''] }, /empty value/], [{ 'color.bg': ['#fff', '16px'] }, /dark value "16px", which is not a color/], [{ 'color-bg': ['#fff', '#000'] }, /adds color-bg as a value alone/]]) {
      const out = await send({ set });
      assert.equal(out.isError, true);
      assert.match(textOf(out), why);
    }
    assert.equal((await send({ set: { 'color.bg': ['#fff', '#000'] }, dark: [] })).isError, true, 'never a light value saved without its dark one');
    assert.equal(read('tokens.json'), kept);
    jsonOf(await send({ set: { 'color.bg': ['#fff', '#000'] }, dark: null }));
    assert.equal(S.darkOf(at('color.bg')), '#000');
    put('tokens.json', before);
  });

  test('flipbook_set_tokens changes a token and leaves Flipbook\'s undo history alone', async () => {
    const was = H.history();
    const result = await call('flipbook_set_tokens', { patch: { set: { 'color.bg': { $value: '#fafafa', $type: 'color' } } }, note: 'A softer page.' });
    assert.notEqual(result.isError, true, textOf(result));
    const out = jsonOf(result);
    assert.ok(out.changed.length >= 1);
    assert.equal(JSON.parse(read('tokens.json')).color.bg.$value, '#fafafa');
    assert.equal(out.undo, undefined);
    assert.deepEqual(H.history(), was);
    assert.equal((await call('flipbook_set_tokens', {})).isError, true);
  });

  test('the product description and the design brief are plain files: the overview reports them, and the agent edits them directly', async () => {
    const was = S.getProduct();
    const wasBrief = S.getDesignBrief();
    const history = H.history();
    const names = TOOLS.map((t) => t.name);
    assert.ok(!names.includes('flipbook_set_product') && !names.includes('flipbook_set_design_brief'));
    const text = '# Ledgerly\n\nBookkeeping for small flipbooks. Calm, exact, never cute.\n';
    fs.writeFileSync(path.join(ROOT, 'product.md'), text);
    const { product } = jsonOf(await call('flipbook_overview'));
    assert.equal(product.written, true);
    assert.ok(product.words > 5);
    S.saveDesignBrief('');
    assert.equal(jsonOf(await call('flipbook_overview')).designBrief.written, false);
    fs.writeFileSync(path.join(ROOT, 'design-brief.md'), 'Our design system favors function over ornament. It reads like a quiet editorial page.\n');
    assert.equal(jsonOf(await call('flipbook_overview')).designBrief.written, true);
    assert.deepEqual(H.history(), history);
    S.saveProduct(was);
    S.saveDesignBrief(wasBrief);
  });

  test('the overview points an unwritten product description and design brief at their files', async () => {
    S.saveProduct('');
    S.saveDesignBrief('');
    const { product, designBrief } = jsonOf(await call('flipbook_overview'));
    assert.deepEqual(product, { written: false, write: 'product.md, from what the person said' });
    assert.deepEqual(designBrief, { written: false, write: 'design-brief.md, from what the person said' });
  });

  test('flipbook_approve copies the variant into the component folder, and adds no undo step', async () => {
    const history = H.history();
    const notReady = await call('flipbook_approve', { runId, variant: 'b' });
    assert.equal(notReady.isError, true);
    const result = await call('flipbook_approve', { runId, variant: 'a' });
    assert.notEqual(result.isError, true, textOf(result));
    const variantTsx = fs.readFileSync(path.join(S.variantDir(runId, 'a'), 'Ticket.tsx'), 'utf8');
    assert.equal(read('components/Ticket/Ticket.tsx'), variantTsx);
    assert.equal(JSON.parse(read('components/Ticket/spec.json')).status, 'approved');
    assert.equal(S.getRun(runId).approved, 'a');
    assert.deepEqual(H.history(), history);
    assert.match(jsonOf(result).kept, /^The design now lives in Flipbook as the workspace's component Ticket: that is what an approval makes\. Building it into the product's own code is a separate request the person makes\.$/);
    assert.match(TOOLS.find((t) => t.name === 'flipbook_approve').description, /Changing the product's own code to match is a separate request the person makes\./);
    assert.equal((await call('flipbook_write_variant', { runId, variant: 'b' })).isError, true);
    assert.ok(jsonOf(await call('flipbook_overview')).items.components.some((line) => line.startsWith('Ticket (approved)')));
    assert.equal(jsonOf(await call('flipbook_overview')).recentRounds.find((r) => r.id === runId).variants[0].view, undefined, 'an approved round is not open any more');
    assert.match(textOf(await call('flipbook_open', { kind: 'component', name: 'Ticket' })), /http:\/\/127\.0\.0\.1:5199\/view\/components\/Ticket$/);
  });

  test('flipbook_open takes a screen, and every message names Flipbook\'s own address', async () => {
    const { setViewOrigin } = await import('../server/viewAddress.js');
    setViewOrigin('http://127.0.0.1:5205');
    try {
      const opened = await call('flipbook_open', { screen: 'rules' });
      assert.notEqual(opened.isError, true, textOf(opened));
      assert.match(textOf(opened), /open http:\/\/127\.0\.0\.1:5205\./);
      assert.match(jsonOf(await call('flipbook_overview')).app, /http:\/\/127\.0\.0\.1:5205/);
      assert.equal((await call('flipbook_open', { screen: 'settings' })).isError, true);
    } finally {
      setViewOrigin('');
    }
  });

  test('a round that revises an approved design gives that design\'s page', async () => {
    const out = jsonOf(await call('flipbook_start_round', { kind: 'component', name: 'Ticket', brief: 'Tighter', count: 1, fromCurrent: true, haveManual: true }));
    assert.equal(out.revisesView, 'http://127.0.0.1:5199/view/components/Ticket');
  });

  test('a new design gets two variants unless asked, and a call without notes keeps the notes', async () => {
    const out = jsonOf(await call('flipbook_start_round', { kind: 'component', name: 'Memo', brief: 'A memo card.', haveManual: true }));
    assert.deepEqual(out.variants, ['a', 'b']);
    assert.notEqual((await writeSample(out.runId, 'a', 'Memo')).isError, true);
    const dir = S.variantDir(out.runId, 'a');
    const tsx = fs.readFileSync(path.join(dir, 'Memo.tsx'), 'utf8');
    const spec = JSON.parse(fs.readFileSync(path.join(dir, 'spec.json'), 'utf8'));
    fs.writeFileSync(path.join(dir, 'Memo.css'), '.ds-memo { color: var(--color-text); }\n');
    const again = await call('flipbook_write_variant', { runId: out.runId, variant: 'a', notes: 'Memo: the same card.' });
    assert.notEqual(again.isError, true, textOf(again));
    assert.equal(fs.readFileSync(path.join(dir, 'Memo.tsx'), 'utf8'), tsx);
    assert.match(fs.readFileSync(path.join(dir, 'Memo.css'), 'utf8'), /ds-memo/);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'spec.json'), 'utf8')).examples, spec.examples);
    assert.equal(S.getRun(out.runId).variants[0].notes, 'Memo: the same card.');
    fs.writeFileSync(path.join(dir, 'Memo.parts.tsx'), 'export const Part = () => null;\n');
    await call('flipbook_write_variant', { runId: out.runId, variant: 'a' });
    assert.ok(fs.existsSync(path.join(dir, 'Memo.parts.tsx')));
    assert.equal(S.getRun(out.runId).variants[0].notes, 'Memo: the same card.', 'a call without notes keeps them');
    fs.rmSync(path.join(dir, 'Memo.parts.tsx'));
    await call('flipbook_write_variant', { runId: out.runId, variant: 'a' });
    assert.equal(fs.existsSync(path.join(dir, 'Memo.parts.tsx')), false, 'a file taken out of the folder is gone');
    assert.ok(fs.existsSync(path.join(dir, 'Memo.tsx')));
        const scene = jsonOf(await call('flipbook_start_round', { kind: 'scene', name: 'MemoPage', brief: 'A page of memos.', haveManual: true }));
    assert.deepEqual(scene.variants, ['a']);
    const refined = await call('flipbook_start_round', { kind: 'component', name: 'Memo', brief: 'Tighter.', picks: [{ runId: out.runId, variant: 'a' }], haveManual: true });
    const refine = jsonOf(refined);
    assert.deepEqual(refine.variants, ['a']);
    assert.match(refined.content[1].text, /Take what each note asks for\.\n### Variant A\n/);
  });

  test('the overview flags the foundations while the product is unwritten or there are no tokens', async () => {
    fs.writeFileSync(path.join(ROOT, 'tokens.json'), '{}\n');
    S.saveProduct('');
    assert.deepEqual(jsonOf(await call('flipbook_overview')).foundations.unset, ['the product description is not written', 'the workspace has no tokens yet']);
    S.saveProduct('A calm tool for editors.');
    const next = jsonOf(await call('flipbook_overview')).foundations.next;
    assert.match(next, /^No round has to wait for this/);
    assert.doesNotMatch(next, /Write the product description/);
    S.saveProduct('');
    await call('flipbook_set_tokens', { patch: { set: { 'color.bg': { $value: '#fafafa', $type: 'color' } } } });
    assert.deepEqual(jsonOf(await call('flipbook_overview')).foundations.unset, ['the product description is not written']);
    S.saveProduct('A calm tool for editors.');
    assert.equal(jsonOf(await call('flipbook_overview')).foundations, undefined);
  });
});

describe('what the app reports', () => {
  test('setSelection keeps valid picks and the open item, and drops what is malformed', () => {
    setSelection({
      open: { kind: 'component', name: 'Ticket', round: '20261215120000-abcd', variant: 'b' },
      picks: [
        { runId: '20261215120000-abcd', variant: 'a', note: 'Keep the header.' },
        { runId: 'version', variant: 'v3' },
        { runId: '../etc', variant: 'a' },
        { runId: '20261215120000-abcd', variant: 'z' },
        { runId: '20261215120000-abcd', variant: 'a; drop' },
        null,
        'a',
        { runId: '20261215120000-abcd', variant: 'b', knobs: ['not', 'an', 'object'] },
      ],
    });
    const sel = getSelection();
    assert.deepEqual(sel.open, { kind: 'component', name: 'Ticket', round: '20261215120000-abcd', variant: 'b' });
    assert.deepEqual(sel.picks, [
      { runId: '20261215120000-abcd', variant: 'a', note: 'Keep the header.' },
      { runId: 'version', variant: 'v3', note: '' },
      { runId: '20261215120000-abcd', variant: 'b', note: '' },
    ]);
    setSelection({ open: { kind: 'nonsense', name: 'X' }, picks: 'not a list' });
    assert.equal(getSelection().open, null);
    assert.deepEqual(getSelection().picks, []);
  });

  test('an open is called shown only when a tab reports getting there, not because a tab is connected', async () => {
    const isImport = (open) => open?.screen === 'import';
    setAgentEvents(null);
    assert.deepEqual(await openInAppConfirmed({ screen: 'import' }, isImport, { ms: 50, step: 10 }), { tabs: 0, shown: false });
    const sent = [];
    setAgentEvents({ count: () => 2, broadcast: (msg) => sent.push(msg) });
    setSelection({ open: { screen: 'inspiration' } });
    assert.deepEqual(await openInAppConfirmed({ screen: 'import' }, isImport, { ms: 50, step: 10 }), { tabs: 2, shown: false });
    assert.deepEqual(sent.at(-1), { agent: { open: { screen: 'import' } } });
    setAgentEvents({ count: () => 1, broadcast: () => setTimeout(() => setSelection({ open: { screen: 'import' } }), 20) });
    assert.deepEqual(await openInAppConfirmed({ screen: 'import' }, isImport, { ms: 500, step: 10 }), { tabs: 1, shown: true });
    setAgentEvents({ count: () => 1, broadcast: () => {} });
    assert.deepEqual(await openInAppConfirmed({ screen: 'import' }, isImport, { ms: 50, step: 10 }), { tabs: 1, shown: false }, 'an old report from a tab that is gone is not taken');
    setAgentEvents({ count: () => 1, broadcast: () => setTimeout(() => setSelection({ open: { screen: 'import' } }), 20) });
    assert.deepEqual(await openInAppConfirmed({ screen: 'import' }, isImport, { ms: 500, step: 10 }), { tabs: 1, shown: true }, 'a tab already there says so again');
    setAgentEvents(null);
    setSelection({});
  });
});

describe('the stdio bridge', () => {
  const BRIDGE = path.join(FLIPBOOK_DIR, 'scripts', 'flipbook-mcp.mjs');

  function runBridge(url, lines) {
    return new Promise((resolve, reject) => {
      const child = spawn(process.execPath, [BRIDGE], { env: { ...process.env, FLIPBOOK_URL: url }, stdio: ['pipe', 'pipe', 'pipe'] });
      let out = '';
      let err = '';
      child.stdout.on('data', (d) => (out += d));
      child.stderr.on('data', (d) => (err += d));
      const timer = setTimeout(() => {
        child.kill();
        reject(new Error(`the bridge did not finish; stderr: ${err}`));
      }, 15000);
      child.on('error', reject);
      child.on('close', (code) => {
        clearTimeout(timer);
        resolve({ code, err, lines: out.split('\n').filter(Boolean) });
      });
      for (const l of lines) child.stdin.write(`${typeof l === 'string' ? l : JSON.stringify(l)}\n`);
      child.stdin.end();
    });
  }

  test('through the real /mcp address: the bridge initializes and lists the tools; a page on another site is refused', async () => {
    const handle = mcpMiddleware({ version: '9.9.9' });
    const server = http.createServer((req, res) => handle(req, res, () => {
      res.statusCode = 404;
      res.end();
    }));
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const { port } = server.address();
    const url = `http://127.0.0.1:${port}`;
    try {
      const { lines } = await runBridge(url, [
        { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } },
        { jsonrpc: '2.0', method: 'notifications/initialized' },
        { jsonrpc: '2.0', id: 2, method: 'tools/list' },
      ]);
      const byId = Object.fromEntries(lines.map((l) => JSON.parse(l)).map((m) => [m.id, m]));
      assert.equal(lines.length, 2);
      assert.equal(byId[1].result.serverInfo.version, '9.9.9');
      assert.equal(byId[2].result.tools.length, TOOLS.length);
      const foreign = await fetch(`${url}/mcp`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://example.com' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }) });
      assert.equal(foreign.status, 403);
      const get = await fetch(`${url}/mcp`);
      assert.equal(get.status, 405);
    } finally {
      server.close();
    }
  });

  test('with Flipbook not running, a request gets an error that says to start it, and a notification nothing', async () => {
    const probe = http.createServer();
    await new Promise((r) => probe.listen(0, '127.0.0.1', r));
    const { port } = (probe.address());
    await new Promise((r) => probe.close(r));
    const url = `http://127.0.0.1:${port}`;
    const { code, lines } = await runBridge(url, [{ jsonrpc: '2.0', method: 'notifications/initialized' }, { jsonrpc: '2.0', id: 7, method: 'initialize', params: {} }]);
    assert.equal(code, 0);
    assert.equal(lines.length, 1);
    const out = JSON.parse(lines[0]);
    assert.equal(out.id, 7);
    assert.equal(out.error.code, -32000);
    assert.match(out.error.message, /npm run dev/);
    assert.ok(out.error.message.includes(`${url}/mcp`));
    assert.equal(out.error.message.includes('\n'), false);
  });
});

describe('fixes from review', () => {
  async function round(name, n = 2) {
    const start = await call('flipbook_start_round', { kind: 'component', name, brief: 'For the review fixes.', count: n, haveManual: true });
    const { runId } = jsonOf(start);
    const w = await writeSample(runId, 'a', name);
    assert.notEqual(w.isError, true, textOf(w));
    return runId;
  }

  test('a check of an earlier write is dropped, and the rewrite stays to be checked', async () => {
    const { recordChecks } = await import('../server/rounds/generate.js');
    const runId = await round('Rewritten', 1);
    await writeSample(runId, 'a', 'Rewritten', 1);
    assert.equal(S.getRun(runId).variants[0].agentWrites, 1);
    const late = recordChecks({ runId, variant: 'a', writes: 0, findings: [{ rule: 'overflow', text: 'From the code that is gone.' }] });
    assert.equal(late.stale, true);
    assert.equal(S.getRun(runId).variants[0].checked, undefined, 'still to be checked');
    recordChecks({ runId, variant: 'a', writes: 1, findings: [] });
    assert.ok(S.getRun(runId).variants[0].checked);
  });

  test('flipbook_checks names a design that stopped the page instead of asking to call again', async (t) => {
    const runId = await round('Looper', 1);
    setChecker({ ready: () => true, hung: () => [`${runId}/a`] });
    t.after(() => setChecker(null));
    const started = Date.now();
    const { note } = jsonOf(await call('flipbook_checks', { runId, waitSeconds: 5 }));
    assert.ok(Date.now() - started < 3000, 'no wait for it');
    assert.match(note, /stopped answering or closed while it drew a\..*loop that never ends/);
    assert.doesNotMatch(note, /Call again/);
  });

  test('flipbook_checks says when a shell leaves a page little of a phone, until it is written again', async () => {
    const { recordChecks } = await import('../server/rounds/generate.js');
    const { runId } = jsonOf(await call('flipbook_start_round', { kind: 'shell', name: 'PhoneFrame', brief: 'A frame.', count: 1, haveManual: true }));
    assert.notEqual((await writeSample(runId, 'a', 'PhoneFrame')).isError, true);
    recordChecks({ runId, variant: 'a', findings: [], contentWidths: { 390: 126, 1440: 1176 }, tokens: S.getTokens().hash });
    assert.match(jsonOf(await call('flipbook_checks', { runId, waitSeconds: 5 })).phone, /^a: on a phone the app shell PhoneFrame.* 126 of the 390 pixels across\. Change it/);
    await writeSample(runId, 'a', 'PhoneFrame', 1);
    assert.equal(jsonOf(await call('flipbook_checks', { runId, waitSeconds: 5 })).phone, undefined);
    S.saveRun({ ...S.getRun(runId), approved: 'a' });
  });

  test('flipbook_checks says when findings predate the tokens, and does not wait on a variant Flipbook will not check next', async (t) => {
    setChecker({ ready: () => true });
    t.after(() => setChecker(null));
    const { recordChecks } = await import('../server/rounds/generate.js');
    const runId = await round('Elder', 1);
    const stored = S.getStoredRun(runId);
    stored.variants[0].writtenAt = 1;
    S.saveStoredRun(stored);
    const newer = '20261217000000-many';
    S.saveRun({ id: newer, kind: 'component', name: 'Many', brief: 'x', picks: [], createdAt: new Date().toISOString(), variants: Array.from({ length: 12 }, (_, i) => ({ id: 'abcdefgh'[i % 8] + (i >= 8 ? i : ''), status: 'ready', writtenAt: Date.now() + i })) });
    setAgentEvents({ count: () => 1, broadcast: () => {} });
    try {
      const started = Date.now();
      const out = jsonOf(await call('flipbook_checks', { runId, waitSeconds: 5 }));
      assert.ok(Date.now() - started < 3000, 'no wait for a variant outside the twelve newest');
      assert.match(out.note, /Not rendered yet, and not next: a\. Flipbook renders the 12 newest variants/);
      recordChecks({ runId, variant: 'a', findings: [], tokens: 'earlier' });
      const after = jsonOf(await call('flipbook_checks', { runId, waitSeconds: 5 }));
      assert.equal(after.variants[0].current, false);
      assert.equal(after.look, undefined, 'a check that predates the tokens is no reason to look yet');
      assert.match(after.note, /What rendering found in a predates the last change to the tokens or to the workspace's app folder/);
      recordChecks({ runId, variant: 'a', findings: [], tokens: S.getTokens().hash });
      const now = jsonOf(await call('flipbook_checks', { runId, waitSeconds: 5 }));
      assert.equal(now.variants[0].current, true);
      assert.equal(now.note, undefined);
      assert.ok(now.look.shows.a.includes('Default'), JSON.stringify(now.look.shows));
      assert.match(now.look.next, /name the examples and states each variant has/);
      assert.ok(now.look.pages.a.includes(`/view/components/Elder/round/${runId}/a?`) && now.look.pages.a.endsWith('width=1180&live=0'), now.look.pages.a);
      assert.match(now.look.next, /take a screenshot of its page, tall enough for everything it shows, and look/);
      recordChecks({ runId, variant: 'a', findings: [{ rule: 'render-error', text: 'It could not render in any example or state. x' }], tokens: S.getTokens().hash });
      assert.equal(jsonOf(await call('flipbook_checks', { runId, waitSeconds: 5 })).look, undefined, 'a design that did not draw is fixed first');
    } finally {
      setAgentEvents(null);
      S.saveRun({ ...S.getRun(newer), approved: 'a' });
    }
  });

  test('flipbook_checks treats a round an import left like any other', async () => {
    const runId = '20261217000000-wait';
    S.saveRun({ id: runId, kind: 'component', name: 'Waits', brief: 'x', picks: [], import: { from: 'src/Waits.tsx#Waits', file: 'src/Waits.tsx', needs: [] }, createdAt: new Date().toISOString(), variants: [{ id: 'a', status: 'ready', writtenAt: Date.now(), warnings: [{ file: 'Waits.tsx', rule: 'unknown-component', text: 'There is no approved component Icon to import from "@ds/Icon", so this cannot render' }] }] });
    setAgentEvents({ count: () => 1, broadcast: () => {} });
    try {
      const out = jsonOf(await call('flipbook_checks', { runId, waitSeconds: 5 }));
      assert.match(out.note, /Not rendered yet: a/);
    } finally {
      setAgentEvents(null);
      S.saveRun({ ...S.getRun(runId), approved: 'a' });
    }
  });

  test('flipbook_checks with no runId uses the only open round, and asks for runId when several are open', async () => {
    const runId = await round('Defaulted', 1);
    const others = S.listAllRuns().filter((r) => !r.approved && r.id !== runId).map((r) => S.getStoredRun(r.id));
    try {
      for (const r of others) S.saveStoredRun({ ...r, approved: 'a' });
      const only = jsonOf(await call('flipbook_checks', { waitSeconds: 5 }));
      assert.equal(only.runId, runId);
      assert.equal(only.variants[0].variant, 'a');
      await round('Second', 1);
      const none = await call('flipbook_checks', { waitSeconds: 5 });
      assert.equal(none.isError, true);
      assert.match(textOf(none), /^Say which round with runId[^]*rounds are open/);
    } finally {
      for (const r of others) S.saveStoredRun(r);
    }
    assert.equal(TOOLS.find((t) => t.name === 'flipbook_checks').inputSchema.required, undefined);
  });

  test('a place the agent never wrote can be dismissed, and others beside it', async () => {
    const { dismissVariant } = await import('../server/rounds/generate.js');
    const runId = await round('Unwritten', 2);
    dismissVariant(runId, 'b', {});
    assert.deepEqual(S.getRun(runId).variants.map((v) => v.id), ['a']);
  });

  test('a large body with characters split across chunks reaches the tool whole', async () => {
    const handle = mcpMiddleware({ version: 't' });
    const server = http.createServer((req, res) => handle(req, res, () => res.end()));
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    try {
      const runId = await round('Arrows', 1);
      const notes = `${'→ … é 漢 '.repeat(40000)}end`;
      putSample(runId, 'a', 'Arrows');
      const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'flipbook_write_variant', arguments: { runId, variant: 'a', notes } } });
      const res = await fetch(`http://127.0.0.1:${server.address().port}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json' }, body });
      assert.equal(res.status, 200);
      const saved = S.getRun(runId).variants[0].notes;
      assert.ok(!saved.includes('�'), 'no replacement characters');
      assert.ok(saved.endsWith('end'));
    } finally {
      server.close();
    }
  });

  test('params of null and an empty batch are handled', async () => {
    const init = await answer({ jsonrpc: '2.0', id: 99, method: 'initialize', params: null });
    assert.ok(init.result.protocolVersion);
    const handle = mcpMiddleware({ version: 't' });
    const server = http.createServer((req, res) => handle(req, res, () => res.end()));
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    try {
      const res = await fetch(`http://127.0.0.1:${server.address().port}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '[]' });
      assert.equal(res.status, 400);
      assert.equal((await res.json()).error.code, -32600);
    } finally {
      server.close();
    }
  });

  test('every answer closes its connection, so no call goes out on a socket the server is about to drop', async () => {
    const handle = mcpMiddleware({ version: 't' });
    const server = http.createServer((req, res) => handle(req, res, () => res.end()));
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const agent = new http.Agent({ keepAlive: true });
    try {
      const headers = await new Promise((resolve, reject) => {
        const req = http.request({ host: '127.0.0.1', port: server.address().port, path: '/mcp', method: 'POST', agent, headers: { 'content-type': 'application/json' } }, (res) => {
          res.resume();
          res.on('end', () => resolve(res.headers));
        });
        req.on('error', reject);
        req.end(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }));
      });
      assert.equal(headers.connection, 'close');
      const refused = await fetch(`http://127.0.0.1:${server.address().port}/mcp`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://example.com' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping', params: { pad: 'x'.repeat(4 * 1024 * 1024) } }) });
      assert.equal(refused.status, 403, 'a refused call with a big body still gets its answer, not a reset');
      assert.equal((await refused.json()).error.code, -32000);
    } finally {
      agent.destroy();
      server.close();
    }
  });
});

describe('the files in a variant folder', () => {
  test('a file name Flipbook does not keep, or a sub-folder, refuses the call and the variant keeps what it had', async () => {
    const start = await call('flipbook_start_round', { kind: 'component', name: 'Headed', brief: 'For the folder check.', count: 1, haveManual: true });
    const { runId } = jsonOf(start);
    assert.notEqual((await writeSample(runId, 'a', 'Headed')).isError, true);
    const dir = S.variantDir(runId, 'a');
    const file = path.join(dir, 'Headed.tsx');
    const before = fs.readFileSync(file, 'utf8');
    fs.writeFileSync(file, 'export function Headed() { return <b>new</b>; }\n');
    fs.writeFileSync(path.join(dir, 'notes.md'), 'My notes.\n');
    const bad = await call('flipbook_write_variant', { runId, variant: 'a', notes: 'New.' });
    assert.equal(bad.isError, true);
    assert.match(textOf(bad), /notes\.md cannot be part of a variant/);
    assert.equal(S.getRun(runId).variants[0].agentWrites || 0, 0);
    assert.notEqual(S.getRun(runId).variants[0].notes, 'New.');
    fs.rmSync(path.join(dir, 'notes.md'));
    fs.mkdirSync(path.join(dir, 'extra'));
    const nested = await call('flipbook_write_variant', { runId, variant: 'a' });
    assert.equal(nested.isError, true);
    assert.match(textOf(nested), /extra in .* is a folder/);
    fs.rmSync(path.join(dir, 'extra'), { recursive: true });
    fs.writeFileSync(file, before);
    assert.notEqual((await call('flipbook_write_variant', { runId, variant: 'a' })).isError, true);
  });
});

describe('a decided round', () => {
  test('flipbook_write_variant points to fromCurrent', async () => {
    const start = await call('flipbook_start_round', { kind: 'component', name: 'Decided', brief: 'For the decided check.', count: 1, haveManual: true });
    const { runId } = jsonOf(start);
    assert.notEqual((await writeSample(runId, 'a', 'Decided')).isError, true);
    assert.notEqual((await call('flipbook_approve', { runId, variant: 'a' })).isError, true);
    const again = await call('flipbook_write_variant', { runId, variant: 'a', notes: 'More.' });
    assert.equal(again.isError, true);
    assert.match(textOf(again), /flipbook_start_round and fromCurrent: true/);
  });
});

describe('health, size and what reaches the agent', () => {
  const SPEED = { id: 'speed', label: 'Speed', type: 'range', min: 0, max: 1000, step: 10, unit: 'ms', default: 200 };

  async function tunableRound(name) {
    const start = jsonOf(await call('flipbook_start_round', { kind: 'component', name, brief: 'A tunable card.', count: 1, haveManual: true }));
    const w = await writeSample(start.runId, 'a', name);
    assert.notEqual(w.isError, true, textOf(w));
    const dir = S.variantDir(start.runId, 'a');
    fs.appendFileSync(path.join(dir, `${name}.css`), `\n.ds-tune { --knob-speed: 200ms; transition-duration: var(--knob-speed); }\n`);
    const spec = JSON.parse(fs.readFileSync(path.join(dir, 'spec.json'), 'utf8'));
    fs.writeFileSync(path.join(dir, 'spec.json'), JSON.stringify({ ...spec, knobs: [SPEED] }, null, 2));
    const again = await call('flipbook_write_variant', { runId: start.runId, variant: 'a' });
    assert.notEqual(again.isError, true, textOf(again));
    return start.runId;
  }

  function approvedItem(name, css, description) {
    S.createArtifact('component', name, description);
    put(`components/${name}/${name}.tsx`, `import './${name}.css';\nexport const ${name} = () => null;\n`);
    put(`components/${name}/${name}.css`, css);
    S.saveSpec('component', name, { ...S.getArtifact('component', name).spec, status: 'approved' });
    S.markReviewed('component', name);
  }

  before(() => {
    resetRoot();
    setSelection({});
  });

  test('tools/list includes the housekeeping and rules tools', async () => {
    const names = (await rpc('tools/list')).result.tools.map((t) => t.name);
    for (const n of ['flipbook_dismiss', 'flipbook_mark_reviewed', 'flipbook_versions', 'flipbook_restore_version', 'flipbook_rename', 'flipbook_rules']) assert.ok(names.includes(n), n);
    assert.match(TOOLS.find((t) => t.name === 'flipbook_overview').description, /health/);
  });

  test('the instructions and the foundations advice say how the agent takes its changes back', async () => {
    const init = await rpc('initialize', { protocolVersion: '2025-03-26' });
    const text = init.result.instructions;
    assert.ok(text.length < 1000, `${text.length} characters`);
    assert.match(text, /write a variant's files in the folder flipbook_start_round gives, then call flipbook_write_variant/);
    assert.match(text, /Edit product\.md and design-brief\.md only from the person's words/);
    assert.match(text, /Undo is the person's: take back your change with the reverse change\./);
    assert.match(text, /Clear Needs review only after you saw the render, never in bulk\./);
    assert.match(text, /Approved is the deliverable; build it in the app only when asked, then flipbook_library \(built\)\./);
    assert.match(text, /deleting an item is the person's\./);
    const source = fs.readdirSync(path.join(FLIPBOOK_DIR, 'server', 'mcp')).map((f) => fs.readFileSync(path.join(FLIPBOOK_DIR, 'server', 'mcp', f), 'utf8')).join('\n');
    assert.doesNotMatch(source, /can undo/);
    assert.match(source, /That is not a step on the person's Undo: to take it back, restore the earlier tokens with flipbook_restore_version \(kind "tokens"\)/);
  });

  test('an empty workspace: a short overview whose health is a sentence', async () => {
    const text = textOf(await call('flipbook_overview'));
    assert.ok(text.length <= 4000, `${text.length} characters`);
    assert.ok(!text.includes('\n'), 'compact');
    const out = JSON.parse(text);
    assert.equal(typeof out.health, 'string');
    assert.match(out.health, /in order/);
    assert.deepEqual(out.items, {});
    assert.equal(out.openTokenRounds, undefined);
    assert.equal(out.rules.find((r) => r.id === 'focus-visible').scope, undefined, 'scope "all" is left out');
    assert.equal(out.rules.find((r) => r.id === 'page-only').scope, 'page');
    assert.equal(out.flavors.count, Object.values(out.flavors.groups).flat().length);
    assert.match(out.flavors.more, /flipbook_guide topic "flavors"/);
    assert.equal(out.requirements, undefined);
    assert.ok(out.recommendedRules.count > 50);
    assert.match(out.recommendedRules.more, /flipbook_guide topic "rules"/);
  });

  test('31 items and a full health section stay under 9,500 characters, items as lines', async () => {
    put('standards.json', [
      ...JSON.parse(read('standards.json')),
      { id: 'motion', title: 'Motion uses tokens', rule: 'Every duration and easing comes from a motion token.', scope: 'all', level: 'prefer', check: { pattern: '\\d+ms' } },
      { id: 'colors', title: 'Colors use tokens', rule: 'Every color comes from a color token, never a raw hex value.', scope: 'all', level: 'must', check: { pattern: '#[0-9a-f]{6}' } },
    ]);
    const about = 'A card that shows one record of the ledger with its amount, its date, who entered it and a menu of what can be done with it next.';
    for (let i = 0; i < 27; i++) approvedItem(`Card${i}`, `.ds-card${i} { color: var(--color-accent); transition: color 200ms; border-color: #ff0000; }\n`, about);
    for (let i = 0; i < 4; i++) S.createArtifact('component', `Idea${i}`, about);
    put('tokens.json', { ...JSON.parse(read('tokens.json')), color: { ...JSON.parse(read('tokens.json')).color, blue: { 600: { $value: '#1e40af', $type: 'color' }, 700: { $value: '#1d4ed8', $type: 'color' } } } });
    for (let i = 0; i < 6; i++) S.saveChecks('component', `Card${i}`, [{ rule: 'overflow', text: 'The amount runs 40px past the right edge of the card at 300px wide, in the light theme at the default state.' }], true);
    for (let i = 0; i < 7; i++) {
      const r = await call('flipbook_start_round', { kind: 'component', name: `Card${i}`, brief: `${'Make it calmer and denser, with the amount first and the menu tucked away. '.repeat(4)}`, count: 2, haveManual: true });
      assert.notEqual(r.isError, true, textOf(r));
    }
    const text = textOf(await call('flipbook_overview'));
    const long = text.replaceAll(JSON.stringify(ROOT).slice(1, -1), 'C:/work/flipbook/workspace').length;
    assert.ok(long <= 9500, `${long} characters`);
    const out = JSON.parse(text);
    assert.equal(out.items.components.length, 31);
    assert.match(out.items.components[0], /^Card0 \(approved, needs review\): A card that shows/);
    assert.equal(out.items.components.filter((line) => line.includes('needs review')).length, 27, 'every item that needs review is named, not only the top 3');
    assert.doesNotMatch(out.health.next, /Home/);
    assert.ok(out.items.components.every((line) => typeof line === 'string' && line.length < 120));
    const h = out.health;
    assert.equal(typeof h, 'object');
    assert.match(h.summary, /rules fail/);
    assert.deepEqual(h.failingRules.map((r) => r.id), ['colors', 'motion'], 'must comes before prefer');
    assert.equal(h.failingRules[0].items.length, 3);
    assert.equal(h.failingRules[0].more, 24);
    assert.equal(h.rendered.length, 3);
    assert.equal(h.moreRendered, 3);
    assert.equal(h.needsReview.length, 3);
    assert.equal(h.moreNeedsReview, 24);
    assert.match(h.needsReview[0].why, /^Token --color-/);
    assert.deepEqual(h.noDesignYet, { count: 4, some: ['component Idea0', 'component Idea1', 'component Idea2', 'component Idea3'] }, 'the Cards have code or an open round; the Ideas have neither');
    assert.equal(h.staleChecks, 21);
    assert.equal(out.recentRounds.length, 6);
    assert.ok(out.recentRounds.every((r) => r.brief.length <= 100));
  });

  test('broken tokens: the overview says so, a patch is refused, the whole file replaces it, and no round starts', async () => {
    resetRoot();
    S.createArtifact('component', 'Plain', 'Plain.');
    const bad = '{ "color": { "bg": ';
    put('tokens.json', bad);
    const out = jsonOf(await call('flipbook_overview'));
    assert.ok(out.tokens.broken);
    assert.match(out.foundations.next, /tokens\.json does not parse/);
    assert.ok(out.health.tokens.broken);
    const patch = await call('flipbook_set_tokens', { patch: { set: { 'color.bg': { $value: '#fafafa', $type: 'color' } } } });
    assert.equal(patch.isError, true);
    assert.match(textOf(patch), /does not parse/);
    assert.equal(read('tokens.json'), bad);
    const round = await call('flipbook_start_round', { kind: 'component', name: 'Plain', brief: 'Anything.' });
    assert.equal(round.isError, true);
    const whole = await call('flipbook_set_tokens', { tokens: { color: { bg: { $value: '#ffffff', $type: 'color' } } } });
    assert.notEqual(whole.isError, true, textOf(whole));
    assert.equal(JSON.parse(read('tokens.json')).color.bg.$value, '#ffffff');
    assert.equal(read(S.BROKEN_TOKENS), bad, 'the text it replaced is kept beside it');
    assert.match(jsonOf(whole).kept, /tokens\.json\.broken/);
    assert.equal(jsonOf(await call('flipbook_set_tokens', { tokens: { color: { bg: { $value: '#fefefe', $type: 'color' } } } })).kept, undefined, 'only a broken file is kept');
    assert.equal(jsonOf(await call('flipbook_overview')).tokens.broken, undefined);
  });

  test('flipbook_read gives an item its checks state, and an old unchecked variant gets no two-hour note', async () => {
    resetRoot();
    approvedItem('Chip', '.ds-chip { color: var(--color-accent); }\n', 'A chip.');
    S.saveChecks('component', 'Chip', [], true);
    const read1 = jsonOf(await call('flipbook_read', { kind: 'component', name: 'Chip' }));
    assert.equal(read1.checks.current, true);
    assert.equal(read1.checks.checked, true);
    const runId = await tunableRound('Older');
    const stored = S.getStoredRun(runId);
    stored.variants[0].writtenAt = Date.now() - 3 * 60 * 60 * 1000;
    S.saveStoredRun(stored);
    const text = textOf(await call('flipbook_checks', { runId, waitSeconds: 5 }));
    assert.doesNotMatch(text, /two hours/);
  });

  test('setSelection keeps valid tuning and drops what is malformed', () => {
    setSelection({
      tuned: [
        { runId: '20261215120000-abcd', variant: 'a', knobs: { speed: 300 } },
        { runId: '20261215120000-abcd', variant: 'b', knobs: {} },
        { runId: '../x', variant: 'a', knobs: { speed: 1 } },
        { runId: '20261215120000-abcd', variant: 'z', knobs: { speed: 1 } },
        { runId: '20261215120000-abcd', variant: 'c', knobs: { 'bad id!': 3, size: 'big;}' } },
        null,
      ],
    });
    assert.deepEqual(getSelection().tuned, [{ runId: '20261215120000-abcd', variant: 'a', knobs: { speed: 300 } }]);
    setSelection({});
    assert.deepEqual(getSelection().tuned, []);
  });

  test('a round from picks takes the tuning from the canvas, and explicit knobs win', async () => {
    const runId = await tunableRound('Tuned');
    setSelection({ open: { kind: 'component', name: 'Tuned' }, tuned: [{ runId, variant: 'a', knobs: { speed: 300 } }] });
    const overview = jsonOf(await call('flipbook_overview'));
    assert.deepEqual(overview.selection.tuned, [{ runId, variant: 'a', kind: 'component', name: 'Tuned', words: ['Speed (--knob-speed): 300ms, from its default of 200ms'] }]);
    const from = jsonOf(await call('flipbook_start_round', { kind: 'component', name: 'Tuned', brief: 'Refine it.', picks: [{ runId, variant: 'a' }], haveManual: true }));
    assert.deepEqual(S.getRun(from.runId).picks[0].knobs, { speed: 300 });
    const own = jsonOf(await call('flipbook_start_round', { kind: 'component', name: 'Tuned', brief: 'Refine it.', picks: [{ runId, variant: 'a', knobs: { speed: 500 } }], haveManual: true }));
    assert.deepEqual(S.getRun(own.runId).picks[0].knobs, { speed: 500 });
    setSelection({});
  });

  test('flipbook_approve bakes in the canvas tuning when knobs are left out, and none with {}', async () => {
    const runId = await tunableRound('Baked');
    setSelection({ tuned: [{ runId, variant: 'a', knobs: { speed: 300 } }] });
    const out = jsonOf(await call('flipbook_approve', { runId, variant: 'a' }));
    assert.match(out.tuned, /the values the person tuned on the canvas: Speed: 300ms/);
    assert.match(read('components/Baked/Baked.css'), /--knob-speed: 300ms/);
    const plain = await tunableRound('Untuned');
    setSelection({ tuned: [{ runId: plain, variant: 'a', knobs: { speed: 300 } }] });
    const none = jsonOf(await call('flipbook_approve', { runId: plain, variant: 'a', knobs: {} }));
    assert.equal(none.tuned, undefined);
    assert.match(read('components/Untuned/Untuned.css'), /--knob-speed: 200ms/);
    setSelection({ tuned: [{ runId, variant: 'a', knobs: { speed: 300 } }] });
    assert.deepEqual(jsonOf(await call('flipbook_overview')).selection.tuned, [], 'compared against the approved spec, the tuning is now its default');
    setSelection({});
  });

  test('tuning on an earlier version is told against that version\'s knobs', async () => {
    const V = await import('../server/versions.js');
    const { saveKnobs } = await import('../server/artifacts.js');
    const runId = await tunableRound('Verse');
    await call('flipbook_approve', { runId, variant: 'a', knobs: {} });
    const first = V.sync('component', 'Verse').head;
    saveKnobs('component', 'Verse', { speed: 300 });
    V.sync('component', 'Verse');
    setSelection({ open: { kind: 'component', name: 'Verse' }, tuned: [{ runId: 'version', variant: first, knobs: { speed: 300 } }] });
    assert.deepEqual(jsonOf(await call('flipbook_overview')).selection.tuned, [{ runId: 'version', variant: first, kind: 'component', name: 'Verse', words: ['Speed (--knob-speed): 300ms, from its default of 200ms'] }]);
    setSelection({});
  });

  test('a round a newer one replaced says so among the recent rounds', async () => {
    resetRoot();
    const first = await tunableRound('Twice');
    S.saveStoredRun({ ...S.getStoredRun(first), createdAt: '2020-01-01T00:00:00.000Z' });
    const second = await tunableRound('Twice');
    const said = async () => jsonOf(await call('flipbook_overview')).recentRounds.map((r) => [r.id, r.replaced]);
    assert.deepEqual(await said(), [[second, undefined], [first, true]]);
    const half = S.getStoredRun(second);
    S.saveStoredRun({ ...half, variants: half.variants.map((v) => ({ ...v, status: 'stopped' })) });
    assert.deepEqual(await said(), [[second, undefined], [first, undefined]], 'the one stopped halfway replaced nothing, and nothing replaced it');
    S.saveStoredRun(half);
    await call('flipbook_approve', { runId: second, variant: 'a', knobs: {} });
    assert.deepEqual(await said(), [[second, undefined], [first, true]]);
  });

  test('an undecided round older than the recent ones keeps its id in the overview', async () => {
    resetRoot();
    const ids = [];
    for (let i = 0; i < 7; i++) ids.push(await tunableRound(`Open${i}`));
    const oldest = S.getStoredRun(ids[0]);
    S.saveStoredRun({ ...oldest, createdAt: '2020-01-01T00:00:00.000Z' });
    const out = jsonOf(await call('flipbook_overview'));
    assert.ok(!out.recentRounds.some((r) => r.id === ids[0]));
    assert.deepEqual(out.olderOpenRounds, [`${ids[0]} component Open0 (1 ready)`]);
    assert.match(TOOLS.find((t) => t.name === 'flipbook_overview').description, /not on the current design/);
  });

  test('a round a later one replaced is not told as open, as in the app', async () => {
    resetRoot();
    const { drawingRounds, waitingRounds } = await import('../src/flipbook/shell/places.ts');
    const made = (n, name, more = {}) => S.saveStoredRun({ id: `202001010000${String(n).padStart(2, '0')}-open`, kind: 'component', name, brief: 'x', picks: [], createdAt: `2020-01-01T00:00:${String(n).padStart(2, '0')}.000Z`, variants: [{ id: 'a', status: 'ready' }], ...more });
    const idOf = (n) => `202001010000${String(n).padStart(2, '0')}-open`;
    const pick = (n) => ({ picks: [{ runId: idOf(n), variant: 'a', note: '' }] });
    made(1, 'Replaced');
    made(2, 'Replaced', { ...pick(1), approved: 'a' });
    made(3, 'Refined');
    made(4, 'Refined', pick(3));
    made(5, 'Stopped');
    made(6, 'Stopped', { variants: [{ id: 'a', status: 'stopped' }] });
    made(7, 'Tokens', { kind: 'tokens' });
    made(8, 'Tokens', { kind: 'tokens', ...pick(7) });
    made(9, 'Tokens', { kind: 'tokens' });
    const all = S.listAllRuns();
    const open = S.openRounds().map((r) => r.id);
    assert.deepEqual(open, [9, 8, 5, 4].map(idOf));
    const inApp = [...waitingRounds(all), ...drawingRounds(all)];
    assert.deepEqual(inApp.map((r) => r.id).sort(), [...open].sort());
    for (let i = 10; i < 16; i++) made(i, `Later${i}`);
    const out = jsonOf(await call('flipbook_overview'));
    assert.deepEqual(out.olderOpenRounds, [`${idOf(5)} component Stopped (1 ready)`, `${idOf(4)} component Refined (1 ready)`]);
    assert.deepEqual(out.openTokenRounds.map((r) => r.id), [9, 8].map(idOf));
  });

  test('a round Flipbook stopped halfway is still open, as in the app', async () => {
    const { waitingRounds } = await import('../src/flipbook/shell/places.ts');
    const made = (n, name, more = {}) => S.saveStoredRun({ id: `2020010100000${n}-half`, kind: 'component', name, brief: 'x', picks: [], createdAt: `2020-01-01T00:00:0${n}.000Z`, variants: [{ id: 'a', status: 'stopped' }], ...more });
    const agree = (ids) => {
      assert.deepEqual(S.openRounds().map((r) => r.id), ids.map((n) => `2020010100000${n}-half`));
      assert.deepEqual(waitingRounds(S.listAllRuns()).map((r) => r.id), ids.map((n) => `2020010100000${n}-half`));
    };
    resetRoot();
    made(1, 'Halfway');
    agree([1]);
    assert.doesNotMatch(textOf(await call('flipbook_checks', { waitSeconds: 1 })), /No round is open/);
    made(2, 'Tokens', { kind: 'tokens' });
    agree([2, 1]);
    made(3, 'Settled', { variants: [{ id: 'a', status: 'ready' }], approved: 'a', approvedAt: Date.parse('2020-01-02') });
    made(4, 'Settled');
    agree([2, 1]);
  });
});

describe('answer sizes', () => {
  const LIMIT = 30000;
  const sizeOf = (result) => JSON.stringify(result.content).length;
  const MANY = 160;

  before(() => {
    resetRoot();
    setSelection({});
    const shades = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`s${i}`, { $value: `#${String(100000 + i * 37).slice(0, 6)}`, $type: 'color', $description: `Shade ${i} of the brand ramp, for fills and borders.` }]));
    put('tokens.json', { ...JSON.parse(read('tokens.json')), brand: shades });
    const uses = Object.keys(shades).map((k) => `var(--brand-${k})`).join(' ');
    for (let i = 0; i < MANY; i++) {
      const name = `Widget${i}`;
      S.createArtifact('component', name, `A widget number ${i} that shows one record of the ledger with its amount and its date.`);
      put(`components/${name}/${name}.tsx`, `import './${name}.css';\nexport function ${name}({ tone = 'neutral', size = 'md' }: { tone?: 'neutral' | 'danger' | 'success'; size?: 'sm' | 'md' | 'lg' }) { return <div className="ds-w${i}">{tone}{size}</div>; }\n`);
      put(`components/${name}/${name}.css`, `.ds-w${i} { color: var(--color-accent); background: var(--color-bg); border-image: ${uses}; }\n`);
      const spec = S.getArtifact('component', name).spec;
      S.saveSpec('component', name, {
        ...spec,
        status: 'approved',
        props: [{ name: 'tone', type: "'neutral' | 'danger' | 'success'" }, { name: 'size', type: "'sm' | 'md' | 'lg'" }],
        examples: [{ id: 'neutral', label: 'Neutral', props: {} }, { id: 'danger', label: 'Danger', props: { tone: 'danger' } }, { id: 'long-text', label: 'Long text', props: {} }],
        states: [{ id: 'default', label: 'Default', via: {} }, { id: 'hover', label: 'Hover', via: { pseudo: 'hover' } }],
      });
      S.markReviewed('component', name);
    }
  });

  test('a round on a big design system stays under 30,000 characters, lists every approved component and points only at the code it names', async () => {
    const result = await call('flipbook_start_round', { kind: 'component', name: 'Ledger', brief: 'A ledger row that uses Widget3.', count: 2 });
    assert.notEqual(result.isError, true, textOf(result));
    assert.ok(sizeOf(result) <= LIMIT, `${sizeOf(result)} characters`);
    const brief = result.content[1].text;
    assert.match(brief, /^- Widget0: A widget number 0 that shows one record of the ledger with its amount and its date\.$/m);
    assert.match(brief, /^- Widget159: /m, 'the map is never cut');
    assert.doesNotMatch(brief, /Props: tone/);
    assert.match(brief, /## Components this design starts from\nRead their code before you write: components\/Widget3\/Widget3\.tsx and \.css, in the workspace\./);
    assert.doesNotMatch(brief, /components\/Widget0\/Widget0\.tsx and/);
    const guide = await call('flipbook_guide', { topic: 'approved', ids: ['Widget3', 'widget7'] });
    assert.match(textOf(guide), /^- component Widget3: A widget number 3 .* Props: tone: 'neutral' \| 'danger' \| 'success'; size: 'sm' \| 'md' \| 'lg'\. Examples: neutral, danger, long-text\. States: default, hover\.$/m);
    assert.match(textOf(guide), /^- component Widget7:/m);
    assert.equal((await call('flipbook_guide', { topic: 'approved', ids: ['Nope'] })).isError, true);
    const all = await call('flipbook_guide', { topic: 'approved' });
    assert.ok(sizeOf(all) <= LIMIT, `${sizeOf(all)} characters`);
  });

  test('a scene round keeps under the limit too, lists every approved component and points only at the code it names', async () => {
    const result = await call('flipbook_start_round', { kind: 'scene', name: 'LedgerPage', brief: 'The ledger page, a Widget12 per row.', count: 3 });
    assert.ok(sizeOf(result) <= LIMIT, `${sizeOf(result)} characters`);
    const brief = result.content[1].text;
    assert.match(brief, /^- Widget159: /m);
    assert.deepEqual([...brief.matchAll(/components\/(\w+)\/\1\.tsx and \.css/g)].map((m) => m[1]), ['Widget12']);
  });

  test('the porting rules keep under the limit', async () => {
    const result = await call('flipbook_guide', { topic: 'porting' });
    assert.ok(sizeOf(result) <= LIMIT, `${sizeOf(result)} characters`);
  });

  test('a tokens round on a big design system stays under the limit', async () => {
    const result = await call('flipbook_start_round', { kind: 'tokens', brief: 'A darker brand ramp.', count: 2 });
    assert.notEqual(result.isError, true, textOf(result));
    assert.ok(sizeOf(result) <= LIMIT, `${sizeOf(result)} characters`);
    assert.match(jsonOf(result).leftOut, /which approved designs each token reaches/);
    assert.match(result.content[1].text, /Which ones are left out of this answer for room: a design's code is in its folder in the workspace \(components\/, pages\/ or shells\/\), with the tokens it uses\./);
    assert.match(result.content[1].text, /- brand\.s0 = .*; reaches 160$/m);
    assert.match(result.content[1].text, /^- component Widget0: neutral "Neutral", danger "Danger"/m);
  });

  test('a tokens round carries the product description, and cuts it last when the answer is too long', async () => {
    const was = S.getProduct();
    S.saveProduct('## Audience\n\nBookkeepers at small flipbooks.\n');
    const short = await call('flipbook_start_round', { kind: 'tokens', brief: 'A calmer accent.', count: 1 });
    assert.match(short.content[1].text, /^# The product description\n[^]*Bookkeepers at small flipbooks\./);
    assert.doesNotMatch(jsonOf(short).leftOut || '', /the product description/);
    S.saveProduct(`## Audience\n\n${'Bookkeepers at small flipbooks who count every cent. '.repeat(380)}\n`);
    const long = await call('flipbook_start_round', { kind: 'tokens', brief: 'A calmer accent.', count: 1 });
    assert.ok(sizeOf(long) <= LIMIT, `${sizeOf(long)} characters`);
    assert.match(jsonOf(long).leftOut, /the product description/);
    assert.match(jsonOf(long).leftOut, /which approved designs each token reaches/);
    assert.match(long.content[1].text, /^# The product description\nLeft out of this answer for room: read product\.md in the workspace\./);
    S.saveProduct(was);
  });

  test('a tokens approval keeps its list short and says what Needs review is for', async () => {
    const start = jsonOf(await call('flipbook_start_round', { kind: 'tokens', brief: 'A darker accent.', count: 1 }));
    putTokens(start.runId, 'a', { set: { 'color.accent': { $value: '{color.blue.700}' } } }, 'component Widget0 neutral: the accent\ncomponent Widget1 danger: the accent\n');
    const w = await call('flipbook_write_variant', { runId: start.runId, variant: 'a', notes: 'Darker.' });
    assert.notEqual(w.isError, true, textOf(w));
    const result = await call('flipbook_approve', { runId: start.runId, variant: 'a' });
    assert.notEqual(result.isError, true, textOf(result));
    const out = jsonOf(result);
    assert.equal(out.needsReview.length, 60);
    assert.equal(out.moreNeedsReview, MANY - 60);
    assert.match(out.review, /^Needs review is for the person: .*Clear one with flipbook_mark_reviewed only after you looked at that design's render \(flipbook_guide topic "screenshots"\), or when the person asks you to, and never in bulk from reading records\.$/);
    assert.match(out.kept, /separate request the person makes/);
    assert.match(TOOLS.find((t) => t.name === 'flipbook_mark_reviewed').description, /never in bulk from records/);
  });
});

describe('findings saved under a check that no longer exists', () => {
  test('flipbook_checks and flipbook_read leave them out', async () => {
    S.createArtifact('component', 'Stale', 'A stale one.');
    put('runs/stale1/a/Stale.tsx', 'export function Stale() { return null; }\n');
    put('runs/stale1/a/spec.json', { name: 'Stale', kind: 'component', states: [{ id: 'default' }] });
    S.saveRun({ id: 'stale1', kind: 'component', name: 'Stale', brief: 'x', picks: [], createdAt: new Date().toISOString(), variants: [{ id: 'a', status: 'ready', checked: Date.now(), writtenAt: Date.now(), warnings: [{ file: 'Stale.css', rule: 'raw-color', text: 'Raw color #fff is not a token' }, { file: S.RENDERED, rule: 'contrast', text: 'Low contrast' }, { file: S.RENDERED, rule: 'overflow', text: 'It runs past its frame' }] }] });
    const checks = jsonOf(await call('flipbook_checks', { runId: 'stale1' }));
    assert.deepEqual(checks.variants[0].lint, []);
    assert.deepEqual(checks.variants[0].rendered.map((f) => f.rule), ['overflow']);
    const read = jsonOf(await call('flipbook_read', { runId: 'stale1', variant: 'a' }));
    assert.deepEqual(read.warnings.map((w) => w.rule), ['overflow']);
  });
});

describe('decision rounds', () => {
  const start = (decisions, extra = {}) => call('flipbook_start_round', { kind: 'component', name: 'Masthead', brief: 'A masthead', description: 'The top of a page.', haveManual: true, decisions, ...extra });

  test('flipbook_start_round with decisions makes one variant per option, numbered, and names them', async () => {
    const out = await start([{ name: 'Header', part: 'header', fidelity: 'design', options: 3 }, { name: 'Layout', fidelity: 'layout' }], { count: 1 });
    assert.notEqual(out.isError, true, textOf(out));
    const answer = jsonOf(out);
    assert.deepEqual(answer.variants, ['1a', '1b', '1c', '2a', '2b']);
    assert.match(answer.next, /Write each option's files in its folder \(folders\), then call flipbook_write_variant \(runId [a-z0-9-]+\) for it: 1a, 1b, 1c, 2a, 2b, with the plan on the first/);
    const run = S.getRun(answer.runId);
    assert.deepEqual(run.decisions, [
      { n: 1, name: 'Header', part: 'header', fidelity: 'design', options: ['1a', '1b', '1c'] },
      { n: 2, name: 'Layout', fidelity: 'layout', options: ['2a', '2b'] },
    ]);
    assert.equal(run.count, 5);
  });

  test('bad decisions, and decisions on a tokens round, are refused', async () => {
    assert.match(textOf(await start([])), /1 to 6 decisions/);
    assert.match(textOf(await start([{ name: 'X', part: 'Header' }])), /data-part value/);
    assert.match(textOf(await start([{ name: 'X', options: 5 }])), /2 to 4/);
    assert.match(textOf(await start([{ name: 'X', fidelity: 'sketch' }])), /"design" or "layout"/);
    assert.match(textOf(await start([{ name: '' }])), /needs a name/);
    assert.match(textOf(await call('flipbook_start_round', { kind: 'tokens', brief: 'Warmer', decisions: [{ name: 'X' }] })), /tokens round asks no decisions/);
  });

  test('options are written by their ids, the plan takes numbered lines, and the summary shows decisions and choices', async () => {
    const { runId } = jsonOf(await start([{ name: 'Header', part: 'header', options: 2 }, { name: 'Footer', part: 'footer', options: 2 }]));
    const bad = await call('flipbook_write_variant', { runId, variant: 'a' });
    assert.match(textOf(bad), /one of the round's options: 1a, 1b, 2a, 2b/);
    const written = await writeSample(runId, '1b', 'Masthead', 0, { plan: '1A: Quiet: a thin bar.\n1B: Bold: a tall band.\n2A: Links: a row of links.\n2B: Stack: links stacked.' });
    assert.notEqual(written.isError, true, textOf(written));
    assert.equal(jsonOf(written).variant, '1b');
    assert.equal(jsonOf(written).recommendNext, undefined);
    const run = S.getRun(runId);
    assert.deepEqual(run.plan.map((p) => [p.id, p.name]), [['1a', 'Quiet'], ['1b', 'Bold'], ['2a', 'Links'], ['2b', 'Stack']]);
    assert.ok(fs.existsSync(path.join(S.variantDir(runId, '1b'), 'Masthead.tsx')));
    S.saveRun({ ...S.getRun(runId), chosen: { 1: '1b' } });
    const round = jsonOf(await call('flipbook_read', { runId })).round;
    assert.deepEqual(round.decisions, [{ n: 1, name: 'Header', part: 'header', fidelity: 'design', options: ['1A', '1B'] }, { n: 2, name: 'Footer', part: 'footer', fidelity: 'design', options: ['2A', '2B'] }]);
    assert.deepEqual(round.chosen, ['1B']);
    assert.deepEqual(round.open, [2]);
    assert.equal(round.variants.find((v) => v.id === '1b').plan, 'Bold');
  });

  test('approve refuses an option of a round of several decisions, and a layout option', async () => {
    const several = jsonOf(await start([{ name: 'Header', part: 'header' }, { name: 'Footer', part: 'footer' }])).runId;
    await writeSample(several, '1a', 'Masthead');
    const refused = await call('flipbook_approve', { runId: several, variant: '1a' });
    assert.equal(refused.isError, true);
    assert.equal(textOf(refused), `Round ${several} asks several decisions. Combine the person's picks in a new round: flipbook_start_round with picks, one per chosen option, each note saying which part to take.`);
    assert.throws(() => S.approveVariant(several, '1a'), (e) => e.status === 409 && /asks several decisions/.test(e.message));
    const layout = jsonOf(await start([{ name: 'Arrangement', fidelity: 'layout', options: 3 }])).runId;
    await writeSample(layout, '1c', 'Masthead');
    assert.equal(textOf(await call('flipbook_approve', { runId: layout, variant: '1c' })), '1C is a layout: a gray wireframe. Start a design round with it as a pick to design it in full.');
    assert.equal(S.getRun(layout).approved, undefined);
  });

  test('a round of one decision at design fidelity is approved as before, and picks take a numbered option', async () => {
    const { runId } = jsonOf(await start([{ name: 'Header', part: 'header', options: 2 }]));
    await writeSample(runId, '1a', 'Masthead');
    await writeSample(runId, '1b', 'Masthead', 1);
    const later = await start(undefined, { picks: [{ runId, variant: '1B', note: 'Take the header.' }], count: 1 });
    assert.notEqual(later.isError, true, textOf(later));
    assert.deepEqual(S.getRun(jsonOf(later).runId).picks.map((p) => [p.runId, p.variant]), [[runId, '1b']]);
    await call('flipbook_dismiss', { runId: jsonOf(later).runId });
    const approved = await call('flipbook_approve', { runId, variant: '1b' });
    assert.notEqual(approved.isError, true, textOf(approved));
    assert.equal(S.getRun(runId).approved, '1b');
    assert.equal(read('components/Masthead/Masthead.tsx'), fs.readFileSync(path.join(S.variantDir(runId, '1b'), 'Masthead.tsx'), 'utf8'));
  });

  test('the variant descriptions allow decision options', () => {
    const approve = TOOLS.find((t) => t.name === 'flipbook_approve');
    assert.match(approve.inputSchema.properties.variant.description, /a decision option such as 1b/);
    const startTool = TOOLS.find((t) => t.name === 'flipbook_start_round');
    assert.deepEqual(startTool.inputSchema.properties.decisions.items.properties.fidelity.enum, ['design', 'layout']);
  });
});

describe('finishing a variant from its folder', () => {
  const start = async (name, extra = {}) => jsonOf(await call('flipbook_start_round', { kind: 'component', name, brief: 'A card.', count: 1, haveManual: true, ...extra }));
  const stateOfVariant = (runId, variant = 'a') => S.getRun(runId).variants.find((v) => v.id === variant);
  const approvedWithCode = (name, index = 0) => {
    S.createArtifact('component', name, `A ${name}.`);
    const made = sampleFiles(name, index, false);
    for (const [file, text] of Object.entries(made.files)) put(`components/${name}/${file}`, text);
    S.saveSpec('component', name, { ...S.getArtifact('component', name).spec, ...made.spec, status: 'approved' });
    return made;
  };

  before(() => {
    resetRoot();
    setSelection({});
  });

  test('the start answer names every variant folder, made and empty, with forward slashes', async () => {
    const out = await start('Folderly');
    assert.deepEqual(Object.keys(out.folders), ['a']);
    assert.equal(out.folders.a, S.variantDir(out.runId, 'a').split(path.sep).join('/'));
    assert.ok(!out.folders.a.includes('\\'));
    assert.deepEqual(fs.readdirSync(out.folders.a), []);
    assert.match(out.next, /folders/);
  });

  const refusals = [
    ['an empty folder', (dir) => {}, /is empty/],
    ['a sub-folder', (dir, n) => {
      putSample(dir.run, 'a', n);
      fs.mkdirSync(path.join(dir.path, 'extra'));
    }, /extra in .* is a folder/],
    ['a file that is not a design file', (dir, n) => {
      putSample(dir.run, 'a', n);
      fs.writeFileSync(path.join(dir.path, 'notes.md'), 'x');
    }, /notes\.md cannot be part of a variant/],
    ['a missing demo', (dir, n) => {
      putSample(dir.run, 'a', n);
      fs.rmSync(path.join(dir.path, `${n}.demo.tsx`));
    }, /has no Folder\w+\.demo\.tsx/],
    ['a missing component file', (dir, n) => {
      putSample(dir.run, 'a', n);
      fs.rmSync(path.join(dir.path, `${n}.tsx`));
    }, /has no Folder\w+\.tsx/],
    ['a wrong-case name', (dir, n) => {
      putSample(dir.run, 'a', n);
      fs.renameSync(path.join(dir.path, `${n}.tsx`), path.join(dir.path, `${n.toLowerCase()}.tmp`));
      fs.renameSync(path.join(dir.path, `${n}.tmp`.toLowerCase()), path.join(dir.path, `${n.toLowerCase()}.tsx`));
    }, /Rename folder\w+\.tsx to Folder\w+\.tsx/],
    ['a missing CSS the code imports', (dir, n) => {
      putSample(dir.run, 'a', n);
      fs.rmSync(path.join(dir.path, `${n}.css`));
    }, /imports \.\/Folder\w+\.css, which the folder does not have/],
    ['no spec.json', (dir, n) => {
      putSample(dir.run, 'a', n);
      fs.rmSync(path.join(dir.path, 'spec.json'));
    }, /has no spec\.json/],
    ['a spec.json that is not JSON', (dir, n) => {
      putSample(dir.run, 'a', n);
      fs.writeFileSync(path.join(dir.path, 'spec.json'), '{ not json');
    }, /line 1, column 3/],
    ['a spec.json that is not an object', (dir, n) => {
      putSample(dir.run, 'a', n);
      fs.writeFileSync(path.join(dir.path, 'spec.json'), '[1, 2]');
    }, /spec\.json/],
    ['an empty component file', (dir, n) => {
      putSample(dir.run, 'a', n);
      fs.writeFileSync(path.join(dir.path, `${n}.tsx`), '');
    }, /Folder\w+\.tsx in the folder is empty/],
    ['a spec.json that is a patch', (dir, n) => {
      putSample(dir.run, 'a', n);
      fs.writeFileSync(path.join(dir.path, 'spec.json'), JSON.stringify({ patch: true, description: 'x' }));
    }, /is the whole spec, not a patch/],
  ];

  refusals.forEach(([what, set, expected], i) => {
    test(`${what} is refused with nothing saved, and the variant is not ready`, async () => {
      const name = `Folder${'ABCDEFGHIJKLMNOP'[i]}`;
      const { runId } = await start(name);
      const dir = emptyFolder(runId, 'a');
      set({ run: runId, path: dir }, name);
      const before = fs.readdirSync(dir).sort();
      const out = await call('flipbook_write_variant', { runId, variant: 'a', notes: 'Should not be kept.' });
      assert.equal(out.isError, true, textOf(out));
      assert.match(textOf(out), expected);
      const v = stateOfVariant(runId);
      assert.equal(v.status, 'generating');
      assert.notEqual(v.notes, 'Should not be kept.');
      assert.equal(v.writtenAt, undefined);
      assert.deepEqual(fs.readdirSync(dir).sort(), before, 'the folder is as the agent left it');
    });
  });

  test('an empty CSS file the code imports, a spec.json with a BOM, and the files an OS or editor leaves are all fine', async () => {
    const { runId } = await start('Folderfine');
    putSample(runId, 'a', 'Folderfine');
    const dir = S.variantDir(runId, 'a');
    fs.writeFileSync(path.join(dir, 'Folderfine.css'), '');
    fs.writeFileSync(path.join(dir, 'spec.json'), `\uFEFF${fs.readFileSync(path.join(dir, 'spec.json'), 'utf8')}`);
    for (const stray of ['.DS_Store', 'Thumbs.db', 'desktop.ini', '.Folderfine.tsx.swp']) fs.writeFileSync(path.join(dir, stray), 'x');
    const out = await call('flipbook_write_variant', { runId, variant: 'a', notes: 'Fine: all of it.' });
    assert.notEqual(out.isError, true, textOf(out));
    assert.equal(stateOfVariant(runId).status, 'ready');
  });

  test('a variant whose folder changed after its last finish is not approved until it is finished again', async () => {
    const { runId } = await start('Folderedit');
    putSample(runId, 'a', 'Folderedit');
    const dir = S.variantDir(runId, 'a');
    assert.notEqual((await call('flipbook_write_variant', { runId, variant: 'a', notes: 'Edit: one.' })).isError, true);
    fs.appendFileSync(path.join(dir, 'Folderedit.css'), '.ds-folderedit { color: var(--color-text); }\n');
    const refused = await call('flipbook_approve', { runId, variant: 'a' });
    assert.equal(refused.isError, true, textOf(refused));
    assert.match(textOf(refused), /changed in its folder after Flipbook last checked it/);
    assert.notEqual((await call('flipbook_write_variant', { runId, variant: 'a' })).isError, true);
    const approved = await call('flipbook_approve', { runId, variant: 'a' });
    assert.notEqual(approved.isError, true, textOf(approved));
  });

  test('a one-variant round takes a recommend quietly, with no error', async () => {
    const { runId } = await start('Folderone');
    putSample(runId, 'a', 'Folderone');
    const out = jsonOf(await call('flipbook_write_variant', { runId, variant: 'a', notes: 'One: only.', recommend: { variant: 'a', why: 'The only one.' } }));
    assert.equal(out.status, 'ready');
    assert.equal(out.recommendError, undefined);
  });

  test('a finish that works marks the variant ready, sets its notes, fills uses, and answers with the lint', async () => {
    approvedWithCode('Gadget');
    const { runId } = await start('Folderful');
    const made = putSample(runId, 'a', 'Folderful');
    const spec = JSON.parse(fs.readFileSync(path.join(S.variantDir(runId, 'a'), 'spec.json'), 'utf8'));
    fs.writeFileSync(path.join(S.variantDir(runId, 'a'), 'spec.json'), JSON.stringify({ ...spec, name: 'Wrong', kind: 'scene', status: 'approved' }));
    const tsxFile = path.join(S.variantDir(runId, 'a'), 'Folderful.tsx');
    fs.writeFileSync(tsxFile, `import { Gadget } from '@ds/Gadget/Gadget';\nexport const g = Gadget;\n${fs.readFileSync(tsxFile, 'utf8')}`);
    const out = await call('flipbook_write_variant', { runId, variant: 'a', notes: 'Folderful: a plain card.' });
    assert.notEqual(out.isError, true, textOf(out));
    const answer = jsonOf(out);
    assert.equal(answer.status, 'ready');
    assert.ok(Array.isArray(answer.lint));
    const v = stateOfVariant(runId);
    assert.equal(v.status, 'ready');
    assert.equal(v.notes, 'Folderful: a plain card.');
    const stored = JSON.parse(fs.readFileSync(path.join(S.variantDir(runId, 'a'), 'spec.json'), 'utf8'));
    assert.equal(stored.name, 'Folderful');
    assert.equal(stored.kind, 'component');
    assert.equal(stored.status, 'draft');
    assert.deepEqual(stored.uses.components, ['Gadget']);
    assert.deepEqual(stored.examples, made.spec.examples);
    const again = await call('flipbook_write_variant', { runId, variant: 'a' });
    assert.notEqual(again.isError, true);
    assert.equal(stateOfVariant(runId).notes, 'Folderful: a plain card.', 'a later call without notes keeps them');
    assert.equal(stateOfVariant(runId).agentWrites, 1);
  });

  test('a finish whose spec.json writes undefined still lands, with a spec-undefined fix finding', async () => {
    const { runId } = await start('Folderundef');
    const made = putSample(runId, 'a', 'Folderundef');
    fs.writeFileSync(path.join(S.variantDir(runId, 'a'), 'spec.json'), JSON.stringify(made.spec, null, 2).replace('{', '{\n  "knobs": undefined,'));
    const answer = jsonOf(await call('flipbook_write_variant', { runId, variant: 'a', notes: NOTE }));
    assert.equal(answer.status, 'ready');
    assert.ok(answer.lint.some((w) => w.rule === 'spec-undefined'), JSON.stringify(answer.lint));
  });

  test('a revision of the current design starts with its files and spec.json in every folder', async () => {
    const made = approvedWithCode('Seeded');
    const out = await start('Seeded', { fromCurrent: true, count: 2 });
    assert.deepEqual(Object.keys(out.folders), ['a', 'b']);
    for (const dir of Object.values(out.folders)) {
      assert.deepEqual(fs.readdirSync(dir).sort(), ['Seeded.css', 'Seeded.demo.tsx', 'Seeded.tsx', 'spec.json']);
      assert.equal(fs.readFileSync(path.join(dir, 'Seeded.tsx'), 'utf8'), made.files['Seeded.tsx']);
      assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'spec.json'), 'utf8')).description, made.spec.description);
    }
    const done = await call('flipbook_write_variant', { runId: out.runId, variant: 'a', notes: 'Seeded: unchanged.' });
    assert.notEqual(done.isError, true, textOf(done));
    assert.equal(stateOfVariant(out.runId).status, 'ready');
    assert.match(jsonOf(done).unchanged, /same as the design this round revises: if you meant to change it, check that your edits were saved/);
    fs.appendFileSync(path.join(out.folders.b, 'Seeded.css'), '.ds-seeded { gap: var(--space-2); }\n');
    const changed = jsonOf(await call('flipbook_write_variant', { runId: out.runId, variant: 'b', notes: 'Seeded: gap.' }));
    assert.equal(changed.unchanged, undefined, 'an edited revision is not called unchanged');
  });

  test('a round with one pick starts with the picked variant\'s files in its folder', async () => {
    const first = await start('Picked');
    const made = putSample(first.runId, 'a', 'Picked', 1);
    assert.notEqual((await call('flipbook_write_variant', { runId: first.runId, variant: 'a', notes: NOTE })).isError, true);
    const refined = await start('Picked', { picks: [{ runId: first.runId, variant: 'a', note: 'Keep it.' }] });
    const dir = refined.folders.a;
    assert.deepEqual(fs.readdirSync(dir).sort(), ['Picked.css', 'Picked.demo.tsx', 'Picked.tsx', 'spec.json']);
    assert.equal(fs.readFileSync(path.join(dir, 'Picked.tsx'), 'utf8'), fs.readFileSync(path.join(S.variantDir(first.runId, 'a'), 'Picked.tsx'), 'utf8'));
    assert.equal(fs.readFileSync(path.join(dir, 'Picked.tsx'), 'utf8').trim(), made.files['Picked.tsx'].trim());
    const two = await start('Picked', { count: 2, picks: [{ runId: first.runId, variant: 'a' }, { runId: first.runId, variant: 'a' }] });
    for (const d of Object.values(two.folders)) assert.deepEqual(fs.readdirSync(d), [], 'two picks seed nothing');
    const plain = await start('Picked');
    assert.deepEqual(fs.readdirSync(plain.folders.a), [], 'a new design starts empty');
  });

  test('in a decision round, finishing the first option copies its files into the option folders that are still empty', async () => {
    const out = jsonOf(await call('flipbook_start_round', { kind: 'component', name: 'Deciding', brief: 'x', haveManual: true, decisions: [{ name: 'Header', part: 'header', options: 3 }] }));
    assert.deepEqual(Object.keys(out.folders), ['1a', '1b', '1c']);
    for (const dir of Object.values(out.folders)) assert.deepEqual(fs.readdirSync(dir), []);
    fs.writeFileSync(path.join(putFolder(out.runId, '1c', { 'Mine.tsx': 'export const Mine = 1;\n' }), 'keep.txt'), 'x');
    const made = putSample(out.runId, '1a', 'Deciding');
    const done = await call('flipbook_write_variant', { runId: out.runId, variant: '1a', notes: NOTE });
    assert.notEqual(done.isError, true, textOf(done));
    const b = fs.readdirSync(out.folders['1b']).sort();
    assert.deepEqual(b, ['Deciding.css', 'Deciding.demo.tsx', 'Deciding.tsx', 'spec.json']);
    assert.equal(fs.readFileSync(path.join(out.folders['1b'], 'Deciding.tsx'), 'utf8'), made.files['Deciding.tsx']);
    assert.deepEqual(fs.readdirSync(out.folders['1c']).sort(), ['Mine.tsx', 'keep.txt'], 'a folder with files is left alone');
    assert.equal(stateOfVariant(out.runId, '1b').status, 'generating', 'a seeded folder is not a written variant');
  });
});

describe('what the agent changes is kept as versions, without anything listing them in between', () => {
  const indexOf = (rel) => JSON.parse(read(`versions/${rel}/index.json`)).versions;
  const approveNew = async (index) => {
    const { runId } = jsonOf(await call('flipbook_start_round', { kind: 'component', name: 'Ledger', brief: 'A small ledger.', count: 1 }));
    await writeSample(runId, 'a', 'Ledger', index);
    const out = await call('flipbook_approve', { runId, variant: 'a' });
    assert.notEqual(out.isError, true, textOf(out));
    return read('components/Ledger/Ledger.tsx') + read('components/Ledger/Ledger.css');
  };
  const codeOf = (id) => {
    const files = V.versionFiles('component', 'Ledger', id);
    return files['Ledger.tsx'] + files['Ledger.css'];
  };

  test('approving twice keeps both looks', async () => {
    const first = await approveNew(0);
    const second = await approveNew(1);
    assert.notEqual(first, second);
    const kept = indexOf('components/Ledger');
    assert.deepEqual(kept.map((v) => v.source.type), ['approved', 'approved']);
    assert.deepEqual(kept.map((v) => codeOf(v.id)), [first, second]);
  });

  test('a file changed by hand before an approval is kept too', async () => {
    const byHand = `${read('components/Ledger/Ledger.css')}\n.by-hand{color:red}\n`;
    put('components/Ledger/Ledger.css', byHand);
    S.forget();
    await approveNew(0);
    assert.ok(indexOf('components/Ledger').some((v) => V.versionFiles('component', 'Ledger', v.id)['Ledger.css'] === byHand));
  });

  test('two token changes in a row are two versions, by the agent', async () => {
    const values = ['#f1f1f1', '#f2f2f2'];
    for (const $value of values) await call('flipbook_set_tokens', { patch: { set: { 'color.bg': { $value, $type: 'color' } } } });
    const last = indexOf('tokens').slice(-2);
    assert.deepEqual(last.map((v) => v.source), [{ type: 'edit', by: 'agent' }, { type: 'edit', by: 'agent' }]);
    assert.deepEqual(last.map((v) => JSON.parse(V.versionFiles('tokens', 'tokens', v.id)['tokens.json']).color.bg.$value), values);
  });

  test('changes sent all at once are each kept, by the agent', async () => {
    const values = ['#e1e1e1', '#e2e2e2', '#e3e3e3', '#e4e4e4'];
    await Promise.all(values.map(($value) => call('flipbook_set_tokens', { patch: { set: { 'color.bg': { $value, $type: 'color' } } } })));
    const last = indexOf('tokens').slice(-4);
    assert.deepEqual(last.map((v) => v.source.by), ['agent', 'agent', 'agent', 'agent']);
    assert.deepEqual(last.map((v) => JSON.parse(V.versionFiles('tokens', 'tokens', v.id)['tokens.json']).color.bg.$value), values);
  });

  test('two rule changes in a row are two versions', async () => {
    const before = V.list('rules', 'rules').versions.length;
    for (const title of ['Ledger one', 'Ledger two']) {
      const out = await call('flipbook_rules', { action: 'add', title, rule: `${title} is flat.`, said: 'Keep it flat.' });
      assert.notEqual(out.isError, true, textOf(out));
    }
    assert.equal(indexOf('rules').length, before + 2);
  });

  test('a rename keeps every look under the new name', async () => {
    const before = indexOf('components/Ledger').length;
    const out = await call('flipbook_rename', { kind: 'component', name: 'Ledger', to: 'Journal' });
    assert.notEqual(out.isError, true, textOf(out));
    assert.ok(indexOf('components/Journal').length >= before);
  });
});
