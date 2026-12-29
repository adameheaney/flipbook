import { resetRoot, read, put, ROOT, FLIPBOOK_DIR } from './setup.js';
import { test, describe, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as S from '../server/store.js';
import { iconsReady } from '../server/checks/lint.js';
import { rpc, call, textOf, jsonOf, writeSample } from './fixtures/mcpCalls.js';
import { TOOLS } from '../server/mcp/tools.js';
import * as V from '../server/versions.js';
import { setSelection, getSelection } from '../server/mcp/agentState.js';

before(async () => {
  resetRoot();
  await iconsReady;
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
