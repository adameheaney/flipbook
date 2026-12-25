export const BADGE_TINT = 0.14;
export const NEED = 4.5;

export const SPECIMEN_PAIRS = [
  { fg: 'color.text', bg: 'color.bg', where: 'body text on the page' },
  { fg: 'color.text-muted', bg: 'color.bg', where: 'headings and token names on the page' },
  { fg: 'color.text', bg: 'color.surface', where: 'the card title, field label and buttons' },
  { fg: 'color.text-muted', bg: 'color.surface', where: 'the card body text' },
  { fg: 'color.danger-text', bg: 'color.surface', where: 'the error line in the card' },
  { fg: 'color.danger-text', bg: 'color.bg', where: 'the line naming missing role tokens', optional: 'fg' },
  { fg: 'color.success', bg: 'color.surface', tint: 'color.success', where: 'the badge, on a 14% tint of color.success', unless: ['color.success-soft', 'color.success-text'] },
  { fg: 'color.on-accent', bg: 'color.accent', where: 'the primary button' },
  { fg: 'color.on-accent', bg: 'color.accent-hover', where: 'the primary button on hover', optional: 'bg' },
  ...[
    ['color.on-accent', 'color.accent-pressed', 'the primary button while pressed'],
    ['color.text-subtle', 'color.bg', 'the field placeholder'],
    ['color.link', 'color.surface', 'the link in the card'],
    ['color.text', 'color.surface-raised', 'the menu'],
    ['color.text-muted', 'color.surface-sunken', 'the note in the card'],
    ['color.text-inverse', 'color.surface-inverse', 'the tooltip'],
    ['color.accent-text', 'color.accent-soft', 'the selected item', { over: 'color.surface' }],
    ['color.success-text', 'color.success-soft', 'the badge in the card', { over: 'color.surface', seeThrough: true }],
    ...['danger', 'success', 'warning', 'info'].flatMap((s) => [
      [`color.${s}-text`, `color.${s}-soft`, `the ${s} message`],
      [`color.on-${s}`, `color.${s}`, `the solid ${s} badge`, s === 'danger' ? {} : { needs: [`color.${s}-soft`, `color.${s}-text`] }],
    ]),
    ['color.on-danger', 'color.danger-hover', 'the delete button on hover'],
  ].map(([fg, bg, where, more]) => ({ fg, bg, where, whenBoth: true, ...more })),
];

const over = (top, under) => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3]));

const drawnPairs = (colorOf) => SPECIMEN_PAIRS.filter((p) => !p.tint && !(p.seeThrough && colorOf(p.bg)?.[3] === 1));

export function measuredPairs(colorOf, dark) {
  const base = dark ? [0, 0, 0] : [255, 255, 255];
  const page = colorOf('color.bg');
  const paper = page ? over(page, base) : base;
  const behind = (path, under) => {
    const c = colorOf(path);
    if (!c) return null;
    return path === 'color.bg' ? paper : over(c, (under && behind(under)) || paper);
  };
  return drawnPairs(colorOf).flatMap(({ fg, bg, over: under }) => {
    const ink = colorOf(fg);
    const ground = behind(bg, under);
    return ink && ground ? [{ fg, bg, under: under ?? '', ink: over(ink, ground), ground }] : [];
  });
}

export function unreadPairs(colorOf) {
  const pairs = drawnPairs(colorOf).filter(({ fg, bg }) => colorOf(fg) !== undefined && colorOf(bg) !== undefined && !(colorOf(fg) && colorOf(bg)));
  return pairs.filter((p, i) => pairs.findIndex((x) => x.fg === p.fg && x.bg === p.bg) === i).map(({ fg, bg }) => ({ fg, bg }));
}

export const worstOf = (pairs) => pairs.filter((p, i) => !pairs.some((x, j) => x.fg === p.fg && x.bg === p.bg && x.mode === p.mode && (x.ratio < p.ratio || (x.ratio === p.ratio && j < i))));

export const failingPairs = (pairs, ratioOf) =>
  pairs.map((p) => ({ ...p, exact: ratioOf(p.ink, p.ground) })).filter((p) => p.exact < NEED).map(({ exact, ...p }) => ({ ...p, ratio: Math.floor(exact * 10 + 1e-9) / 10 }));
