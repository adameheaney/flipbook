import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { compare, countLines, currentCounts, readBaseline, strip } from '../scripts/comments.mjs';

describe('the comment ratchet', () => {
  it('no file has more comment lines than its baseline, and no baseline is looser than its file', () => {
    const base = readBaseline();
    assert.ok(base, 'scripts/comment-baseline.json is missing: run `npm run comments:baseline`');
    const { over, loose } = compare(currentCounts(), base);
    assert.deepEqual(
      over,
      [],
      'Comments were added. Record a decision in the docs/ page that covers it instead, file an issue for a workaround, or delete the comment.',
    );
    assert.deepEqual(loose, [], 'Comments were removed: run `npm run comments:baseline` to lock that in.');
  });

  it('counts a comment by the lines it covers, and leaves out tool directives', () => {
    assert.equal(countLines('/**\n * a\n */\nconst a = 1; // b\n', 'x.js'), 4);
    assert.equal(countLines('/// <reference types="vite/client" />\n// @ts-expect-error\nx();\n', 'x.ts'), 0);
    assert.equal(countLines('a { color: red; } /* b */\n.c { content: "/* not a comment */"; }\n', 'x.css'), 1);
  });
});

describe('stripping comments', () => {
  it('removes whole-line and trailing comments, and the blank lines they leave behind', () => {
    const src = [
      '// header',
      '',
      'import a from "a";',
      '',
      '/* ---------- section ---------- */',
      '',
      '/** Doc. */',
      'export function f() {',
      '  // why',
      '  return a; // trailing',
      '}',
      '',
    ].join('\n');
    assert.equal(strip(src, 'x.js'), ['import a from "a";', '', 'export function f() {', '  return a;', '}', ''].join('\n'));
  });

  it('keeps tool directives and text inside strings', () => {
    const src = '/// <reference types="vite/client" />\nconst s = "// not a comment";\nimport(/* @vite-ignore */ s);\n';
    assert.equal(strip(src, 'x.ts'), src);
  });

  it('keeps a statement break that a multi-line comment made', () => {
    assert.equal(strip('let a = 1 /*\n*/ let b = 2;\n', 'x.js'), 'let a = 1\nlet b = 2;\n');
  });

  it('removes a JSX comment with its braces, but not an empty arrow body', () => {
    const src = 'const A = () => (\n  <div>\n    {/* note */}\n    <b />\n  </div>\n);\nconst f = () => { /* noop */ };\n';
    assert.equal(strip(src, 'x.tsx'), 'const A = () => (\n  <div>\n    <b />\n  </div>\n);\nconst f = () => {};\n');
  });

  it('removes CSS comments', () => {
    assert.equal(strip('/* a */\n.b { color: red; } /* c */\n', 'x.css'), '.b { color: red; }\n');
    assert.equal(strip('.b { color: red /* c */; }\n', 'x.css'), '.b { color: red; }\n');
  });

  it('reads an unquoted CSS url() as a value, not a comment', () => {
    const src = 'a { background: url(http://x/*y); }\n.b { color: red; }\n';
    assert.equal(countLines(src, 'x.css'), 0);
    assert.equal(strip(src, 'x.css'), src);
  });

  it('refuses a CSS comment that sits between two tokens, where removing it could change the selector', () => {
    assert.throws(() => strip('.a/* x */.b { color: red; }\n', 'x.css'), /between two tokens/);
  });

  it('counts a comment that only mentions a directive', () => {
    assert.equal(countLines('/**\n * a long story\n * @preserve eslint-disable @ts-ignore\n */\nx();\n', 'x.js'), 4);
    assert.equal(countLines('// eslint-disable-next-line no-console\nx();\n', 'x.js'), 1);
  });

  it('leaves no stray space beside a bracket or at the end of a line', () => {
    assert.equal(strip('const a = f(/* c */ 1, 2 /* d */);\r\nconst b = `${a /* e */}`;\r\n', 'x.js'), 'const a = f(1, 2);\r\nconst b = `${a}`;\r\n');
    assert.equal(strip('const p = <P x={/* c */ 1} />;\n', 'x.tsx'), 'const p = <P x={1} />;\n');
  });

  it('removes a multi-line comment at the start of a line without leaving a blank line', () => {
    assert.equal(strip('/* a\n b */ x = 1;\n', 'x.js'), 'x = 1;\n');
  });
});
