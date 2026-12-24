import './setup.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { routerError, swallowedErrors, watchErrors } from '../src/preview/errorScreens.ts';

const page = (...headings) => ({ querySelectorAll: () => headings.map(([textContent, next]) => ({ textContent, nextElementSibling: next === undefined ? null : { textContent: next } })) });

test('the router\'s own error screen is told apart from a design, and a missing route says what to add', () => {
  assert.equal(routerError(page(['Orders', 'Everything waiting'])), null);
  assert.match(routerError(page(['Unexpected Application Error!', '404 Not Found'])), /404 Not Found\. .*no route in app\/preview\.tsx/);
  const crashed = routerError(page(['Unexpected Application Error!', 'x is not a function']));
  assert.match(crashed, /x is not a function$/);
});

test('an error the app\'s own boundary caught is reported once, and Flipbook\'s own boundary is left out', () => {
  const said = console.error;
  console.error = () => {};
  try {
    const doc = {};
    const heard = watchErrors(doc, (b) => b === 'flipbook');
    heard(new Error('no provider'), { errorBoundary: 'app' });
    heard(new Error('no provider'), { errorBoundary: 'app' });
    heard(new Error('shown by Flipbook'), { errorBoundary: 'flipbook' });
    assert.equal(swallowedErrors(doc).length, 1);
    assert.match(swallowedErrors(doc)[0], /no provider$/);
    watchErrors(doc, () => false);
    assert.deepEqual(swallowedErrors(doc), []);
    assert.deepEqual(swallowedErrors({}), []);
  } finally {
    console.error = said;
  }
});
