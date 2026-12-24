import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { librarySections } from '../src/libraryList.ts';

const art = (name, group) => ({ name, spec: group === undefined ? {} : { group } });

describe('librarySections', () => {
  test('a group named Other does not clash with the ungrouped section', () => {
    const sections = librarySections([art('A', 'Other'), art('B')]);
    assert.equal(new Set(sections.map((s) => s.id)).size, 2);
  });
});

