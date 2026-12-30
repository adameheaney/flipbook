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
import { putSample, emptyFolder } from './fixtures/folder.js';
import { rpc, call, textOf, jsonOf, NOTE, writeSample } from './fixtures/mcpCalls.js';
import { answer, mcpMiddleware } from '../server/mcp/server.js';
import { TOOLS } from '../server/mcp/tools.js';
import { HEADLESS_SHOT } from '../server/mcp/guide.js';
import { setHost } from '../server/host.js';
import { setSelection, getSelection, setAgentEvents, openInAppConfirmed, setChecker } from '../server/mcp/agentState.js';

before(async () => {
  resetRoot();
  await iconsReady;
});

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
    assert.match(text, /width=1440 for scenes and app shells \(or the screen the size in spec\.json names: phone 390, tablet 768, monitor 1920\), width=1180 for components \(light and dark\), and width=390/);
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

