import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkWasBroken, retryDelay, CHECK_TRIES } from '../src/checks/checkHealth.ts';
import { plainReactError } from '../src/preview/reactErrors.ts';

const err = (text) => ({ rule: 'render-error', text });

test('a check broken by a restarting dev server (errors recorded in a real round) is told apart from a design that fails', () => {
  assert.equal(checkWasBroken([err('"Ready" could not render: Cannot read properties of null (reading \'useId\')')]), true);
  assert.equal(checkWasBroken([err('Could not load Card: Failed to fetch dynamically imported module: http://127.0.0.1:5199/x.tsx')]), true);
  assert.equal(checkWasBroken([err('"Default" could not render: Invalid hook call. Hooks can only be called inside of the body')]), true);
  assert.equal(checkWasBroken([err(`"Default" could not render: ${plainReactError('Minified React error #321; visit https://react.dev/errors/321 for the full message')}`)]), true, 'the built app words it differently');
  assert.equal(checkWasBroken([err('"Default" could not render: Cannot read properties of undefined (reading \'map\')')]), false);
  assert.equal(checkWasBroken([err('"Default" could not render: Cannot read properties of null (reading \'length\')')]), false);
  assert.equal(checkWasBroken([{ rule: 'overflow', text: 'Failed to fetch the Panel width' }]), false, 'only render errors count');
  assert.equal(checkWasBroken([]), false);
});

test('a broken check waits longer each time, and gives up after a few tries', () => {
  assert.equal(retryDelay(1), 4000);
  assert.ok(retryDelay(2) > retryDelay(1));
  assert.equal(retryDelay(10), 30000);
  assert.ok(CHECK_TRIES >= 3);
});

test('a design the tab could never draw is recorded as a render-error finding, so its port is not held for ever', async () => {
  const { couldNotCheck } = await import('../src/checks/checkHealth.ts');
  const f = couldNotCheck();
  assert.equal(f.rule, 'render-error');
  assert.match(f.text, new RegExp(`${CHECK_TRIES} times`));
  assert.equal(checkWasBroken([f]), false, 'it is not taken for a broken check that should be retried');
});
