import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, FLIPBOOK_DIR, put, read } from './setup.js';

const S = await import('../server/store.js');
const { callTool } = await import('../server/mcp/tools.js');
const { applyTokensPatch } = await import('../server/rounds/context.js');
const { ROLES, ROLE_GROUPS, countMissing, missingRoles, rolesGuide } = await import('../server/tokenRoles.js');
const { SPECIMEN_PAIRS } = await import('../server/checks/tokenContrast.js');

const textOf = (out) => out.content.map((c) => c.text).join('\n');
const color = (value, more = {}) => ({ $value: value, $type: 'color', ...more });

beforeEach(() => {
  fs.rmSync(ROOT, { recursive: true, force: true });
  fs.mkdirSync(ROOT, { recursive: true });
  S.init();
});

describe('the standard roles', () => {
  test('each has a name of its own, a type and a use, and none sits inside another', () => {
    const paths = ROLES.map((r) => r.path);
    assert.equal(new Set(paths).size, paths.length);
    for (const r of ROLES) assert.ok(r.type && r.use, r.path);
    for (const p of paths) assert.ok(!paths.some((x) => x.startsWith(`${p}.`)), `${p} is a token and a group`);
  });

  test('the contrast pairs name only standard roles', () => {
    const known = new Set(ROLES.map((r) => r.path));
    for (const p of SPECIMEN_PAIRS.flatMap((x) => [x.fg, x.bg])) assert.ok(known.has(p), p);
  });

  test('the file formats list every role by name', () => {
    const doc = fs.readFileSync(path.join(FLIPBOOK_DIR, 'docs', 'file-formats.md'), 'utf8');
    for (const r of ROLES) assert.ok(doc.includes(`\`${r.path}\``), `docs/file-formats.md does not list ${r.path}`);
  });

  test('a role nested one level deeper is the same role, and its variable is written once', () => {
    assert.ok(!missingRoles(['color.danger.text']).flatMap((g) => g.paths).includes('color.danger-text'));
    put('tokens.json', { color: { danger: { text: color('#b00') } } });
    S.compileTokens();
    const css = read('tokens.css');
    assert.equal(css.match(/--color-danger-text:/g).length, 1);
    assert.ok(css.includes('/* Status:'));
  });

  test('what is missing is listed by group, and the guide marks it', () => {
    const most = ROLES.map((r) => r.path).filter((p) => p !== 'color.warning' && p !== 'layer.toast');
    assert.deepEqual(missingRoles(most).map((g) => [g.id, g.paths]), [['status', ['color.warning']], ['layers', ['layer.toast']]]);
    assert.equal(countMissing([]), ROLES.length);
    const text = rolesGuide(most);
    assert.match(text, /- color\.warning \(color, missing\):/);
    assert.match(text, /- color\.bg \(color\):/);
    assert.doesNotMatch(text, /Bringing in the connected repository/);
  });
});

describe('tokens.css', () => {
  test('puts the roles first by job with what each is for, then the other tokens, and keeps every value', () => {
    put('tokens.json', { color: { blue: { 600: color('#2563eb') }, accent: color('{color.blue.600}'), bg: color('#fff', { $description: 'The page. Ends */ here' }) }, nav: { width: { $value: '240px', $type: 'dimension' } } });
    S.compileTokens();
    const css = read('tokens.css');
    const at = (s) => css.indexOf(s);
    assert.ok(at('/* Surfaces:') < at('--color-bg:') && at('--color-bg:') < at('--color-accent:'));
    assert.ok(at('--color-accent:') < at('/* Other tokens') && at('/* Other tokens') < at('--color-blue-600:'));
    assert.match(css, /--color-accent: var\(--color-blue-600\); \/\* The primary button/);
    assert.match(css, /--color-bg: #fff; \/\* The page\. Ends \* \/ here \*\//, 'the person\'s own note wins, and cannot end the comment');
    assert.match(css, /--nav-width: 240px;\n/);
  });
});

describe('the names a token stands for', () => {
  test('a patch records them, and a later value or dark value keeps them', () => {
    let raw = applyTokensPatch({}, { set: { 'color.accent': { $value: '#2563eb' } }, dark: { 'color.accent': '#60a5fa' }, from: { 'color.accent': ['--primary', '--brand', '--primary'] } });
    assert.equal(raw.color.accent.$type, 'color', 'a role\'s type is known');
    assert.deepEqual(S.flattenTokens(raw)[0].from, ['--primary', '--brand']);
    raw = applyTokensPatch(raw, { set: { 'color.accent': { $value: '#1d4ed8' } }, dark: { 'color.accent': null } });
    assert.deepEqual(S.flattenTokens(raw)[0].from, ['--primary', '--brand']);
    raw = applyTokensPatch(raw, { from: { 'color.accent': null } });
    assert.equal('from' in S.flattenTokens(raw)[0], false);
    assert.equal('$extensions' in raw.color.accent, false);
  });

  test('an older import\'s note counts until the names are cleared or moved, and a new note keeps them', () => {
    const old = { color: { accent: color('#111', { $description: 'From src/My Styles/a.css --primary' }), link: color('#111') } };
    const from = (raw, p) => S.flattenTokens(raw).find((t) => t.path === p).from;
    assert.deepEqual(from(old, 'color.accent'), ['--primary']);
    assert.equal(from(applyTokensPatch(old, { from: { 'color.accent': null } }), 'color.accent'), undefined);
    const moved = applyTokensPatch(old, { from: { 'color.accent': null, 'color.link': ['--primary'] } });
    assert.deepEqual([from(moved, 'color.accent'), from(moved, 'color.link')], [undefined, ['--primary']]);
    const noted = applyTokensPatch(old, { set: { 'color.accent': { $description: 'Primary buttons' } } });
    assert.deepEqual(from(noted, 'color.accent'), ['--primary']);
  });

  test('refuses a name on two tokens, a name that is not a custom property, and a token that does not exist', () => {
    const two = { set: { 'color.accent': color('#111'), 'color.link': color('#111') } };
    assert.throws(() => applyTokensPatch({}, { ...two, from: { 'color.accent': ['--p'], 'color.link': ['--p'] } }), /--p as an old name of both color\.accent and color\.link/);
    assert.throws(() => applyTokensPatch({}, { ...two, from: { 'color.accent': ['primary'] } }), /old name "primary"/);
    assert.throws(() => applyTokensPatch({}, { from: { 'color.accent': ['--p'] } }), /which is not a token/);
  });

  test('flipbook_set_tokens says which names it recorded', async () => {
    const out = JSON.parse(textOf(await callTool('flipbook_set_tokens', { patch: { set: { 'color.accent': { $value: '#2563eb' } }, from: { 'color.accent': ['--primary'] } } })));
    assert.ok(out.changed.includes('Token color-accent stands for --primary'));
  });
});

describe('what the agent is told', () => {
  test('missing roles are counted in the overview, block nothing, and are no token problem', async () => {
    put('tokens.json', { color: { bg: color('#fff') } });
    const out = JSON.parse(textOf(await callTool('flipbook_overview', {})));
    assert.match(out.tokens.missingRoles, new RegExp(`^${ROLES.length - 1} of ${ROLES.length}$`));
    assert.equal(out.tokens.problems, undefined);
    assert.match(textOf(await callTool('flipbook_guide', { topic: 'roles' })), /- color\.surface \(color, missing\)/);
  });

  test('the first tokens round points at the list instead of spelling it out, and a variant says what it leaves out', async () => {
    const started = await callTool('flipbook_start_round', { kind: 'tokens', brief: 'Foundations', count: 1 });
    const brief = textOf(started);
    assert.match(brief, /flipbook_guide topic "roles"/);
    assert.doesNotMatch(brief, /control\.padding-inline/);
    const run = S.listAllRuns()[0];
    fs.writeFileSync(path.join(S.variantDir(run.id, 'a'), 'tokens.json'), JSON.stringify({ set: { 'color.bg': { $value: '#fff' }, 'color.text': { $value: '#111' } } }));
    const out = textOf(await callTool('flipbook_write_variant', { runId: run.id, variant: 'a', notes: 'x' }));
    assert.match(out, /Standard roles this variant does not define: color\.surface/);
  });

  test('every group has roles', () => {
    for (const g of ROLE_GROUPS) assert.ok(g.roles.length && g.title && g.about, g.id);
  });
});
