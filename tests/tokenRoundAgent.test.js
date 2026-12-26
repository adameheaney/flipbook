import { ROOT, put, resetRoot } from './setup.js';
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { putTokens } from './fixtures/folder.js';
import { setHost } from '../server/host.js';

const stampOf = (runId, id) => {
  const now = S.getRun(runId);
  return { writtenAt: now.variants.find((x) => x.id === id).writtenAt, tokens: S.getTokens().hash, showcase: T.showcaseMark(now.showcase) };
};

const S = await import('../server/store.js');
const G = await import('../server/rounds/generate.js');
const T = await import('../server/rounds/tokenRound.js');
const M = await import('../server/mcp/tools.js');

const TOKENS = {
  color: {
    blue: { 600: { $value: '#2563eb', $type: 'color' }, 700: { $value: '#1d4ed8', $type: 'color' } },
    green: { 600: { $value: '#16a34a', $type: 'color' }, 700: { $value: '#15803d', $type: 'color' } },
    violet: { 600: { $value: '#7c3aed', $type: 'color' } },
    accent: { $value: '{color.blue.600}', $type: 'color' },
    text: { $value: '#111111', $type: 'color' },
    bg: { $value: '#ffffff', $type: 'color' },
  },
};

function approved(name, css, spec) {
  S.createArtifact('component', name);
  put(`components/${name}/${name}.tsx`, `export function ${name}() { return null; }\n`);
  put(`components/${name}/${name}.css`, css);
  S.saveSpec('component', name, { ...S.getArtifact('component', name).spec, status: 'approved', ...spec });
}

function setUp() {
  resetRoot();
  put('tokens.json', TOKENS);
  approved('Button', '.ds-button { background: var(--color-accent); color: var(--color-bg); }\n', { examples: [{ id: 'primary', label: 'Primary' }] });
  approved('Badge', '.ds-badge { color: var(--color-accent); background: var(--color-bg); }\n', { examples: [{ id: 'info', label: 'Info' }] });
  approved('Card', '.ds-card { color: var(--color-text); }\n', { examples: [{ id: 'plain', label: 'Plain' }] });
}


const call = (name, args) => M.callTool(name, args);
const jsonOf = (result) => JSON.parse(result.content[0].text);
const textOf = (result) => result.content.map((c) => c.text).join('\n');

const SHOWCASE = 'component Button primary: white text on the accent\ncomponent Badge info: small accent text';
const NOTE = 'A deeper accent.';
const writeVariant = (runId, variant, to, showcase = SHOWCASE, extra = {}) => {
  const dir = putTokens(runId, variant, { set: { 'color.accent': { $value: `{${to}}` } } });
  fs.rmSync(path.join(dir, 'showcase.txt'), { force: true });
  if (showcase) fs.writeFileSync(path.join(dir, 'showcase.txt'), `${showcase}\n`);
  return call('flipbook_write_variant', { runId, variant, notes: NOTE, ...extra });
};

beforeEach(setUp);

describe('the MCP tools', () => {
  test('start, write, check, read and approve a tokens round', async () => {
    const started = await call('flipbook_start_round', { kind: 'tokens', brief: 'The accent feels flat', count: 2 });
    assert.ok(!started.isError, textOf(started));
    const head = jsonOf(started);
    assert.equal(head.kind, 'tokens');
    assert.deepEqual(head.variants, ['a', 'b']);
    assert.match(textOf(started), /# The tokens today/);
    assert.match(textOf(started), /The accent feels flat/);
    assert.match(textOf(started), /showcase\.txt/);
    assert.deepEqual(Object.keys(head.folders), ['a', 'b']);
    for (const [id, dir] of Object.entries(head.folders)) {
      assert.equal(dir, S.variantDir(head.runId, id).split(path.sep).join('/'));
      assert.ok(fs.existsSync(dir), 'the folder is made');
    }

    const missing = await writeVariant(head.runId, 'a', 'color.blue.700', null);
    assert.ok(missing.isError);
    assert.match(textOf(missing), /showcase\.txt/);

    const wrote = await writeVariant(head.runId, 'a', 'color.blue.700', SHOWCASE, { plan: 'A: Deep blue: darker.\nB: Violet: another hue.' });
    assert.ok(!wrote.isError, textOf(wrote));
    assert.equal(jsonOf(wrote).status, 'ready');
    assert.equal(jsonOf(wrote).showcase.length, 2);
    await writeVariant(head.runId, 'b', 'color.violet.600', null);

    T.recordTokenChecks(head.runId, 'b', { ...stampOf(head.runId, 'b'), unchanged: [1], findings: [{ entry: 0, theme: 'dark', rule: 'contrast', text: 'Text is 3.1:1 against its background.' }] });
    const checks = jsonOf(await call('flipbook_checks', { runId: head.runId, waitSeconds: 5 }));
    const b = checks.variants.find((v) => v.variant === 'b');
    assert.equal(b.name, 'Violet');
    assert.ok(b.found.some((line) => /does not visibly change showcase entry 2 \(component Badge info\)/.test(line)));
    assert.ok(b.found.some((line) => /Entry 1 \(component Button primary\), dark: Text is 3\.1:1/.test(line)));
    assert.deepEqual(checks.variants.find((v) => v.variant === 'a').found, ['Not checked yet.']);

    const read = jsonOf(await call('flipbook_read', { runId: head.runId, variant: 'b' }));
    assert.equal(read.kind, 'tokens');
    assert.ok(read.changes.some((line) => /color-accent/.test(line)));

    const overview = jsonOf(await call('flipbook_overview', {}));
    assert.ok([...overview.recentRounds, ...(overview.openTokenRounds || [])].some((r) => r.id === head.runId && r.item === 'tokens'));

    assert.match(jsonOf(wrote).view, new RegExp(`/view/tokens/round/${head.runId}/a$`));
    const there = [...overview.recentRounds].find((r) => r.id === head.runId).variants.map((v) => v.view);
    assert.ok(there.every((v, i) => v.endsWith(`/view/tokens/round/${head.runId}/${'ab'[i]}`)));
    assert.ok((await call('flipbook_open', { runId: head.runId })).content[0].text.includes(there[1]));
    const asked = [];
    const off = setHost({ shoot: async (what) => (asked.push(what), { height: 900, images: ['AA'] }) });
    const shoot = (args) => call('flipbook_screenshot', { kind: 'tokens', runId: head.runId, ...args });
    const shot = await shoot({ variant: 'B', theme: 'dark' });
    const one = await shoot({ variant: 'b', state: 'sample', width: 390 });
    const refused = [await shoot({}), await shoot({ variant: 'z' }), await shoot({ variant: 'b', compare: true }), await call('flipbook_screenshot', { runId: head.runId, variant: 'a' })];
    off();
    assert.deepEqual(asked.map((a) => a.path), [`/view/tokens/round/${head.runId}/b?theme=dark&width=1180&live=0`, `/view/tokens/round/${head.runId}/b?width=390&state=sample&live=0`]);
    assert.match(textOf(shot), /^Tokens, variant b, dark, 1180px wide/);
    assert.equal(one.content.length, 2);
    assert.deepEqual(refused.map((r) => Boolean(r.isError)), [true, true, true, true]);
    assert.match(textOf(refused[1]), /It has a, b/);

    const ok = jsonOf(await call('flipbook_approve', { runId: head.runId, variant: 'a' }));
    assert.ok(ok.changed.some((line) => /color-accent/.test(line)));
    assert.equal(S.getTokens().flat.find((t) => t.path === 'color.accent').value, '{color.blue.700}');
  });

  test('refining picks starts a new tokens round with the picks and notes in its brief', async () => {
    const first = jsonOf(await call('flipbook_start_round', { kind: 'tokens', brief: 'Accents', count: 1 }));
    await writeVariant(first.runId, 'a', 'color.green.600', SHOWCASE, { plan: 'A: Green: a green accent.' });
    const again = await call('flipbook_start_round', { kind: 'tokens', brief: 'Softer', count: 2, picks: [{ runId: first.runId, variant: 'a', note: 'less saturated' }] });
    assert.ok(!again.isError, textOf(again));
    const run = S.getRun(jsonOf(again).runId);
    assert.equal(run.parent, first.runId);
    assert.equal(run.picks[0].note, 'less saturated');
    assert.match(textOf(again), /## Picks to refine/);
    assert.match(textOf(again), /less saturated/);
    assert.match(textOf(again), /color\.green\.600/);
  });
});

describe('run paths that must not treat a tokens round as an item', () => {
  test('dismiss, delete and checks leave a tokens round alone', () => {
    const run = G.startRun({ kind: 'tokens', brief: 'Try three accents', count: 3 });
    assert.deepEqual(G.compareRound(run.id), []);
    assert.throws(() => G.recordChecks({ runId: run.id, variant: 'a', findings: [] }), /tokens round/);
    const out = G.dismissVariant(run.id, 'b');
    assert.equal(out.round, false);
    assert.deepEqual(S.getRun(run.id).variants.map((v) => v.id), ['a', 'c']);
    G.dismissRun(run.id);
    assert.throws(() => S.getRun(run.id), /Run not found/);
    assert.ok(fs.existsSync(path.join(ROOT, 'runs', run.id)));
  });
});

describe('finishing a tokens variant from its folder', () => {
  test('a folder without tokens.json is refused and saves nothing', async () => {
    const head = jsonOf(await call('flipbook_start_round', { kind: 'tokens', brief: 'The accent feels flat', count: 1 }));
    const empty = await call('flipbook_write_variant', { runId: head.runId, variant: 'a', notes: NOTE });
    assert.ok(empty.isError);
    assert.match(textOf(empty), /has no tokens\.json/);
    fs.writeFileSync(path.join(S.variantDir(head.runId, 'a'), 'showcase.txt'), `${SHOWCASE}\n`);
    const onlyShowcase = await call('flipbook_write_variant', { runId: head.runId, variant: 'a', notes: NOTE });
    assert.ok(onlyShowcase.isError);
    assert.match(textOf(onlyShowcase), /has no tokens\.json/);
    const run = S.getRun(head.runId);
    assert.equal(run.variants[0].status, 'generating');
    assert.equal(run.showcase, undefined);
  });

  test('a variant is refused with the file names in the message, and reply is refused', async () => {
    const head = jsonOf(await call('flipbook_start_round', { kind: 'tokens', brief: 'The accent feels flat', count: 1 }));
    putTokens(head.runId, 'a', '{ not json', `${SHOWCASE}\n`);
    const bad = await call('flipbook_write_variant', { runId: head.runId, variant: 'a' });
    assert.ok(bad.isError);
    assert.match(textOf(bad), /^tokens\.json is not valid JSON/);
    const reply = await call('flipbook_write_variant', { runId: head.runId, variant: 'a', reply: '=== TOKENS ===\n{}' });
    assert.ok(reply.isError);
    assert.match(textOf(reply), /^flipbook_write_variant takes no reply: /);
    assert.equal(S.getRun(head.runId).variants[0].status, 'generating');
  });

  test('a light value that is not what the token holds is refused, in the short form too', async () => {
    const head = jsonOf(await call('flipbook_start_round', { kind: 'tokens', brief: 'A darker page', count: 1 }));
    for (const bg of [['16px', '#000000'], '16px', { $value: '16px' }]) {
      putTokens(head.runId, 'a', JSON.stringify({ set: { 'color.bg': bg } }), `${SHOWCASE}\n`);
      const out = await call('flipbook_write_variant', { runId: head.runId, variant: 'a', notes: NOTE });
      assert.ok(out.isError, JSON.stringify(bg));
      assert.match(textOf(out), /color\.bg the value "16px", which is not a color/);
    }
    assert.equal(S.getRun(head.runId).variants[0].status, 'generating');
  });

  test('a showcase.txt equal to the round\'s current showcase is ignored: the checks of the other variants stay', async () => {
    const head = jsonOf(await call('flipbook_start_round', { kind: 'tokens', brief: 'The accent feels flat', count: 2 }));
    assert.ok(!(await writeVariant(head.runId, 'a', 'color.blue.700')).isError);
    assert.ok(!(await writeVariant(head.runId, 'b', 'color.violet.600', null)).isError);
    T.recordTokenChecks(head.runId, 'b', { ...stampOf(head.runId, 'b'), unchanged: [], findings: [] });
    assert.ok(S.getRun(head.runId).variants.find((v) => v.id === 'b').tokenChecks, 'b is checked');
    const showcase = S.getRun(head.runId).showcase;
    assert.ok(showcase.length === 2);
    const again = await writeVariant(head.runId, 'a', 'color.green.600', SHOWCASE);
    assert.ok(!again.isError, textOf(again));
    const run = S.getRun(head.runId);
    assert.deepEqual(run.showcase, showcase, 'the showcase is as it was');
    assert.ok(run.variants.find((v) => v.id === 'b').tokenChecks, 'the same showcase does not clear the checks of b');
    const changed = await writeVariant(head.runId, 'a', 'color.green.600', 'component Button primary: white text on the accent\ncomponent Card plain: text');
    assert.ok(!changed.isError, textOf(changed));
    assert.equal(S.getRun(head.runId).variants.find((v) => v.id === 'b').tokenChecks, undefined, 'a changed showcase does');
  });
});
