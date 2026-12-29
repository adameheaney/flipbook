import { TMP } from './setup.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as S from '../server/store.js';
import { callTool } from '../server/mcp/tools.js';
import { clearScanCache } from '../server/scan/scan.js';

const appOf = (name) => {
  const app = path.join(TMP, name);
  const files = {
    'package.json': `{ "name": "${name}", "dependencies": { "react": "19" } }`,
    'src/Button.jsx': 'export function Button({ children }) { return <button>{children}</button>; }\n',
    '.flipbook/tokens.json': '{}',
    '.flipbook/app/preview.tsx': 'export default ({ children }) => children;\n',
  };
  for (const [rel, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(app, rel)), { recursive: true });
    fs.writeFileSync(path.join(app, rel), text);
  }
  return app;
};
const [first, second] = [appOf('first-app'), appOf('second-app')];
const linkedIn = (app) => fs.existsSync(path.join(app, '.flipbook/components/Button'));

after(() => S.setWorkspace(null));

for (const [name, args] of [['flipbook_library', { action: 'add', ids: ['Button'] }], ['flipbook_library', { action: 'built', ids: ['Button'], keepDesign: 'it stays' }], ['flipbook_library', { action: 'status' }], ['flipbook_find_component', { query: 'button' }], ['flipbook_overview', {}]]) {
  test(`${name} ${args.action ?? ''} says so when another workspace is opened while it waits for the app to be read`, async () => {
    for (const next of [second, null]) {
      S.setWorkspace(first);
      clearScanCache();
      const answer = callTool(name, args);
      S.setWorkspace(next);
      const out = await answer;
      assert.ok(out.isError);
      assert.match(out.content[0].text, /Another workspace was opened/);
      assert.ok(!linkedIn(first) && !linkedIn(second));
    }
  });
}
