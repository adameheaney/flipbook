import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { splitNotes, visibleNotes } from '../src/variantNotes.ts';

describe('variant notes on display', () => {
  test('old Check and Missing lines are hidden, the rest is kept', () => {
    const notes = 'Quiet rail: a slim list for long menus.\nCheck: the focus ring on the last row.\nMissing: a spring token; used the base duration.';
    assert.equal(visibleNotes(notes), 'Quiet rail: a slim list for long menus.');
    assert.deepEqual(splitNotes(notes, 'A'), { title: 'Quiet rail', body: 'A slim list for long menus.' });
  });

  test('bulleted Check and Missing lines are hidden too', () => {
    assert.equal(visibleNotes('Card grid: tiles.\n- Check: spacing\n* Missing: a serif'), 'Card grid: tiles.');
  });

  test('a note that is only a Check line falls back to the letter', () => {
    assert.deepEqual(splitNotes('Check: the dot.', 'B'), { title: 'Variant B', body: '' });
  });

  test('words like Checklist or a later mention are left alone', () => {
    const notes = 'Checklist: steps with a Missing: label inside.';
    assert.equal(visibleNotes(notes), notes);
    assert.equal(splitNotes(notes, 'C').title, 'Checklist');
  });

  test('empty notes', () => {
    assert.equal(visibleNotes(undefined), '');
    assert.deepEqual(splitNotes(undefined, 'D'), { title: 'Variant D', body: '' });
  });
});
