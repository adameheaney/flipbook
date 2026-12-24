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
