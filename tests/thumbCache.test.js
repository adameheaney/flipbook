import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createThumbCache, looseKey, sameRoom, thumbKey } from '../src/preview/thumbCache.ts';

const look = (change = {}) => ({ root: 'c:/ws', dir: 'components/Button', name: 'Button', state: 'default', version: 'abc-thumb-1', tokensAt: '', theme: 'app:light', vars: {}, mode: 'single', fill: true, framed: false, shell: true, ...change });

describe('a thumbnail is kept under everything that decides its look', () => {
  test('the same look gives the same key, and vars in any order are the same', () => {
    assert.equal(thumbKey(look({ vars: { '--a': '1', '--b': '2' } })), thumbKey(look({ vars: { '--b': '2', '--a': '1' } })));
  });
  test('each part of the look makes a different key', () => {
    const base = thumbKey(look());
    for (const change of [{ root: 'c:/other' }, { dir: 'components/Card' }, { name: 'Card' }, { state: 'hover' }, { version: 'abd-thumb-1' }, { tokensAt: 'v3' }, { theme: 'app:dark' }, { vars: { '--a': '1' } }, { fill: false }, { framed: true }, { shell: false }, { mode: 'grid' }]) {
      assert.notEqual(thumbKey(look(change)), base, JSON.stringify(change));
    }
  });
  test('an empty var is the same as no var', () => {
    assert.equal(looseKey('d', 'n', 's', 'v', 'app:light', { '--a': '' }), looseKey('d', 'n', 's', 'v', 'app:light'));
  });
  test('the quick check before a turn knows the theme', () => {
    assert.notEqual(looseKey('d', 'n', 's', 'v', 'app:light'), looseKey('d', 'n', 's', 'v', 'app:dark'));
  });
});

describe('the kept thumbnails stay within their limits', () => {
  test('past the count the least recently used goes first', () => {
    const cache = createThumbCache({ maxCount: 2, maxBytes: 1000 });
    cache.set('a', 'la', 1, 10);
    cache.set('b', 'lb', 2, 10);
    assert.equal(cache.get('a'), 1);
    cache.set('c', 'lc', 3, 10);
    assert.equal(cache.get('b'), undefined);
    assert.equal(cache.get('a'), 1);
    assert.equal(cache.get('c'), 3);
    assert.equal(cache.size(), 2);
  });
  test('past the size the oldest go until it fits, and one too big is never kept', () => {
    const cache = createThumbCache({ maxCount: 10, maxBytes: 100 });
    cache.set('a', 'la', 1, 40);
    cache.set('b', 'lb', 2, 40);
    cache.set('c', 'lc', 3, 40);
    assert.equal(cache.get('a'), undefined);
    assert.equal(cache.bytes(), 80);
    assert.equal(cache.set('huge', 'lh', 4, 101), false);
    assert.equal(cache.get('huge'), undefined);
    assert.equal(cache.bytes(), 80);
  });
  test('keeping a key again replaces it and counts its size once', () => {
    const cache = createThumbCache({ maxCount: 10, maxBytes: 100 });
    cache.set('a', 'la', 1, 40);
    cache.set('a', 'la', 2, 30);
    assert.equal(cache.get('a'), 2);
    assert.equal(cache.bytes(), 30);
    assert.equal(cache.size(), 1);
  });
  test('a stylesheet several thumbnails share counts once, and is let go with the last of them', () => {
    const cache = createThumbCache({ maxCount: 10, maxBytes: 100 });
    const css = 'x'.repeat(30);
    for (const key of ['a', 'b', 'c']) assert.equal(cache.set(key, key, key, 10, [css, css]), true);
    assert.equal(cache.size(), 3);
    assert.equal(cache.bytes(), 90);
    cache.set('d', 'd', 'd', 100);
    assert.equal(cache.size(), 1);
    assert.equal(cache.bytes(), 100);
    assert.equal(cache.set('e', 'e', 'e', 50, [css]), false);
    cache.set('f', 'f', 'f', 10, [css]);
    cache.clear();
    cache.set('g', 'g', 'g', 10, [css]);
    assert.equal(cache.bytes(), 70);
  });
  test('the loose key is known while any look under it is kept', () => {
    const cache = createThumbCache({ maxCount: 2, maxBytes: 1000 });
    cache.set('light', 'l', 1, 1);
    cache.set('dark', 'l', 2, 1);
    assert.equal(cache.hasLoose('l'), true);
    cache.set('x', 'other', 3, 1);
    cache.set('y', 'other', 4, 1);
    assert.equal(cache.hasLoose('l'), false);
  });
});

describe('changed code drops what was kept', () => {
  test('clearing empties the cache and moves the generation on', () => {
    const cache = createThumbCache();
    cache.set('a', 'la', 1, 10);
    const gen = cache.generation();
    cache.clear();
    assert.equal(cache.get('a'), undefined);
    assert.equal(cache.hasLoose('la'), false);
    assert.equal(cache.bytes(), 0);
    assert.equal(cache.generation(), gen + 1);
  });
  test('after a change, one is used only once its code is known to be the same', () => {
    const cache = createThumbCache();
    cache.set('same', 'l1', { signs: 'a' }, 10);
    cache.set('changed', 'l2', { signs: 'b' }, 10);
    assert.equal(cache.older('same'), undefined);
    const gen = cache.generation();
    cache.doubt();
    assert.equal(cache.generation(), gen + 1);
    assert.equal(cache.get('same'), undefined);
    assert.deepEqual(cache.older('same'), { signs: 'a' });
    assert.equal(cache.sure('same', ({ signs }) => signs === 'a'), true);
    assert.equal(cache.sure('changed', ({ signs }) => signs === 'c'), false);
    assert.equal(cache.sure('gone', () => true), false);
    assert.deepEqual(cache.get('same'), { signs: 'a' });
    assert.equal(cache.get('changed'), undefined);
    cache.set('changed', 'l2', { signs: 'c' }, 10);
    assert.deepEqual(cache.get('changed'), { signs: 'c' });
    assert.equal(cache.bytes(), 20);
  });
  test('a kept frame is used only at the size it was drawn', () => {
    assert.equal(sameRoom({ w: 200, h: 120 }, { w: 200.5, h: 120 }), true);
    assert.equal(sameRoom({ w: 240, h: 120 }, { w: 200, h: 120 }), false);
    assert.equal(sameRoom({ w: 0, h: 0 }, { w: 0, h: 0 }), false);
  });
});
