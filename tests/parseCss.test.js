import './setup.js';
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { parseCss, selectorClasses } from '../server/checks/parseCss.js';

describe('the CSS reader', () => {
  test('reads nested blocks, strings with braces and escaped class names', () => {
    const { nodes } = parseCss('.a { content: "}"; .b { color: red } }\n@media (x) { .c\\:d:hover { color: blue; } }');
    assert.equal(nodes.length, 2);
    assert.equal(nodes[0].children[1].prelude, '.b');
    assert.deepEqual(selectorClasses(nodes[1].children[0].prelude).map((c) => c.name), ['c:d']);
  });

});
