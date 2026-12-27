import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { rolldown } from 'rolldown';

const root = path.join(import.meta.dirname, '..');
const copies = { 'the setup screen': 'src/flipbook/logo', 'the full logo': '.flipbook/components/FlipbookFullLogo', 'the logo': '.flipbook/components/FlipbookLogo' };

async function load(folder) {
  const build = await rolldown({ input: path.join(root, folder, 'engine.tsx') });
  try {
    const { output } = await build.generate({ format: 'esm' });
    return await import(`data:text/javascript,${encodeURIComponent(output[0].code)}`);
  } finally {
    await build.close();
  }
}

function pen() {
  const fills = [];
  let shapes = [];
  return { fills, beginPath: () => (shapes = []), moveTo: (x, y) => shapes.push([[x, y]]), lineTo: (x, y) => shapes.at(-1).push([x, y]), closePath() {}, fill: (rule) => fills.push({ rule, shapes }) };
}

const turnOf = (pts) => Math.sign(pts.reduce((sum, [x, y], i) => sum + x * pts[(i + 1) % pts.length][1] - pts[(i + 1) % pts.length][0] * y, 0));
const colors = { ink: '#000', accent: '#f0f', paper: '#fff', face: '#000' };

for (const [name, folder] of Object.entries(copies)) {
  test(`${name} fills the side of a turning letter once, however many pieces it has`, async () => {
    const { paint } = await load(folder);
    const piece = (x, back) => ({ pts: back ? [[x, 0], [x, 5], [x + 5, 5], [x + 5, 0]] : [[x, 0], [x + 5, 0], [x + 5, 5], [x, 5]], ink: 'accent', shade: 0.14 });
    const face = { pts: [[0, 0], [9, 0], [9, 9]], ink: 'ink', shade: 0 };
    const ctx = pen();
    paint(ctx, [...Array.from({ length: 200 }, (_, i) => piece(i, i % 2)), face, piece(0), piece(3, true)], colors);
    assert.deepEqual(ctx.fills.map((f) => f.shapes.length), [200, 200, 1, 2, 2], 'a face between two sides keeps them apart');
    for (const { rule, shapes } of ctx.fills.filter((f) => f.shapes.length > 1)) {
      assert.equal(rule, undefined);
      assert.equal(new Set(shapes.map(turnOf)).size, 1, 'pieces drawn the same way around leave no hole where they overlap');
    }
  });
}
