import { ROOT, CONFIG_DIR, TOKENS, STANDARDS, put, read, resetRoot } from './setup.js';
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as S from '../server/store.js';
import * as H from '../server/history/history.js';

test('the store points at the temporary workspace, not the real one', () => {
  assert.equal(S.DEFAULT_ROOT, ROOT);
  assert.equal(S.getRoot(), ROOT);
  assert.equal(S.repoRoot(), null);
  S.rememberWorkspace(null);
  assert.ok(fs.existsSync(path.join(CONFIG_DIR, 'config.json')), 'config is written to FLIPBOOK_CONFIG_DIR');
});

describe('flattenTokens', () => {
  test('walks nested groups into path, name, value, type and description', () => {
    const flat = S.flattenTokens(TOKENS);
    const accent = flat.find((t) => t.path === 'color.accent');
    assert.deepEqual(accent, { path: 'color.accent', name: 'color-accent', value: '{color.blue.600}', type: 'color', description: 'Primary actions' });
    assert.deepEqual(
      flat.map((t) => t.name),
      ['color-blue-600', 'color-blue-700', 'color-accent', 'color-bg', 'space-2', 'motion-duration-fast', 'motion-duration-slow', 'motion-easing-standard'],
    );
  });

  test('skips $ keys on groups, defaults the type, and turns values into strings', () => {
    const flat = S.flattenTokens({ $description: 'root', size: { $type: 'dimension', base: { $value: 4 } }, empty: null, text: 'not a token' });
    assert.deepEqual(flat, [{ path: 'size.base', name: 'size-base', value: '4', type: 'other', description: '' }]);
  });

  test('returns nothing for something that is not an object', () => {
    assert.deepEqual(S.flattenTokens(null), []);
    assert.deepEqual(S.flattenTokens('x'), []);
  });
});

describe('resolveTokens', () => {
  test('follows alias chains to the final value', () => {
    const flat = S.flattenTokens({ a: { $value: '#000' }, b: { $value: '{a}' }, c: { $value: '1px solid { b }' } });
    assert.deepEqual(S.resolveTokens(flat), { a: '#000', b: '#000', c: '1px solid #000' });
  });

  test('leaves an alias to a missing token as written', () => {
    const flat = S.flattenTokens({ a: { $value: '{nope.gone}' } });
    assert.equal(S.resolveTokens(flat).a, '{nope.gone}');
  });

  test('stops on a cycle instead of looping forever', () => {
    const flat = S.flattenTokens({ a: { $value: '{b}' }, b: { $value: '{a}' } });
    const out = S.resolveTokens(flat);
    assert.match(out.a, /^\{[ab]\}$/);
  });
});

describe('token files', () => {
  beforeEach(resetRoot);

  test('getTokens reads tokens.json with a hash of its text', () => {
    const t = S.getTokens();
    assert.equal(t.flat.length, 8);
    assert.equal(t.hash, S.hash(read('tokens.json')));
  });

  test('getTokens survives a malformed or missing tokens.json', () => {
    put('tokens.json', '{ "color": ');
    assert.deepEqual(S.getTokens().raw, {});
    assert.deepEqual(S.getTokens().flat, []);
    fs.rmSync(path.join(ROOT, 'tokens.json'));
    assert.deepEqual(S.getTokens().flat, []);
  });

  test('compileTokens writes tokens.css with aliases as var() and tokens.ts with Motion units', () => {
    S.compileTokens();
    const css = read('tokens.css');
    assert.match(css, /^\/\* Generated from tokens\.json/);
    assert.match(css, /--color-blue-600: #2563eb;/);
    assert.match(css, /--color-accent: var\(--color-blue-600\);/);
    assert.match(css, /--motion-duration-fast: 120ms;/);
    const ts = read('tokens.ts');
    const json = JSON.parse(/motionTokens = ([\s\S]*) as const;/.exec(ts)[1]);
    assert.deepEqual(json, { duration: { fast: 0.12, slow: 0.3 }, easing: { standard: [0.2, 0, 0, 1] } });
  });

  test('motionTokenMap resolves aliases, camel-cases names and skips values it cannot read', () => {
    put('tokens.json', {
      motion: {
        duration: { 'extra-fast': { $value: '{motion.base}', $type: 'duration' }, broken: { $value: 'fast', $type: 'duration' } },
        base: { $value: '80ms', $type: 'other' },
        easing: { odd: { $value: 'cubic-bezier(0.1, 0.2)', $type: 'cubicBezier' } },
      },
    });
    const m = S.motionTokenMap();
    assert.deepEqual(m.duration, { extraFast: 0.08 });
    assert.deepEqual(m.easing, {});
    assert.equal(m.names['duration.extraFast'], 'motion-duration-extra-fast');
  });

  test('saveTokens writes tokens.json and recompiles', () => {
    S.saveTokens({ color: { bg: { $value: '#000000', $type: 'color' } } });
    assert.match(read('tokens.css'), /--color-bg: #000000;/);
    assert.doesNotMatch(read('tokens.css'), /--color-accent/);
  });
});

describe('names and paths', () => {
  test('checkName accepts PascalCase only', () => {
    assert.equal(S.checkName('DataTable2'), 'DataTable2');
    for (const bad of ['dataTable', 'Data-Table', '../Button', 'Button/x', '', undefined]) {
      assert.throws(() => S.checkName(bad), (e) => e instanceof S.HttpError && e.status === 400, String(bad));
    }
  });

  test('checkKind accepts component and page only', () => {
    assert.equal(S.checkKind('page'), 'page');
    assert.throws(() => S.checkKind('system'), (e) => e.status === 400);
  });

  test('variantDir and getRun refuse ids that could leave the runs folder', () => {
    assert.equal(S.variantDir('2026-abc', 'b'), path.join(ROOT, 'runs', '2026-abc', 'b'));
    for (const [run, v] of [['../x', 'a'], ['abc', 'ab'], ['abc', '../a'], ['ABC', 'a'], ['abc', '']]) {
      assert.throws(() => S.variantDir(run, v), (e) => e.status === 400, `${run}/${v}`);
    }
    assert.throws(() => S.getRun('..'), (e) => e.status === 400);
  });

  test('artifactDir is inside the components or pages folder', () => {
    assert.equal(S.artifactDir('page', 'Home'), path.join(ROOT, 'pages', 'Home'));
  });
});

describe('artifacts', () => {
  beforeEach(resetRoot);

  test('createArtifact makes a draft spec, and refuses a duplicate', () => {
    S.createArtifact('component', 'Card', 'Groups content.');
    const spec = JSON.parse(read('components/Card/spec.json'));
    assert.equal(spec.status, 'draft');
    assert.equal(spec.name, 'Card');
    assert.equal(spec.kind, 'component');
    assert.deepEqual(spec.states, [{ id: 'default', label: 'Default', via: {} }]);
    assert.throws(() => S.createArtifact('component', 'Card'), (e) => e.status === 409);
    assert.match(read('decisions.jsonl'), /"action":"created"/);
  });

  test('listArtifacts skips folders that are not PascalCase or have no spec.json', () => {
    S.createArtifact('component', 'Card');
    S.createArtifact('page', 'Home');
    put('components/lowercase/spec.json', {});
    fs.mkdirSync(path.join(ROOT, 'components', 'NoSpec'));
    assert.deepEqual(
      S.listArtifacts().map((a) => `${a.kind}/${a.name}`),
      ['component/Card', 'page/Home'],
    );
  });

  test('getArtifact reports hasCode from the .tsx file and 404s when missing', () => {
    S.createArtifact('component', 'Card');
    assert.equal(S.getArtifact('component', 'Card').hasCode, false);
    put('components/Card/Card.tsx', 'export const Card = () => null;\n');
    assert.equal(S.getArtifact('component', 'Card').hasCode, true);
    assert.throws(() => S.getArtifact('component', 'Missing'), (e) => e.status === 404);
  });

  test('readCode returns only .tsx and .css files, sorted', () => {
    put('components/Card/Card.tsx', 'a');
    put('components/Card/Card.css', 'b');
    put('components/Card/notes.md', 'c');
    assert.deepEqual(Object.keys(S.readCode(path.join(ROOT, 'components', 'Card'))), ['Card.css', 'Card.tsx']);
    assert.deepEqual(S.readCode(path.join(ROOT, 'components', 'Nope')), {});
  });
});

describe('stale detection (builtAgainst)', () => {
  beforeEach(() => {
    resetRoot();
    S.createArtifact('component', 'Chip');
    put('components/Chip/Chip.css', '.ds-chip { color: var(--color-accent); padding: var(--space-2); --_x: 1px; margin: var(--_x); }\n');
    put('components/Chip/Chip.tsx', 'import { motionTokens } from "@tokens";\nconst t = { duration: motionTokens.duration.fast };\nexport const Chip = () => null;\n');
    S.markReviewed('component', 'Chip');
  });
  const stale = () => S.getArtifact('component', 'Chip').stale;

  test('records the tokens the code uses, resolved, and the standards in scope', () => {
    const built = JSON.parse(read('components/Chip/spec.json')).builtAgainst;
    assert.deepEqual(built.tokens, { 'color-accent': '#2563eb', 'motion-duration-fast': '120ms', 'space-2': '8px' });
    assert.deepEqual(Object.keys(built.standards), ['focus-visible'], 'a page-only standard is not in scope for a component');
    assert.deepEqual(stale(), []);
  });

  test('usedTokenNames reads var() in CSS and motionTokens in TSX, ignoring --_ locals', () => {
    assert.deepEqual(S.usedTokenNames(S.readCode(path.join(ROOT, 'components', 'Chip'))), ['color-accent', 'motion-duration-fast', 'space-2']);
  });

  test('a change to a used token, even through an alias, makes it stale', () => {
    const raw = structuredClone(TOKENS);
    raw.color.blue[600].$value = '#1e40af';
    put('tokens.json', raw);
    assert.deepEqual(stale(), [{ type: 'token', id: 'color-accent', text: 'Token --color-accent changed from #2563eb to #1e40af', was: '#2563eb', now: '#1e40af' }]);
  });

  test('a change that comes through a role names the role it follows', () => {
    const raw = structuredClone(TOKENS);
    raw.color.focus = { $value: '{color.accent}', $type: 'color' };
    put('tokens.json', raw);
    put('components/Chip/Chip.css', '.ds-chip { outline-color: var(--color-focus); }\n');
    S.markReviewed('component', 'Chip');
    raw.color.blue[600].$value = '#1e40af';
    put('tokens.json', raw);
    assert.deepEqual(stale().map((r) => [r.id, r.of]), [['color-focus', 'color-accent']]);
    S.markReviewed('component', 'Chip');
    raw.color.focus = { $value: '#ff0000', $type: 'color' };
    put('tokens.json', raw);
    assert.deepEqual(stale().map((r) => [r.id, r.of]), [['color-focus', undefined]], 'accent did not change, so it is not named');
  });

  test('a removed token is reported', () => {
    const raw = structuredClone(TOKENS);
    delete raw.space;
    put('tokens.json', raw);
    assert.deepEqual(stale().map((r) => r.text), ['Token --space-2 was removed']);
  });

  test('a change to a token it does not use is ignored', () => {
    const raw = structuredClone(TOKENS);
    raw.color.bg.$value = '#fafafa';
    put('tokens.json', raw);
    assert.deepEqual(stale(), []);
  });

  test('new and changed standards mark nothing', () => {
    put('standards.json', [
      { ...STANDARDS[0], rule: 'Show a 2px focus ring.' },
      STANDARDS[1],
      { id: 'labels', title: 'Every control has a label', rule: 'Use a visible label.', scope: 'component' },
      { id: 'pages-two', title: 'Only for pages', rule: 'x', scope: 'page' },
    ]);
    assert.deepEqual(stale(), []);
  });

  test('an artifact without code is never stale, and reviewing clears it', () => {
    put('tokens.json', {});
    assert.equal(stale().length, 3);
    S.markReviewed('component', 'Chip');
    assert.deepEqual(stale(), []);
    fs.rmSync(path.join(ROOT, 'components', 'Chip', 'Chip.tsx'));
    put('tokens.json', TOKENS);
    assert.deepEqual(stale(), []);
  });
});

describe('runs', () => {
  beforeEach(resetRoot);

  test('approveVariant copies the code, approves the spec and stamps it', () => {
    S.createArtifact('component', 'Chip');
    put('components/Chip/Old.css', 'old');
    const run = { id: 'r1', kind: 'component', name: 'Chip', brief: 'b', createdAt: '2026-01-01T00:00:00Z', variants: [{ id: 'a', status: 'ready' }] };
    S.saveRun(run);
    put('runs/r1/a/Chip.tsx', 'export const Chip = () => null;\n');
    put('runs/r1/a/Chip.css', '.ds-chip { color: var(--color-bg); }\n');
    put('runs/r1/a/spec.json', { description: 'New', states: [{ id: 'default' }], transitions: [] });
    S.approveVariant('r1', 'a');
    const art = S.getArtifact('component', 'Chip');
    assert.equal(art.spec.status, 'approved');
    assert.equal(art.spec.description, 'New');
    assert.deepEqual(art.spec.approvedFrom, { run: 'r1', variant: 'a' });
    assert.deepEqual(art.spec.builtAgainst.tokens, { 'color-bg': '#ffffff' });
    assert.ok(!fs.existsSync(path.join(ROOT, 'components', 'Chip', 'Old.css')), 'old code files are replaced');
    assert.equal(S.getRun('r1').approved, 'a');
  });

  test('approveVariant refuses a variant without code', () => {
    S.createArtifact('component', 'Chip');
    S.saveRun({ id: 'r2', kind: 'component', name: 'Chip', createdAt: 'x', variants: [{ id: 'a' }] });
    assert.throws(() => S.approveVariant('r2', 'a'), (e) => e.status === 400);
  });

  test('listAllRuns is newest first and skips damaged run files and the replies an older Flipbook wrote; isGenerating sees a writing variant', () => {
    S.saveRun({ id: 'old', kind: 'page', name: 'Home', createdAt: '2026-01-01', variants: [{ id: 'a', status: 'ready' }] });
    S.saveRun({ id: 'reply', kind: 'system', name: 'Standards', createdAt: '2026-01-02', variants: [{ id: 'a', status: 'answer' }] });
    S.saveRun({ id: 'new', kind: 'component', name: 'Chip', createdAt: '2026-02-01', variants: [{ id: 'a', status: 'ready' }] });
    put('runs/broken/run.json', '{');
    assert.deepEqual(S.listAllRuns().map((r) => r.id), ['new', 'old']);
    assert.deepEqual(S.listRuns('component', 'Chip').map((r) => r.id), ['new']);
    assert.equal(S.isGenerating(), false);
    S.saveRun({ id: 'live', kind: 'component', name: 'Chip', createdAt: '2026-03-01', variants: [{ id: 'a', status: 'generating' }] });
    assert.equal(S.isGenerating(), true);
  });

  test('init marks a variant that was being written when the server stopped as stopped', () => {
    S.saveRun({ id: 'cut', kind: 'component', name: 'Chip', createdAt: 'x', variants: [{ id: 'a', status: 'generating' }, { id: 'b', status: 'ready' }] });
    S.init();
    const run = S.getRun('cut');
    assert.equal(run.variants[0].status, 'stopped');
    assert.ok(run.variants[0].finishedAt);
    assert.equal(run.variants[1].status, 'ready');
    assert.ok(fs.existsSync(path.join(ROOT, 'tokens.css')));
  });
});

describe('reading files once (the cache) and following edits on disk', () => {
  beforeEach(resetRoot);

  test('an edit on disk is seen at once, by size or by modification time', () => {
    const file = path.join(ROOT, 'components', 'Chip', 'spec.json');
    put('components/Chip/spec.json', { a: 1 });
    assert.deepEqual(S.readJson(file, null), { a: 1 });
    put('components/Chip/spec.json', { a: 22 });
    assert.deepEqual(S.readJson(file, null), { a: 22 });
    const same = { a: 33 };
    put('components/Chip/spec.json', same);
    fs.utimesSync(file, new Date(), new Date(Date.now() + 5000));
    assert.deepEqual(S.readJson(file, null), same);
    fs.rmSync(file);
    assert.equal(S.readJson(file, 'gone'), 'gone');
    assert.equal(S.readText(file), null);
  });

  test('an edit of the same size within the same file time is seen, and an unchanged file keeps its parsed copy', () => {
    const file = path.join(ROOT, 'runs', 'r1', 'run.json');
    const now = new Date();
    const putNow = (value) => {
      put('runs/r1/run.json', value);
      fs.utimesSync(file, now, now);
    };
    putNow({ a: 1 });
    const first = S.jsonEntry(file);
    assert.match(S.readText(file), /1/);
    const again = S.jsonEntry(file);
    assert.equal(again.value, first.value, 'read again, but the same copy');
    assert.equal(again.load, first.load);
    putNow({ a: 2 });
    assert.deepEqual(S.readJson(file, null), { a: 2 });
    assert.match(S.readText(file), /2/);
    assert.notEqual(S.jsonEntry(file).load, first.load);
  });

  test('a file that was more than two seconds old when it was read is not read again until its size or time changes', () => {
    const file = put('runs/r1/run.json', { a: 1 });
    const old = new Date(Date.now() - 60000);
    fs.utimesSync(file, old, old);
    const { value } = S.jsonEntry(file);
    const text = S.readText(file);
    const real = fs.readFileSync;
    let reads = 0;
    fs.readFileSync = (...args) => {
      if (args[0] === file) reads += 1;
      return real(...args);
    };
    try {
      assert.equal(S.jsonEntry(file).value, value);
      assert.equal(S.readText(file), text);
    } finally {
      fs.readFileSync = real;
    }
    assert.equal(reads, 0);
  });

  test('readJson hands out a private copy; a file that does not parse gives the fallback until it does', () => {
    const file = put('runs/r1/run.json', { id: 'r1', variants: [] });
    const one = S.readJson(file, null);
    one.variants.push('changed');
    assert.deepEqual(S.readJson(file, null).variants, [], 'changing a copy does not change the cache');
    put('runs/r1/run.json', '{ "id": ');
    assert.equal(S.readJson(file, 'bad'), 'bad');
    put('runs/r1/run.json', { id: 'r1', variants: [1] });
    assert.deepEqual(S.readJson(file, null).variants, [1]);
  });

  test('tokens are parsed once per version of tokens.json and follow a hand edit', () => {
    const first = S.getTokens();
    assert.equal(S.getTokens(), first, 'the same object while the file is unchanged');
    const raw = structuredClone(TOKENS);
    raw.color.bg.$value = '#000000';
    put('tokens.json', raw);
    const later = new Date(Date.now() + 2000);
    fs.utimesSync(path.join(ROOT, 'tokens.json'), later, later);
    assert.equal(S.getTokens().flat.find((t) => t.name === 'color-bg').value, '#000000');
    assert.equal(S.resolvedTokens()['color-bg'], '#000000');
    assert.notEqual(S.getTokens().hash, first.hash);
  });

  test('compileTokens leaves generated files alone when their text would not change', () => {
    S.compileTokens();
    const ts = path.join(ROOT, 'tokens.ts');
    const css = path.join(ROOT, 'tokens.css');
    const old = new Date(Date.now() - 60000);
    fs.utimesSync(ts, old, old);
    fs.utimesSync(css, old, old);
    const raw = structuredClone(TOKENS);
    raw.color.bg.$value = '#010101';
    S.saveTokens(raw);
    assert.equal(Math.round(fs.statSync(ts).mtimeMs), Math.round(old.getTime()), 'tokens.ts was not rewritten');
    assert.match(read('tokens.css'), /--color-bg: #010101;/);
  });

  test('a component or scene is listed with hasCode and stale reasons, and follows a hand edit of its code', () => {
    S.createArtifact('component', 'Chip');
    assert.equal(S.listArtifacts()[0].hasCode, false);
    put('components/Chip/Chip.tsx', 'export function Chip() { return null; }\n');
    assert.equal(S.listArtifacts()[0].hasCode, true);
    put('components/Chip/Chip.tsx', '');
    assert.equal(S.listArtifacts()[0].hasCode, false, 'an empty file is no code');
  });
});

describe('runsSince: GET /api/runs in full once, then only what changed', () => {
  beforeEach(resetRoot);

  test('the first answer is every run; the same version again is "unchanged"', () => {
    S.saveRun({ id: 'r1', kind: 'component', name: 'Chip', createdAt: '2026-01-01', variants: [] });
    const first = S.runsSince('');
    assert.deepEqual(first.runs.map((r) => r.id), ['r1']);
    assert.deepEqual(S.runsSince(first.version), { version: first.version, unchanged: true });
    assert.equal(S.runsSinceText(''), S.runsSinceText(''), 'the full list is kept as text');
    assert.deepEqual(JSON.parse(S.runsSinceText('')), first);
  });

  test('after a change: the ids in order and only the new or changed runs', () => {
    S.saveRun({ id: 'r1', kind: 'component', name: 'Chip', createdAt: '2026-01-01', variants: [] });
    S.saveRun({ id: 'r2', kind: 'component', name: 'Chip', createdAt: '2026-01-02', variants: [] });
    const { version } = S.runsSince('');
    S.saveRun({ id: 'r1', kind: 'component', name: 'Chip', createdAt: '2026-01-01', variants: [{ id: 'a', status: 'ready' }] });
    S.saveRun({ id: 'r3', kind: 'component', name: 'Chip', createdAt: '2026-01-03', variants: [] });
    const next = S.runsSince(version);
    assert.deepEqual(next.ids, ['r3', 'r2', 'r1']);
    assert.deepEqual(next.changed.map((r) => r.id).sort(), ['r1', 'r3']);
    assert.notEqual(next.version, version);
  });

  test('a run deleted or edited on disk shows up; an unknown version gets everything', () => {
    S.saveRun({ id: 'r1', kind: 'component', name: 'Chip', createdAt: '2026-01-01', variants: [] });
    S.saveRun({ id: 'r2', kind: 'component', name: 'Chip', createdAt: '2026-01-02', variants: [] });
    const { version } = S.runsSince('');
    fs.rmSync(path.join(ROOT, 'runs', 'r2'), { recursive: true });
    put('runs/r1/run.json', { id: 'r1', kind: 'component', name: 'Chip', createdAt: '2026-01-01', brief: 'edited by hand', variants: [] });
    const next = S.runsSince(version);
    assert.deepEqual(next.ids, ['r1']);
    assert.equal(next.changed[0].brief, 'edited by hand');
    assert.deepEqual(S.runsSince('not-a-version').runs.map((r) => r.id), ['r1']);
  });

  test('getRun hands out a copy, so changing it before saveRun does not change what is listed', () => {
    S.saveRun({ id: 'r1', kind: 'component', name: 'Chip', createdAt: '2026-01-01', variants: [{ id: 'a', status: 'generating' }] });
    const run = S.getRun('r1');
    run.variants[0].status = 'ready';
    assert.equal(S.listAllRuns()[0].variants[0].status, 'generating');
    S.saveRun(run);
    assert.equal(S.listAllRuns()[0].variants[0].status, 'ready');
  });
});

describe('reviewing many in one step', () => {
  beforeEach(() => {
    resetRoot();
    fs.rmSync(path.join(ROOT, 'runs', '.history'), { recursive: true, force: true });
  });

  function card(kind = 'component', name = 'Card') {
    S.createArtifact(kind, name);
    put(`${kind === 'page' ? 'pages' : 'components'}/${name}/${name}.tsx`, `export const ${name} = () => null;\n`);
    put(`${kind === 'page' ? 'pages' : 'components'}/${name}/${name}.css`, '.x { color: var(--color-accent); }\n');
    S.markReviewed(kind, name);
    return () => S.getArtifact(kind, name);
  }

  test('reviewing many is one step that one Undo takes back', async () => {
    const a = card('component', 'Card');
    const b = card('component', 'Chip');
    const raw = structuredClone(TOKENS);
    raw.color.blue[600].$value = '#1e40af';
    put('tokens.json', raw);
    assert.equal(a().stale.length + b().stale.length, 2);
    await H.track('Reviewed 2 designs', () => {
      for (const n of ['Card', 'Chip']) S.markReviewed('component', n);
    });
    assert.equal(a().stale.length + b().stale.length, 0);
    H.undo();
    assert.equal(a().stale.length + b().stale.length, 2);
  });
});

describe('the duplicate key in "Changed since this component was approved"', () => {
  test('a token changed in light and in dark is two reasons with one id and different texts, so the LibraryNav keys stay unique', () => {
    resetRoot();
    S.init();
    S.createArtifact('component', 'Chip', 'A chip.');
    const art = S.getArtifact('component', 'Chip');
    S.saveSpec('component', 'Chip', { ...art.spec, status: 'approved', builtAgainst: { tokens: { 'color-accent': '#2563eb' }, standards: {}, at: 'x' } });
    put('components/Chip/Chip.tsx', 'export function Chip() { return null; }\n');
    const raw = JSON.parse(fs.readFileSync(path.join(S.getRoot(), 'tokens.json'), 'utf8'));
    raw.color.accent = { $value: '#4f46e5', $type: 'color', $extensions: { mode: { dark: '#818cf8' } } };
    S.saveTokens(raw);
    const reasons = S.getArtifact('component', 'Chip').stale.filter((r) => r.id === 'color-accent');
    assert.equal(reasons.length, 2);
    assert.equal(new Set(reasons.map((r) => `${r.type}:${r.id}:${r.text}`)).size, 2);
  });
});

describe('a tokens.json that does not parse', () => {
  beforeEach(resetRoot);
  const broken = () => put('tokens.json', '{ "color": ');

  test('getTokens says why, and the one message names it', () => {
    broken();
    const t = S.getTokens();
    assert.equal(t.broken, true);
    assert.ok(t.error);
    assert.deepEqual(t.problems, []);
    assert.match(S.tokensBrokenText(t), /^tokens\.json does not parse \(.+\)\. Flipbook shows no tokens and changes nothing in it until it parses\. Fix it by hand, or send the whole file with flipbook_set_tokens tokens\.$/);
    assert.throws(() => S.assertTokensReadable(), (e) => e.status === 409 && e.message === S.tokensBrokenText());
  });

  test('a file that parses carries its problems', () => {
    put('tokens.json', { a: { $value: '{gone}' } });
    assert.deepEqual(S.getTokens().problems.map((p) => p.code), ['alias-missing']);
    assert.equal(S.getTokens().broken, undefined);
  });

  test('init keeps the tokens.css from before', () => {
    S.compileTokens();
    const css = read('tokens.css');
    broken();
    S.init();
    assert.equal(read('tokens.css'), css);
  });

  test('an approved design reads no token reasons while the file is broken', () => {
    S.createArtifact('component', 'Chip');
    put('components/Chip/Chip.css', '.ds-chip { color: var(--color-accent); }\n');
    put('components/Chip/Chip.tsx', 'export const Chip = () => null;\n');
    S.markReviewed('component', 'Chip');
    broken();
    assert.deepEqual(S.getArtifact('component', 'Chip').stale, []);
    assert.throws(() => S.markReviewed('component', 'Chip'), (e) => e.status === 409);
    assert.ok(JSON.parse(read('components/Chip/spec.json')).builtAgainst.tokens['color-accent'], 'the stamp is kept');
  });

  test('saveTokens refuses while broken unless it replaces the file', () => {
    broken();
    assert.throws(() => S.saveTokens(TOKENS), (e) => e.status === 409);
    S.saveTokens(TOKENS, { replaceBroken: true });
    assert.equal(S.getTokens().flat.length, 8);
  });
});

describe('saveTokens refuses what would break the tokens', () => {
  beforeEach(resetRoot);

  test('a new loop, a bad shape and a new dangling alias are refused; an old dangling alias is kept', () => {
    const loop = structuredClone(TOKENS);
    loop.color.bg.$value = '{color.accent}';
    loop.color.blue[600].$value = '{color.bg}';
    assert.throws(() => S.saveTokens(loop), (e) => e.status === 400 && /loop/.test(e.message));
    assert.throws(() => S.saveTokens({ a: { $value: false } }), (e) => e.status === 400 && /"\$value"/.test(e.message));
    const dangling = structuredClone(TOKENS);
    dangling.color.bg.$value = '{color.nope}';
    assert.throws(() => S.saveTokens(dangling), (e) => e.status === 400 && /\{color\.nope\}/.test(e.message));
    assert.equal(S.getTokens().flat.find((t) => t.path === 'color.bg').value, '#ffffff', 'nothing was written');
    put('tokens.json', dangling);
    const next = structuredClone(dangling);
    next.space[2].$value = '12px';
    S.saveTokens(next);
    assert.equal(S.getTokens().flat.find((t) => t.path === 'space.2').value, '12px');
  });

  test('an error already in the file does not block an unrelated change; a new one is refused', () => {
    const loop = structuredClone(TOKENS);
    loop.color.bg.$value = '{color.accent}';
    loop.color.blue[600].$value = '{color.bg}';
    put('tokens.json', loop);
    S.forget();
    const next = structuredClone(loop);
    next.space[2].$value = '12px';
    S.saveTokens(next);
    assert.equal(S.getTokens().raw.space[2].$value, '12px');
    const worse = structuredClone(next);
    worse.space[2].$value = false;
    assert.throws(() => S.saveTokens(worse), (e) => e.status === 400 && /"\$value"/.test(e.message));
  });

  test('replacing a broken file refuses any error, and keeps the broken text in tokens.json.broken', () => {
    fs.rmSync(path.join(ROOT, S.BROKEN_TOKENS), { force: true });
    put('tokens.json', '{ broken');
    S.forget();
    const loop = structuredClone(TOKENS);
    loop.color.bg.$value = '{color.accent}';
    loop.color.blue[600].$value = '{color.bg}';
    assert.throws(() => S.saveTokens(loop, { replaceBroken: true }), (e) => e.status === 400 && /loop/.test(e.message));
    assert.equal(fs.existsSync(path.join(ROOT, S.BROKEN_TOKENS)), false, 'a refused save keeps nothing');
    S.saveTokens(TOKENS, { replaceBroken: true });
    assert.equal(read(S.BROKEN_TOKENS), '{ broken');
  });
});

describe('rendered checks are kept against what they were drawn with', () => {
  beforeEach(() => {
    resetRoot();
    S.createArtifact('component', 'Dot');
    put('components/Dot/Dot.tsx', 'export const Dot = () => null;\n');
    put('components/Dot/Dot.css', '.ds-dot { color: var(--color-bg); }\n');
    S.saveSpec('component', 'Dot', { ...S.getArtifact('component', 'Dot').spec, status: 'approved' });
    S.createArtifact('component', 'Chip');
    put('components/Chip/Chip.tsx', "import { Dot } from '@ds/Dot/Dot';\nexport const Chip = () => null;\n");
    put('components/Chip/Chip.css', '.ds-chip { color: var(--color-accent); }\n');
    S.saveSpec('component', 'Chip', { ...S.getArtifact('component', 'Chip').spec, status: 'approved' });
    S.saveChecks('component', 'Chip', [{ rule: 'overlap', text: 'Low' }], true);
  });
  const state = () => S.checksState('component', 'Chip');
  const retoken = (edit) => {
    const raw = structuredClone(TOKENS);
    edit(raw);
    put('tokens.json', raw);
  };

  test('fresh checks are current', () => {
    assert.deepEqual(state(), { checked: true, current: true, findings: [{ rule: 'overlap', text: 'Low' }], at: state().at, changed: [] });
    assert.deepEqual(S.checksRecord('component', 'Chip'), [{ rule: 'overlap', text: 'Low' }]);
  });

  test('a used token that changes makes them out of date; an unrelated one does not', () => {
    retoken((raw) => (raw.space[2].$value = '10px'));
    assert.equal(state().current, true);
    retoken((raw) => (raw.color.blue[600].$value = '#000000'));
    assert.deepEqual([state().checked, state().current, state().changed], [true, false, ['tokens']]);
    assert.equal(state().findings.length, 1, 'the old findings are kept');
    assert.equal(S.checksRecord('component', 'Chip'), null);
  });

  test('a token only a child component uses counts too', () => {
    retoken((raw) => (raw.color.bg.$value = '#000000'));
    assert.deepEqual(state().changed, ['tokens']);
  });

  test('a child component whose code changes makes them out of date', () => {
    put('components/Dot/Dot.tsx', 'export const Dot = () => <i />;\n');
    assert.deepEqual(state().changed, ['components']);
  });

  test('installing or updating a package the design imports makes them out of date; react and friends do not count', () => {
    S.createArtifact('component', 'Starred');
    put('components/Starred/Starred.tsx', "import { useState } from 'react';\nimport { Star } from '@phosphor-icons/react';\nexport const Starred = () => <Star />;\n");
    S.saveChecks('component', 'Starred', [], true);
    assert.equal(S.checksState('component', 'Starred').current, true);
    put('node_modules/@phosphor-icons/react/package.json', { name: '@phosphor-icons/react', version: '2.1.10' });
    assert.deepEqual(S.checksState('component', 'Starred').changed, ['packages']);
    S.saveChecks('component', 'Starred', [], true);
    put('node_modules/@phosphor-icons/react/package.json', { name: '@phosphor-icons/react', version: '2.2.0' });
    assert.deepEqual(S.checksState('component', 'Starred').changed, ['packages']);
    assert.equal(S.checkInputs('component', 'Chip').packages, undefined);
  });

  test('a scene whose app shell changes is out of date', () => {
    S.createArtifact('shell', 'Frame');
    put('shells/Frame/Frame.tsx', 'export const Frame = () => null;\n');
    S.createArtifact('page', 'Home');
    put('pages/Home/Home.tsx', 'export const Home = () => null;\n');
    S.saveChecks('page', 'Home', [], true);
    assert.equal(S.checksState('page', 'Home').current, true);
    put('shells/Frame/Frame.tsx', 'export const Frame = () => <div />;\n');
    assert.deepEqual(S.checksState('page', 'Home').changed, ['shell']);
  });

  test('a file from before checks were keyed reads out of date but keeps its findings', () => {
    const file = path.join(ROOT, 'components', 'Chip', 'checks.json');
    const { against, ...legacy } = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.ok(against);
    put('components/Chip/checks.json', legacy);
    assert.deepEqual([state().checked, state().current, state().findings.length], [true, false, 1]);
  });

  test('a code change means not checked', () => {
    put('components/Chip/Chip.tsx', 'export const Chip = () => <b />;\n');
    assert.deepEqual([state().checked, state().current], [false, false]);
  });

  test('saveChecks keeps the inputs it is given', () => {
    S.saveChecks('component', 'Chip', [], true, { tokens: 'old' });
    assert.deepEqual(JSON.parse(read('components/Chip/checks.json')).against, { tokens: 'old' });
    assert.deepEqual(state().changed, ['tokens', 'components']);
  });

  test('checksDue lists the approved items whose checks are not current, never-checked ones too', () => {
    assert.deepEqual(S.checksDue().map((d) => d.name), ['Dot']);
    assert.deepEqual(S.checksDue()[0].against, S.checkInputs('component', 'Dot'));
    retoken((raw) => (raw.color.accent.$value = '#123456'));
    assert.deepEqual(S.checksDue().map((d) => d.name).sort(), ['Chip', 'Dot']);
  });
});

describe('a round variant wants a check', () => {
  test('when ready and unchecked or checked with other tokens, in an undecided round or as an import\'s landed variant', () => {
    const v = (x) => ({ id: 'a', status: 'ready', ...x });
    assert.equal(S.variantWantsCheck({}, v({})), true);
    assert.equal(S.variantWantsCheck({}, v({ checked: 1, checkedTokens: 'h' }), 'h'), false);
    assert.equal(S.variantWantsCheck({}, v({ checked: 1, checkedTokens: 'g' }), 'h'), true);
    assert.equal(S.variantWantsCheck({}, v({ checked: 1 }), 'h'), true);
    assert.equal(S.variantWantsCheck({}, v({ status: 'generating' })), false);
    assert.equal(S.variantWantsCheck({ approved: 'a' }, v({})), false);
    assert.equal(S.variantWantsCheck({ approved: 'a', import: {} }, v({})), true);
    assert.equal(S.variantWantsCheck({ approved: 'b', import: {} }, v({})), false);
    assert.equal(S.variantWantsCheck({}, v({ writtenAt: 1 })), true, 'however long ago it was written');
  });
});

describe('approveVariant says what it tuned', () => {
  beforeEach(resetRoot);

  test('returns the knob values baked in', () => {
    S.createArtifact('component', 'Chip');
    S.saveRun({ id: 'r1', kind: 'component', name: 'Chip', brief: 'b', createdAt: '2026-01-01T00:00:00Z', variants: [{ id: 'a', status: 'ready' }] });
    put('runs/r1/a/Chip.tsx', 'export const Chip = () => null;\n');
    put('runs/r1/a/Chip.css', '.ds-chip { --knob-speed: 300ms; }\n');
    put('runs/r1/a/spec.json', { knobs: [{ id: 'speed', label: 'Speed', type: 'range', unit: 'ms', default: 300 }] });
    assert.deepEqual(S.approveVariant('r1', 'a', { speed: 600 }), { removed: [], tuned: ['Speed: 600ms'] });
  });

  test('refuses while tokens.json does not parse', () => {
    S.createArtifact('component', 'Chip');
    S.saveRun({ id: 'r1', kind: 'component', name: 'Chip', brief: 'b', createdAt: '2026-01-01T00:00:00Z', variants: [{ id: 'a', status: 'ready' }] });
    put('runs/r1/a/Chip.tsx', 'export const Chip = () => null;\n');
    put('tokens.json', '{');
    assert.throws(() => S.approveVariant('r1', 'a'), (e) => e.status === 409);
  });
});

describe('findDecisions', () => {
  beforeEach(() => {
    resetRoot();
    fs.rmSync(S.decisionsFile(), { force: true });
  });

  test('finds an entry past the 200 the recent list shows, newest first', () => {
    S.logDecision({ action: 'approved', kind: 'component', name: 'Old', run: 'r0', variant: 'a' });
    for (let i = 0; i < 250; i++) S.logDecision({ action: 'tuned', kind: 'component', name: `F${i}` });
    S.logDecision({ action: 'approved', kind: 'component', name: 'New', run: 'r1', variant: 'a' });
    assert.equal(S.recentDecisions(500).length, 200);
    assert.deepEqual(S.findDecisions((d) => d.action === 'approved').map((d) => d.name), ['New', 'Old']);
    assert.deepEqual(S.findDecisions((d) => d.action === 'approved', 1).map((d) => d.name), ['New']);
    S.logDecision({ action: 'approved', kind: 'component', name: 'Newer', run: 'r2', variant: 'a' });
    assert.equal(S.findDecisions((d) => d.action === 'approved')[0].name, 'Newer', 'an append is seen');
  });
});
