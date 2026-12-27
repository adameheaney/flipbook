import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fontLines } from '../src/fontLines.ts';

test('the fonts of the tokens are kept, those of a package first, and nothing else', () => {
  const css = '@import url("/api/fonts/package/@fontsource/inter/index.css");\n@font-face { font-family: "Mine"; src: url("/api/fonts/repo/mine.woff2"); }\n@import url("https://example.com/a.css");\n:root { --a: 1px; }\n';
  assert.equal(fontLines(css), '@import url("/api/fonts/package/@fontsource/inter/index.css");\n@font-face { font-family: "Mine"; src: url("/api/fonts/repo/mine.woff2"); }');
  assert.equal(fontLines(':root {}'), '');
});
