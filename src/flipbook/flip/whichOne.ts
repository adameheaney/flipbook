export type Size = { width: number; height: number };
export type Box = Size & { x: number; y: number };
export type Spot = { picture: Box; tag: { x: number; y: number }; words: number };
export type Board = Size & { title: { x: number; y: number }; credit: { x: number; y: number }; spots: Spot[] };

export const WIDTH = 1080;
export const EDGE = 48;
const GAP = 32;
const HEAD = 148;
const WORDS = 316;
const UNDER = 104;
const MOST_ACROSS = 4;

const isTall = ({ width, height }: Size) => height > width;

export function boardOf(pictures: Size[]): Board {
  const inside = WIDTH - 2 * EDGE;
  const spots: Spot[] = [];
  let y = HEAD;
  if (pictures.every(isTall)) {
    const across = Math.ceil(pictures.length / Math.ceil(pictures.length / MOST_ACROSS));
    const width = Math.min(440, (inside - GAP * (across - 1)) / across);
    const start = (WIDTH - width * across - GAP * (across - 1)) / 2;
    for (let first = 0; first < pictures.length; first += across) {
      const row = pictures.slice(first, first + across).map((p) => (width * p.height) / p.width);
      const under = y + Math.max(...row);
      row.forEach((height, i) => {
        const x = start + i * (width + GAP);
        spots.push({ picture: { x, y, width, height }, tag: { x, y: under + 66 }, words: 0 });
      });
      y = under + UNDER;
    }
  } else {
    const width = inside - WORDS - GAP;
    for (const p of pictures) {
      const scale = Math.min(width / p.width, width / p.height);
      const picture = { width: p.width * scale, height: p.height * scale };
      const height = Math.max(picture.height, 150);
      spots.push({ picture: { ...picture, x: WIDTH - EDGE - (width + picture.width) / 2, y: y + (height - picture.height) / 2 }, tag: { x: EDGE, y: y + height / 2 + 14 }, words: WORDS });
      y += height + GAP;
    }
    y += EDGE - GAP;
  }
  return { width: WIDTH, height: Math.ceil(y), title: { x: EDGE, y: 98 }, credit: { x: WIDTH - EDGE, y: 82 }, spots };
}

export function linesOf(text: string, room: number, most: number, widthOf: (text: string) => number): string[] {
  if (widthOf('...') > room) return [];
  const lines: string[] = [];
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const longer = lines.length ? `${lines.at(-1)} ${word}` : word;
    if (lines.length && widthOf(longer) <= room) lines[lines.length - 1] = longer;
    else lines.push(word);
  }
  const kept = lines.slice(0, most);
  return kept.map((line, i) => {
    const cut = i === most - 1 && lines.length > most;
    if (!cut && widthOf(line) <= room) return line;
    let short = line;
    while (short && widthOf(`${short}...`) > room) short = short.slice(0, -1);
    return `${short.trimEnd()}...`;
  });
}
