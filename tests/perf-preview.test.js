import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { copyRule, hearRules, tokensVersion, touchesRuntimeStyle } from '../src/preview/previewStyles.ts';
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

const sheetOf = (ownerNode, rules = []) => ({
  ownerNode,
  cssRules: rules,
  insertRule(rule, at = 0) {
    if (!rule) throw new SyntaxError('no rule');
    rules.splice(at, 0, rule);
    return at;
  },
});

test('a rule a library writes straight into its own stylesheet is heard at once', () => {
  const heard = [];
  const emotion = sheetOf({ nodeName: 'STYLE', matches: () => true });
  hearRules(emotion, (sheet, rule, at) => heard.push([sheet === emotion, rule, at]));
  assert.equal(emotion.insertRule('.a {}'), 0);
  assert.equal(emotion.insertRule('.b {}', 1), 1);
  assert.throws(() => emotion.insertRule(''), SyntaxError);
  assert.deepEqual(emotion.cssRules, ['.a {}', '.b {}']);
  assert.deepEqual(heard, [[true, '.a {}', 0], [true, '.b {}', 1]]);
  for (const other of [{ nodeName: 'STYLE', matches: () => false }, null]) {
    const sheet = sheetOf(other);
    hearRules(sheet, () => assert.fail('only the sheets of such a library'));
    sheet.insertRule('.c {}');
  }
});

test('a rule is copied only into a sheet that was in step', () => {
  const from = sheetOf(null, ['.a {}', '.b {}', '.c {}']);
  const to = sheetOf(null, ['.a {}', '.c {}']);
  assert.equal(copyRule(from, to, '.b {}', 1), true);
  assert.deepEqual(to.cssRules, from.cssRules);
  assert.equal(copyRule(from, to, '.b {}', 1), false, 'it has it already');
  assert.equal(copyRule(from, sheetOf(null, ['.a {}']), '.b {}', 1), false, 'it is behind');
  assert.equal(copyRule(from, sheetOf(null, ['.a {}', '.c {}']), '', 1), false, 'the browser refuses it');
  assert.equal(copyRule(from, null, '.b {}', 1), false);
});
