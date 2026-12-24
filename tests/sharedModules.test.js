import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { COMPILED_EVENT, DesignProblem, announceCompiled, compiledAddress, compiledFiles, filesOfEvent, needsReload, readCompiled, sameModules } from '../src/preview/compiledDesign.ts';

describe('compiled designs', () => {
  test('asks for the entry by its path', () => {
    assert.equal(compiledAddress('/workspace/components/Button/Button.demo.tsx'), '/api/compiled?entry=%2Fworkspace%2Fcomponents%2FButton%2FButton.demo.tsx');
  });

  test('reads a compiled module', () => {
    assert.deepEqual(readCompiled({ url: '/__c/ab12/components/Button/Button.demo.js', css: ['C:/ws/components/Button/Button.css', 3], problems: [] }), {
      url: '/__c/ab12/components/Button/Button.demo.js',
      css: ['C:/ws/components/Button/Button.css'],
      styles: [],
      problems: [],
    });
  });

  test('reads problems as load problems, and drops the url when there are any', () => {
    const read = readCompiled({ url: '/__c/x.js', css: [], problems: [{ message: 'Unexpected token', file: 'components/Button/Button.tsx', line: 4, column: 2 }, { message: '' }] });
    assert.equal(read.url, null);
    assert.deepEqual(read.problems, [{ message: 'Unexpected token', file: 'components/Button/Button.tsx', line: 4, column: 2 }]);
  });

  test('an answer with neither a url nor problems still says why', () => {
    assert.deepEqual(readCompiled({ error: 'Outside the workspace.' }).problems, [{ message: 'Outside the workspace.' }]);
    assert.deepEqual(readCompiled(null).problems, [{ message: 'Flipbook could not compile it.' }]);
    assert.equal(readCompiled({ url: 'https://elsewhere.test/a.js' }).url, null);
  });

  test('reads the styles in order and keeps only well formed ones', () => {
    const read = readCompiled({ url: '/__c/a.js', css: [], styles: [{ id: 'C:/ws/a.css', url: '/__c/h1/a.css' }, { id: '', url: '/__c/x.css' }, { id: 'C:/ws/b.css', url: 'https://elsewhere.test/b.css' }, null, { id: 'C:/ws/c.css', url: '/__c/h2/c.css' }] });
    assert.deepEqual(read.styles, [{ id: 'C:/ws/a.css', url: '/__c/h1/a.css' }, { id: 'C:/ws/c.css', url: '/__c/h2/c.css' }]);
    assert.deepEqual(readCompiled({ url: '/__c/a.js', css: [] }).styles, []);
    assert.deepEqual(readCompiled({ url: '/__c/a.js', styles: 'nope' }).styles, []);
    assert.deepEqual(readCompiled({ url: '/__c/a.js', styles: [{ id: 'a', url: '/__c/a.css' }], problems: [{ message: 'Broken' }] }).styles, []);
  });

  test('a design problem carries its problem', () => {
    const err = new DesignProblem({ message: 'Bad import', file: 'a.tsx' });
    assert.equal(err.message, 'Bad import');
    assert.equal(err.problem.file, 'a.tsx');
  });

  test('reads the files of a compiled event', () => {
    assert.deepEqual(compiledFiles({ compiled: { files: ['components/Button/Button.tsx', 4, ''] } }), ['components/Button/Button.tsx']);
    assert.equal(compiledFiles({ topics: ['runs'] }), null);
    assert.equal(compiledFiles({ compiled: {} }), null);
    assert.equal(compiledFiles(null), null);
  });

  test('announces changed files on the window event, and nothing for an empty list', () => {
    const target = new EventTarget();
    const heard = [];
    target.addEventListener(COMPILED_EVENT, (e) => heard.push(filesOfEvent(e)));
    assert.equal(announceCompiled({ compiled: { files: ['tokens.ts'] } }, target), true);
    assert.equal(announceCompiled({ compiled: { files: [] } }, target), true);
    assert.equal(announceCompiled({ topics: ['runs'] }, target), false);
    assert.deepEqual(heard, [['tokens.ts']]);
  });

  test('compares module lists in order', () => {
    assert.equal(sameModules(['/__c/a.js', '/__c/b.js'], ['/__c/a.js', '/__c/b.js']), true);
    assert.equal(sameModules(['/__c/a.js'], ['/__c/a2.js']), false);
    assert.equal(sameModules(['/__c/a.js'], ['/__c/a.js', null]), false);
  });

  test('reloads when the modules changed or were not known yet', () => {
    assert.equal(needsReload(['/__c/a.js'], ['/__c/a.js']), false);
    assert.equal(needsReload(['/__c/a.js'], ['/__c/a2.js']), true);
    assert.equal(needsReload(['!Broken'], ['/__c/a.js']), true);
    assert.equal(needsReload([], ['/__c/a.js']), true);
  });
});
