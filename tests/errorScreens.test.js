import './setup.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { routerError, swallowedErrors, watchErrors } from '../src/preview/errorScreens.ts';
import { plainReactError } from '../src/preview/reactErrors.ts';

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

const short = (number, ...args) => `Minified React error #${number}; visit https://react.dev/errors/${number}${args.map((a, i) => `${i ? '&' : '?'}args[]=${encodeURIComponent(a)}`).join('')} for the full message or use the non-minified dev environment for full errors and additional helpful warnings.`;

test('React\'s shortened errors say what went wrong, in the room a check gives them', () => {
  assert.match(plainReactError(short(130, 'undefined', '')), /^A component it draws is missing \(got undefined\): a wrong import or icon name, or a prop value/);
  assert.match(plainReactError(short(31, 'object with keys {id, label}')), /object with keys \{id, label\}/);
  for (const [number, ...args] of [[130, 'undefined', ''], [31, 'object with keys {id, label}'], [185], [300], [301], [310], [321]]) {
    assert.ok(plainReactError(short(number, ...args)).length <= 140, `${number} is cut off`);
    assert.doesNotMatch(plainReactError(short(number, ...args)), /Minified|react\.dev/);
  }
  assert.equal(plainReactError(short(482)), 'React error #482, explained at https://react.dev/errors/482');
  assert.equal(plainReactError('x is not a function'), 'x is not a function');
});

test('an error an app\'s own boundary caught is put into words too', () => {
  const said = console.error;
  console.error = () => {};
  try {
    const doc = {};
    watchErrors(doc, () => false)(new Error(short(130, 'undefined', '')), { errorBoundary: 'app' });
    assert.match(swallowedErrors(doc)[0], /got undefined/);
  } finally {
    console.error = said;
  }
});
