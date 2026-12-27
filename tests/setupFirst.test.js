import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const LOADS_SERVER = /(?:from |import\()'\.\.\/(?:server|desktop)\//;
const LOADS_SETUP = /(?:from |import )'\.\/setup\.js'/;

test('a test that loads the server or the desktop app loads setup.js first, so it never writes in the person\'s own ~/.flipbook', () => {
  const files = fs.readdirSync(import.meta.dirname).filter((f) => f.endsWith('.test.js') && f !== path.basename(import.meta.filename));
  const wrong = files.filter((f) => {
    const text = fs.readFileSync(path.join(import.meta.dirname, f), 'utf8');
    const server = text.search(LOADS_SERVER);
    const setup = text.search(LOADS_SETUP);
    return server >= 0 && (setup < 0 || setup > server);
  });
  assert.deepEqual(wrong, []);
});
