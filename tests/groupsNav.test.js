import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { groupItems, groupNames, groupOf } from '../src/groups.ts';

const item = (name, group) => ({ name, spec: group === undefined ? {} : { group } });

describe('component groups', () => {
  test('groups sort A to Z ignoring case and keep their items in order', () => {
    const items = [item('Button', 'inputs'), item('Card', 'Layout'), item('Checkbox', 'inputs'), item('Badge'), item('Avatar', 'Display'), item('Tag')];
    const { groups, ungrouped } = groupItems(items);
    assert.deepEqual(
      groups.map((g) => [g.name, g.items.map((i) => i.name)]),
      [
        ['Display', ['Avatar']],
        ['inputs', ['Button', 'Checkbox']],
        ['Layout', ['Card']],
      ],
    );
    assert.deepEqual(
      ungrouped.map((i) => i.name),
      ['Badge', 'Tag'],
    );
  });

  test('a group is trimmed and an empty one counts as no group', () => {
    const items = [item('A', '  Forms '), item('B', 'Forms'), item('C', '   '), item('D', ''), item('E', 7)];
    const { groups, ungrouped } = groupItems(items);
    assert.deepEqual(
      groups.map((g) => [g.name, g.items.map((i) => i.name)]),
      [['Forms', ['A', 'B']]],
    );
    assert.deepEqual(
      ungrouped.map((i) => i.name),
      ['C', 'D', 'E'],
    );
    assert.equal(groupOf(item('X', ' Nav ')), 'Nav');
  });

  test('no groups at all leaves every item ungrouped', () => {
    const items = [item('A'), item('B')];
    assert.deepEqual(groupItems(items), { groups: [], ungrouped: items });
  });

  test('group names are distinct and sorted for suggestions', () => {
    const items = [item('A', 'Layout'), item('B', ' inputs'), item('C', 'Layout'), item('D'), item('E', 'Display')];
    assert.deepEqual(groupNames(items), ['Display', 'inputs', 'Layout']);
    assert.deepEqual(groupNames([]), []);
  });
});
