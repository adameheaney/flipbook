import { TOKENS, STANDARDS, TMP, put, resetRoot } from './setup.js';
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as S from '../server/store.js';
import { readFolder, buildPrompt, promptParts, DESIGN_FORMAT, applyTokensPatch } from '../server/rounds/context.js';

const systemPrompt = () => DESIGN_FORMAT;

const SPEC = { description: 'A chip', states: [{ id: 'default', label: 'Default', via: {} }, { id: 'hover', via: { pseudo: 'hover' } }], transitions: [] };

function folderFiles({ spec = JSON.stringify(SPEC, null, 2), drop = '' } = {}) {
  const files = {
    'Chip.tsx': 'export function Chip() { return null; }\n',
    'Chip.css': '.ds-chip { color: var(--color-accent); }\n',
    'Chip.demo.tsx': 'export default function Demo() { return null; }\n',
  };
  if (drop) delete files[drop];
  return { files, spec };
}

describe('readFolder', () => {
  test('reads the three files and the spec', () => {
    const { files, spec } = folderFiles();
    const out = readFolder(files, spec, 'Chip');
    assert.deepEqual(Object.keys(out.files).sort(), ['Chip.css', 'Chip.demo.tsx', 'Chip.tsx']);
    assert.equal(out.files['Chip.tsx'], 'export function Chip() { return null; }\n');
    assert.deepEqual(out.spec.states, SPEC.states);
  });

  test('throws when a required file is missing', () => {
    const { files, spec } = folderFiles({ drop: 'Chip.demo.tsx' });
    assert.throws(() => readFolder(files, spec, 'Chip'), /has no Chip\.demo\.tsx/);
    assert.throws(() => readFolder(folderFiles().files, spec, 'Badge'), /has no Badge\.tsx/);
  });

  test('a missing CSS file is an empty file unless the .tsx imports it', () => {
    const { files, spec } = folderFiles({ drop: 'Chip.css' });
    assert.equal(readFolder(files, spec, 'Chip').files['Chip.css'], '\n');
    files['Chip.tsx'] = "import './Chip.css';\nexport function Chip() { return null; }\n";
    assert.throws(() => readFolder(files, spec, 'Chip'), /imports \.\/Chip\.css/);
  });

  test('throws when spec.json is not valid JSON, saying where', () => {
    const { files } = folderFiles();
    assert.throws(() => readFolder(files, '{ "states": [', 'Chip'), /spec\.json.*not valid JSON\. The text ends where a value should be at line 1, column 14/);
    assert.throws(() => readFolder(files, '{\n  "description": "x",\n  "tone": \'warm\'\n}', 'Chip'), (e) => /line 3, column 11/.test(e.message) && /single quotes/.test(e.message) && /Nothing was saved/.test(e.message));
    assert.throws(() => readFolder(files, '[]', 'Chip'), /not a JSON object/);
    assert.throws(() => readFolder(files, '', 'Chip'), /has no spec\.json/);
  });

  test('leaves undefined values out of spec.json and says where', () => {
    const { files } = folderFiles();
    const spec = '{\n  "description": "A chip",\n  "examples": [{ "id": "a", "props": { "icon": undefined, "tone": "warm" } }],\n  "knobs": undefined\n}';
    const out = readFolder(files, spec, 'Chip');
    assert.equal(out.spec.description, 'A chip');
    assert.deepEqual(out.spec.examples[0].props, { tone: 'warm' });
    assert.ok(!('knobs' in out.spec));
    assert.equal(out.fixes.length, 1);
    assert.equal(out.fixes[0].rule, 'spec-undefined');
    assert.match(out.fixes[0].text, /examples\[0\]\.props\.icon \(line 3 of spec\.json\), knobs \(line 4 of spec\.json\)/);
    assert.deepEqual(readFolder(files, JSON.stringify(SPEC), 'Chip').fixes, []);
  });

  test('a "__proto__" key in spec.json stays a plain key', () => {
    const { files } = folderFiles();
    const out = readFolder(files, '{ "description": "x", "__proto__": { "polluted": true }, "tone": undefined }', 'Chip');
    assert.equal(Object.getPrototypeOf(out.spec), Object.prototype);
    assert.equal(out.spec.polluted, undefined);
  });

  test('fills in defaults and keeps only examples with a string id', () => {
    const { files } = folderFiles();
    const examples = [
      { id: 'warning', label: 'Warning', props: { tone: 'warning' }, note: 'Amber on white.' },
      { label: 'No id', props: { tone: 'danger' } },
      { id: 7, label: 'Number id' },
      { id: '', label: 'Empty id' },
      null,
      'with-icon',
      { id: 'with-dot', label: 'With dot' },
      { id: 'bad-props', props: ['dot'] },
    ];
    const out = readFolder(files, JSON.stringify({ ...SPEC, examples }), 'Chip');
    assert.deepEqual(out.spec.examples, [
      { id: 'warning', label: 'Warning', props: { tone: 'warning' }, note: 'Amber on white.' },
      { id: 'with-dot', label: 'With dot', props: {} },
      { id: 'bad-props', props: {} },
    ]);
    const empty = readFolder(files, '{ "description": "x", "transitions": "none", "examples": { "id": "a" } }', 'Chip');
    assert.deepEqual(empty.spec.states, [{ id: 'default', label: 'Default', via: {} }]);
    assert.deepEqual(empty.spec.transitions, []);
    assert.deepEqual(empty.spec.examples, []);
  });
});

describe('applyTokensPatch', () => {
  beforeEach(resetRoot);

  test('a tokens.json patch that cannot apply is refused', () => {
    assert.throws(() => applyTokensPatch(TOKENS, { $patch: true, set: { 'color.new': { $type: 'color' } } }), /without a "\$value"/);
    assert.throws(() => applyTokensPatch(TOKENS, { $patch: true, set: { 'color.bg.x': { $value: '1' } } }), /inside color\.bg, which is a token.*for example color\.bg-x/);
    assert.throws(() => applyTokensPatch(TOKENS, { $patch: true, set: { color: { $value: '1' } } }), /is a group/);
    assert.throws(() => applyTokensPatch(TOKENS, { $patch: true, set: { 'color..x': { $value: '1' } } }), /bad token path/);
    assert.deepEqual(applyTokensPatch(TOKENS, { $patch: true, remove: ['nope.nothing'] }), TOKENS, 'removing what is not there is fine');
  });

  test('a light value is checked by the type the token has, or its role has', () => {
    const set = (path, token, raw = TOKENS) => applyTokensPatch(raw, { $patch: true, set: { [path]: token } });
    assert.equal(TOKENS.color.bg.$type, 'color');
    assert.throws(() => set('color.bg', { $value: '16px' }), /gives color\.bg the value "16px", which is not a color/);
    assert.throws(() => set('color.bg', { $value: '16px' }, {}), /which is not a color/, 'a missing role');
    assert.throws(() => set('color.bg', { $value: '16px' }, { color: { bg: { $value: '#ffffff' } } }), /which is not a color/, 'a stored role with no type');
    assert.equal(set('color.bg', { $value: '#000' }).color.bg.$value, '#000');
    assert.equal(set('color.bg', { $value: '{color.blue.500}' }).color.bg.$value, '{color.blue.500}');
    assert.equal(set('misc.gap', { $value: '16px' }).misc.gap.$value, '16px', 'nothing says what it is');
    assert.equal(set('color.bg', { $value: '16px', $type: 'dimension' }).color.bg.$type, 'dimension', 'the type in the patch wins');
    assert.equal(set('misc.name', { $value: 'Two' }, { misc: { name: { $value: 'One', $type: 'string' } } }).misc.name.$value, 'Two', 'a stored type Flipbook does not know');
    assert.throws(() => set('color.bg', { $value: '#000', $type: 'string' }), /which is not a token type/);
  });

  test('a token set on a group names what the group holds and how to name it beside them', () => {
    const steps = { 'color.accent.400': { $value: '#f87171' }, 'color.accent.600': { $value: '#dc2626' }, 'color.accent': { $value: '{color.accent.600}' } };
    assert.throws(() => applyTokensPatch({}, { set: steps }), (e) => /sets color\.accent, which is a group \(it holds color\.accent\.400, color\.accent\.600\)/.test(e.message) && /for example color\.accent-400/.test(e.message) && /pointing color\.accent at one with an alias/.test(e.message));
  });

});

describe('prompts', () => {
  beforeEach(resetRoot);


  test('the designer is pointed at the code of a component it is matched to, and of what a picked variant imports, never given it pasted', () => {
    for (const name of ['Button', 'Badge']) {
      S.createArtifact('component', name, `The ${name}.`);
      S.saveSpec('component', name, { ...S.getArtifact('component', name).spec, status: 'approved' });
      put(`components/${name}/${name}.tsx`, `export function ${name}() { return '${name} source'; }\n`);
      put(`components/${name}/${name}.css`, `.ds-${name.toLowerCase()} { border-radius: var(--radius-full); /* ${name} look */ }\n`);
    }
    S.createArtifact('component', 'Banner', 'A page message.');
    const named = buildPrompt({ kind: 'component', name: 'Banner', brief: 'Match the Button', count: 1 });
    assert.match(named, /## Components this design starts from\nRead their code before you write: components\/Button\/Button\.tsx and \.css, in the workspace\./);
    assert.doesNotMatch(named, /Button source|Button look|components\/Badge\/Badge\.tsx and/);
    const runId = '20261215021155-zaem';
    put(`runs/${runId}/a/spec.json`, { uses: { components: ['Button'] } });
    put(`runs/${runId}/a/Banner.tsx`, 'export function Banner() { return null; }\n');
    const picks = [{ runId, variant: 'a', note: 'I do not like the grey button inside' }];
    const refined = buildPrompt({ kind: 'component', name: 'Banner', brief: 'Refine A', count: 1, picks });
    assert.match(refined, /starts from\nRead their code before you write: components\/Button\/Button\.tsx and \.css/);
    assert.doesNotMatch(refined, /Button look|components\/Badge\//);
    assert.doesNotMatch(buildPrompt({ kind: 'component', name: 'Banner', brief: 'Refine A', count: 1, picks: [{ runId: '20261215000000-gone', variant: 'a' }] }), /starts from/);
    S.createArtifact('page', 'Orders', 'The orders page.');
    const scene = buildPrompt({ kind: 'page', name: 'Orders', brief: 'An orders page', count: 1 });
    assert.doesNotMatch(scene, /starts from|Button source|Badge source/, 'a scene is pointed at no code it does not reference');
    assert.match(scene, /^- Badge: The Badge\.$/m);
    assert.match(scene, /^- Button: The Button\.$/m);
    const named2 = buildPrompt({ kind: 'page', name: 'Orders', brief: 'An orders page with a Badge per row', count: 1 });
    assert.match(named2, /starts from\nRead their code before you write: components\/Badge\/Badge\.tsx and \.css, in the workspace\./);
    assert.doesNotMatch(named2, /Badge source|Badge look/);
  });

  test('buildPrompt carries tokens, motion tokens and in-scope standards', () => {
    S.createArtifact('component', 'Chip', 'A small label.');
    const p = buildPrompt({ kind: 'component', name: 'Chip', brief: 'Make it', count: 3 });
    assert.match(p, /^# The product description\nThere is none yet, so the words in the design are yours to make up[^]*placeholders until the person describes the product\.\n\n# Task\nCreate the component "Chip"\./);
    assert.match(p, /Use only the workspace's 8 tokens, as var\(--name\)\. tokens\.css in the workspace lists every one with its light and dark value and what it is for, one per line\. The roles come first: use the one that fits before any other token\./);
    assert.doesNotMatch(p, /--color-accent:|Primary actions/, 'tokens are read from tokens.css, not pasted');
    assert.match(p, /motionTokens\.duration: fast=0\.12s, slow=0\.3s/);
    assert.match(p, /\[focus-visible\]/);
    assert.doesNotMatch(p, /\[page-only\]/, 'a page-only rule is not sent for a component');
    assert.match(p, /## Variants\nWrite 3 variants, A, B, C\./);
    assert.match(p, /## Brief\nMake it/);
  });

  test('a round for the person\'s own agent asks for one flipbook_write_variant call per variant, never one reply', () => {
    S.createArtifact('component', 'Chip', 'A small label.');
    const three = buildPrompt({ kind: 'component', name: 'Chip', brief: 'Make it', count: 3 });
    assert.doesNotMatch(three, /Reply now|=== VARIANT|in this one reply/);
    assert.match(three, /Pass the plan, a line "A: Name: idea\. Leads with: axis\." per variant \([^)]*\), with the first flipbook_write_variant, and recommend the one you would pick with the last\./);
    assert.match(three, /Now write the 3 variants of "Chip": write each one's files in its folder, then call flipbook_write_variant, and again after each change\.$/);
    const one = buildPrompt({ kind: 'component', name: 'Chip', brief: 'Make it', count: 1 });
    assert.match(one, /Now write "Chip": write its files in its folder, then call flipbook_write_variant, and again after each change\.$/);
  });

  test('the design tokens and motion tokens come last, before the instruction and the closing line', () => {
    S.createArtifact('component', 'Chip', 'A small label.');
    const p = buildPrompt({ kind: 'component', name: 'Chip', brief: 'Make it', count: 2, instruction: 'Keep it small.' });
    const at = (needle) => p.indexOf(needle);
    assert.ok(at('## Variants') < at('## Rules') && at('## Rules') < at('## How to work'));
    assert.ok(at('## How to work') < at('## Design tokens'));
    assert.ok(at('## Design tokens') < at('## Motion tokens'));
    assert.ok(at('## Motion tokens') < at('## Instruction for this round'));
    assert.ok(at('## Instruction for this round') < at('Now write the 2 variants'));
  });

  test('the brief names the workspace folder and points to files as paths, not flipbook_read calls', () => {
    S.createArtifact('component', 'Chip', 'A small label.');
    put('components/Chip/Chip.tsx', 'export function Chip() { return null; }\n');
    const p = buildPrompt({ kind: 'component', name: 'Chip', brief: 'Make it', count: 1, fromCurrent: true });
    assert.match(p, /The workspace is .+: every path below is inside it\./);
    assert.match(p, /are already in each variant's folder/);
    assert.doesNotMatch(p, /flipbook_read/);
    assert.doesNotMatch(p, /export function Chip\(\) \{ return null; \}/, 'the current code is not pasted');
  });

  test('a decision round asks each decision with its options, a base, its parts and layout wireframes', () => {
    S.createArtifact('page', 'Orders', 'The orders page.');
    const decisions = [
      { n: 1, name: 'Page header', part: 'header', question: 'How should the page open?', fidelity: 'design', options: ['1a', '1b', '1c'] },
      { n: 2, name: 'Filters', part: 'filters', question: 'Where do the filters live?', fidelity: 'layout', options: ['2a', '2b'] },
      { n: 3, name: 'Overall look', fidelity: 'design', options: ['3a', '3b'] },
    ];
    const p = buildPrompt({ kind: 'page', name: 'Orders', brief: 'An orders page', count: 7, decisions });
    assert.doesNotMatch(p, /## Variants/);
    assert.match(p, /## Decisions\nThis round puts 3 decisions to the person at once\. Write the options of each:\n/);
    assert.match(p, /^1\. Page header \(the part marked data-part="header"\), design: How should the page open\? Write 1A, 1B, 1C\.$/m);
    assert.match(p, /^2\. Filters \(the part marked data-part="filters"\), layout: Where do the filters live\? Write 2A, 2B\.$/m);
    assert.match(p, /^3\. Overall look \(the whole design\), design: Write 3A, 3B\.$/m);
    assert.match(p, /Write 1A first: it is the base\. Every other option copies the base exactly outside its own decision's part/);
    assert.match(p, /The options of a whole-design decision may differ everywhere\./);
    assert.match(p, /carries data-part="<part>", so Flipbook can point at it\./);
    assert.match(p, /Decision 2 is a layout decision: in its options only its part is a gray wireframe, drawn with the workspace's neutral gray tokens/);
    assert.match(p, /These options cannot be approved/);
    assert.doesNotMatch(p, /Decision [13] is a layout decision/);
    assert.match(p, /a line "1A: Name: idea\. Leads with: axis\." per option/);
    assert.match(p, /pass recommend, a list of \{ variant, why \}: the option you would pick in each decision\./);
    assert.match(p, /the person picks one option per decision in Flipbook\. When they ask, combine the picks in a new round: flipbook_start_round with picks/);
    assert.match(p, /Now write the 7 options of "Orders", 1A, 1B, 1C, 2A, 2B, 3A, 3B: write each one's files in its folder, then call flipbook_write_variant, and again after each change\.$/);
  });

  test('a decision round that revises the current design makes it the base', () => {
    S.createArtifact('component', 'Confirm', 'Asks before an action.');
    put('components/Confirm/Confirm.tsx', 'export function Confirm() { return null; }\n');
    const decisions = [{ n: 1, name: 'Actions', part: 'actions', fidelity: 'design', options: ['1a', '1b'] }];
    const p = buildPrompt({ kind: 'component', name: 'Confirm', brief: 'x', count: 2, fromCurrent: true, decisions });
    assert.match(p, /This round puts one decision to the person\. Write its options:\n1\. Actions/);
    assert.match(p, /The current design below is the base: every option copies it exactly outside its own decision's part/);
    assert.doesNotMatch(p, /Write 1A first/);
  });

  test('a plain round keeps its variants section and closing line', () => {
    S.createArtifact('component', 'Chip', 'A small label.');
    const p = buildPrompt({ kind: 'component', name: 'Chip', brief: 'Make it', count: 3 });
    assert.match(p, /## Variants\nWrite 3 variants, A, B, C\. Make them clearly different designs, not the same parts rearranged, and each still does everything the request names\. Pass the plan, a line "A: Name: idea\. Leads with: axis\." per variant \(layout, density, emphasis, color role, shape, motion or type scale\), with the first flipbook_write_variant, and recommend the one you would pick with the last\./);
    assert.doesNotMatch(p, /## Decisions|data-part="<part>"/);
    assert.equal(p, buildPrompt({ kind: 'component', name: 'Chip', brief: 'Make it', count: 3, decisions: [] }));
    assert.match(p, /Now write the 3 variants of "Chip": write each one's files in its folder, then call flipbook_write_variant, and again after each change\.$/);
  });

  test('designNote drops where an imported token came from and keeps what it is for', async () => {
    const { designNote } = await import('../server/store.js');
    assert.equal(designNote('Page background. From client/src/index.css --color-surface-app'), 'Page background.');
    assert.equal(designNote('From client/src/index.css --color-border-default'), '');
    assert.equal(designNote('Text on the fill. From client/src/index.css tone-success --tone-on'), 'Text on the fill.');
    assert.equal(designNote('Menus opening. From client/src/components/motion.jsx snap'), 'Menus opening.');
    assert.equal(designNote('From tailwind.config.js theme.colors.primary.500'), '');
    assert.equal(designNote('From client/src/index.css --radius-chip (also .claude/worktrees/x/client/src/index.css --radius-chip)'), '');
    assert.equal(designNote('From src/Card.vue --card-bg'), '');
    assert.equal(designNote('From index.css --bg. Page background.'), 'From index.css --bg. Page background.', 'a note written after it is kept whole');    assert.equal(designNote('From the brand guide: never on dark'), 'From the brand guide: never on dark');
    assert.equal(designNote('Primary actions'), 'Primary actions');
    assert.equal(designNote(undefined), '');
  });

  test('buildPrompt sends examples the user defined before the code exists', () => {
    S.createArtifact('component', 'Chip', 'A small label.');
    const spec = S.getArtifact('component', 'Chip').spec;
    S.saveSpec('component', 'Chip', { ...spec, examples: [{ id: 'pulsing-dot', label: 'Pulsing dot', props: {} }] });
    const p = buildPrompt({ kind: 'component', name: 'Chip', brief: 'Make it', count: 1 });
    assert.match(p, /## Examples, states and transitions the person defined\n/);
    assert.match(p, /"id": "pulsing-dot"/);
  });

  test('a fresh round of an approved design gets its row labels, and only its labels', () => {
    S.createArtifact('component', 'Confirm', 'Asks before an action.');
    const spec = S.getArtifact('component', 'Confirm').spec;
    S.saveSpec('component', 'Confirm', {
      ...spec,
      status: 'approved',
      examples: [
        { id: 'plain', label: 'Plain question', kind: 'use', when: 'An action that can be undone.', props: {} },
        { id: 'danger', label: 'Destructive', kind: 'use', when: 'Deleting what the person made.', props: { tone: 'danger' } },
        { id: 'long', label: 'Long title', kind: 'edge', note: 'Wraps.', props: {} },
      ],
      states: [{ id: 'default', label: 'Default' }, { id: 'busy', label: 'Busy' }],
    });
    put('components/Confirm/Confirm.tsx', 'export function Confirm() { return null; }\n');
    const fresh = buildPrompt({ kind: 'component', name: 'Confirm', brief: 'Try other looks', count: 3 });
    assert.match(fresh, /## The approved Confirm's rows, by name\n/);
    assert.match(fresh, /Use cases:\n- Plain question: An action that can be undone\.\n- Destructive: Deleting what the person made\./);
    assert.match(fresh, /States: Default, Busy\nEdge cases: Long title/);
    assert.doesNotMatch(fresh, /## Current version/, 'the code stays out of a fresh round');
    assert.doesNotMatch(fresh, /tone": "danger/, 'nothing of how it looks');
    const scoped = buildPrompt({ kind: 'component', name: 'Confirm', brief: 'Warmer', count: 1, fromCurrent: true });
    assert.match(scoped, /## Current version/);
    assert.doesNotMatch(scoped, /rows, by name/);
  });

  test('revising the approved design from one pick says the folders start with the pick, not the approved design', () => {
    S.createArtifact('component', 'Tile', 'A tile.');
    S.saveSpec('component', 'Tile', { ...S.getArtifact('component', 'Tile').spec, status: 'approved' });
    put('components/Tile/Tile.tsx', 'export function Tile() { return null; }\n');
    put('runs/20261215021155-tile/a/Tile.tsx', 'export function Tile() { return null; }\n');
    put('runs/20261215021155-tile/a/spec.json', { states: [{ id: 'default' }] });
    const both = buildPrompt({ kind: 'component', name: 'Tile', brief: 'Warmer', count: 1, fromCurrent: true, picks: [{ runId: '20261215021155-tile', variant: 'a', note: 'This one.' }] });
    assert.match(both, /are in components\/Tile\/ in the workspace\. Each variant's folder starts with the picked design below, not this one\./);
    assert.equal((both.match(/already in each variant's folder/g) || []).length, 1, 'only the pick is said to be in the folders');
    const current = buildPrompt({ kind: 'component', name: 'Tile', brief: 'Warmer', count: 1, fromCurrent: true });
    assert.match(current, /are already in each variant's folder: read them there and edit what the request changes\./);
    assert.doesNotMatch(current, /--- spec\.json ---/, 'its spec is in the folders, not pasted');
    assert.match(current, /Its files \(Tile\.tsx \(\d+ lines?\), spec\.json\) are already/);
    assert.match(DESIGN_FORMAT, /In a decision round, write and finish 1A first: Flipbook copies it into every other option's empty folder, where each option changes only its own part\./);
  });

  test('a design with nothing but its default state sends no row labels', () => {
    S.createArtifact('component', 'Dot', 'A dot.');
    const spec = S.getArtifact('component', 'Dot').spec;
    S.saveSpec('component', 'Dot', { ...spec, status: 'approved', examples: [], states: [{ id: 'default', label: 'Default' }] });
    put('components/Dot/Dot.tsx', 'export function Dot() { return null; }\n');
    assert.doesNotMatch(buildPrompt({ kind: 'component', name: 'Dot', brief: 'x', count: 1 }), /rows, by name/);
  });

  test('the map lists every approved component with its description, and no props, examples or states', () => {
    S.createArtifact('component', 'Badge', 'A status label. From src/Badge.tsx Badge');
    const spec = S.getArtifact('component', 'Badge').spec;
    S.saveSpec('component', 'Badge', { ...spec, status: 'approved', props: [{ name: 'tone', type: "'success' | 'error'" }], examples: [{ id: 'success', props: { tone: 'success' } }] });
    put('components/Badge/Badge.tsx', 'export function Badge() { return null; }\n');
    S.createArtifact('component', 'Draft', 'Not approved yet.');
    put('components/Draft/Draft.tsx', 'export function Draft() { return null; }\n');
    const p = buildPrompt({ kind: 'component', name: 'Card', brief: '', count: 1 });
    assert.match(p, /## What the design system has\n[\s\S]*Components, to import as import \{ Name \} from "@ds\/Name\/Name":\n- Badge: A status label\.$/m);
    assert.doesNotMatch(p, /Props: |Examples: success|tone: /);
    assert.doesNotMatch(p, /- Draft/);
    assert.doesNotMatch(p, /Scenes, /, 'a component round lists only components');
  });

  test('the brief says how to work: ideas first, then the components that fit, then build on the system', () => {
    S.createArtifact('component', 'Button', 'Starts an action.');
    S.saveSpec('component', 'Button', { ...S.getArtifact('component', 'Button').spec, status: 'approved' });
    put('components/Button/Button.tsx', 'export function Button() { return null; }\n');
    put('product.md', 'A ledger for small shops.');
    const p = buildPrompt({ kind: 'component', name: 'Card', brief: '', count: 1 });
    assert.match(p, /## How to work\nThe design should look like it belongs to this product: its tokens and its approved components\. The Demo's content is in the product's own words \(the product description above says what they are\), never placeholder text\.\n1\. Come up with your ideas first/);
    assert.match(p, /2\. Then, for each part an idea needs \(an action, a field, a menu, a label\), find the approved component that does it in the list below\. Before you use one, read its props in its Props type and its code in components\/<Name>\/ in the workspace\./);
    assert.match(p, /3\. Build on the approved components unless the request asks for something experimental.* Every value still comes from the tokens\./);
    assert.doesNotMatch(p, /page header|approved scenes/);
  });

  test('with an app connected and set up, its own components come before a part drawn by hand', () => {
    S.createArtifact('component', 'Button', 'Starts an action.');
    S.saveSpec('component', 'Button', { ...S.getArtifact('component', 'Button').spec, status: 'approved' });
    put('components/Button/Button.tsx', 'export function Button() { return null; }\n');
    const alone = buildPrompt({ kind: 'page', name: 'Orders', brief: '', count: 1 });
    assert.match(alone, /Draw a part yourself only where no component fits, or the request asks to experiment\./);
    assert.doesNotMatch(alone, /flipbook_import_scan/);
    const root = S.getRoot();
    S.setWorkspace(TMP, root);
    try {
      assert.doesNotMatch(buildPrompt({ kind: 'page', name: 'Orders', brief: '', count: 1 }), /@app\//);
      put('app/preview.tsx', 'export const Preview = ({ children }) => children;\n');
      const p = buildPrompt({ kind: 'page', name: 'Orders', brief: '', count: 1 });
      assert.match(p, /Where none fits, use the app's own\. Draw a part yourself only where no component fits and the app has none, or the request asks to experiment\./);
      assert.match(p, /import it as "@app\/<path from the app's folder>"/);
    } finally {
      fs.rmSync(path.join(root, 'app'), { recursive: true, force: true });
      S.setWorkspace(null, root);
    }
  });

  test('a scene brief lists the approved scenes with the components each is built from, and app shells', () => {
    for (const [kind, name, desc, uses] of [['component', 'Button', 'Starts an action.'], ['page', 'Orders', 'Every order, newest first.', ['Button', 'Table']], ['page', 'Draft', 'Not approved.'], ['shell', 'Main', 'Side navigation and a top bar.']]) {
      S.createArtifact(kind, name, desc);
      if (name !== 'Draft') S.saveSpec(kind, name, { ...S.getArtifact(kind, name).spec, status: 'approved', ...(uses ? { uses: { components: uses } } : {}) });
      put(`${S.KIND_DIR[kind]}/${name}/${name}.tsx`, `export function ${name}() { return null; }\n`);
    }
    S.createArtifact('page', 'Invoices', 'The invoices.');
    const p = buildPrompt({ kind: 'page', name: 'Invoices', brief: 'A list of invoices', count: 1 });
    assert.match(p, /Scenes, each with the components it is built from\. Read one for how pages here are laid out, never import it:\n- Orders: Every order, newest first\. Built from: Button\.$/m, 'Table is not an approved component, so it is left out');
    assert.match(p, /App shells, to read and never import:\n- Main: Side navigation and a top bar\.$/m);
    assert.doesNotMatch(p, /^- Draft/m);
    assert.match(p, /its tokens, its approved components and the way its approved scenes lay out a page\./);
    assert.match(p, /3\. Look at the approved scenes for how pages in this product are laid out/);
    assert.doesNotMatch(buildPrompt({ kind: 'page', name: 'Orders', brief: 'x', count: 1 }), /^- Orders:/m, 'a scene is not listed in its own brief');
  });

  test('the props list spells out the shapes a prop type names, from the component code', () => {
    S.createArtifact('component', 'Picker', 'Picks one.');
    S.saveSpec('component', 'Picker', { ...S.getArtifact('component', 'Picker').spec, status: 'approved', props: [{ name: 'options', type: 'PickerOption[]' }, { name: 'size', type: "'sm' | 'md'" }] });
    put('components/Picker/Picker.tsx', 'export type Tone = "plain" | "loud";\n/** An option. */\nexport type PickerOption = {\n  value: string; // the id\n  label: string;\n  tone?: Tone;\n};\nexport type Unused = { x: number };\nexport type Props = { options: PickerOption[] };\nexport function Picker() { return null; }\n');
    const p = buildPrompt({ kind: 'page', name: 'Orders', brief: 'x', count: 1 });
    assert.match(p, /^- Picker: options: PickerOption\[\]; size: 'sm' \| 'md'\n  where PickerOption = \{ value: string; label: string; tone\?: Tone \}\n  where Tone = "plain" \| "loud"$/m);
    assert.doesNotMatch(p, /Unused|where Props/);
  });

  test('a scene or shell brief lists the props of every approved component; a component brief does not', () => {
    const long = `'${'a'.repeat(60)}' | '${'b'.repeat(60)}' | '${'c'.repeat(60)}'`;
    S.createArtifact('component', 'Button', 'Starts an action.');
    S.saveSpec('component', 'Button', { ...S.getArtifact('component', 'Button').spec, status: 'approved', props: [{ name: 'label', type: 'string' }, { name: 'kind', type: "'primary'\n | 'plain'" }, { name: 'tone', type: long }] });
    put('components/Button/Button.tsx', 'export function Button() { return null; }\n');
    S.createArtifact('component', 'Dot', 'A dot.');
    S.saveSpec('component', 'Dot', { ...S.getArtifact('component', 'Dot').spec, status: 'approved', props: [] });
    put('components/Dot/Dot.tsx', 'export function Dot() { return null; }\n');
    for (const kind of ['page', 'shell']) {
      const p = buildPrompt({ kind, name: 'Orders', brief: 'A list of orders', count: 1 });
      assert.match(p, /## Props of the approved components\n.*\n- Button: label: string; kind: 'primary' \| 'plain'; tone: '(a+)' \| '(b+)' \| 'c+\.\.\.\n- Dot: no props$/m, kind);
      assert.equal(p.match(/tone: (.*)$/m)[1].length, 160, 'a long type is cut to 160 characters');
      assert.match(p, /read its props under "Props of the approved components" below/);
    }
    const parts = promptParts({ kind: 'page', name: 'Orders', brief: 'x', count: 1 });
    assert.ok(parts.find((p) => p.label === 'the props of the approved components').order > 3.5, 'how to write a variant is cut before the props');
    const c = buildPrompt({ kind: 'component', name: 'Card', brief: '', count: 1 });
    assert.doesNotMatch(c, /Props of the approved components/);
    assert.match(c, /read its props in its Props type and its code in components\/<Name>\//);
  });
});

test('fixture sanity: the temporary root has the fixture tokens', () => {
  resetRoot();
  put('standards.json', STANDARDS);
  assert.equal(S.getTokens().flat.length, 8);
});

describe('the canvas checklist', () => {
  test('its leading comment is dropped', () => {
    assert.doesNotMatch(DESIGN_FORMAT, /Replace it with your own/);
  });
});

describe('what the linter found goes back to the designer', () => {
  test('a picked variant with warnings is sent with them', () => {
    S.createArtifact('component', 'Chip', 'A chip.');
    const run = { id: 'r1', kind: 'component', name: 'Chip', variants: [{ id: 'a', status: 'ready' }] };
    put('runs/r1/a/Chip.tsx', "import './Chip.css';\nexport function Chip() { return null; }");
    put('runs/r1/a/Chip.css', '.ds-chip { color: var(--color-nope); }');
    put('runs/r1/a/Chip.demo.tsx', 'export default function Demo() { return null; }');
    put('runs/r1/a/spec.json', { states: [{ id: 'default' }] });
    const prompt = buildPrompt({ kind: 'component', name: 'Chip', brief: 'Calmer.', index: 0, count: 1, picks: [{ runId: run.id, variant: 'a', note: 'This one.' }] });
    assert.match(prompt, /Also noted\. Fix one only in a file the request already changes, unless it breaks a must rule:[^]*Chip\.css: --color-nope is not a defined token/);
    assert.doesNotMatch(prompt, /break the design/);
  });
  test('a clean pick adds nothing', () => {
    put('runs/r1/a/Chip.css', '.ds-chip { color: var(--color-accent); }');
    const prompt = buildPrompt({ kind: 'component', name: 'Chip', brief: 'Calmer.', index: 0, count: 1, picks: [{ runId: 'r1', variant: 'a', note: '' }] });
    assert.doesNotMatch(prompt, /The linter flagged|Also noted in it/);
  });
});

describe('picks and directions in decision rounds', () => {
  test('a pick from a decision round says which decision it answers, and a layout pick is designed in full', () => {
    S.createArtifact('component', 'Stamp', 'A chip.');
    put('runs/d1/run.json', {
      id: 'd1',
      kind: 'component',
      name: 'Stamp',
      brief: 'x',
      engine: 'agent',
      picks: [],
      createdAt: '2026-12-18T00:00:00Z',
      variants: [{ id: '1a', status: 'ready' }, { id: '2b', status: 'ready' }],
      decisions: [
        { n: 1, name: 'Label', part: 'label', fidelity: 'design', options: ['1a', '1b'] },
        { n: 2, name: 'Body', part: 'body', fidelity: 'layout', options: ['2a', '2b'] },
      ],
    });
    for (const v of ['1a', '2b']) {
      put(`runs/d1/${v}/Stamp.tsx`, 'export function Stamp() { return null; }');
      put(`runs/d1/${v}/spec.json`, { states: [{ id: 'default' }] });
    }
    const p = buildPrompt({ kind: 'component', name: 'Stamp', brief: 'Combine', count: 1, picks: [{ runId: 'd1', variant: '1a', note: '' }, { runId: 'd1', variant: '2b', note: '' }] });
    assert.match(p, /Option 1A of decision 1, Label, about the part marked data-part="label": take that part as it is drawn\./);
    assert.match(p, /Option 2B of decision 2, Body, about the part marked data-part="body": a layout, drawn as a gray wireframe of that part's structure only\. Design it in full/);
  });

  test('directions in a decision round are spread by option letter, never by plain variant', () => {
    const decisions = [
      { n: 1, name: 'Label', part: 'label', fidelity: 'design', options: ['1a', '1b'] },
      { n: 2, name: 'Body', part: 'body', fidelity: 'design', options: ['2a', '2b'] },
    ];
    const p = buildPrompt({ kind: 'component', name: 'Chip', brief: 'x', count: 4, decisions, flavors: ['swiss', 'brutalist'] });
    assert.match(p, /Option A of each decision \(1A, 2A\.\.\.\): /);
    assert.match(p, /Option B of each decision \(1B, 2B\.\.\.\): /);
    assert.doesNotMatch(p, /Variant [A-D]: /);
  });
});

describe('variants must differ in structure', () => {
  test('a round of several variants asks for clearly different designs', () => {
    const fixed = buildPrompt({ kind: 'component', name: 'Chip', brief: 'x', index: 0, count: 3, together: true });
    assert.match(fixed, /clearly different designs, not the same parts rearranged/);
  });
});

describe('a revision is told what the checks found', () => {
  test('a revision is told to fix what breaks the design, and the rest only on the way', () => {
    S.createArtifact('component', 'Pill', 'A pill.');
    put('runs/w1/a/Pill.tsx', 'import { Nope } from "@ds/Nope/Nope";\nexport function Pill() { return null; }');
    put('runs/w1/a/Pill.css', '.ds-pill { color: var(--color-nope); }');
    put('runs/w1/a/Pill.demo.tsx', 'export default function Demo() { return null; }');
    put('runs/w1/a/spec.json', { states: [{ id: 'default' }] });
    S.saveRun({ id: 'w1', kind: 'component', name: 'Pill', engine: 'agent', chat: 'c0', createdAt: new Date().toISOString(), picks: [], variants: [{ id: 'a', status: 'ready', warnings: [{ file: 'rendered', rule: 'render-error', text: 'It did not render' }, { file: 'rendered', rule: 'overflow', text: 'It runs 20px past its frame' }, { file: 'rendered', rule: 'small-target', text: 'A button is 20 by 20px' }] }] });
    const prompt = buildPrompt({ kind: 'component', name: 'Pill', brief: 'Add a border.', index: 0, count: 1, picks: [{ runId: 'w1', variant: 'a', note: '' }] });
    const broken = prompt.slice(prompt.indexOf('These break the design'), prompt.indexOf('Also noted'));
    assert.match(broken, /These break the design, so fix them first:\n- Pill\.tsx: There is no approved component Nope[^]*\n- It did not render\n/);
    const also = prompt.slice(prompt.indexOf('Also noted'), prompt.indexOf('--- Pill'));
    assert.match(also, /Fix one only in a file the request already changes, unless it breaks a must rule:\n- Pill\.css: --color-nope is not a defined token\n- It runs 20px past its frame\n/);
    assert.doesNotMatch(prompt, /even when the request is about something else|20 by 20px/, 'a finding of a check that no longer exists is not sent');
  });

  test('NOTES is one line, with no Check or Missing line', () => {
    assert.match(DESIGN_FORMAT, /- notes, an argument of flipbook_write_variant: one line shown on the variant's card, "<Title>: what it is and when to pick it, in one sentence\."/);
    assert.doesNotMatch(DESIGN_FORMAT, /Check:|Missing:|Missing line/);
    assert.doesNotMatch(buildPrompt({ kind: 'page', name: 'Home', brief: 'x', index: 0, count: 1 }), /Missing line/);
  });

  test('the manual says so', () => {
    assert.match(DESIGN_FORMAT, /the Sass form "&__part" matches nothing/);
  });
});

describe('the plan line', () => {
  test('the plan line has a fixed shape', () => {
    const text = buildPrompt({ kind: 'component', name: 'Chip', brief: 'x', index: 0, count: 3, together: true });
    assert.doesNotMatch(text, /written again|At least one variant/);
    assert.match(text, /a line "A: Name: idea\. Leads with: axis\." per variant/);
    assert.doesNotMatch(text, /—/);
  });
});
