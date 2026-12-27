import { test } from 'node:test';
import assert from 'node:assert/strict';
import { screenHeight, fittedHeight, screensOf, filesUrl, keptDir, dsImports, changesLook, printOf, MAX_SCREENS } from '../src/viewScreens.ts';

test('a screen is as tall as a device of that width, unless the address says otherwise', () => {
  assert.equal(screenHeight(390), 844);
  assert.equal(screenHeight(768), 1024);
  assert.equal(screenHeight(1440), 900);
  assert.equal(screenHeight(1920), 1080);
  assert.equal(screenHeight(1280, 600), 600);
});

test('a frame grows only for content taller than the screen, and never past the cap', () => {
  assert.equal(fittedHeight(800, 800), 800);
  assert.equal(fittedHeight(800, 802), 800);
  assert.equal(fittedHeight(800, 1500.2), 1501);
  assert.equal(fittedHeight(800, 3.35e7), 800 * MAX_SCREENS);
  assert.equal(fittedHeight(800, NaN), 800);
});

test('examples come before states, and a design with no states shows its default', () => {
  assert.deepEqual(screensOf(null), [{ id: 'default', label: 'Default', group: '' }]);
  assert.deepEqual(screensOf({ states: [{ id: 'empty' }, { id: 'full', label: 'Full' }] }), [
    { id: 'empty', label: 'empty', group: '' },
    { id: 'full', label: 'Full', group: '' },
  ]);
  assert.deepEqual(
    screensOf({ states: [{ id: 'default', label: 'Default' }], examples: [{ id: 'long', label: 'Long list' }, { id: 'default' }, { nope: 1 }] }),
    [
      { id: 'long', label: 'Long list', group: 'Examples' },
      { id: 'default', label: 'Default', group: 'States' },
    ],
  );
});

test('the spec is read from the same place the preview reads it', () => {
  assert.equal(filesUrl('pages/Checkout', 'Checkout'), '/api/files?kind=page&name=Checkout');
  assert.equal(filesUrl('runs/r1/b', 'Checkout'), '/api/files?runId=r1&variant=b');
  assert.equal(filesUrl('versions/.view/pages/Checkout/v3', 'Checkout'), '/api/versions/files?dir=versions%2F.view%2Fpages%2FCheckout%2Fv3');
});

test('only a picked version\'s own folder is kept from ?dir=', () => {
  for (const dir of ['versions/.view/components/Button/v3', 'versions/.view/pages/Checkout/v12', 'versions/.view/shells/AppFrame/v1', 'versions/.view/tried/20261226120000-card/1a/pages/Home']) assert.equal(keptDir(dir), dir);
  for (const dir of ['', null, undefined, 'versions/components/Button/.view/v3', 'versions/.view/tokens/v3', 'versions/.view/components/button/v3', 'versions/.view/components/Button/v3/../../x', 'runs/r1/a', 'versions/.view/components/Button/latest', 'versions/.view/tried/r1/a/components/Card', 'versions/.view/tried/r1/a/pages/../x', 'versions/.view/tried/../a/pages/Home']) assert.equal(keptDir(dir), '', String(dir));
});

test('the components a design uses are read from its imports', () => {
  const files = { 'Card.tsx': "import { Button } from '@ds/Button/Button';\nimport { Tag } from \"@ds/Tag/Tag\";\nimport x from './x';", 'Card.demo.tsx': "import { Button } from '@ds/Button/Button';" };
  assert.deepEqual(dsImports(files), ['Button', 'Tag']);
  assert.deepEqual(dsImports(null), []);
});

test('tokens and rules change the look without changing the files; other topics do not', () => {
  assert.equal(changesLook(['tokens']), true);
  assert.equal(changesLook(['runs', 'standards']), true);
  assert.equal(changesLook(['runs']), false);
  assert.equal(changesLook(['artifacts']), false);
});

test('the fingerprint changes with the files and the spec, not with anything else in the answer', () => {
  const body = { spec: { kind: 'component', name: 'Tag' }, files: { 'Tag.tsx': 'a' }, shell: null };
  assert.equal(printOf(body), printOf({ ...body, shots: [1], context: 'x' }));
  assert.notEqual(printOf(body), printOf({ ...body, files: { 'Tag.tsx': 'b' } }));
  assert.notEqual(printOf(body), printOf({ ...body, spec: { ...body.spec, states: [] } }));
  assert.equal(printOf(null), '');
});
