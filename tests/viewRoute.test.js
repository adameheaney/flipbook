import './setup.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { viewRewrite, VIEW_PAGE } from '../server/viewRoute.js';

test('a view address is served by the view page, keeping its query', () => {
  assert.equal(viewRewrite('GET', '/view/components/Button'), VIEW_PAGE);
  assert.equal(viewRewrite('GET', '/view/scenes/Checkout?theme=dark&width=390'), `${VIEW_PAGE}?theme=dark&width=390`);
  assert.equal(viewRewrite('GET', '/view/components/Button/round/r-12/b?state=loading'), `${VIEW_PAGE}?state=loading`);
  assert.equal(viewRewrite('HEAD', '/view/shells/AppFrame?shell=0#top'), `${VIEW_PAGE}?shell=0`);
  assert.equal(viewRewrite('GET', '/view/components/Button#top'), VIEW_PAGE);
});

test('everything else passes through untouched', () => {
  for (const url of ['/', '/view', '/viewer/x', '/api/events', '/mcp', '/workspace/components/Button/Button.demo.tsx', '/preview/view.ts', '/src/view/x.ts', '/@vite/client', '/@fs/view/x.ts', '/api/files?x=/view/a']) {
    assert.equal(viewRewrite('GET', url), null, url);
  }
  assert.equal(viewRewrite('POST', '/view/components/Button'), null);
  assert.equal(viewRewrite('GET', undefined), null);
});
