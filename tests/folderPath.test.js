import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { startingWith, typedFolder } from '../src/folderPath.ts';

describe('the folder list follows a typed path', () => {
  test('the folder itself, or its parent narrowed to what is typed after it', () => {
    assert.deepEqual(typedFolder('C:\\Users\\Da'), { exact: 'C:\\Users\\Da', parent: 'C:\\Users\\', prefix: 'Da' });
    assert.deepEqual(typedFolder('C:'), null);
    assert.deepEqual(typedFolder('C:\\'), { exact: 'C:\\', parent: 'C:\\', prefix: '' });
    assert.deepEqual(typedFolder('/home/ad'), { exact: '/home/ad', parent: '/home/', prefix: 'ad' });
    assert.equal(typedFolder('projects'), null);
  });
  test('names that start with what is typed, ignoring case', () => {
    const folders = [{ name: 'Daniel' }, { name: 'Default' }, { name: 'Public' }];
    assert.deepEqual(startingWith(folders, 'da').map((f) => f.name), ['Daniel']);
    assert.equal(startingWith(folders, '').length, 3);
  });
});
