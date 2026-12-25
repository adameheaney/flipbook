import { FLIPBOOK_DIR } from './setup.js';
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const { formatsGuide, formatSections } = await import('../server/mcp/guide.js');
const doc = fs.readFileSync(path.join(FLIPBOOK_DIR, 'docs', 'file-formats.md'), 'utf8').replace(/\r\n/g, '\n');

describe('the file formats, whole or in part', () => {
  test('without ids the document is sent word for word', () => {
    assert.equal(formatsGuide(doc).text, doc);
    assert.equal(formatsGuide(doc, []).text, doc);
  });

  test('a file brings the parts under it, and nothing else', () => {
    const { text } = formatsGuide(doc, ['tokens.json']);
    assert.match(text, /^## tokens\.json/);
    assert.match(text, /### Standard roles/);
    assert.doesNotMatch(text, /## standards\.json/);
    assert.ok(text.length < doc.length / 2);
  });

  test('every part the tools name is there', () => {
    for (const id of ['tokens.json', 'standards.json', 'board.json', 'spec.json', 'Packages']) assert.ok(formatsGuide(doc, [id]).text?.length > 200, id);
    assert.match(formatsGuide(doc, ['spec.json']).text, /\| `transitions` \|/);
  });

  test('a heading inside a code block is not a part', () => {
    assert.ok(!formatSections(doc).some((s) => s.heading === 'Who it is for'));
    assert.match(formatsGuide(doc, ['product.md']).text, /## Who it is for/);
  });

  test('an unknown part names the ones there are', () => {
    const { unknown, headings } = formatsGuide(doc, ['nope', 'tokens.json']);
    assert.deepEqual(unknown, ['nope']);
    assert.ok(headings.includes('tokens.json'));
  });
});
