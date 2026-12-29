import { put, resetRoot } from './setup.js';
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as S from '../server/store.js';
import { checksFor, missingPageStates, ruleEffects, rulesOn, rulesToAnswer } from '../server/checks/ruleEffect.js';
import { finishAgentVariant, startRun } from '../server/rounds/generate.js';
import { NOW } from '../src/flipbook/flip/cards.ts';
import { rulesAsk, withRules } from '../src/flipbook/flip/found.ts';
import { effectSummary } from '../src/ruleEffect.ts';

const ids = (rule) => checksFor(rule).map((c) => c.id);

describe('which checks a rule is connected to', () => {
  test('only overflow, scene states and a rule\'s own pattern are checked; the rest is guidance only', () => {
    assert.deepEqual(ids({ title: 'Long text', rule: 'Long labels wrap and never overflow their frame.' }), ['overflow']);
    assert.deepEqual(ids({ title: 'Pages cover loading, empty and error', rule: 'Every page that shows data defines loading, empty, error and ready states.' }), ['page-states']);
    assert.deepEqual(ids({ id: 'no-hex', title: 'No hex', rule: 'No raw hex colors.', check: { pattern: '#[0-9a-f]{6}' } }), ['pattern']);
    assert.deepEqual(ids({ title: 'Motion uses tokens', rule: 'Every timing and easing comes from a motion token.' }), []);
    assert.deepEqual(ids({ title: 'Minimum target size', rule: 'Interactive targets are at least 24px in both dimensions.' }), []);
    assert.deepEqual(ids({ title: 'Respect reduced motion', rule: 'Under prefers-reduced-motion: reduce, remove movement and scaling.' }), []);
    assert.deepEqual(ids({ title: 'Colors', rule: 'No raw hex colors: every color comes from a token.' }), []);
    assert.deepEqual(ids({ title: 'Readable', rule: 'Text contrast meets AA.' }), []);
    assert.deepEqual(ids({ title: 'Named', rule: 'Every icon button has an accessible name.' }), []);
    assert.deepEqual(ids({ title: 'Words', rule: 'Write American English.' }), []);
  });
  test('a check that covers less than the rule asks is said to be partial', () => {
    assert.equal(checksFor({ title: 'Pages cover loading, empty and error', rule: 'Every page defines loading, empty and error states.' })[0].partly, true);
    assert.equal(checksFor({ title: 'Long text', rule: 'Long labels never overflow.' })[0].partly, false);
  });
  test('a scene spec without loading, empty or error states is missing them', () => {
    assert.deepEqual(missingPageStates({ states: [{ id: 'default' }, { id: 'loading', label: 'Loading' }, { id: 'no-results', label: 'Empty list' }] }), ['error']);
    assert.deepEqual(missingPageStates({}), ['loading', 'empty', 'error']);
    assert.deepEqual(missingPageStates({ states: [{ id: 'default' }], examples: [{ id: 'loading' }, { id: 'none', label: 'Empty' }] }), ['error']);
  });
});

describe('what each rule did', () => {
  beforeEach(() => {
    resetRoot();
    put('standards.json', [
      { id: 'motion', title: 'Motion uses tokens', rule: 'Every duration and easing comes from a motion token.', scope: 'all', check: { pattern: '\\d+ms' } },
      { id: 'focus', title: 'Visible keyboard focus', rule: 'Show a focus ring.', scope: 'component' },
    ]);
    S.createArtifact('component', 'Chip');
    put('components/Chip/Chip.css', '.ds-chip { color: var(--color-accent); transition: color 200ms; }\n');
    put('components/Chip/Chip.tsx', 'export const Chip = () => null;\n');
    S.markReviewed('component', 'Chip');
    S.createArtifact('component', 'Tag');
    put('components/Tag/Tag.css', '.ds-tag { color: var(--color-accent); transition: color var(--motion-duration-fast); }\n');
    put('components/Tag/Tag.tsx', 'export const Tag = () => null;\n');
    S.markReviewed('component', 'Tag');
  });

  test('designs made with a rule, the ones failing its check now, and guidance only for the rest', () => {
    const fx = ruleEffects();
    assert.equal(fx.motion.inScope, 2);
    assert.deepEqual(fx.motion.builtWith.map((d) => d.name), ['Chip', 'Tag']);
    assert.deepEqual(fx.motion.results[0].failing.map((f) => [f.name, f.texts[0]]), [['Chip', 'Breaks the rule "Motion uses tokens": 200ms']]);
    assert.deepEqual(fx.focus.checks, []);
    const words = effectSummary(fx.motion);
    assert.equal(words.built, 'All 2 approved designs in its scope were made or reviewed with it in force');
    assert.match(words.checks[0].line, /^Checked automatically by the linter, on every variant: matches of its own pattern/);
  });

  test('a rule changed after a design was made marks nothing for review, and the design no longer counts as made with it', () => {
    put('standards.json', [
      { id: 'motion', title: 'Motion uses tokens', rule: 'Every duration and easing comes from a motion token. No springs.', scope: 'all' },
      { id: 'focus', title: 'Visible keyboard focus', rule: 'Show a focus ring.', scope: 'component' },
    ]);
    const fx = ruleEffects();
    assert.deepEqual(fx.motion.builtWith, []);
    assert.deepEqual(S.listArtifacts().flatMap((a) => a.stale), []);
    assert.equal(effectSummary(fx.motion).built, 'None of the 2 approved designs in its scope were made with it in force');
  });

  test('a rendered check says which designs it could not judge, and passes the ones rendered clean', () => {
    put('standards.json', [{ id: 'long', title: 'Long text', rule: 'Long labels never overflow their frame.', scope: 'component' }]);
    S.markReviewed('component', 'Chip');
    S.markReviewed('component', 'Tag');
    S.saveChecks('component', 'Tag', [], true);
    S.saveChecks('component', 'Chip', [{ rule: 'overflow', text: 'The label runs out of its frame' }], true);
    const fx = ruleEffects();
    assert.deepEqual(fx.long.results[0].failing.map((f) => f.name), ['Chip']);
    assert.deepEqual(fx.long.results[0].unknown, []);
    put('components/Tag/Tag.css', '.ds-tag { color: var(--color-bg); }\n');
    const later = ruleEffects();
    assert.deepEqual(later.long.results[0].unknown.map((d) => d.name), ['Tag']);
  });

  test('checks drawn with other tokens count as unknown', () => {
    put('standards.json', [{ id: 'long', title: 'Long text', rule: 'Long labels never overflow their frame.', scope: 'component' }]);
    S.saveChecks('component', 'Chip', [{ rule: 'overflow', text: 'The label runs out of its frame' }], true);
    assert.deepEqual(ruleEffects().long.results[0].failing.map((f) => f.name), ['Chip']);
    const raw = S.getTokens().raw;
    raw.color.blue[600].$value = '#000000';
    put('tokens.json', raw);
    const fx = ruleEffects();
    assert.deepEqual(fx.long.results[0].failing, []);
    assert.deepEqual(fx.long.results[0].unknown.map((d) => d.name).sort(), ['Chip', 'Tag']);
  });

  test('a design stamped with a hash from before levels counted is still made with the rule', () => {
    const spec = S.getArtifact('component', 'Chip').spec;
    const motion = S.getStandards().find((r) => r.id === 'motion');
    S.saveSpec('component', 'Chip', { ...spec, builtAgainst: { ...spec.builtAgainst, standards: { ...spec.builtAgainst.standards, motion: S.legacyStandardHash(motion) } } });
    assert.deepEqual(ruleEffects().motion.builtWith.map((d) => d.name), ['Chip', 'Tag']);
  });

  test('every approved component is read once for the whole answer, not once per design it lints', () => {
    for (let i = 0; i < 6; i++) {
      S.createArtifact('component', `Pill${i}`);
      put(`components/Pill${i}/Pill${i}.css`, `.ds-pill${i} { color: var(--color-accent); }\n`);
      put(`components/Pill${i}/Pill${i}.tsx`, `export const Pill${i} = () => null;\n`);
      S.markReviewed('component', `Pill${i}`);
    }
    for (const a of S.listArtifacts()) S.saveSpec(a.kind, a.name, { ...a.spec, status: 'approved' });
    const reads = new Map();
    const real = fs.readFileSync;
    fs.readFileSync = (file, ...rest) => {
      const key = String(file);
      if (key.endsWith('Chip.css')) reads.set(key, (reads.get(key) || 0) + 1);
      return real(file, ...rest);
    };
    try {
      ruleEffects();
    } finally {
      fs.readFileSync = real;
    }
    assert.ok([...reads.values()].every((n) => n <= 2), `Chip.css was read ${[...reads.values()].join(', ')} times`);
  });
});

describe('what a rule check looks for', () => {
  test('only the pattern of each rule: nothing else of the linter runs', () => {
    resetRoot();
    put('standards.json', [{ id: 'motion', title: 'Motion uses tokens', rule: 'No raw durations.', scope: 'all', check: { pattern: '\\d+ms' } }]);
    for (const [name, css] of [['Chip', '.ds-chip { transition: color 200ms; color: var(--color-nope); }\n'], ['Tag', '.ds-tag { color: red; }\n']]) {
      S.createArtifact('component', name);
      put(`components/${name}/${name}.css`, css);
      put(`components/${name}/${name}.tsx`, `import './${name}.css';\nimport { Gone } from "@ds/Gone/Gone";\nexport const ${name} = () => <Gone />;\n`);
      S.markReviewed('component', name);
    }
    const real = fs.existsSync;
    let asked = 0;
    fs.existsSync = (file) => {
      if (String(file).endsWith('Gone.tsx')) asked++;
      return real(file);
    };
    let fx;
    let on;
    try {
      fx = ruleEffects();
      on = rulesOn('component', 'Chip', '').now;
    } finally {
      fs.existsSync = real;
    }
    assert.deepEqual(fx.motion.results[0].failing, [{ kind: 'component', name: 'Chip', texts: ['Breaks the rule "Motion uses tokens": 200ms'] }]);
    assert.deepEqual(on[0].found.map((f) => f.text), ['Breaks the rule "Motion uses tokens": 200ms']);
    assert.equal(asked, 0);
  });
});

describe('the rules of one design', () => {
  const RULES = [
    { id: 'motion', title: 'Motion uses tokens', rule: 'No raw durations.', scope: 'all', check: { pattern: '\\d+ms' } },
    { id: 'calm', title: 'Calm', rule: 'One loud thing at most.', scope: 'all' },
    { id: 'long', title: 'Long text', rule: 'Long labels never overflow.', scope: 'all' },
    { id: 'pages', title: 'Pages only', rule: 'For pages.', scope: 'page' },
  ];
  const states = (list) => Object.fromEntries(list.map((r) => [r.id, r.state]));
  const write = (id, more = {}, css = '.ds-chip { color: red; }\n') => {
    const dir = `runs/${id}/a`;
    put(`${dir}/Chip.tsx`, "import './Chip.css';\nexport function Chip() { return <b className=\"ds-chip\">Hi</b>; }\n");
    put(`${dir}/Chip.demo.tsx`, "import { Chip } from './Chip';\nexport default function Demo() { return <Chip />; }\n");
    put(`${dir}/Chip.css`, css);
    put(`${dir}/spec.json`, { description: 'A chip', props: [], states: [{ id: 'default' }], ...more });
    finishAgentVariant(id, 'a', { notes: 'One: a chip' });
  };
  let run;
  beforeEach(() => {
    resetRoot();
    put('standards.json', RULES);
    S.createArtifact('component', 'Chip');
    run = startRun({ kind: 'component', name: 'Chip', brief: 'A chip', count: 1 }).id;
  });

  test('says which are broken, which the agent speaks for, and which nobody checked', () => {
    write(run, { rules: { calm: '  Only the\n label is loud. ', long: 3 } }, '.ds-chip { transition: color 200ms; }\n');
    const { a } = rulesOn('component', 'Chip', run);
    assert.deepEqual(states(a), { motion: 'broken', calm: 'said', long: 'open' });
    assert.equal(a[1].said, 'Only the label is loud.');
    assert.match(a[0].found[0].text, /200ms/);
    assert.equal(a[0].found[0].rule, 'rule:motion');
    write(run);
    assert.deepEqual(states(rulesOn('component', 'Chip', run).a), { motion: 'passed', calm: 'open', long: 'open' });
    assert.deepEqual(rulesToAnswer('component', 'Chip', S.readJson(`${S.variantDir(run, 'a')}/spec.json`, {})), ['calm']);
  });

  test('the line goes with the design when it is approved, until the rule changes', () => {
    write(run, { rules: { calm: 'Only the label is loud.' } });
    S.approveVariant(run, 'a');
    assert.equal(states(rulesOn('component', 'Chip', '').now).calm, 'said');
    put('standards.json', RULES.map((r) => (r.id === 'calm' ? { ...r, rule: 'Nothing loud at all.' } : r)));
    const on = rulesOn('component', 'Chip', run);
    assert.deepEqual([states(on.now).calm, states(on.a).calm], ['open', 'open']);
  });

  test('an old line does not come back with an approval, a review, a revision or a second write', () => {
    write(run, { rules: { calm: 'Old line.' } });
    put('standards.json', RULES.map((r) => (r.id === 'calm' ? { ...r, rule: 'Nothing loud at all.' } : r)));
    const calm = (where, id = '') => states(rulesOn('component', 'Chip', id)[where]).calm;
    write(run, { rules: { calm: 'Old line.' } });
    assert.equal(calm('a', run), 'open');
    S.approveVariant(run, 'a');
    assert.equal(calm('now'), 'open');
    S.markReviewed('component', 'Chip');
    assert.equal(calm('now'), 'open');
    const next = startRun({ kind: 'component', name: 'Chip', brief: 'Again', count: 1, fromCurrent: true }).id;
    finishAgentVariant(next, 'a', { notes: 'Two: a chip' });
    assert.equal(calm('a', next), 'open');
    assert.deepEqual(rulesToAnswer('component', 'Chip', S.readJson(`${S.variantDir(next, 'a')}/spec.json`, {})), ['calm']);
    write(next, { rules: { calm: 'New line.' } });
    assert.equal(calm('a', next), 'said');
  });

  test('a design that never drew, or shows the app\'s file, passes nothing', () => {
    write(run);
    S.approveVariant(run, 'a');
    S.saveChecks('component', 'Chip', [{ rule: 'render-error', text: 'It throws' }], true);
    assert.equal(states(rulesOn('component', 'Chip', '').now).long, 'open');
    S.saveChecks('component', 'Chip', [], true);
    assert.deepEqual([states(rulesOn('component', 'Chip', '').now).long, states(rulesOn('component', 'Chip', '').now).motion], ['passed', 'passed']);
    S.saveSpec('component', 'Chip', { ...S.getArtifact('component', 'Chip').spec, link: { file: 'src/Chip.tsx', export: 'Chip' } });
    assert.equal(states(rulesOn('component', 'Chip', '').now).motion, 'open');
  });

  test('no rules in scope, nothing to show', () => {
    put('standards.json', [RULES[3]]);
    assert.deepEqual(rulesOn('component', 'Chip', run), {});
  });

  test('a problem that breaks a rule is listed once, under the rule', () => {
    const hit = { text: 'Too long', cells: ['long'] };
    const on = [{ id: 'long', title: 'Long text', rule: '', state: 'broken', found: [hit], said: '' }, { id: 'calm', title: 'Calm', rule: 'Calm.', state: 'open', found: [], said: '' }];
    const card = { id: 'a', tag: 'A', state: 'ready', away: '' };
    const got = withRules(card, [hit, { text: 'No icon' }], { a: on });
    assert.deepEqual([got.rest.map((f) => f.text), got.all.map((f) => f.text)], [['No icon'], ['No icon', 'Too long']]);
    assert.deepEqual(withRules(card, [{ rule: 'rule:motion', text: 'An old finding' }], { a: on }).rest, []);
    assert.deepEqual(withRules({ ...card, state: 'drawing' }, [], { a: on }).on, []);
    assert.match(rulesAsk({ id: 'r1' }, card, 'Chip', on).text, /variant A of Chip, round r1[\s\S]*- \[calm\] Calm: Calm\.$/);
    assert.equal(rulesAsk({ id: 'r1' }, { ...card, id: NOW }, 'Chip', on), null);
    assert.equal(rulesAsk({ id: 'r1', approved: 'a' }, card, 'Chip', on), null);
  });
});
