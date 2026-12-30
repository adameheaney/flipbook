import { resetRoot, read, put } from './setup.js';
import { test, describe, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as S from '../server/store.js';
import { iconsReady } from '../server/checks/lint.js';
import { putFolder, putSample, emptyFolder } from './fixtures/folder.js';
import { call, textOf, jsonOf, NOTE, writeSample } from './fixtures/mcpCalls.js';
import { sampleFiles } from './fixtures/sample.js';
import { TOOLS } from '../server/mcp/tools.js';
import * as V from '../server/versions.js';
import { setSelection } from '../server/mcp/agentState.js';
import { setHost } from '../server/host.js';

before(async () => {
  resetRoot();
  await iconsReady;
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

test('a scene made for a phone says so in its spec, and its round keeps the size', async () => {
  const { runId } = jsonOf(await call('flipbook_start_round', { kind: 'scene', name: 'TodayPage', brief: 'What to water today', count: 2 }));
  const sized = async (size) => {
    const { files, spec } = sampleFiles('TodayPage', 0, false, 'page');
    putFolder(runId, 'a', files, { ...spec, size });
    const out = await call('flipbook_write_variant', { runId, variant: 'a', notes: NOTE });
    assert.notEqual(out.isError, true, textOf(out));
    return S.getRun(runId).variants[0].size;
  };
  assert.equal(await sized('phone'), 'phone');
  const asked = [];
  setHost({ shoot: async (args) => {
    asked.push(...(args.shots ?? [args]).map((s) => s.width));
    return { images: [], places: [], heights: [], errors: [], height: 0 };
  } });
  try {
    const shoot = (more) => call('flipbook_screenshot', { kind: 'scene', name: 'TodayPage', runId, variant: 'a', ...more });
    await shoot({});
    await shoot({ width: 768 });
    await shoot({ shots: [{ state: 'default' }] });
    await sized(undefined);
    await shoot({});
  } finally {
    setHost(null);
  }
  assert.deepEqual(asked, [390, 768, 390, 1440]);
  assert.equal(await sized('watch'), undefined);
  assert.equal(await sized(undefined), undefined);
});
