import { ROOT, put, read, resetRoot } from './setup.js';
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as S from '../server/store.js';
import * as H from '../server/history/history.js';
import * as V from '../server/versions.js';
import * as T from '../server/rounds/tokenRound.js';
import { setChecker } from '../server/mcp/agentState.js';

const stampOf = (runId, id) => {
  const now = S.getRun(runId);
  return { writtenAt: now.variants.find((x) => x.id === id).writtenAt, tokens: S.getTokens().hash, showcase: T.showcaseMark(now.showcase) };
};


const TOKENS = {
  color: {
    green: { 500: { $value: '#22c55e', $type: 'color' }, 700: { $value: '#15803d', $type: 'color' } },
    success: { $value: '{color.green.700}', $type: 'color', $extensions: { mode: { dark: '{color.green.500}' } } },
    accent: { $value: '{color.success}', $type: 'color' },
    text: { $value: '#111111', $type: 'color', $extensions: { mode: { dark: '#eeeeee' } } },
    bg: { $value: '#ffffff', $type: 'color' },
  },
};

function approved(name, css, spec) {
  S.createArtifact('component', name);
  put(`components/${name}/${name}.tsx`, `export function ${name}() { return null; }\n`);
  put(`components/${name}/${name}.css`, css);
  const was = S.getArtifact('component', name).spec;
  S.saveSpec('component', name, { ...was, status: 'approved', ...spec });
}

function setUp() {
  resetRoot();
  fs.rmSync(path.join(ROOT, 'runs', '.history'), { recursive: true, force: true });
  fs.rmSync(path.join(ROOT, 'versions'), { recursive: true, force: true });
  put('tokens.json', TOKENS);
  S.compileTokens();
  approved('Toast', '.ds-toast { color: var(--color-accent); }\n', { examples: [{ id: 'success', label: 'Success' }, { id: 'error', label: 'Error' }], states: [{ id: 'default', label: 'Default' }] });
  approved('Badge', '.ds-badge { color: var(--color-text); background: var(--color-bg); }\n', { examples: [{ id: 'neutral', label: 'Neutral' }], states: [{ id: 'default' }] });
}

const SHOWCASE = 'component Toast success: the success tone\ncomponent Badge neutral: small text';
const reply = (patch, showcase = SHOWCASE, notes = 'Deeper green.') => ({ tokens: patch, showcase, notes });
const GREEN = { set: { 'color.success': { $value: '{color.green.500}' } } };

function round(count = 2) {
  return T.startTokenRound({ brief: 'I do not like the success colors', count, chat: 'c1' });
}

const served = (id) => T.withDerived(S.getRun(id));

describe('tokens round: validating variant data', () => {
  beforeEach(setUp);

  test('reads tokens, showcase and notes', () => {
    const run = round();
    const v = T.writeTokenVariant(run.id, 'a', reply({ set: { 'color.success': { $value: '{color.green.500}' } }, dark: { 'color.text': null } }));
    assert.deepEqual(v.tokens, { set: { 'color.success': { $value: '{color.green.500}' } }, dark: { 'color.text': null } });
    assert.deepEqual(S.getRun(run.id).showcase, [
      { kind: 'component', name: 'Toast', view: 'success', why: 'the success tone' },
      { kind: 'component', name: 'Badge', view: 'neutral', why: 'small text' },
    ]);
    assert.equal(v.notes, 'Deeper green.');
  });

  test('says exactly what is wrong', () => {
    const run = round();
    const fails = (data, pattern) => assert.throws(() => T.writeTokenVariant(run.id, 'a', data), (e) => e.status === 400 && pattern.test(e.message));
    fails({ tokens: '{ nope', showcase: SHOWCASE }, /not valid JSON/);
    fails(reply({ remove: ['color.bg'] }), /cannot remove tokens/);
    fails(reply({ set: {}, other: 1 }), /"other"/);
    fails(reply({ set: { 'color.bg': { $value: '#000', $type: 'color' } } }), /may only change "\$value"/);
    fails(reply({ set: { 'color.bg': { $value: '' } } }), /empty "\$value"/);
    fails(reply({ dark: { 'color.bg': 3 } }), /not text or null/);
    fails(reply({}), /changes no token/);
    fails(reply(GREEN, 'Toast success'), /Showcase line 1/);
  });
});

describe('tokens round: reach', () => {
  beforeEach(setUp);

  test('reaches items directly and through aliases, in light and dark', () => {
    const reach = T.tokenReach(S.getTokens().flat, {
      'component/Toast': { 'Toast.css': '.a { color: var(--color-accent); }' },
      'component/Badge': { 'Badge.css': '.b { color: var(--color-text); }' },
    });
    assert.deepEqual(reach['color.accent'], [{ kind: 'component', name: 'Toast', direct: true }]);
    assert.deepEqual(reach['color.success'], [{ kind: 'component', name: 'Toast', direct: false }]);
    assert.deepEqual(reach['color.green.700'], [{ kind: 'component', name: 'Toast', direct: false }]);
    assert.deepEqual(reach['color.green.500'], [{ kind: 'component', name: 'Toast', direct: false }], 'reached through the dark value');
    assert.deepEqual(reach['color.text'], [{ kind: 'component', name: 'Badge', direct: true }]);
    assert.deepEqual(reach['color.bg'], []);
  });

  test('the brief lists tokens with values, reach, and each design\'s views', () => {
    const brief = T.tokenBrief();
    assert.match(brief, /color\.success = \{color\.green\.700\} \(#15803d\); dark \{color\.green\.500\} \(#22c55e\); through aliases Toast/);
    assert.match(brief, /color\.bg = #ffffff; used by Badge/);
    assert.match(brief, /component Toast: success "Success", error "Error", default "Default"/);
    assert.match(brief, /component Badge: neutral "Neutral", default/);
  });
});

describe('tokens round: starting and writing', () => {
  beforeEach(setUp);

  test('a round is a run of kind tokens with generating variants, and nothing starts', () => {
    const run = round(3);
    assert.equal(run.kind, 'tokens');
    assert.equal(run.name, 'Tokens');
    assert.equal(run.planned, 3);
    assert.deepEqual(run.variants.map((v) => [v.id, v.status]), [['a', 'generating'], ['b', 'generating'], ['c', 'generating']]);
    assert.deepEqual(S.getRun(run.id).variants.map((v) => v.id), ['a', 'b', 'c']);
    assert.match(read('decisions.jsonl'), /"action":"tokens-round-started"/);
  });

  test('writes the patch, the showcase and the plan', () => {
    const run = round();
    const v = T.writeTokenVariant(run.id, 'a', reply(GREEN), [{ name: 'Bright green', idea: 'Lighter success', axes: ['color'] }]);
    assert.equal(v.status, 'ready');
    assert.deepEqual(v.tokens, GREEN);
    assert.deepEqual(v.changes, ['Changes token color-success: {color.green.700} to {color.green.500}']);
    const now = S.getRun(run.id);
    assert.equal(now.showcase.length, 2);
    assert.deepEqual(now.plan, [{ id: 'a', name: 'Bright green', idea: 'Lighter success', axes: ['color'] }]);
    assert.ok(now.variants[0].writtenAt && now.variants[0].finishedAt);
    assert.deepEqual(JSON.parse(read(`runs/${run.id}/a/tokens.json`)), GREEN);
    assert.equal(now.variants[0].vars, undefined, 'derived data is not stored');
  });

  test('later writes may leave the showcase out; the first may not', () => {
    const run = round();
    assert.throws(() => T.writeTokenVariant(run.id, 'a', reply(GREEN, null)), /no showcase yet/);
    assert.throws(() => T.writeTokenVariant(run.id, 'a', reply(GREEN, '')), /no showcase yet/, 'an empty section on the first write is no showcase');
    T.writeTokenVariant(run.id, 'a', reply(GREEN));
    T.writeTokenVariant(run.id, 'a', reply(GREEN, ''));
    assert.equal(S.getRun(run.id).showcase.length, 2, 'an empty section keeps the round\'s showcase');
    T.writeTokenVariant(run.id, 'b', reply({ dark: { 'color.text': '#ffffff' } }, null));
    assert.equal(S.getRun(run.id).variants[1].status, 'ready');
    assert.equal(S.getRun(run.id).showcase.length, 2);
  });

  test('refuses patches that do not fit today\'s tokens', () => {
    const run = round();
    const fails = (patch, pattern) => assert.throws(() => T.writeTokenVariant(run.id, 'a', reply(patch)), (e) => e.status === 400 && pattern.test(e.message));
    fails({ set: { 'color.new': { $value: '#000' } } }, /color\.new is not a token today/);
    fails({ dark: { 'color.nope': '#000' } }, /color\.nope is not a token today/);
    fails({ set: { 'color.green': { $value: '#000' } } }, /color\.green is a group today, not a token: it holds color\.green\.500, color\.green\.700\. Change one of those instead/);
    fails({ set: { 'color.success': { $value: '{color.red.500}' } } }, /points to \{color\.red\.500\}/);
    fails({ set: { 'color.bg': { $value: '#ffffff' } } }, /leaves every token as it is/);
  });

  test('refuses a showcase that does not name approved designs and their views', () => {
    const run = round();
    const fails = (showcase, pattern) => assert.throws(() => T.writeTokenVariant(run.id, 'a', reply(GREEN, showcase)), (e) => e.status === 400 && pattern.test(e.message));
    fails('component Toast success: one', /1 entry\. It needs 2 to 8/);
    fails(Array.from({ length: 9 }, () => 'component Toast success: x').join('\n'), /9 entries/);
    fails('component Toast success: a\ncomponent Card main: b', /Card, which is not an approved design/);
    fails('component Toast success: a\ncomponent Badge loud: b', /Badge has no example or state "loud"\. It has neutral, default/);
  });

  test('refuses a decided round, a missing variant and a run that is not a tokens round', () => {
    const run = round();
    assert.throws(() => T.writeTokenVariant(run.id, 'e', reply(GREEN)), /no variant E/);
    S.saveRun({ ...S.getRun(run.id), approved: 'b' });
    assert.throws(() => T.writeTokenVariant(run.id, 'a', reply(GREEN)), /decided/);
    S.saveRun({ id: 'comp', kind: 'component', name: 'Toast', brief: '', createdAt: '2026-01-01T00:00:00Z', variants: [{ id: 'a', status: 'ready' }] });
    assert.throws(() => T.writeTokenVariant('comp', 'a', reply(GREEN)), /not a tokens round/);
  });
});

describe('tokens round: derived data', () => {
  beforeEach(setUp);

  test('light vars follow an alias chain, written as var() of the token itself', () => {
    const run = round();
    T.writeTokenVariant(run.id, 'a', reply(GREEN));
    const v = served(run.id).variants[0];
    assert.deepEqual(v.vars.light, { '--color-success': 'var(--color-green-500)', '--color-accent': 'var(--color-success)' });
    assert.deepEqual(v.vars.dark, {}, 'the success token keeps its own dark value');
  });

  test('a dark value of its own changes only dark', () => {
    const run = round();
    T.writeTokenVariant(run.id, 'a', reply({ dark: { 'color.text': '#ffffff' } }));
    const v = served(run.id).variants[0];
    assert.deepEqual(v.vars, { light: {}, dark: { '--color-text': '#ffffff' } });
    assert.deepEqual(v.changes, ['Changes dark value of token color-text: #eeeeee to #ffffff']);
  });

  test('removing a dark value makes dark follow light, through the chain', () => {
    const run = round();
    T.writeTokenVariant(run.id, 'a', reply({ dark: { 'color.success': null } }));
    const v = served(run.id).variants[0];
    assert.deepEqual(v.vars.light, {});
    assert.deepEqual(v.vars.dark, { '--color-success': 'var(--color-green-700)', '--color-accent': 'var(--color-success)' });
  });

  test('a patch that stops applying makes its variant an error, and others stay', () => {
    const run = round();
    T.writeTokenVariant(run.id, 'a', reply(GREEN));
    T.writeTokenVariant(run.id, 'b', reply({ dark: { 'color.text': '#ffffff' } }, null));
    const raw = structuredClone(TOKENS);
    delete raw.color.success;
    raw.color.accent.$value = '{color.green.700}';
    put('tokens.json', raw);
    const [a, b] = served(run.id).variants;
    assert.equal(a.status, 'error');
    assert.match(a.error, /no longer applies.*color\.success is not a token today/);
    assert.equal(a.vars, undefined);
    assert.equal(b.status, 'ready');
    assert.deepEqual(b.vars.dark, { '--color-text': '#ffffff' });
    assert.equal(S.getRun(run.id).variants[0].status, 'ready', 'nothing is written to run.json');
  });

  test('the runs feed serves derived data and sees token changes', () => {
    const run = round();
    T.writeTokenVariant(run.id, 'a', reply(GREEN));
    const first = S.runsSince('');
    assert.deepEqual(first.runs.find((r) => r.id === run.id).variants[0].vars.light['--color-success'], 'var(--color-green-500)');
    put('tokens.json', { ...TOKENS, color: { ...TOKENS.color, green: { ...TOKENS.color.green, 500: { $value: '#00ff00', $type: 'color' } } } });
    const next = S.runsSince(first.version);
    assert.notEqual(next.version, first.version);
    assert.ok(next.changed.some((r) => r.id === run.id), 'a tokens change resends the open tokens round');
  });
});

describe('tokens round: approve and checks', () => {
  beforeEach(setUp);

  test('approve from the app applies the patch as one undoable step with the variant\'s label', async () => {
    V.sync('tokens', 'tokens');
    const run = round();
    T.writeTokenVariant(run.id, 'b', reply(GREEN), [{ name: 'Calm', idea: 'x', axes: [] }, { name: 'Deep green', idea: 'y', axes: [] }]);
    V.appRequest.begin();
    const out = await T.approveTokenVariant(run.id, 'b', { track: H.track });
    V.syncAll();
    V.appRequest.end();
    assert.equal(out.label, 'Tokens: Deep green (variant B)');
    assert.equal(JSON.parse(read('tokens.json')).color.success.$value, '{color.green.500}');
    assert.match(read('tokens.css'), /--color-success: var\(--color-green-500\)/);
    assert.equal(S.getRun(run.id).approved, 'b');
    assert.equal(H.history().undoLabel, 'Tokens: Deep green (variant B)');
    const log = read('decisions.jsonl').trim().split('\n').map((l) => JSON.parse(l));
    const line = log.find((d) => d.action === 'tokens-round-approved');
    assert.deepEqual([line.run, line.variant, line.changes], [run.id, 'b', ['Changes token color-success: {color.green.700} to {color.green.500}']]);
    const head = V.list('tokens', 'tokens').versions.find((v) => v.live);
    assert.equal(head.label, 'Tokens: Deep green (variant B)');
    await assert.rejects(T.approveTokenVariant(run.id, 'b'), /decided/);

    H.undo();
    assert.equal(JSON.parse(read('tokens.json')).color.success.$value, '{color.green.700}');
    assert.equal(S.getRun(run.id).approved, undefined, 'the round is open again');
    H.redo();
    assert.equal(S.getRun(run.id).approved, 'b');
  });

  test('approve without the app\'s history, as the agent approves, adds no undo step', async () => {
    const run = round();
    T.writeTokenVariant(run.id, 'b', reply(GREEN));
    const out = await T.approveTokenVariant(run.id, 'b');
    assert.deepEqual(out.changes, ['Changes token color-success: {color.green.700} to {color.green.500}']);
    assert.equal(S.getRun(run.id).approved, 'b');
    assert.equal(H.history().canUndo, false);
  });

  test('approve refuses a variant that is not ready, and the component approve refuses tokens rounds', async () => {
    const run = round();
    await assert.rejects(T.approveTokenVariant(run.id, 'a'), /no finished tokens/);
    assert.throws(() => S.approveVariant(run.id, 'a'), /tokens round/);
  });

  test('checks are recorded and their shapes validated', () => {
    const run = round();
    T.writeTokenVariant(run.id, 'a', reply(GREEN));
    const out = T.recordTokenChecks(run.id, 'a', { ...stampOf(run.id, 'a'), unchanged: [1, 1], findings: [{ entry: 0, theme: 'dark', rule: 'contrast', text: 'Text is 2.1:1 on its surface.' }] });
    assert.deepEqual(out.tokenChecks.unchanged, [1]);
    const stored = S.getRun(run.id).variants[0].tokenChecks;
    assert.deepEqual(stored.findings, [{ entry: 0, theme: 'dark', rule: 'contrast', text: 'Text is 2.1:1 on its surface.' }]);
    assert.ok(stored.at > 0);
    assert.throws(() => T.recordTokenChecks(run.id, 'a', { ...stampOf(run.id, 'a'), unchanged: [2], findings: [] }), /from 0 to 1/);
    assert.throws(() => T.recordTokenChecks(run.id, 'a', { ...stampOf(run.id, 'a'), unchanged: [], findings: [{ entry: 0, theme: 'dim', rule: 'x', text: 'y' }] }), /light or dark/);
    assert.throws(() => T.recordTokenChecks(run.id, 'a', { ...stampOf(run.id, 'a'), unchanged: [], findings: 'no' }), /must be a list/);
    assert.throws(() => T.recordTokenChecks(run.id, 'a', { unchanged: [], findings: [] }), /needs "showcase", "tokens" and "writtenAt"/);
  });

  test('checks made under other tokens are not served, so the round is checked again', () => {
    const run = round();
    T.writeTokenVariant(run.id, 'a', reply(GREEN));
    T.recordTokenChecks(run.id, 'a', { ...stampOf(run.id, 'a'), unchanged: [0], findings: [] });
    assert.ok(T.withDerived(S.getRun(run.id)).variants[0].tokenChecks);
    put('tokens.json', { ...TOKENS, color: { ...TOKENS.color, green: { ...TOKENS.color.green, 500: { $value: '#00ff00', $type: 'color' } } } });
    assert.equal(T.withDerived(S.getRun(run.id)).variants[0].tokenChecks, undefined);
  });

  test('a new showcase clears checks made on the old one', () => {
    const run = round();
    T.writeTokenVariant(run.id, 'a', reply(GREEN));
    T.recordTokenChecks(run.id, 'a', { ...stampOf(run.id, 'a'), unchanged: [0], findings: [] });
    T.writeTokenVariant(run.id, 'b', reply({ dark: { 'color.text': '#ffffff' } }, 'component Badge neutral: text\ncomponent Toast error: tone'));
    assert.equal(S.getRun(run.id).variants[0].tokenChecks, undefined);
  });
});

describe('tokens round: what a check result is tied to', () => {
  beforeEach(setUp);

  const stamp = (run, id, extra = {}) => {
    const now = S.getRun(run.id);
    const v = now.variants.find((x) => x.id === id);
    return { unchanged: [0], findings: [], writtenAt: v.writtenAt, tokens: S.getTokens().hash, showcase: T.showcaseMark(now.showcase), drawn: 'd1', ...extra };
  };
  const refused = (fn, re) => assert.throws(fn, (e) => e.status === 409 && re.test(e.message));
  const greener = () => put('tokens.json', { ...TOKENS, color: { ...TOKENS.color, green: { ...TOKENS.color.green, 500: { $value: '#00ff00', $type: 'color' } } } });

  test('the server and the app agree on the showcase mark', async () => {
    const { showcaseMark } = await import('../src/tokenShowcase.ts');
    const run = round();
    T.writeTokenVariant(run.id, 'a', reply(GREEN));
    const showcase = S.getRun(run.id).showcase;
    assert.equal(T.showcaseMark(showcase), showcaseMark(showcase));
  });

  test('a result stores the tokens, showcase, write and designs it was drawn with', () => {
    const run = round();
    T.writeTokenVariant(run.id, 'a', reply(GREEN));
    const body = stamp(run, 'a');
    T.recordTokenChecks(run.id, 'a', body);
    const stored = S.getRun(run.id).variants[0].tokenChecks;
    assert.deepEqual([stored.tokens, stored.showcase, stored.writtenAt, stored.drawn], [body.tokens, body.showcase, body.writtenAt, 'd1']);
    assert.ok(served(run.id).variants[0].tokenChecks);
  });

  test('a result drawn on an older showcase is refused', () => {
    const run = round();
    T.writeTokenVariant(run.id, 'a', reply(GREEN));
    const old = stamp(run, 'a');
    T.writeTokenVariant(run.id, 'b', reply({ dark: { 'color.text': '#ffffff' } }, 'component Badge neutral: text\ncomponent Toast error: tone'));
    refused(() => T.recordTokenChecks(run.id, 'a', old), /showcase changed/);
    assert.equal(S.getRun(run.id).variants[0].tokenChecks, undefined);
    T.recordTokenChecks(run.id, 'a', stamp(run, 'a'));
    assert.ok(served(run.id).variants[0].tokenChecks, 'a result on the new showcase is kept');
  });

  test('a result drawn from an earlier write is refused', async () => {
    const run = round();
    T.writeTokenVariant(run.id, 'a', reply(GREEN));
    const old = stamp(run, 'a');
    await new Promise((r) => setTimeout(r, 5));
    T.writeTokenVariant(run.id, 'a', reply({ set: { 'color.success': { $value: '#14532d' } } }));
    refused(() => T.recordTokenChecks(run.id, 'a', old), /written again/);
    assert.equal(S.getRun(run.id).variants[0].tokenChecks, undefined);
  });

  test('a result drawn under other tokens is refused, and a stored one stops being served when the tokens change', () => {
    const run = round();
    T.writeTokenVariant(run.id, 'a', reply(GREEN));
    refused(() => T.recordTokenChecks(run.id, 'a', stamp(run, 'a', { tokens: 'older' })), /tokens changed/);
    T.recordTokenChecks(run.id, 'a', stamp(run, 'a'));
    const before = S.getRun(run.id).variants[0].tokenChecks.tokens;
    greener();
    assert.notEqual(S.getTokens().hash, before);
    assert.equal(served(run.id).variants[0].tokenChecks, undefined);
    T.recordTokenChecks(run.id, 'a', stamp(run, 'a'));
    assert.equal(S.getRun(run.id).variants[0].tokenChecks.tokens, S.getTokens().hash);
    assert.ok(served(run.id).variants[0].tokenChecks);
  });

  test('flipbook_checks waits for a check made under other tokens to be drawn again', async (t) => {
    setChecker({ ready: () => true });
    t.after(() => setChecker(null));
    const M = await import('../server/mcp/tools.js');
    const { setAgentEvents } = await import('../server/mcp/agentState.js');
    const run = round(1);
    T.writeTokenVariant(run.id, 'a', reply(GREEN));
    T.recordTokenChecks(run.id, 'a', stamp(run, 'a', { unchanged: [1] }));
    greener();
    setAgentEvents({ count: () => 1, broadcast: () => {} });
    try {
      const started = Date.now();
      setTimeout(() => T.recordTokenChecks(run.id, 'a', stamp(run, 'a', { unchanged: [0] })), 700);
      const result = JSON.parse((await M.callTool('flipbook_checks', { runId: run.id, waitSeconds: 5 })).content[0].text);
      assert.ok(Date.now() - started >= 600, 'it waited for the new result');
      const a = result.variants.find((v) => v.variant === 'a');
      assert.equal(a.checked, true);
      assert.match(a.found[0], /does not visibly change showcase entry 1 \(/);
      assert.equal(result.note, undefined);
    } finally {
      setAgentEvents(null);
    }
  });
});

describe('tokens round: a decided round', () => {
  beforeEach(setUp);

  const written = () => {
    const run = round(4);
    T.writeTokenVariant(run.id, 'a', reply(GREEN));
    T.writeTokenVariant(run.id, 'b', reply({ dark: { 'color.text': '#ffffff' } }, null));
    return run;
  };

  test('is still drawn against the tokens as they were, with the approved variant marked', async () => {
    const run = written();
    await T.approveTokenVariant(run.id, 'b');
    const view = served(run.id);
    assert.equal(view.approved, 'b');
    assert.equal(view.tokensBefore, undefined, 'the stored tokens are not sent to the app');
    assert.deepEqual(view.beforeVars, { light: {}, dark: { '--color-text': '#eeeeee' } });
    const [a, b] = view.variants;
    assert.deepEqual(a.vars.light, { '--color-success': 'var(--color-green-500)', '--color-accent': 'var(--color-success)' });
    assert.deepEqual(a.vars.dark, { '--color-text': '#eeeeee' }, 'A is drawn without B, which is in the tokens now');
    assert.deepEqual(a.changes, ['Changes token color-success: {color.green.700} to {color.green.500}']);
    assert.deepEqual(b.vars, { light: {}, dark: {} }, 'B is what the tokens are now');
    assert.deepEqual(b.changes, ['Changes dark value of token color-text: #eeeeee to #ffffff']);
  });

  test('stops the variants still being written; undo reopens the round with them stopped, since nobody writes them any more', async () => {
    const run = written();
    const out = await T.approveTokenVariant(run.id, 'a', { track: H.track });
    assert.deepEqual(out.stopped, ['c', 'd']);
    const [, , c, d] = S.getRun(run.id).variants;
    assert.equal(c.status, 'stopped');
    assert.equal(d.status, 'stopped');
    assert.ok(c.finishedAt > 0);
    H.undo();
    const back = S.getRun(run.id);
    assert.equal(back.approved, undefined);
    assert.deepEqual(back.variants.slice(2).map((v) => [v.status, v.finishedAt > 0]), [['stopped', true], ['stopped', true]]);
    assert.equal(back.variants[0].status, 'ready');
    H.redo();
    assert.deepEqual(S.getRun(run.id).variants.slice(2).map((v) => v.status), ['stopped', 'stopped']);
  });

  test('flipbook_approve says which variants it stopped', async () => {
    const run = written();
    const M = await import('../server/mcp/tools.js');
    const result = JSON.parse((await M.callTool('flipbook_approve', { runId: run.id, variant: 'a' })).content[0].text);
    assert.match(result.stopped, /Variants C, D were still being written and are stopped/);
    assert.equal(S.getRun(run.id).variants[2].status, 'stopped');
  });
});

describe('tokens round: aliases in a patch', () => {
  beforeEach(setUp);

  const fails = (patch, pattern) => {
    const run = round();
    assert.throws(() => T.writeTokenVariant(run.id, 'a', reply(patch)), (e) => e.status === 400 && pattern.test(e.message));
  };

  test('refuses aliases that go in a loop, naming the chain', () => {
    fails({ set: { 'color.success': { $value: '{color.accent}' } } }, /point to each other in a loop: color\.success, then color\.accent, then color\.success again/);
    fails({ dark: { 'color.success': '{color.accent}' } }, /in a loop in dark: color\.success, then color\.accent, then color\.success again/);
    fails({ set: { 'color.green.500': { $value: '{color.accent}' }, 'color.success': { $value: '{color.green.500}' } } }, /loop: color\.green\.500, then color\.accent, then color\.success, then color\.green\.500 again/);
  });

  test('refuses an alias to a token of another type, when both types are known', () => {
    put('tokens.json', { ...TOKENS, space: { 4: { $value: '16px', $type: 'dimension' } }, misc: { $value: '1' } });
    fails({ set: { 'color.bg': { $value: '{space.4}' } } }, /color\.bg is a color token, but it points to \{space\.4\}, which is a dimension token/);
    const run = round();
    assert.equal(T.writeTokenVariant(run.id, 'a', reply({ set: { misc: { $value: '{space.4}' } } })).status, 'ready', 'a token with no type may point anywhere');
  });

  test('a loop is refused at approve too, so it never reaches tokens.json', async () => {
    const run = round();
    T.writeTokenVariant(run.id, 'a', reply(GREEN));
    const now = S.getRun(run.id);
    now.variants[0].tokens = { set: { 'color.success': { $value: '{color.accent}' } } };
    S.saveRun(now);
    await assert.rejects(T.approveTokenVariant(run.id, 'a'), /loop/);
    assert.equal(JSON.parse(read('tokens.json')).color.success.$value, '{color.green.700}');
  });
});

describe('tokens round: flipbook_open', () => {
  beforeEach(setUp);

  test('confirms only when the app reports that round on the Tokens screen', async () => {
    const run = round();
    const other = round();
    const A = await import('../server/mcp/agentState.js');
    const M = await import('../server/mcp/tools.js');
    A.setSelection({ open: { screen: 'tokens', round: run.id } });
    assert.deepEqual(A.getSelection().open, { screen: 'tokens', round: run.id });
    try {
      A.setAgentEvents({ count: () => 1, broadcast: () => setTimeout(() => A.setSelection({ open: { screen: 'tokens', round: run.id } }), 20) });
      assert.match((await M.callTool('flipbook_open', { runId: run.id })).content[0].text, /showing in Flipbook/);
      A.setAgentEvents({ count: () => 1, broadcast: () => setTimeout(() => A.setSelection({ open: { screen: 'tokens', round: other.id } }), 20) });
      assert.match((await M.callTool('flipbook_open', { runId: run.id })).content[0].text, /none reported getting there/);
    } finally {
      A.setAgentEvents(null);
      A.setSelection({});
    }
  });
});

describe('tokens round: a tokens.json that does not parse', () => {
  beforeEach(setUp);

  test('a round does not start, and a written variant is not approved', async () => {
    const run = round();
    T.writeTokenVariant(run.id, 'a', reply(GREEN));
    put('tokens.json', '{ "color": ');
    assert.throws(() => round(), (e) => e.status === 409 && /does not parse/.test(e.message));
    await assert.rejects(T.approveTokenVariant(run.id, 'a'), (e) => e.status === 409);
    assert.equal(read('tokens.json'), '{ "color": ');
    assert.equal(S.getRun(run.id).approved, undefined);
  });
});
