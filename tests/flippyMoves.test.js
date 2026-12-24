import test from 'node:test';
import assert from 'node:assert/strict';
import { MOVES, PAIR, clicksOf, nextMove } from '../src/flipbook/shell/flippyMoves.ts';
import { FEET, TRICKS, looking, moving, poseAt } from '../src/flipbook/shell/tricks.ts';

const CHANCES = [0, 0.1, 0.3, 0.5, 0.7, 0.9, 0.999, 1];
const SHEETS = {
  flippy: { turn: 5, points: [[25, 6], [77, 6], [95, 24], [95, 76], [25, 76]] },
  booky: { turn: -9, points: [[6, 26], [76, 26], [76, 96], [6, 96]] },
};
const turned = ([x, y], degrees, [cx, cy]) => {
  const [sin, cos] = [Math.sin((degrees * Math.PI) / 180), Math.cos((degrees * Math.PI) / 180)];
  return [cx + (x - cx) * cos - (y - cy) * sin, cy + (x - cx) * sin + (y - cy) * cos];
};
const cornersOf = (who, [x, y, turn, wide, tall]) => {
  const [px, py] = FEET[who];
  return SHEETS[who].points.map((point) => {
    const [ax, ay] = turned(point, SHEETS[who].turn, [50, 50]);
    const [bx, by] = turned([px + (ax - px) * wide, py + (ay - py) * tall], turn, [px, py]);
    return [bx + x, by + y];
  });
};
const sorted = (list) => [...list].sort();

test('every trick comes up before one comes back, and never the same twice in a row', () => {
  for (const among of [MOVES, PAIR]) {
    for (const chance of CHANCES) {
      let done = [];
      for (let n = 0; n < among.length * 3; n++) {
        const next = nextMove(done, among, chance);
        assert.notEqual(next, done.at(-1));
        done = [...done, next].slice(-MOVES.length);
      }
      assert.deepEqual(sorted(done.slice(-among.length)), sorted(among));
    }
  }
  assert.ok(PAIR.includes(nextMove(['hop', 'pop'], PAIR, 0)));
});

test('four quick clicks set off the whirl, slow ones do not', () => {
  const run = (times) => times.reduce((now, at) => ({ ...clicksOf(now.clicks, at) }), { clicks: [], whirl: false });
  assert.equal(run([0, 200, 400]).whirl, false);
  assert.equal(run([0, 200, 400, 600]).whirl, true);
  assert.deepEqual(run([0, 200, 400, 600]).clicks, []);
  assert.equal(run([0, 1000, 2000, 3000]).whirl, false);
});

test('a trick starts and ends at rest, stays inside the bar, and swaps the notes only while they are apart', () => {
  for (const [name, trick] of Object.entries(TRICKS)) {
    for (const who of ['flippy', 'booky']) {
      const keys = trick[who];
      assert.deepEqual(poseAt(keys, 0), [0, 0, 0, 1, 1], `${name} ${who} starts at rest`);
      assert.deepEqual(poseAt(keys, 1), [0, 0, 0, 1, 1], `${name} ${who} ends at rest`);
      keys.forEach(([at], n) => n && assert.ok(at > keys[n - 1][0], `${name} ${who} keys go forward`));
      assert.ok(moving(keys, [50, 50]).every((f) => !f.transform.includes('NaN')));
      for (let n = 0; n <= 100; n++) {
        for (const [x, y] of cornersOf(who, poseAt(keys, n / 100))) assert.ok(x > -41 && x < 141 && y > -33, `${name} ${who} at ${n / 100}: ${x}, ${y}`);
      }
      for (const right of [false, true]) {
        const offsets = looking(trick.faces[who], 60, right).map((f) => f.offset);
        assert.deepEqual(offsets, [...offsets].sort((a, b) => a - b), `${name} ${who} face`);
      }
    }
    for (const at of (trick.over ?? []).flat()) {
      const gap = Math.abs(17.9 + poseAt(trick.flippy, at)[0] - poseAt(trick.booky, at)[0]);
      assert.ok(gap > 78, `${name} swaps at ${at} while ${gap} apart`);
    }
  }
});
