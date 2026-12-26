export const EDGE = 1900;
export const GAP = 16;
const GRAY = 0x80;

export function sheetsOf(sizes, { edge = EDGE, gap = GAP } = {}) {
  const sheets = [];
  let sheet = null;
  let row = null;
  const wideFirst = sizes.map((size, i) => ({ ...size, i })).sort((a, b) => b.width - a.width);
  for (const { width, height, i } of wideFirst) {
    if (row && row.x + width <= edge && row.y + height <= edge) {
      sheet.places.push({ i, x: row.x, y: row.y });
    } else {
      const y = sheet ? sheet.height + gap : 0;
      if (!sheet || y + height > edge) sheets.push((sheet = { width: 0, height: 0, places: [] }));
      row = { x: 0, y: sheet.places.length ? y : 0 };
      sheet.places.push({ i, x: 0, y: row.y });
    }
    sheet.width = Math.max(sheet.width, row.x + width);
    sheet.height = Math.max(sheet.height, row.y + height);
    row.x += width + gap;
  }
  return sheets;
}

export function joined({ width, height, places }, pictures) {
  const out = Buffer.alloc(width * height * 4, GRAY);
  for (let i = 3; i < out.length; i += 4) out[i] = 255;
  for (const { i, x, y } of places) {
    const { bits, width: w, height: h } = pictures[i];
    for (let line = 0; line < h; line++) bits.copy(out, ((y + line) * width + x) * 4, line * w * 4, (line + 1) * w * 4);
  }
  return out;
}
