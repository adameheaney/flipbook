export const CREDIT = 'Made in Flipbook';
export const HOME = 'https://useflipbook.app/';

export const NOTE = {
  size: 100,
  back: { path: 'M6 26H76V96H6Z', turn: -9 },
  front: { path: 'M25 6H77L95 24V76H25Z', turn: 5 },
  eyes: ['M40.2 53.5Q48.2 42 56.2 53.5', 'M65.8 53.5Q73.8 42 81.8 53.5'],
  colors: { back: '#ffffff', front: '#f754bc', ink: '#111111' },
  line: 4,
  eyeLine: 7,
};

export function noteSvg(size: number): string {
  const { back, front, eyes, colors, line, eyeLine } = NOTE;
  const sheet = (part: typeof back, fill: string) => `<path d="${part.path}" fill="${fill}" stroke="${colors.ink}" stroke-width="${line}"/>`;
  return `<svg viewBox="-4 -4 108 108" width="${size}" height="${size}" aria-hidden="true"><g transform="rotate(${back.turn} 50 50)">${sheet(back, colors.back)}</g><g transform="rotate(${front.turn} 50 50)">${sheet(front, colors.front)}<g fill="none" stroke="${colors.ink}" stroke-width="${eyeLine}" stroke-linecap="round">${eyes.map((d) => `<path d="${d}"/>`).join('')}</g></g></svg>`;
}
