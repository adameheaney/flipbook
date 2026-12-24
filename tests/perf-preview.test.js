import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { tokensVersion, touchesRuntimeStyle } from '../src/preview/previewStyles.ts';
import { scrolls } from '../src/nearView.ts';

describe('every preview of one tokens version shares one tokens.css address', () => {
  test('the version is cut to its tokens hash', () => {
    assert.equal(tokensVersion('abc123-thumb-x-"shell"'), 'abc123');
    assert.equal(tokensVersion('abc123-check-k'), 'abc123');
    assert.equal(tokensVersion('warm'), 'warm');
  });
});

describe('the head watcher reacts only to runtime CSS-in-JS styles', () => {
  const el = (name, runtime) => ({ nodeName: name, parentNode: null, matches: () => Boolean(runtime) });
  const rec = (target, added = [], removed = []) => ({ target, addedNodes: added, removedNodes: removed });
  test('a new, changed or removed runtime style counts', () => {
    const style = el('STYLE', true);
    const head = el('HEAD', false);
    assert.equal(touchesRuntimeStyle(rec(head, [style])), true);
    assert.equal(touchesRuntimeStyle(rec(head, [], [style])), true);
    assert.equal(touchesRuntimeStyle(rec(style)), true);
    assert.equal(touchesRuntimeStyle(rec({ nodeName: '#text', parentNode: style })), true);
  });
  test('a title change or another style does not', () => {
    const title = el('TITLE', false);
    assert.equal(touchesRuntimeStyle(rec(title)), false);
    assert.equal(touchesRuntimeStyle(rec({ nodeName: '#text', parentNode: title })), false);
    assert.equal(touchesRuntimeStyle(rec(el('HEAD', false), [el('STYLE', false)])), false);
  });
});

describe('what counts as a scrolling container for releasing previews', () => {
  test('auto or scroll on either axis', () => {
    assert.equal(scrolls('visible', 'auto'), true);
    assert.equal(scrolls('scroll', 'hidden'), true);
    assert.equal(scrolls('hidden', 'hidden'), false);
    assert.equal(scrolls('visible', 'clip'), false);
  });
});
