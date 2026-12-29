import { CREDIT, NOTE } from '../../share/credit';
import type { Theme } from '../../types';
import { boardOf, linesOf, WIDTH } from './whichOne';

export type Choice = { tag: string; name: string; picture: ImageBitmap };

const SHARP = 1.5;
const LOOKS = {
  light: { ground: '#dfe1e6', ink: '#1f2023', edge: '#1f20231f' },
  dark: { ground: '#2a2b2f', ink: '#f2f3f4', edge: '#ffffff1f' },
};
const HEADING = "'Outfit Variable', Outfit, sans-serif";
const TEXT = "'Figtree Variable', Figtree, sans-serif";

function drawNote(pen: CanvasRenderingContext2D, x: number, y: number, size: number) {
  const { back, front, eyes, colors, line, eyeLine } = NOTE;
  const sheet = (part: typeof back, fill: string, inside = () => {}) => {
    pen.save();
    pen.translate(50, 50);
    pen.rotate((part.turn * Math.PI) / 180);
    pen.translate(-50, -50);
    pen.fillStyle = fill;
    pen.strokeStyle = colors.ink;
    pen.lineWidth = line;
    pen.fill(new Path2D(part.path));
    pen.stroke(new Path2D(part.path));
    inside();
    pen.restore();
  };
  pen.save();
  pen.translate(x, y);
  pen.scale(size / NOTE.size, size / NOTE.size);
  sheet(back, colors.back);
  sheet(front, colors.front, () => {
    pen.lineWidth = eyeLine;
    pen.lineCap = 'round';
    for (const eye of eyes) pen.stroke(new Path2D(eye));
  });
  pen.restore();
}

export async function drawWhichOne(choices: Choice[], { theme, credit }: { theme: Theme; credit: boolean }): Promise<HTMLCanvasElement> {
  await Promise.all([document.fonts.load(`700 72px ${HEADING}`), document.fonts.load(`600 26px ${TEXT}`)]);
  const board = boardOf(choices.map((c) => c.picture));
  const look = LOOKS[theme];
  const canvas = Object.assign(document.createElement('canvas'), { width: WIDTH * SHARP, height: Math.round(board.height * SHARP) });
  const pen = canvas.getContext('2d')!;
  pen.scale(SHARP, SHARP);
  pen.imageSmoothingQuality = 'high';
  pen.fillStyle = look.ground;
  pen.fillRect(0, 0, board.width, board.height);
  const write = (text: string, x: number, y: number, font: string) => {
    pen.font = font;
    pen.fillStyle = look.ink;
    pen.fillText(text, x, y);
  };
  write('Which one?', board.title.x, board.title.y, `700 72px ${HEADING}`);
  if (credit) {
    pen.font = `600 26px ${TEXT}`;
    const start = board.credit.x - pen.measureText(CREDIT).width;
    write(CREDIT, start, board.credit.y, pen.font);
    drawNote(pen, start - 54, board.credit.y - 31, 42);
  }
  board.spots.forEach(({ picture, tag, words }, i) => {
    const { tag: letter, name, picture: image } = choices[i];
    pen.save();
    pen.beginPath();
    pen.roundRect(picture.x, picture.y, picture.width, picture.height, 18);
    pen.clip();
    pen.drawImage(image, picture.x, picture.y, picture.width, picture.height);
    pen.restore();
    pen.strokeStyle = look.edge;
    pen.lineWidth = 1.5;
    pen.stroke();
    if (words) {
      write(letter, tag.x, tag.y, `700 ${letter.length > 1 ? 84 : 128}px ${HEADING}`);
      pen.font = `600 28px ${TEXT}`;
      linesOf(name, words, 2, (text) => pen.measureText(text).width).forEach((line, n) => write(line, tag.x, tag.y + 46 + n * 36, pen.font));
      return;
    }
    write(letter, tag.x, tag.y, `700 60px ${HEADING}`);
    const after = pen.measureText(letter).width + 14;
    pen.font = `600 24px ${TEXT}`;
    const [line] = linesOf(name, picture.width - after, 1, (text) => pen.measureText(text).width);
    if (line) write(line, tag.x + after, tag.y - 4, pen.font);
  });
  return canvas;
}
