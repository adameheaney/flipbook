import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createFollower } from '../src/workspaceFollow.ts';

const follower = () => {
  const left = [];
  const f = createFollower(() => left.push('home'));
  return { f, left };
};
const mine = (root) => () => Promise.resolve(root);

describe('a tab follows a workspace switch made elsewhere', () => {
  test('a tab on another workspace goes Home, once', async () => {
    const { f, left } = follower();
    assert.equal(await f.announced('/b/.flipbook', mine('/a/.flipbook')), true);
    assert.equal(await f.announced('/c/.flipbook', mine('/a/.flipbook')), false);
    assert.deepEqual(left, ['home']);
    assert.equal(f.isLeaving(), true);
  });

  test('a tab already on the announced workspace stays', async () => {
    const { f, left } = follower();
    assert.equal(await f.announced('/a/.flipbook', mine('/a/.flipbook')), false);
    assert.deepEqual(left, []);
    assert.equal(f.isLeaving(), false);
  });

  test('nothing happens when either side is unknown', async () => {
    const { f, left } = follower();
    assert.equal(await f.announced(undefined, mine('/a/.flipbook')), false);
    assert.equal(await f.announced('', mine('/a/.flipbook')), false);
    assert.equal(await f.announced('/b/.flipbook', mine(undefined)), false);
    assert.equal(await f.announced('/b/.flipbook', () => Promise.reject(new Error('down'))), false);
    assert.deepEqual(left, []);
  });
});

describe('the tab that switches reloads once', () => {
  test('the announcement that arrives while its own switch is on the way is ignored', async () => {
    const { f, left } = follower();
    let answer;
    const switching = f.switchTo(() => new Promise((r) => (answer = r)));
    assert.equal(await f.announced('/b/.flipbook', mine('/a/.flipbook')), false);
    assert.deepEqual(left, []);
    answer();
    await switching;
    assert.deepEqual(left, ['home']);
    assert.equal(await f.announced('/b/.flipbook', mine('/a/.flipbook')), false);
    assert.deepEqual(left, ['home']);
  });

  test('a switch the server refused stays on the page and lets announcements through again', async () => {
    const { f, left } = follower();
    await assert.rejects(f.switchTo(() => Promise.reject(new Error('A round is still being written'))), /still being written/);
    assert.deepEqual(left, []);
    assert.equal(await f.announced('/b/.flipbook', mine('/a/.flipbook')), true);
    assert.deepEqual(left, ['home']);
  });

  test('a switch that finishes while the tab was checking an announcement does not leave twice', async () => {
    const { f, left } = follower();
    let answer;
    const checking = f.announced('/b/.flipbook', () => new Promise((r) => (answer = r)));
    await f.switchTo(() => Promise.resolve());
    answer('/a/.flipbook');
    assert.equal(await checking, false);
    assert.deepEqual(left, ['home']);
  });
});
