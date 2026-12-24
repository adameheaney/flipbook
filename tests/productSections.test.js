import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { splitSections, replaceSection, addSection, removeSection, sameSection, findSection, findByHeading } from '../src/productSections.ts';

const DOC = `Flipbook is a quiet workbench.

## Audience

Small teams and solo developers.

## Voice and wording

- Plain and short.
- No em dashes.
`;

const view = (text) => splitSections(text).map(({ heading, body }) => [heading, body]);

describe('splitting a document into sections', () => {
  test('text before the first heading is a section without a heading', () => {
    assert.deepEqual(view(DOC), [
      ['', 'Flipbook is a quiet workbench.'],
      ['Audience', 'Small teams and solo developers.'],
      ['Voice and wording', '- Plain and short.\n- No em dashes.'],
    ]);
  });

  test('only level-two headings start a section, and not inside fenced code', () => {
    assert.deepEqual(view('# Title\n\nIntro\n\n## A\n\n### Deeper\n\nstill A\n\n```\n## not a heading\n```\n\n## B\nb'), [
      ['', '# Title\n\nIntro'],
      ['A', '### Deeper\n\nstill A\n\n```\n## not a heading\n```'],
      ['B', 'b'],
    ]);
  });

  test('an empty file has no sections, and Windows line ends are read', () => {
    assert.deepEqual(splitSections(''), []);
    assert.deepEqual(splitSections('  \n\n'), []);
    assert.deepEqual(view('## A\r\n\r\nx\r\n'), [['A', 'x']]);
  });

  test('a heading with closing hashes keeps only its words, and a # inside a word stays', () => {
    assert.deepEqual(view('## Avoid ##\nx'), [['Avoid', 'x']]);
    assert.deepEqual(view('## C#\nx'), [['C#', 'x']]);
  });

  test('a fence closes only on its own kind of marker', () => {
    assert.deepEqual(view('## A\n~~~\n```\n## inside\n~~~\n## B\nb'), [
      ['A', '~~~\n```\n## inside\n~~~'],
      ['B', 'b'],
    ]);
  });

  test('an indented code block at the start of a section keeps its indent', () => {
    assert.deepEqual(view('## A\n\n    code\n'), [['A', '    code']]);
    assert.equal(replaceSection('## A\n\nx\n', 0, { heading: 'A', body: '\n    code\n' }), '## A\n\n    code\n');
  });
});

describe('editing one section', () => {
  test('replacing a section leaves every other byte as it was', () => {
    const odd = 'Intro\n\n\n## A\n\nkeep   this\n\n\n## B\n\nold\n';
    assert.equal(replaceSection(odd, 2, { heading: 'B', body: 'new' }), 'Intro\n\n\n## A\n\nkeep   this\n\n\n## B\n\nnew\n');
  });

  test('a middle section keeps a blank line before the next heading', () => {
    assert.equal(replaceSection(DOC, 1, { heading: 'Who it is for', body: 'Designers.' }), 'Flipbook is a quiet workbench.\n\n## Who it is for\n\nDesigners.\n\n## Voice and wording\n\n- Plain and short.\n- No em dashes.\n');
  });

  test('the section without a heading can gain one', () => {
    assert.deepEqual(view(replaceSection(DOC, 0, { heading: 'Summary', body: 'A workbench.' }))[0], ['Summary', 'A workbench.']);
  });

  test('a section past the end is added', () => {
    assert.equal(replaceSection('## A\n\na\n', 1, { heading: 'B', body: 'b' }), '## A\n\na\n\n## B\n\nb\n');
  });

  test('adding to an empty file writes just that section', () => {
    assert.equal(addSection('', { heading: '', body: 'The brief.' }), 'The brief.\n');
    assert.equal(addSection('', { heading: 'Audience', body: '' }), '## Audience\n');
  });

  test('adding after a file with no final newline still leaves a blank line', () => {
    assert.equal(addSection('## A\na', { heading: 'B', body: 'b' }), '## A\na\n\n## B\n\nb\n');
  });

  test('removing a section keeps the rest, and the last one leaves no trailing blank line', () => {
    assert.equal(removeSection(DOC, 1), 'Flipbook is a quiet workbench.\n\n## Voice and wording\n\n- Plain and short.\n- No em dashes.\n');
    assert.equal(removeSection(DOC, 2), 'Flipbook is a quiet workbench.\n\n## Audience\n\nSmall teams and solo developers.\n');
    assert.equal(removeSection('## A\n\na\n', 0), '');
  });

  test('a section is found again after others move around it', () => {
    const was = { heading: 'Voice', body: 'v' };
    const now = [{ heading: '', body: 'intro' }, { heading: 'New', body: 'n' }, { heading: 'Audience', body: 'a' }, { heading: 'Voice', body: 'v' }];
    assert.equal(findSection(now, was, 2), 3);
    assert.equal(findSection(now, { heading: 'Voice', body: 'changed' }, 2), -1);
    assert.equal(findSection(now, undefined, 2), -1);
  });

  test('a changed section is still found by its heading, the nearest one first', () => {
    const now = [{ heading: 'Voice', body: 'old' }, { heading: 'Audience', body: 'a' }, { heading: 'Voice', body: 'other' }];
    assert.equal(findByHeading(now, { heading: 'Voice', body: 'mine' }, 2), 2);
    assert.equal(findByHeading(now, { heading: 'Gone', body: 'x' }, 0), -1);
    assert.equal(findByHeading([{ heading: '', body: 'new intro' }], { heading: '', body: 'old intro' }, 0), 0);
  });

  test('two sections are the same when only outer whitespace differs', () => {
    assert.equal(sameSection({ heading: 'A ', body: 'x\n' }, { heading: 'A', body: 'x' }), true);
    assert.equal(sameSection({ heading: 'A', body: 'x' }, { heading: 'A', body: 'y' }), false);
    assert.equal(sameSection(undefined, { heading: 'A', body: 'x' }), false);
  });
});
