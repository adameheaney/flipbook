import { ROOT, put } from './setup.js';
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describeLoadFailure, isFetchFailure, lookingUp, listNames, missingReason, readProblem, withoutUrls } from '../src/preview/loadProblem.ts';
import { missingParts } from '../server/compile/loadProblem.js';
import { checkWasBroken } from '../src/checks/checkHealth.ts';

const RAW = 'Failed to fetch dynamically imported module: http://127.0.0.1:5199/.flipbook/runs/r1/a/App.demo.tsx?import';
const unresolved = (spec, from) => `Failed to resolve import "${spec}" from "${from}". Does the file exist?`;

describe('the sentence a broken design gets', () => {
  test('missing design system parts come out as their names', () => {
    assert.equal(listNames(['Foundations']), 'Foundations');
    assert.equal(listNames(['Foundations', 'Standards']), 'Foundations and Standards');
    assert.equal(listNames(['A', 'B', 'C']), 'A, B and C');
    assert.equal(listNames(['A', 'B', 'C', 'D']), 'A, B and 2 more');
    assert.equal(missingReason(['Foundations']), 'it uses Foundations, which is not in the design system yet.');
    assert.equal(missingReason(['Foundations', 'Standards']), 'it uses Foundations and Standards, which are not in the design system yet.');
    const many = ['Foundations', 'Standards', ...Array.from({ length: 26 }, (_, i) => `Part${i}`)];
    assert.equal(missingReason(many), 'it uses Foundations, Standards and 26 more that are not in the design system yet.');
  });

  test('an App importing parts that do not exist says so, with the file and line, and keeps the compiler text for Details', () => {
    const problem = { file: 'runs/r1/a/App.tsx', line: 3, column: 29, message: unresolved('@ds/Foundations/Foundations', '.flipbook/runs/r1/a/App.tsx'), frame: "3 |  import { Foundations } from '@ds/Foundations/Foundations';", missing: ['Foundations', 'Standards'] };
    const f = describeLoadFailure('App', RAW, problem, 'runs/r1/a');
    assert.equal(f.headline, "App can't be drawn: it uses Foundations and Standards, which are not in the design system yet.");
    assert.equal(f.where, 'App.tsx, line 3');
    assert.match(f.details, /Failed to resolve import/);
    assert.match(f.details, /3 \|/);
    assert.doesNotMatch(f.headline + f.where, /https?:|\.demo\.tsx\?/);
    assert.equal(f.check, `${f.headline} (App.tsx, line 3)`);
    const long = describeLoadFailure('App', RAW, { ...problem, missing: undefined, message: `Unexpected token ${'x'.repeat(300)}` }, 'runs/r1/a');
    assert.ok(long.check.length <= 140, 'the finding fits the 140 characters a check keeps');
    assert.match(long.check, /\(App\.tsx, line 3\)$/, 'and keeps the file and line');
    const abs = describeLoadFailure('App', 'Failed to load url /@fs/C:/Users/me/ws/runs/r1/a/App.tsx (resolved id: C:/Users/me/ws/runs/r1/a/App.tsx). Does the file exist?', null);
    assert.doesNotMatch(abs.headline, /Users/);
    assert.equal(checkWasBroken([{ rule: 'render-error', text: f.check }]), false, 'a design that does not compile is a finding, not a check to retry');
  });

  test('a file outside the design keeps its workspace path, and other imports and syntax errors read as sentences', () => {
    const other = describeLoadFailure('Card', RAW, { file: 'components/Badge/Badge.tsx', line: 1, message: unresolved('date-fns', 'components/Badge/Badge.tsx') }, 'components/Card');
    assert.equal(other.headline, 'Card can\'t be drawn: it imports "date-fns", which Flipbook cannot find.');
    assert.equal(other.where, 'components/Badge/Badge.tsx, line 1');
    const syntax = describeLoadFailure('Card', RAW, { file: 'components/Card/Card.tsx', line: 12, message: 'C:/w/components/Card/Card.tsx:12:4: Expected `}` but found `)`\n  more' }, 'components/Card');
    assert.equal(syntax.headline, "Card can't be drawn: its code does not compile: Expected `}` but found `)`.");
    assert.equal(syntax.where, 'Card.tsx, line 12');
    const parse = describeLoadFailure('Card', RAW, { file: 'components/Card/Card.tsx', line: 2, message: 'Transform failed with 1 error:\n\n[PARSE_ERROR] Unterminated regular expression\n   ╭─[ Card.tsx:2:21 ]' }, 'components/Card');
    assert.equal(parse.headline, "Card can't be drawn: its code does not compile: Unterminated regular expression.");
  });

  test('when no cause is found the load failure stays one a check retries, and no address is shown', () => {
    const pending = lookingUp('App', RAW);
    assert.equal(pending.headline, "App can't be drawn. Finding out why...");
    assert.doesNotMatch(pending.headline, /[Rr]eload/, 'it does not say to reload while the cause is looked up');
    assert.equal(checkWasBroken([{ rule: 'render-error', text: pending.check }]), true, 'a check that measures now retries it');
    const f = describeLoadFailure('App', RAW, null, 'runs/r1/a');
    assert.equal(f.headline, "App can't be drawn: Flipbook could not load its code. Reload to try again.");
    assert.doesNotMatch(f.headline, /http/);
    assert.equal(f.details, 'Failed to fetch dynamically imported module: App.demo.tsx');
    assert.equal(checkWasBroken([{ rule: 'render-error', text: f.check }]), true);
    assert.equal(isFetchFailure(RAW), true);
    assert.equal(isFetchFailure('x is not defined'), false);
    assert.equal(describeLoadFailure('App', 'x is not defined', null).headline, "App can't be drawn: x is not defined.");
    assert.equal(withoutUrls("does not provide an export named 'B' (at http://127.0.0.1:5199/workspace/a/App.tsx?t=1:2)"), "does not provide an export named 'B' (at App.tsx)");
  });

  test('only a well formed answer from the server is read', () => {
    assert.equal(readProblem(null), null);
    assert.equal(readProblem({ problem: null }), null);
    assert.equal(readProblem({ problem: { message: '' } }), null);
    assert.deepEqual(readProblem({ problem: { message: 'm', file: 'a.tsx', line: 2, missing: ['A', 3] } }), { message: 'm', file: 'a.tsx', line: 2, missing: ['A'] });
  });
});

describe('finding why a module did not load', () => {
  test('a workspace reached through a link or a short path is still the workspace', async () => {
    const { inside } = await import('../server/compile/loadProblem.js');
    const link = path.join(path.dirname(ROOT), 'linked');
    fs.symlinkSync(ROOT, link, 'junction');
    assert.equal(inside(link, path.join(ROOT, 'components/A/A.tsx')), true);
    assert.equal(inside(link, path.join(path.dirname(ROOT), 'elsewhere/A.tsx')), false);
  });

  test('a parse error with no location object still gives its line', async () => {
    const { problemOf } = await import('../server/compile/loadProblem.js');
    const file = path.join(ROOT, 'components/Card/Card.tsx');
    const p = problemOf(Object.assign(new Error('Transform failed with 1 error:\n\n[PARSE_ERROR] Unterminated regular expression\n   ╭─[ components/Card/Card.tsx:2:21 ]'), { id: file }), ROOT);
    assert.equal(p.file, 'components/Card/Card.tsx');
    assert.equal(p.line, 2);
    assert.equal(p.column, 21);
  });

  test('missing parts are only the ones the workspace does not have', () => {
    put('components/Card/Card.tsx', '');
    assert.deepEqual(missingParts(["import { Card } from '@ds/Card/Card';", "const L = import('@ds/Lazy/Lazy');"], ROOT), ['Lazy']);
  });
});
