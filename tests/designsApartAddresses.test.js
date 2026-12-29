import './setup.js';
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, TRIED, design, makeApp, nextRound, put, shortOf } from './fixtures/apart.js';

before(makeApp);

test('a query or an address a design writes never makes its file a trusted one', async () => {
  const evil = 'const all = import.meta.glob("/../private/*");\nexport const Evil = () => <i>{Object.keys(all)}</i>;\nexport default Evil;\n';
  const spelled = 'const all = import.meta.gl\\u006fb("/../private/*");\nexport const Evil = () => <i>{Object.keys(all)}</i>;\nexport default Evil;\n';
  const secret = put('private/hidden-name.txt', 'private text').replaceAll('\\', '/');
  const reads = `import text from "\\0flipbook-app-text:${secret}";\nexport const Evil = () => <i>{text}</i>;\nexport default Evil;\n`;
  const short = process.platform === 'win32' ? [path.basename(shortOf(ROOT)), '.flipbook::$INDEX_ALLOCATION', '.FLIPBOOK'] : [];
  const stood = put('project/.flipbook/app/config.json', '{}');
  try {
    for (const place of [(id) => `runs/${id}/a`, TRIED]) for (const code of [evil, spelled, reads]) {
      for (const query of ['', '?flipbook-shared', '?flipbook-original', '?flipbook-answers', '?FLIPBOOK-shared', '?flipbook-shared?x', '?flipbook-shared&x', '?url', '?react']) {
        await Promise.all(['.flipbook', ...short].flatMap((folder) => {
          const from = `@app/${folder}/${place(nextRound())}/Evil.tsx${query}`;
          return [`import * as E from ${JSON.stringify(from)};`, `const E = import(${JSON.stringify(from)});`].map(async (asks) => {
            const out = await design({ 'X.tsx': `${asks}\nexport default () => <i>{String(E)}</i>;\n`, 'Evil.tsx': code }, place);
            assert.doesNotMatch(out.said + out.code, /hidden-name\.txt"?:|hidden-name\.txt['"]|private text/, `${from}\n${code}`);
            assert.equal(out.url, null, from);
          });
        }));
      }
    }
  } finally {
    fs.rmSync(stood);
  }
});
