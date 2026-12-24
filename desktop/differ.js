const CELL = 16;
const SEEN = 2;
const PINK = [144, 32, 236];

function boxesOf(cells, cols, rows) {
  const boxes = [];
  const seen = new Uint8Array(cells.length);
  for (let start = 0; start < cells.length; start++) {
    if (!cells[start] || seen[start]) continue;
    const box = { left: cols, top: rows, right: 0, bottom: 0, count: 0 };
    const todo = [start];
    seen[start] = 1;
    while (todo.length) {
      const at = todo.pop();
      const x = at % cols;
      const y = (at - x) / cols;
      box.left = Math.min(box.left, x);
      box.top = Math.min(box.top, y);
      box.right = Math.max(box.right, x + 1);
      box.bottom = Math.max(box.bottom, y + 1);
      box.count += cells[at];
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const [nx, ny] = [x + dx, y + dy];
          const next = ny * cols + nx;
          if (nx < 0 || ny < 0 || nx >= cols || ny >= rows || seen[next] || !cells[next]) continue;
          seen[next] = 1;
          todo.push(next);
        }
      }
    }
    boxes.push(box);
  }
  return boxes;
}

export function differ(design, app, { width, height }) {
  const picture = Buffer.alloc(width * height * 4);
  const cols = Math.ceil(width / CELL);
  const rows = Math.ceil(height / CELL);
  const cells = new Uint32Array(cols * rows);
  let count = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * 4;
      const inBoth = at < design.length && at < app.length;
      const off = !inBoth || Math.abs(design[at] - app[at]) > SEEN || Math.abs(design[at + 1] - app[at + 1]) > SEEN || Math.abs(design[at + 2] - app[at + 2]) > SEEN;
      if (off) {
        count++;
        cells[Math.floor(y / CELL) * cols + Math.floor(x / CELL)]++;
        picture.set(PINK, at);
      } else {
        const gray = 200 + Math.round((app[at] + app[at + 1] + app[at + 2]) / 3 * 0.2);
        picture[at] = picture[at + 1] = picture[at + 2] = gray;
      }
      picture[at + 3] = 255;
    }
  }
  const areas = boxesOf(cells, cols, rows)
    .map((b) => ({ x: b.left * CELL, y: b.top * CELL, width: Math.min(width, b.right * CELL) - b.left * CELL, height: Math.min(height, b.bottom * CELL) - b.top * CELL, count: b.count }))
    .sort((a, b) => a.y - b.y || a.x - b.x);
  return { picture, share: width * height ? count / (width * height) : 0, areas };
}
