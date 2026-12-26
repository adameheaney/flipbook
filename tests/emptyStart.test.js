import { ROOT, TMP, put, resetRoot, TOKENS, FLIPBOOK_DIR } from './setup.js';
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as S from '../server/store.js';
import * as T from '../server/rounds/tokenRound.js';
import { startRun } from '../server/rounds/generate.js';
import { buildPrompt } from '../server/rounds/context.js';
import { lintFiles } from '../server/checks/lint.js';
import { callTool } from '../server/mcp/tools.js';
import { changesWords, tokenCheckWords } from '../server/mcp/rounds.js';
import { putTokens } from './fixtures/folder.js';
import { tokenVars } from '../src/tokenRound.ts';

const textOf = (out) => out.content.map((c) => c.text).join('\n');
const jsonOf = (out) => JSON.parse(out.content[0].text);

function empty() {
  resetRoot();
  fs.rmSync(path.join(ROOT, 'runs', '.history'), { recursive: true, force: true });
  put('tokens.json', {});
  S.compileTokens();
}

const BUILT = {
  set: {
    'color.blue.600': { $value: '#2563eb', $type: 'color' },
    'color.bg': { $value: '#ffffff', $type: 'color', $description: 'Page background' },
    'color.text': { $value: '#111111', $type: 'color', $description: 'Body text' },
    'color.accent': { $value: '{color.blue.600}', $type: 'color', $description: 'Primary actions' },
    'space.2': { $value: '8px', $type: 'dimension' },
    'gap.related': { $value: '{space.2}', $type: 'dimension', $description: 'Between related parts' },
  },
  dark: { 'color.bg': '#101012', 'color.text': '#eeeeee' },
};
const reply = (patch, showcase) => ({ tokens: patch, showcase: showcase ?? null, notes: 'A cool, quiet blue.' });

describe('a fresh workspace', () => {
  test('starts with an empty tokens.json and no rules', () => {
    const root = path.join(TMP, 'fresh-root');
    S.prepareRoot(root, { connected: false });
    assert.equal(fs.readFileSync(path.join(root, 'tokens.json'), 'utf8'), '{}\n');
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, 'standards.json'), 'utf8')), []);
  });

  test('keeps tokens a folder already has', () => {
    const root = path.join(TMP, 'kept-root');
    fs.mkdirSync(root, { recursive: true });
    fs.writeFileSync(path.join(root, 'tokens.json'), JSON.stringify(TOKENS));
    S.prepareRoot(root, { connected: false });
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, 'tokens.json'), 'utf8')), TOKENS);
  });

  test('an empty folder counts as new and gets an empty rules file', () => {
    const root = path.join(TMP, 'empty-root');
    fs.mkdirSync(root, { recursive: true });
    S.prepareRoot(root, { connected: false });
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, 'standards.json'), 'utf8')), []);
  });

  test('never brings the starter rules back into a workspace whose rules were removed', () => {
    const root = path.join(TMP, 'ruleless-root');
    S.prepareRoot(root, { connected: false });
    fs.rmSync(path.join(root, 'standards.json'));
    S.prepareRoot(root, { connected: false });
    assert.ok(!fs.existsSync(path.join(root, 'standards.json')));
    fs.rmSync(path.join(root, 'tokens.json'));
    S.prepareRoot(root, { connected: false });
    assert.ok(!fs.existsSync(path.join(root, 'standards.json')));
    assert.equal(fs.readFileSync(path.join(root, 'tokens.json'), 'utf8'), '{}\n');
  });
});

const plainFiles = (name) => ({
  [`${name}.tsx`]: `import './${name}.css';\nexport type Props = { label?: string; children?: React.ReactNode };\nexport function ${name}({ label = 'Orders', children }: Props) {\n  return <div className="ds-plain">{label}{children}</div>;\n}\n`,
  [`${name}.css`]: '.ds-plain { --_ink: #1a1a1a; color: var(--_ink); background: #fff8ee; padding: 12px; border-radius: 6px; transition: color 200ms ease-out; }\n',
  [`${name}.demo.tsx`]: `import { ${name}, type Props } from './${name}';\nexport default function Demo(props: Props) { return <${name} {...props} />; }\n`,
  'spec.json': JSON.stringify({ description: 'A plain one.', states: [{ id: 'default', label: 'Default', via: {} }], transitions: [] }),
});

describe('design rounds need no tokens', () => {
  beforeEach(empty);

  for (const [kind, name, dir] of [['component', 'PlainCard', 'components'], ['scene', 'PlainPage', 'pages'], ['shell', 'PlainShell', 'shells']]) {
    test(`a ${kind} starts, is written with plain values, approved, and is not marked when tokens arrive`, async () => {
      const started = await callTool('flipbook_start_round', { kind, name, brief: 'A plain one.', count: 1 });
      assert.ok(!started.isError, textOf(started));
      const { runId } = jsonOf(started);
      for (const [f, text] of Object.entries(plainFiles(name))) fs.writeFileSync(path.join(S.variantDir(runId, 'a'), f), text);
      const written = await callTool('flipbook_write_variant', { runId, variant: 'a', notes: 'Plain: plain values.' });
      assert.ok(!written.isError, textOf(written));
      assert.equal(jsonOf(written).status, 'ready');
      assert.deepEqual(jsonOf(written).lint, []);
      const approved = await callTool('flipbook_approve', { runId, variant: 'a' });
      assert.ok(!approved.isError, textOf(approved));
      assert.ok(fs.existsSync(path.join(ROOT, dir, name, `${name}.tsx`)));
      S.saveTokens(TOKENS);
      const art = S.listArtifacts().find((a) => a.name === name);
      assert.equal(art.spec.status, 'approved');
      assert.deepEqual(art.stale, []);
      assert.deepEqual(lintFiles(S.readCode(S.artifactDir(art.kind, name)), { kind: art.kind, name }), []);
    });
  }

  test('a round begun without tokens can be approved after they exist, and a later change to them does not mark it', async () => {
    const { runId } = jsonOf(await callTool('flipbook_start_round', { kind: 'component', name: 'LateCard', brief: 'A plain one.', count: 1 }));
    for (const [f, text] of Object.entries(plainFiles('LateCard'))) fs.writeFileSync(path.join(S.variantDir(runId, 'a'), f), text);
    await callTool('flipbook_write_variant', { runId, variant: 'a', notes: 'Plain: plain values.' });
    S.saveTokens({ ink: { $value: '#222222', $type: 'color' } });
    const approved = await callTool('flipbook_approve', { runId, variant: 'a' });
    assert.ok(!approved.isError, textOf(approved));
    S.saveTokens({ ink: { $value: '#333333', $type: 'color' } });
    assert.deepEqual(S.listArtifacts().find((a) => a.name === 'LateCard').stale, []);
  });

  test('startRun starts one too', () => {
    S.createArtifact('component', 'Card', 'A card.');
    assert.equal(startRun({ kind: 'component', name: 'Card', brief: 'x', count: 1 }).variants.length, 1);
  });

  test('the brief says to write plain values, and asks for no token anywhere', () => {
    S.createArtifact('component', 'Card', 'A card.');
    const p = buildPrompt({ kind: 'component', name: 'Card', brief: 'A card.', count: 2, flavors: [{ id: 'swiss' }], decisions: [{ n: 1, name: 'Layout', fidelity: 'layout', options: ['1a', '1b'] }] });
    assert.match(p, /The workspace has no tokens and this round needs none: write plain CSS values/);
    assert.match(p, /Where a direction or other guidance here names a token, choose a plain value/);
    assert.match(p, /Values are plain CSS, yours to choose\./);
    assert.match(p, /drawn with neutral grays for fills/);
    assert.doesNotMatch(p, /Use only the workspace's|come from the tokens|comes from the tokens|closest token|its tokens|gray tokens|motionTokens\.duration/);
  });

  test('a workspace with tokens keeps asking for them', () => {
    S.saveTokens(TOKENS);
    S.createArtifact('component', 'Card', 'A card.');
    const p = buildPrompt({ kind: 'component', name: 'Card', brief: 'A card.', count: 1 });
    assert.match(p, /Use only the workspace's \d+ tokens/);
    assert.match(p, /Every value comes from the tokens\./);
    assert.doesNotMatch(p, /has no tokens/);
  });

  test('the overview says the workspace has no tokens', async () => {
    const out = jsonOf(await callTool('flipbook_overview', {}));
    assert.ok(out.foundations.unset.includes('the workspace has no tokens yet'));
    assert.match(out.foundations.next, /No round has to wait for this/);
    assert.match(out.foundations.next, /flipbook_start_round kind "tokens"/);
    assert.doesNotMatch(out.foundations.next, /starter/);
  });
});

describe('a workspace with tokens and no product description', () => {
  test('the overview says to ask what the product is, and to call made-up content a placeholder', async () => {
    resetRoot();
    fs.rmSync(path.join(ROOT, 'product.md'), { force: true });
    const out = jsonOf(await callTool('flipbook_overview', {}));
    assert.deepEqual(out.foundations.unset, ['the product description is not written']);
    assert.match(out.foundations.next, /^The product description is not written: ask the person in a line what the product is[^]*write it in product\.md[^]*placeholder: say so/);
  });
});

describe('a tokens round on an empty workspace builds the set', () => {
  beforeEach(empty);

  test('is marked as building, and its brief says so', () => {
    const run = T.startTokenRound({ brief: 'Foundations', count: 1 });
    assert.equal(S.getRun(run.id).building, true);
    const brief = T.tokenBrief();
    assert.match(brief, /builds the whole set/);
    assert.match(brief, /specimen sheet/);
  });

  test('a variant adds tokens with types and descriptions, needs no showcase, and approves', async () => {
    const run = T.startTokenRound({ brief: 'Foundations', count: 1 });
    const v = T.writeTokenVariant(run.id, 'a', reply(BUILT));
    assert.equal(v.status, 'ready');
    assert.equal(v.vars.light['--color-accent'], 'var(--color-blue-600)');
    assert.equal(v.vars.dark['--color-bg'], '#101012');
    await T.approveTokenVariant(run.id, 'a');
    const { flat } = S.getTokens();
    const bg = flat.find((t) => t.path === 'color.bg');
    assert.equal(bg.type, 'color');
    assert.equal(bg.description, 'Page background');
    assert.equal(bg.dark, '#101012');
  });

  test('setting a font that is not installed says so', async () => {
    const out = jsonOf(await callTool('flipbook_set_tokens', { patch: { fonts: [{ family: 'Nowhere', package: '@fontsource/nowhere' }] } }));
    assert.match(out.fontsMissing, /^Nowhere: the package @fontsource\/nowhere is not installed\./);
  });

  test('approving the first look keeps the fonts that were listed before', async () => {
    const fonts = [{ family: 'Inter Variable', package: '@fontsource-variable/inter', file: 'index.css' }];
    await callTool('flipbook_set_tokens', { patch: { fonts } });
    const run = T.startTokenRound({ brief: 'Foundations', count: 1 });
    assert.equal(S.getRun(run.id).building, true);
    T.writeTokenVariant(run.id, 'a', reply(BUILT));
    await T.approveTokenVariant(run.id, 'a');
    assert.deepEqual(S.getTokens().fonts, fonts);
    assert.match(fs.readFileSync(path.join(ROOT, 'tokens.css'), 'utf8'), /@fontsource-variable\/inter/);
    assert.ok(S.getTokens().flat.some((t) => t.path === 'color.bg'));
  });

  test('a dark value needs the token in "set"', () => {
    const run = T.startTokenRound({ brief: 'Foundations', count: 1 });
    assert.throws(() => T.writeTokenVariant(run.id, 'a', reply({ set: BUILT.set, dark: { 'color.surface': '#000' } })), /no "\$value"/);
  });

  test('a showcase is refused while nothing is approved', () => {
    const run = T.startTokenRound({ brief: 'Foundations', count: 1 });
    assert.throws(() => T.writeTokenVariant(run.id, 'a', reply(BUILT, 'component Card default: x\ncomponent Badge default: y')), /specimen sheet/);
  });
});

describe('an ordinary tokens round with nothing approved', () => {
  beforeEach(() => {
    empty();
    S.saveTokens(JSON.parse(fs.readFileSync(path.join(FLIPBOOK_DIR, 'tests', 'fixtures', 'tokens.json'), 'utf8')));
  });

  test('does not build, and still needs no showcase', () => {
    const run = T.startTokenRound({ brief: 'Warmer accent', count: 1 });
    assert.equal(S.getRun(run.id).building, undefined);
    const v = T.writeTokenVariant(run.id, 'a', reply({ set: { 'color.accent': { $value: '#c2410c' } } }));
    assert.equal(v.status, 'ready');
    assert.throws(() => T.writeTokenVariant(run.id, 'a', reply({ set: { 'color.brand': { $value: '#c2410c' } } })), /not a token today/);
  });
});

describe('the specimen sheet helpers', () => {
  test('tokenVars resolves aliases to CSS variables, per theme', () => {
    const flat = [
      { name: 'color-blue-600', value: '#2563eb' },
      { name: 'color-accent', value: '{color.blue.600}', dark: '#60a5fa' },
    ];
    assert.deepEqual(tokenVars(flat, 'light'), { '--color-blue-600': '#2563eb', '--color-accent': 'var(--color-blue-600)' });
    assert.equal(tokenVars(flat, 'dark')['--color-accent'], '#60a5fa');
  });
});

const GREEN = {
  set: {
    'color.green.600': { $value: '#16a34a', $type: 'color' },
    'color.bg': { $value: '#fafaf9', $type: 'color' },
    'color.text': { $value: '#1c1917', $type: 'color' },
    'color.accent': { $value: '{color.green.600}', $type: 'color' },
  },
};

function approvedComponent(name) {
  S.createArtifact('component', name);
  put(`components/${name}/${name}.tsx`, `export function ${name}() { return null; }\n`);
  put(`components/${name}/${name}.css`, `.ds-x { color: var(--color-text); }\n`);
  const was = S.getArtifact('component', name).spec;
  S.saveSpec('component', name, { ...was, status: 'approved', examples: [{ id: 'one', label: 'One' }] });
}

describe('review: building rounds after the workspace has tokens', () => {
  beforeEach(empty);

  test('a decided building round shows an empty Before and each variant on its own', async () => {
    const run = T.startTokenRound({ brief: 'Foundations', count: 2 });
    T.writeTokenVariant(run.id, 'a', reply(BUILT));
    T.writeTokenVariant(run.id, 'b', reply(GREEN));
    await T.approveTokenVariant(run.id, 'a');
    const served = T.withDerived(S.getRun(run.id));
    assert.deepEqual(served.beforeFull, { light: {}, dark: {} });
    const b = served.variants.find((v) => v.id === 'b');
    assert.equal(b.fullVars.light['--color-accent'], 'var(--color-green-600)');
    assert.ok(!('--color-blue-600' in b.fullVars.light));
  });

  test('approving a second building round replaces the tokens instead of merging', async () => {
    S.saveTokens({ $extensions: { fonts: [{ family: 'Inter', package: '@fontsource/inter' }] } });
    const one = T.startTokenRound({ brief: 'Foundations', count: 1 });
    const two = T.startTokenRound({ brief: 'Foundations again', count: 1 });
    T.writeTokenVariant(one.id, 'a', reply(BUILT));
    T.writeTokenVariant(two.id, 'a', reply(GREEN));
    await T.approveTokenVariant(one.id, 'a');
    const out = await T.approveTokenVariant(two.id, 'a');
    assert.deepEqual(S.getTokens().flat.map((t) => t.path).sort(), Object.keys(GREEN.set).sort());
    assert.ok(out.changes.some((c) => /Removes token color-blue-600/.test(c)));
    assert.deepEqual(S.getTokens().fonts.map((f) => f.family), ['Inter'], 'the fonts stay');
  });

  test('a specimen round stays a specimen round after a design is approved', () => {
    const run = T.startTokenRound({ brief: 'Foundations', count: 1 });
    T.writeTokenVariant(run.id, 'a', reply(BUILT));
    assert.equal(S.getRun(run.id).specimen, true);
    approvedComponent('Card');
    const v = T.writeTokenVariant(run.id, 'a', reply({ ...BUILT, set: { ...BUILT.set, 'color.bg': { $value: '#fefefe', $type: 'color' } } }));
    assert.equal(v.status, 'ready');
    assert.equal(S.getRun(run.id).specimen, true);
  });

  test('flipbook_checks does not wait on a specimen round, and measures its text contrast from the tokens', async () => {
    const run = T.startTokenRound({ brief: 'Foundations', count: 1 });
    T.writeTokenVariant(run.id, 'a', reply(BUILT));
    const started = Date.now();
    const out = jsonOf(await callTool('flipbook_checks', { runId: run.id, waitSeconds: 5 }));
    assert.ok(Date.now() - started < 2000);
    assert.match(out.note, /measures the contrast of its text from the token values/);
    const v = out.variants[0];
    assert.equal(v.checked, true);
    assert.ok(v.found.some((l) => /^Specimen sheet: not measured, color\.text-muted on color\.bg: color\.text-muted is not a token/.test(l)), 'a missing role is named');
    assert.ok(!v.found.some((l) => /color\.text on color\.bg is/.test(l)), 'dark text on white passes');
  });

  test('a failing pair in a specimen round is reported per theme, on the write and in flipbook_checks', async () => {
    const run = T.startTokenRound({ brief: 'Foundations', count: 1 });
    const set = { ...BUILT.set, 'color.text-muted': { $value: '#999999', $type: 'color' }, 'color.surface': { $value: '#ffffff', $type: 'color' } };
    putTokens(run.id, 'a', { set, dark: { ...BUILT.dark, 'color.text-muted': '#555555', 'color.surface': '#101012' } });
    const wrote = jsonOf(await callTool('flipbook_write_variant', { runId: run.id, variant: 'a', notes: 'A cool, quiet blue.' }));
    assert.ok(wrote.found.some((l) => /^Specimen sheet, light: color\.text-muted on color\.bg is 2\.8:1, needs 4\.5:1/.test(l)), wrote.found.join('\n'));
    assert.ok(wrote.found.some((l) => /^Specimen sheet, dark: color\.text-muted on color\.surface is 2\.\d:1/.test(l)));
    assert.match(wrote.next, /measured its text contrast/);
    const out = jsonOf(await callTool('flipbook_checks', { runId: run.id }));
    assert.ok(out.variants[0].found.some((l) => /^Specimen sheet, light: color\.text-muted on color\.surface is 2\.8:1/.test(l)));
    assert.equal(out.variants[0].findings, undefined, 'the words say it once');
  });

  test('a whole token set is counted, not repeated, on the write and in flipbook_checks', async () => {
    const run = T.startTokenRound({ brief: 'Foundations', count: 1 });
    const set = Object.fromEntries(Array.from({ length: 13 }, (_, i) => [`color.step.${i}`, { $value: '#101012', $type: 'color' }]));
    putTokens(run.id, 'a', { set });
    const wrote = jsonOf(await callTool('flipbook_write_variant', { runId: run.id, variant: 'a', notes: 'Steps.' }));
    assert.equal(wrote.changes, '13 token changes. flipbook_read with runId and variant lists each.');
    assert.equal(jsonOf(await callTool('flipbook_checks', { runId: run.id })).variants[0].changes, wrote.changes);
    delete set['color.step.12'];
    putTokens(run.id, 'a', { set });
    assert.equal(jsonOf(await callTool('flipbook_write_variant', { runId: run.id, variant: 'a' })).changes.length, 12);
  });

  test('a token can be a plain value or a light and dark pair, and the file stays as the agent wrote it', async () => {
    const run = T.startTokenRound({ brief: 'Foundations', count: 1 });
    const short = '{ "set": { "color.bg": ["#ffffff", "#101012"], "gap.group": "16px", "layer.overlay": 40, "color.ink.900": { "$value": "#111111", "$type": "color" } } }';
    const file = path.join(S.variantDir(run.id, 'a'), 'tokens.json');
    fs.writeFileSync(file, short);
    jsonOf(await callTool('flipbook_write_variant', { runId: run.id, variant: 'a', notes: 'Short.' }));
    const { tokens } = S.getRun(run.id).variants[0];
    assert.deepEqual(tokens.set, { 'color.bg': { $value: '#ffffff' }, 'gap.group': { $value: '16px' }, 'layer.overlay': { $value: '40' }, 'color.ink.900': { $value: '#111111', $type: 'color' } });
    assert.deepEqual(tokens.dark, { 'color.bg': '#101012' });
    assert.equal(fs.readFileSync(file, 'utf8'), short);
    assert.throws(() => T.writeTokenVariant(run.id, 'a', { tokens: { set: { 'color.bg': ['#fff'] } } }), /not \["light value", "dark value"\]/);
    assert.throws(() => T.writeTokenVariant(run.id, 'a', { tokens: { set: { 'color.bg': ['#fff', '#000'] }, dark: { 'color.bg': '#111' } } }), /two dark values/);
    assert.throws(() => T.writeTokenVariant(run.id, 'a', { tokens: { set: { 'font.family.sans': ['Inter Variable', 'sans-serif'] } } }), /only a color or a shadow takes/);
    assert.throws(() => T.writeTokenVariant(run.id, 'a', { tokens: { set: { 'color.blue.600': ['#1d4ed8', '#93c5fd'], 'space.x': 4, 'color.bg': '#fff' } } }), /gives color\.blue\.600, space\.x no type/);
  });

  test('removals are counted, and a round with a showcase names the roles left out too', () => {
    const many = [...Array.from({ length: 11 }, (_, i) => `Adds token color-${i}`), 'Removes token a (#fff)', 'Removes token b (#000)'];
    assert.match(changesWords(many).changes, /^13 token changes, 2 of them removals\./);
    const v = { status: 'ready', tokens: { set: { 'color.bg': { $value: '#fff' } } } };
    assert.match(tokenCheckWords({ building: true }, v).join(' '), /Not checked yet\. Standard roles this variant does not define: /);
    assert.match(tokenCheckWords({ building: true }, { ...v, tokenChecks: {} }).join(' '), /^Standard roles this variant does not define: /);
  });

  test('an empty showcase is the same as leaving it out', () => {
    const run = T.startTokenRound({ brief: 'Foundations', count: 1 });
    const v = T.writeTokenVariant(run.id, 'a', reply(BUILT, ''));
    assert.equal(v.status, 'ready');
    assert.equal(S.getRun(run.id).specimen, true);
  });
});

describe('review: a tokens.json that does not parse', () => {
  beforeEach(empty);

  test('is not "no tokens"', () => {
    put('tokens.json', '{ "color": ');
    assert.equal(S.hasNoTokens(), false);
  });
});

