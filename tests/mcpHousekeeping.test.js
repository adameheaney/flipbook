import { ROOT, TOKENS, put as putFile, resetRoot } from './setup.js';
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as S from '../server/store.js';
import * as H from '../server/history/history.js';
import * as V from '../server/versions.js';
import { renameArtifact, renameRunIds } from '../server/artifacts.js';
import { HOUSEKEEPING_TOOLS, dismissTool, markReviewedTool, versionsTool, restoreVersionTool, renameTool } from '../server/mcp/housekeeping.js';

const put = (rel, content) => {
  const file = putFile(rel, content);
  S.forget();
  return file;
};
const textOf = (result) => result.content.map((c) => c.text).join('\n');
const jsonOf = (result) => JSON.parse(result.content[0].text);
const okJson = (result) => {
  assert.notEqual(result.isError, true, textOf(result));
  return jsonOf(result);
};

const SPEC = { status: 'draft', description: 'A badge', props: [], examples: [{ id: 'plain', label: 'Plain', props: {} }], states: [{ id: 'default', label: 'Default', via: {} }], transitions: [] };

function round(id, name, statuses, { approved, created, imported } = {}) {
  const letters = 'abcd';
  statuses.forEach((status, i) => {
    if (status !== 'ready') return;
    const dir = `runs/${id}/${letters[i]}`;
    put(`${dir}/${name}.tsx`, `import './${name}.css';\nexport function ${name}() { return <span className="ds-${name.toLowerCase()}">x</span>; }\n`);
    put(`${dir}/${name}.css`, `.ds-${name.toLowerCase()} { color: var(--color-accent); padding: ${i + 1}px; }\n`);
    put(`${dir}/spec.json`, { ...SPEC, name, kind: 'component' });
  });
  put(`runs/${id}/run.json`, {
    id,
    kind: 'component',
    name,
    brief: `Brief of ${id}`,
    picks: [],
    createdAt: new Date().toISOString(),
    ...(approved ? { approved } : {}),
    ...(created ? { created: true } : {}),
    ...(imported ? { import: { from: 'src/Badge.tsx', file: 'src/Badge.tsx', needs: [] } } : {}),
    variants: statuses.map((status, i) => ({ id: letters[i], status })),
  });
}

function designed(name = 'Badge', id = '20261217000001-badg') {
  S.createArtifact('component', name, 'A badge.');
  round(id, name, ['ready', 'ready']);
  S.approveVariant(id, 'a');
}

const softer = () => S.saveTokens({ ...TOKENS, color: { ...TOKENS.color, blue: { ...TOKENS.color.blue, 600: { $value: '#1e40af', $type: 'color' } } } });

beforeEach(() => {
  S.setWorkspace(null);
  resetRoot();
  S.forget();
  for (const f of ['versions', 'decisions.jsonl']) fs.rmSync(path.join(ROOT, f), { recursive: true, force: true });
  fs.rmSync(path.join(ROOT, 'runs', '.history'), { recursive: true, force: true });
  V.forgetSyncs();
});

describe('the housekeeping tools', () => {
  test('every tool has the shape of the MCP tools, and the read-only one says so', () => {
    assert.deepEqual(HOUSEKEEPING_TOOLS.map((t) => t.name), ['flipbook_dismiss', 'flipbook_mark_reviewed', 'flipbook_versions', 'flipbook_restore_version', 'flipbook_rename']);
    for (const t of HOUSEKEEPING_TOOLS) {
      assert.ok(t.title && t.description && t.inputSchema?.type === 'object' && typeof t.run === 'function', t.name);
      assert.doesNotMatch(t.description, /\u2014/);
    }
    assert.equal(HOUSEKEEPING_TOOLS.find((t) => t.name === 'flipbook_versions').annotations.readOnlyHint, true);
    assert.equal(HOUSEKEEPING_TOOLS.find((t) => t.name === 'flipbook_dismiss').annotations.destructiveHint, false);
  });
});

describe('flipbook_dismiss', () => {
  test('refuses a decided round, and clears an import round once no import holds it', async () => {
    designed();
    const decided = await dismissTool({ runId: '20261217000001-badg', said: 'drop it' });
    assert.equal(decided.isError, true);
    assert.match(textOf(decided), /decided/);
    round('20261217000002-port', 'Badge', ['ready'], { imported: true });
    const imported = okJson(await dismissTool({ runId: '20261217000002-port', said: 'drop it' }));
    assert.match(imported.dismissed, /20261217000002-port/);
    assert.throws(() => S.getRun('20261217000002-port'), /not found/i);
  });

  test('needs the person\'s words when a variant is ready, and logs them', async () => {
    S.createArtifact('component', 'Badge', 'A badge.');
    round('20261217000003-look', 'Badge', ['ready', 'generating']);
    const history = H.history();
    const refused = await dismissTool({ runId: '20261217000003-look' });
    assert.equal(refused.isError, true);
    assert.match(textOf(refused), /said/);
    const one = okJson(await dismissTool({ runId: '20261217000003-look', variant: 'b' }));
    assert.match(one.dismissed, /variant B/);
    const out = okJson(await dismissTool({ runId: '20261217000003-look', said: 'None of these, start over.' }));
    assert.match(out.note, /put aside, not deleted/);
    assert.throws(() => S.getRun('20261217000003-look'), /not found/i);
    const logged = S.recentDecisions(20).filter((d) => d.action === 'agent-dismissed');
    assert.ok(logged.some((d) => d.said === 'None of these, start over.'));
    assert.deepEqual(H.history(), history);
  });

  test('removes an abandoned round without said, and the empty draft made for it', async () => {
    S.createArtifact('component', 'Ghost', '');
    round('20261217000004-gone', 'Ghost', ['generating', 'stopped'], { created: true });
    const out = okJson(await dismissTool({ runId: '20261217000004-gone' }));
    assert.match(out.removed, /Ghost/);
    assert.equal(fs.existsSync(path.join(ROOT, 'components', 'Ghost')), false);
  });
});

describe('flipbook_mark_reviewed', () => {
  test('clears the stale reasons and says what the checks hold; refuses an item that is not stale', async () => {
    designed();
    const history = H.history();
    const fresh = await markReviewedTool({ items: [{ kind: 'component', name: 'Badge' }], checked: 'Looked at it.' });
    assert.equal(fresh.isError, true);
    assert.match(textOf(fresh), /not marked for review/);
    softer();
    assert.ok(S.getArtifact('component', 'Badge').stale.length);
    assert.equal((await markReviewedTool({ items: [{ kind: 'component', name: 'Badge' }] })).isError, true);
    const out = okJson(await markReviewedTool({ items: [{ kind: 'component', name: 'Badge' }], checked: 'The darker accent still reads on white.' }));
    assert.equal(out.reviewed[0].name, 'Badge');
    assert.ok(out.reviewed[0].cleared.some((t) => /color-accent/.test(t)));
    assert.equal(typeof out.reviewed[0].checks.checked, 'boolean');
    assert.ok(Array.isArray(out.reviewed[0].fails));
    assert.deepEqual(S.getArtifact('component', 'Badge').stale, []);
    assert.deepEqual(H.history(), history);
  });

  test('says a changed spec still needs a round', async () => {
    designed();
    S.saveSpec('component', 'Badge', { ...S.getArtifact('component', 'Badge').spec, specDirty: true });
    softer();
    const out = okJson(await markReviewedTool({ items: [{ kind: 'component', name: 'Badge' }], checked: 'Checked the accent.' }));
    assert.match(out.reviewed[0].specDirty, /round/);
    assert.equal(S.getArtifact('component', 'Badge').spec.specDirty, true);
  });

  test('reopen puts a mark cleared too soon back, logged and with no undo step', async () => {
    designed();
    const never = await markReviewedTool({ items: [{ kind: 'component', name: 'Badge' }], reopen: true });
    assert.equal(never.isError, true);
    assert.match(textOf(never), /no mark to put back/);
    softer();
    const reasons = S.getArtifact('component', 'Badge').stale.map((r) => r.text);
    const still = await markReviewedTool({ items: [{ kind: 'component', name: 'Badge' }], reopen: true });
    assert.match(textOf(still), /marked Needs review already/);
    const cleared = okJson(await markReviewedTool({ items: [{ kind: 'component', name: 'Badge' }], checked: 'Looked at its render in light and dark.' }));
    assert.match(cleared.next, /reopen: true/);
    assert.deepEqual(S.getArtifact('component', 'Badge').stale, []);
    const history = H.history();
    const out = okJson(await markReviewedTool({ items: [{ kind: 'component', name: 'Badge' }], reopen: true, checked: 'Cleared without looking.' }));
    assert.deepEqual(out.reopened, [{ kind: 'component', name: 'Badge', needsReview: reasons }]);
    assert.deepEqual(S.getArtifact('component', 'Badge').stale.map((r) => r.text), reasons);
    assert.equal(S.getArtifact('component', 'Badge').spec.builtAgainst.before, undefined);
    assert.ok(S.recentDecisions(20).some((d) => d.action === 'review-reopened' && d.name === 'Badge' && d.by === 'agent' && d.said === 'Cleared without looking.'));
    assert.deepEqual(H.history(), history);
    assert.match(textOf(await markReviewedTool({ items: [{ kind: 'component', name: 'Badge' }], reopen: true })), /marked Needs review already/);
  });

  test('reopen refuses a design with nothing left to review, and an approval drops the mark it could put back', async () => {
    designed();
    softer();
    assert.ok(S.getArtifact('component', 'Badge').stale.length);
    okJson(await markReviewedTool({ items: [{ kind: 'component', name: 'Badge' }], checked: 'Looked at its render.' }));
    const spec = S.getArtifact('component', 'Badge').spec;
    S.saveSpec('component', 'Badge', { ...spec, builtAgainst: { ...spec.builtAgainst, before: S.withoutBefore(spec.builtAgainst) } });
    assert.deepEqual(S.getArtifact('component', 'Badge').stale, []);
    const nothing = await markReviewedTool({ items: [{ kind: 'component', name: 'Badge' }], reopen: true });
    assert.equal(nothing.isError, true);
    assert.match(textOf(nothing), /nothing to review against the tokens, components and shell as they are now/);
    round('20261217000009-next', 'Badge', ['ready']);
    S.approveVariant('20261217000009-next', 'a');
    assert.equal(S.getArtifact('component', 'Badge').spec.builtAgainst.before, undefined);
  });

  test('a new rule marks nothing, and reopen brings back only what still applies after a review of an unmarked design or a restore', async () => {
    designed();
    V.sync('component', 'Badge');
    softer();
    okJson(await markReviewedTool({ items: [{ kind: 'component', name: 'Badge' }], checked: 'Looked at its render.' }));
    const rules = JSON.parse(fs.readFileSync(path.join(ROOT, 'standards.json'), 'utf8'));
    put('standards.json', [...rules, { id: 'calm', title: 'Calm', rule: 'Keep it calm.', scope: 'all' }]);
    assert.deepEqual(S.getArtifact('component', 'Badge').stale, []);
    S.markReviewed('component', 'Badge');
    assert.ok(S.getArtifact('component', 'Badge').spec.builtAgainst.before, 'a review of an unmarked design keeps the mark it could put back');
    const out = okJson(await markReviewedTool({ items: [{ kind: 'component', name: 'Badge' }], reopen: true }));
    assert.ok(out.reopened[0].needsReview.every((t) => /^Token --color-accent/.test(t)), out.reopened[0].needsReview.join('; '));
    okJson(await markReviewedTool({ items: [{ kind: 'component', name: 'Badge' }], checked: 'Looked again.' }));
    put('components/Badge/Badge.css', '.ds-badge { color: var(--color-accent); padding: 9px; }\n');
    V.sync('component', 'Badge');
    const first = V.list('component', 'Badge').versions.at(-1).id;
    okJson(await restoreVersionTool({ kind: 'component', name: 'Badge', id: first }));
    assert.equal(S.getArtifact('component', 'Badge').spec.builtAgainst?.before, undefined, 'a restore starts a new baseline');
  });

  test('the description says what the mark is for and how to put it back', () => {
    const d = HOUSEKEEPING_TOOLS.find((t) => t.name === 'flipbook_mark_reviewed').description;
    assert.match(d, /The mark asks the person to look at each design in Flipbook\./);
    assert.match(d, /Clear one only after you saw its render \(flipbook_guide "screenshots"\) or when the person asks, never in bulk from records\./);
    assert.match(d, /reopen: true/);
  });

  test('refuses an item with no code', async () => {
    S.createArtifact('component', 'Draft', '');
    const out = await markReviewedTool({ items: [{ kind: 'component', name: 'Draft' }], checked: 'x' });
    assert.equal(out.isError, true);
    assert.match(textOf(out), /no code/);
  });
});

describe('flipbook_versions and flipbook_restore_version', () => {
  test('list, read and diff an item, then restore an earlier version without an undo step', async () => {
    designed();
    V.sync('component', 'Badge');
    put('components/Badge/Badge.css', '.ds-badge { color: var(--color-accent); padding: 9px; }\n');
    const history = H.history();
    const listed = okJson(await versionsTool({ action: 'list', kind: 'component', name: 'Badge' }));
    assert.equal(listed.versions.length, 2);
    assert.deepEqual(Object.keys(listed.versions[0]).filter((k) => !['title', 'star'].includes(k)).sort(), ['at', 'current', 'id', 'label', 'n', 'source']);
    assert.equal(listed.versions[0].current, true);
    assert.match(listed.refine, /"version"/);
    const first = listed.versions[1].id;
    const read = okJson(await versionsTool({ action: 'read', kind: 'component', name: 'Badge', id: first }));
    assert.match(read.files['Badge.css'], /padding: 1px/);
    const css = okJson(await versionsTool({ action: 'read', kind: 'component', name: 'Badge', id: first, file: 'badge.css' }));
    assert.equal(css.file, 'Badge.css');
    assert.match(css.text, /padding: 1px/);
    assert.equal((await versionsTool({ action: 'read', kind: 'component', name: 'Badge', id: first, file: 'Nope.css' })).isError, true);
    const diff = okJson(await versionsTool({ action: 'diff', kind: 'component', name: 'Badge', from: first }));
    assert.ok(Array.isArray(diff.changes));
    const restored = okJson(await restoreVersionTool({ kind: 'component', name: 'Badge', id: first }));
    assert.match(restored.restored, /Version 1/);
    assert.match(restored.takeBack, /version 2/);
    assert.equal(restored.needsReview, undefined);
    assert.match(fs.readFileSync(path.join(ROOT, 'components', 'Badge', 'Badge.css'), 'utf8'), /padding: 1px/);
    assert.deepEqual(H.history(), history);
  });

  test('restoring the tokens lists the designs it marks for review', async () => {
    designed();
    V.sync('tokens', 'tokens');
    softer();
    const listed = okJson(await versionsTool({ action: 'list', kind: 'tokens' }));
    assert.equal(listed.versions.length, 2);
    const first = listed.versions[1].id;
    const read = okJson(await versionsTool({ action: 'read', kind: 'tokens', id: first }));
    assert.match(read.files['tokens.json'], /#2563eb/);
    assert.ok(okJson(await versionsTool({ action: 'diff', kind: 'tokens', from: first })).changes.length);
    S.markReviewed('component', 'Badge');
    const history = H.history();
    const out = okJson(await restoreVersionTool({ kind: 'tokens', id: first }));
    assert.deepEqual(out.needsReview, ['component Badge']);
    assert.equal(S.getTokens().raw.color.blue[600].$value, '#2563eb');
    assert.deepEqual(H.history(), history);
  });

  test('restoring the tokens is refused while tokens.json does not parse, and the text stays', async () => {
    V.sync('tokens', 'tokens');
    softer();
    V.sync('tokens', 'tokens');
    const bad = '{ "color": { "a": { "$value": "#fff" } ,, }';
    put('tokens.json', bad);
    S.forget();
    V.forgetSyncs();
    const first = V.list('tokens', 'tokens').versions.at(-1).id;
    const out = await restoreVersionTool({ kind: 'tokens', id: first });
    assert.equal(out.isError, true);
    assert.match(textOf(out), /does not parse/);
    assert.match(textOf(out), /flipbook_set_tokens/);
    assert.equal(fs.readFileSync(path.join(ROOT, 'tokens.json'), 'utf8'), bad);
    assert.equal(fs.existsSync(path.join(ROOT, S.BROKEN_TOKENS)), false);
  });

  test('a version restored in the app over a broken tokens.json keeps the broken text beside it', () => {
    V.sync('tokens', 'tokens');
    softer();
    V.sync('tokens', 'tokens');
    const bad = '{ "color": ,, }';
    put('tokens.json', bad);
    S.forget();
    V.forgetSyncs();
    V.restore('tokens', 'tokens', V.list('tokens', 'tokens').versions.at(-1).id);
    assert.equal(S.getTokens().broken, undefined);
    assert.equal(fs.readFileSync(path.join(ROOT, S.BROKEN_TOKENS), 'utf8'), bad);
  });

  test('a bad version or a missing item fails', async () => {
    assert.equal((await versionsTool({ action: 'list', kind: 'component', name: 'Nope' })).isError, true);
    assert.equal((await restoreVersionTool({ kind: 'tokens', id: 'v99' })).isError, true);
  });
});

describe('flipbook_rename', () => {
  test('renames the item and its rounds follow, with no undo step', async () => {
    designed();
    round('20261217000005-more', 'Badge', ['ready']);
    const history = H.history();
    const out = okJson(await renameTool({ kind: 'component', name: 'Badge', to: 'Pill' }));
    assert.match(out.renamed, /Badge is now Pill/);
    assert.ok(S.getArtifact('component', 'Pill'));
    assert.equal(fs.existsSync(path.join(ROOT, 'components', 'Badge')), false);
    assert.equal(S.getRun('20261217000005-more').name, 'Pill');
    assert.deepEqual(H.history(), history);
  });

  test('rounds of other designs that import it follow the new name, and Undo in the app puts them back', async () => {
    designed();
    S.createArtifact('component', 'Card', 'A card.');
    const id = '20261217000006-card';
    round(id, 'Card', ['ready', 'ready']);
    const file = path.join(ROOT, 'runs', id, 'a', 'Card.tsx');
    const before = "import { Badge } from '@ds/Badge/Badge';\nexport function Card() { return <Badge />; }\n";
    fs.writeFileSync(file, before);
    S.forget(file);
    const decided = '20261217000007-done';
    round(decided, 'Card', ['ready']);
    fs.writeFileSync(path.join(ROOT, 'runs', decided, 'a', 'Card.tsx'), before);
    S.saveRun({ ...S.getRun(decided), approved: 'a' });
    assert.deepEqual(renameRunIds('component', 'Badge').sort(), ['20261217000001-badg', id, decided]);
    const out = okJson(await renameTool({ kind: 'component', name: 'Badge', to: 'Pill' }));
    assert.match(out.roundsUsing, new RegExp(id));
    assert.match(fs.readFileSync(file, 'utf8'), /from '@ds\/Pill\/Pill'/);
    assert.match(fs.readFileSync(path.join(ROOT, 'runs', decided, 'a', 'Card.tsx'), 'utf8'), /@ds\/Pill\/Pill/, 'the approved option can be used again later');
    okJson(await renameTool({ kind: 'component', name: 'Pill', to: 'Badge' }));
    assert.equal(fs.readFileSync(file, 'utf8'), before, 'renaming back puts the import back');
    fs.writeFileSync(file, before);
    S.forget(file);
    await H.track('Renamed Badge to Pill', () => renameArtifact('component', 'Badge', 'Pill'), [], { runDirs: renameRunIds('component', 'Badge') });
    assert.match(fs.readFileSync(file, 'utf8'), /@ds\/Pill\/Pill/);
    await H.undo();
    assert.equal(fs.readFileSync(file, 'utf8'), before);
    assert.ok(S.getArtifact('component', 'Badge'));
  });

});
