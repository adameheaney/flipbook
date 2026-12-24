import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { needsTokenCheck, pendingTokenChecks, tokenCheckKey, themesFor, looksFor, lookLine, sameLook, findingKey, newFindings, plainFinding, tokenResult, resultsOf, ratioLine, PER_ENTRY, marksOf, showcaseMark, itemDrawKey, checkBody, NOT_DRAWN } from '../src/tokenShowcase.ts';
import { pendingChecks } from '../src/checks/renderMath.ts';

const vars = { light: { '--color-success': '#15803d' }, dark: { '--color-success': '#22c55e' } };
const showcase = [
  { kind: 'component', name: 'Toast', view: 'success', why: 'the tone on its surface' },
  { kind: 'component', name: 'Badge', view: 'success', why: 'small text on a tint' },
];
const KEYS = { tokens: 't1', drawnOf: (e) => `${e.name}-k1` };
const MARKS = marksOf(showcase, KEYS);
const run = (variants, extra = {}) => ({ id: 'r1', kind: 'tokens', name: 'Tokens', showcase, variants, ...extra });
const ready = (id, extra = {}) => ({ id, status: 'ready', writtenAt: 1000, vars, ...extra });

describe('which tokens variants need checking', () => {
  test('a ready variant with vars and no checks, or checks older than its last write', () => {
    assert.equal(needsTokenCheck(ready('a')), true);
    assert.equal(needsTokenCheck(ready('a', { tokenChecks: { at: 900, unchanged: [], findings: [] } })), true, 'written again since');
    assert.equal(needsTokenCheck(ready('a', { tokenChecks: { at: 1000, unchanged: [], findings: [] } })), false);
    assert.equal(needsTokenCheck(ready('a', { status: 'generating' })), false);
    assert.equal(needsTokenCheck(ready('a', { vars: undefined })), false, 'nothing to draw until the server derives vars');
    assert.equal(needsTokenCheck({ id: 'a', status: 'ready', finishedAt: 500, vars }), true, 'finishedAt stands in for writtenAt');
  });

  test('only tokens runs that are open and have a showcase, one job per run', () => {
    const runs = [
      run([ready('a'), ready('b', { tokenChecks: { at: 2000, writtenAt: 1000, ...MARKS, unchanged: [], findings: [] } }), ready('c')]),
      { ...run([ready('a')]), id: 'r2', kind: 'component', name: 'Toast' },
      { ...run([ready('a')]), id: 'r4', approved: 'a' },
      { ...run([ready('a')]), id: 'r5', showcase: [] },
    ];
    const jobs = pendingTokenChecks(runs, new Set(), KEYS);
    assert.equal(jobs.length, 1);
    assert.equal(jobs[0].runId, 'r1');
    assert.deepEqual(jobs[0].variants.map((v) => v.id), ['a', 'c']);
    assert.deepEqual(jobs[0].showcase, showcase);
  });

  test('a variant already taken is not queued again, until it is written again', () => {
    const runs = [run([ready('a')])];
    const taken = new Set(pendingTokenChecks(runs, new Set(), KEYS).flatMap((j) => j.variants.map((v) => v.key)));
    assert.equal(pendingTokenChecks(runs, taken, KEYS).length, 0);
    runs[0].variants[0].writtenAt = 3000;
    assert.equal(pendingTokenChecks(runs, taken, KEYS).length, 1);
    assert.notEqual(tokenCheckKey('r1', runs[0].variants[0], MARKS), [...taken][0]);
  });

  test('a variant that changes dark values is marked, and the component checks leave tokens runs alone', () => {
    const jobs = pendingTokenChecks([run([ready('a', { tokens: { dark: { 'color.success': '{color.green.500}' } } }), ready('b', { tokens: { set: {} } })])], new Set(), KEYS);
    assert.deepEqual(jobs[0].variants.map((v) => v.dark), [true, false]);
    assert.equal(pendingChecks([run([ready('a', { finishedAt: Date.now() })])], new Set(), Date.now()).length, 0);
  });
});

describe('what gets drawn', () => {
  test('dark is drawn when the workspace has dark values or a variant sets one', () => {
    assert.deepEqual(themesFor(true, [{ dark: false }]), ['light', 'dark']);
    assert.deepEqual(themesFor(false, [{ dark: true }]), ['light', 'dark']);
    assert.deepEqual(themesFor(false, [{ dark: false }]), ['light']);
  });

  test('today first, then each variant with its own vars per theme', () => {
    const job = pendingTokenChecks([run([ready('a'), ready('b', { vars: { light: { '--x': '1px' }, dark: { '--x': '2px' } } })])], new Set(), KEYS)[0];
    const looks = looksFor(job, ['light', 'dark']);
    assert.deepEqual(looks.map((l) => l.theme), ['light', 'dark', 'light', 'dark', 'light', 'dark']);
    assert.deepEqual(looks[0].vars, {});
    assert.deepEqual(looks[3].vars, vars.dark);
    assert.deepEqual(looks[4].vars, { '--x': '1px' });
  });
});

describe('the style comparison', () => {
  const values = ['rgb(21, 128, 61)', 'none', '12.3333px'];
  test('sub-pixel noise is not a change', () => {
    const a = [lookLine('SPAN', { x: 10.1, y: 4, w: 80.04, h: 20 }, values)];
    const b = [lookLine('SPAN', { x: 10.2, y: 4, w: 80.1, h: 20 }, ['rgb(21, 128, 61)', 'none', '12.3334px'])];
    assert.equal(sameLook(a, b), true);
  });
  test('a color, a size or an extra element is a change', () => {
    const a = [lookLine('SPAN', { x: 0, y: 0, w: 80, h: 20 }, values)];
    assert.equal(sameLook(a, [lookLine('SPAN', { x: 0, y: 0, w: 80, h: 20 }, ['rgb(22, 163, 74)', 'none', '12.3333px'])]), false);
    assert.equal(sameLook(a, [lookLine('SPAN', { x: 0, y: 0, w: 84, h: 20 }, values)]), false);
    assert.equal(sameLook(a, [...a, a[0]]), false);
  });
});

describe('new findings', () => {
  test('numbers outside quotes do not make a finding new, quoted text does', () => {
    assert.equal(findingKey('overflow', 'It runs 12px past its frame'), findingKey('overflow', 'It runs 30px past its frame'));
    assert.notEqual(findingKey('truncation', '"Item 1" is cut'), findingKey('truncation', '"Item 2" is cut'));
  });

  test('a problem the design already had is not blamed on the variant', () => {
    const today = [{ rule: 'contrast', key: 'text "Saved"', text: 'Text "Saved" is 3.8:1 on its background, needs 4.5:1' }];
    const after = [
      { rule: 'contrast', key: 'text "Saved"', text: 'Text "Saved" is 2.1:1 on its background, needs 4.5:1' },
      { rule: 'contrast', key: 'text "Retry"', text: 'Text "Retry" is 3.1:1 on its background, needs 4.5:1' },
      { rule: 'contrast', key: 'text "Retry"', text: 'Text "Retry" is 3.1:1 on its background, needs 4.5:1' },
    ];
    assert.deepEqual(newFindings(today, after).map((f) => f.key), ['text "Retry"']);
  });

  test('a contrast finding the design already had counts again when the variant makes it worse', () => {
    const today = [{ rule: 'contrast', key: 'text "Saved"', text: 'Text "Saved" is 3.8:1', ratio: 3.8 }];
    assert.equal(newFindings(today, [{ ...today[0], text: 'Text "Saved" is 3.75:1', ratio: 3.75 }]).length, 0);
    assert.equal(newFindings(today, [{ ...today[0], text: 'Text "Saved" is 2.1:1', ratio: 2.1 }]).length, 1);
  });

  test('a tokens change makes a new check job for the same write', () => {
    const v = { id: 'a', status: 'ready', writtenAt: 5, vars };
    assert.notEqual(tokenCheckKey('r1', v, MARKS), tokenCheckKey('r1', { ...v, vars: { ...vars, light: { '--color-success': '#000000' } } }, MARKS));
  });

  test('findings read as one short plain sentence', () => {
    assert.equal(ratioLine('"Saved"', '3.1', 4.5, false), 'Text "Saved" is 3.1:1 on its background, needs 4.5:1');
    assert.equal(ratioLine('the "Close" button', '2.4', 3, true), 'The icon of the "Close" button is 2.4:1 on its background, needs 3:1');
    assert.equal(plainFinding('In "Default", "Long label: here" is cut to "Lo": fewer than three characters can be read'), '"Long label: here" is cut to "Lo"');
    assert.equal(plainFinding('"Default" runs 12px past its frame'), 'It runs 12px past its frame');
    assert.equal(plainFinding('The "x" button in "Default" is 20 by 20px: a target needs 24px each way'), 'The "x" button is 20 by 20px');
  });
});

describe('the result per variant', () => {
  const look = (color) => [lookLine('SPAN', { x: 0, y: 0, w: 40, h: 16 }, [color])];
  const reading = (color, findings = []) => ({ look: look(color), findings });
  const low = { rule: 'contrast', key: 'text "New"', text: 'Text "New" is 3.1:1 on its background, needs 4.5:1' };

  test('unchanged needs every theme the same; findings say entry, theme and rule', () => {
    const result = tokenResult('a', ['light', 'dark'], [
      { today: { light: reading('red'), dark: reading('pink') }, variant: { light: reading('red'), dark: reading('pink') } },
      { today: { light: reading('red'), dark: reading('pink') }, variant: { light: reading('red'), dark: reading('white', [low]) } },
      { today: {}, variant: {} },
    ]);
    assert.deepEqual(result, { variant: 'a', unchanged: [0], findings: [{ entry: 1, theme: 'dark', rule: 'contrast', text: low.text }] });
  });

  test('at most a few findings per entry and theme', () => {
    const many = Array.from({ length: 6 }, (_, i) => ({ rule: 'contrast', key: `text "${i}"`, text: `Text "${i}" is 2.0:1 on its background, needs 4.5:1` }));
    const result = tokenResult('a', ['light'], [{ today: { light: reading('red') }, variant: { light: reading('blue', many) } }]);
    assert.equal(result.findings.length, PER_ENTRY);
  });

  test('readings line up with the looks: today per theme, then each variant per theme', () => {
    const job = pendingTokenChecks([run([ready('a'), ready('b')])], new Set(), KEYS)[0];
    const entry0 = [reading('red'), reading('pink'), reading('red'), reading('pink'), reading('blue'), reading('pink', [low])];
    const results = resultsOf(job, ['light', 'dark'], [entry0, entry0]);
    assert.deepEqual(results.map((r) => r.variant), ['a', 'b']);
    assert.deepEqual(results[0], { variant: 'a', unchanged: [0, 1], findings: [] });
    assert.deepEqual(results[1].findings[0], { entry: 0, theme: 'dark', rule: 'contrast', text: low.text });
    assert.deepEqual(results[1].unchanged, []);
  });

  test('an entry that could not be drawn is reported as a failure, never as fine', () => {
    const job = pendingTokenChecks([run([ready('a')])], new Set(), KEYS)[0];
    const same = [reading('red'), reading('red')];
    const [result] = resultsOf(job, ['light'], [same, null]);
    assert.deepEqual(result, { variant: 'a', unchanged: [0], findings: [{ entry: 1, theme: 'light', rule: 'render-error', text: NOT_DRAWN }] });
  });
});

describe('what a check result is tied to', () => {
  const stamped = (extra = {}) => ({ at: 2000, writtenAt: 1000, ...MARKS, unchanged: [], findings: [], ...extra });

  test('a check stamped with today\'s write, tokens, showcase and designs is current', () => {
    assert.equal(needsTokenCheck(ready('a', { tokenChecks: stamped() }), MARKS), false);
    assert.equal(pendingTokenChecks([run([ready('a', { tokenChecks: stamped() })])], new Set(), KEYS).length, 0);
  });

  test('a new showcase makes a new key and checks the variant again', () => {
    const other = [showcase[1], showcase[0]];
    const marks = marksOf(other, KEYS);
    assert.notEqual(marks.showcase, MARKS.showcase);
    assert.equal(needsTokenCheck(ready('a', { tokenChecks: stamped() }), marks), true);
    const v = ready('a');
    assert.notEqual(tokenCheckKey('r1', v, MARKS), tokenCheckKey('r1', v, marks));
    assert.equal(showcaseMark(showcase), showcaseMark(showcase.map((e) => ({ ...e, why: 'other words' }))), 'the reason does not change what is drawn');
  });

  test('a tokens change that leaves the vars as they are still checks again', () => {
    const v = ready('a', { tokenChecks: stamped() });
    const keys = { ...KEYS, tokens: 't2' };
    const jobs = pendingTokenChecks([run([v])], new Set([tokenCheckKey('r1', v, MARKS)]), keys);
    assert.equal(jobs.length, 1);
    assert.equal(jobs[0].marks.tokens, 't2');
    assert.ok(jobs[0].versions.every((x) => x.startsWith('t2-tokens-r1-')));
  });

  test('a design approved again is drawn fresh and checked again', () => {
    const keys = { ...KEYS, drawnOf: (e) => (e.name === 'Toast' ? 'Toast-k2' : `${e.name}-k1`) };
    const job = pendingTokenChecks([run([ready('a', { tokenChecks: stamped() })])], new Set(), keys)[0];
    assert.ok(job);
    assert.deepEqual(job.versions, ['t1-tokens-r1-Toast-k2', 't1-tokens-r1-Badge-k1']);
    const spec = { examples: [{ id: 'success', label: 'Success' }], states: [], approvedFrom: { run: 'r9', variant: 'a' } };
    assert.notEqual(itemDrawKey(spec), itemDrawKey({ ...spec, approvedFrom: { run: 'r10', variant: 'b' } }));
    assert.notEqual(itemDrawKey(spec), itemDrawKey({ ...spec, examples: [{ id: 'success', label: 'Done' }] }));
    assert.notEqual(itemDrawKey(spec), itemDrawKey(spec, '-sabc'));
  });

  test('a later write is checked again, and the result carries the write and marks it was drawn with', () => {
    assert.equal(needsTokenCheck(ready('a', { writtenAt: 3000, tokenChecks: stamped({ at: 4000 }) }), MARKS), true);
    const job = pendingTokenChecks([run([ready('a'), ready('b', { writtenAt: 1500 })])], new Set(), KEYS)[0];
    const body = checkBody(job, { variant: 'b', unchanged: [1], findings: [] });
    assert.deepEqual(body, { variant: 'b', unchanged: [1], findings: [], writtenAt: 1500, tokens: 't1', showcase: MARKS.showcase, drawn: MARKS.drawn });
  });
});
