type Said = { rule: string; text: string };
type Teller = (text: string) => string;

const cut = (s: string) => s.replace(/\s+/g, ' ').trim();
const said = (name: string) => `“${cut(name)}”`;
const PART = '"([^"]*)"';
const names = (s: string) => s.replace(/([a-z0-9])([A-Z])/g, '$1 $2');
const mine = (component: string) => names(component).toLowerCase().replace(/^./, (c) => c.toUpperCase());

const inCell = (cell: string | undefined) => (!cell || cell === 'Default' ? '' : ` in ${said(cell)}`);
const asSubject = (cell: string | undefined) => (!cell || cell === 'Default' ? 'This design' : said(cell));

const TAGS: Record<string, string> = { button: 'button', input: 'field', select: 'list to choose from', textarea: 'text box', dialog: 'dialog', a: 'link', table: 'table' };

const placeOf = (text: string) => {
  const px = Number(/a frame (\d+)px wide/.exec(text)?.[1]);
  if (!px) return /in a narrow frame/.test(text) ? 'a narrow space' : 'its space';
  return px >= 360 ? 'a phone' : 'a narrow space';
};
const onPhone = (text: string) => {
  const place = placeOf(text);
  return place === 'a phone' ? ' on a phone' : place === 'a narrow space' ? ' in a narrow space' : '';
};

const firstCell = (text: string) => new RegExp(`^(?:In )?${PART}`).exec(text)?.[1];

function thing(piece: string | undefined): string {
  if (!piece) return '';
  const named = new RegExp(`^(?:the |a )?${PART}(?: (.+))?$`).exec(piece.trim());
  if (named) return named[2] ? `the ${said(named[1])} ${named[2]}` : said(named[1]);
  return /^an? [a-z ]+$/.test(piece.trim()) ? piece.trim() : '';
}

const upper = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

const CANNOT = 'can’t be shown';

const PLAIN: Record<string, Teller> = {
  'render-error': (t) => {
    if (/^Flipbook could not draw it to check it/.test(t) || /^It did not render when it was checked/.test(t) || /could not be drawn, so it was not checked/.test(t)) return 'Flipbook tried to check this design, but could not draw it.';
    return `${asSubject(/could not render: /.test(t) && !/^It could not render/.test(t) ? firstCell(t) : undefined)} ${CANNOT}: something in its code goes wrong.`;
  },
  blank: (t) => (/^Nothing is drawn in any/.test(t) ? 'This design comes out empty: nothing shows.' : `${asSubject(firstCell(t))} comes out empty: nothing shows.`),
  overflow: (t) => {
    const squeezed = new RegExp(`^In ${PART}(?: in a narrow frame)?, ${PART} is squeezed`).exec(t);
    if (squeezed) return `${said(squeezed[2])} is squeezed so tight${inCell(squeezed[1])}${onPhone(t)} that only about one word fits on a line.`;
    const long = /^With long text, /.test(t);
    const rest = t.replace(/^With long text, /, '');
    return `${long ? `With longer text, ${asSubject(firstCell(rest)).replace(/^This/, 'this')}` : asSubject(firstCell(rest))} is too wide for ${placeOf(rest)}, so part of it sticks out.`;
  },
  overlap: (t) => {
    const covered = new RegExp(`^In ${PART}(?: in a frame \\d+px wide)?, (.+?) is covered by (.+)$`).exec(t);
    if (!covered) return `Some parts lie on top of each other${inCell(firstCell(t))}.`;
    const over = /^something/.test(covered[3]) ? 'something else' : thing(covered[3]) || 'something else';
    return `${upper(over)} covers ${thing(covered[2]) || 'a button'}${inCell(covered[1])}, so it is hard to press.`;
  },
  clipped: (t) => {
    const out = new RegExp(`the selected item ${PART} is out of view`).exec(t);
    if (out) return `You chose ${said(out[1])}${inCell(firstCell(t))}, but it is out of sight.`;
    const lost = new RegExp(`\\(${PART} is cut or hidden\\)`).exec(t);
    return `${lost ? said(lost[1]) : 'Something'} is cut off at the edge${inCell(firstCell(t))}, and nothing shows that there is more.`;
  },
  truncation: (t) => {
    const it = new RegExp(`^In ${PART}(?: in a frame \\d+px wide)?, ${PART}`).exec(t);
    const what = it ? said(it[2]) : 'Some text';
    if (/although there is room/.test(t)) return `${what} is cut short with “…”${inCell(it?.[1])}${onPhone(t)}, though there is room for all of it.`;
    return `${what} is cut so short${inCell(it?.[1])}${onPhone(t)} that you can’t read it.`;
  },
  contrast: (t) => `${/^The icon/.test(t) ? 'An icon' : said(new RegExp(PART).exec(t)?.[1] ?? 'Some text')} is hard to see: its color is too close to the color behind it.`,
  'does-not-compile': () => `This design ${CANNOT}: there is a mistake in its code.`,
  'missing-package': (t) => {
    const name = new RegExp(PART).exec(t)?.[1];
    return /is a Node\.js module/.test(t) ? `This design ${CANNOT}: it uses something that does not work in a browser.` : `This design ${CANNOT}: it needs ${name ? said(name) : 'something'}, which is not installed.`;
  },
  'missing-app-file': (t) => (/needs a connected app/.test(t) ? `This design ${CANNOT}: it uses a part of an app, and no app is connected.` : `This design ${CANNOT}: it uses a file that is not in your app.`),
  'disallowed-import': () => `This design ${CANNOT}: it uses something Flipbook can’t load.`,
  'unknown-icon': (t) => `This design ${CANNOT}: it uses an icon that does not exist${/named (\w+),/.test(t) ? `, ${said(names(/named (\w+),/.exec(t)![1]))}` : ''}.`,
  'unknown-part': (t) => `This design ${CANNOT}: it uses a piece that your ${mine(/^@ds\/(\w+)\//.exec(t)?.[1] ?? 'component')} does not have.`,
  'unknown-component': (t) => `This design ${CANNOT}: it uses ${said(mine(/approved component (\w+)/.exec(t)?.[1] ?? 'component'))}, which you have not approved.`,
  'unknown-token': (t) => {
    const name = /^--([\w-]+)/.exec(t)?.[1] ?? '';
    const color = name.startsWith('color-');
    const words = name.replace(/^color-/, '').replaceAll('-', ' ');
    return `${color ? 'A color' : 'A value'} used here${words ? `, ${said(words)},` : ''} is not one of yours, so part of this may look wrong.`;
  },
  'css-not-imported': () => 'This design is shown without its styling: no colors, spacing or type of its own.',
  'sass-nesting': () => 'Part of this design is shown without its styling, so it looks unfinished.',
  'broken-stroke': () => 'A dashed line can fall apart into loose pieces when this design is wide.',
  'imported-raw-value': () => 'One value in this design is not one of your tokens yet.',
  'dead-demo': () => 'Nothing happens here when you press its buttons.',
  'container-self': () => 'This design may not adjust when its space gets narrower.',
  'hand-built-control': (t) => {
    const [, tag, count] = /its own <([\w-]+)>(?: \((\d+) times\))?/.exec(t) ?? [];
    const component = /approved (\w+)\. Import/.exec(t)?.[1];
    const it = TAGS[tag] ?? 'part';
    const your = component ? `your ${mine(component)}` : 'yours';
    return Number(count) > 1 ? `${count} ${it}s here are drawn by hand instead of using ${your}.`.replace('list to choose froms', 'lists to choose from').replace('text boxs', 'text boxes') : `A ${it} here is drawn by hand instead of using ${your}.`;
  },
  'rule-pattern-slow': (t) => `Your rule ${said(/of the rule "(.*?)" took/.exec(t)?.[1] ?? 'this')} could not be checked.`,
  'spec-undefined': () => 'A few details about this design were left empty.',
  'spec-failed': () => 'Flipbook could not work out the details of this design from your app’s code.',
  'demo-failed': () => 'Flipbook could not make an example of this from your app’s code.',
  'demo-incomplete': () => 'The example of this is missing some content, so it may look empty or wrong.',
  'port-unreadable': () => `This design ${CANNOT}: there is a mistake in its code.`,
  'portal-inline': () => 'A menu or dialog in here opens inside the design, so its edge may be cut off.',
};

export const PLAIN_RULES = Object.keys(PLAIN);

export function plainProblem({ rule, text }: Said): string {
  if (rule.startsWith('rule:')) return `This goes against your rule ${said(/^Breaks the rule "(.*?)": /.exec(text)?.[1] ?? 'about this')}.`;
  return PLAIN[rule]?.(text) ?? text;
}

export function plainFailure(why: string): string {
  if (/^It uses (.+), which (?:is|are) not in the design system yet\.$/.test(why)) return `It uses ${names(/^It uses (.+), which/.exec(why)![1])}, which you have not approved yet.`;
  if (/ that are not in the design system yet\.$/.test(why)) return `It uses ${names(/^It uses (.+) that are/.exec(why)![1])}, which you have not approved yet.`;
  if (/^It imports the package/.test(why)) return `It needs ${said(new RegExp(PART).exec(why)?.[1] ?? 'something')}, which is not installed.`;
  if (/^It imports "/.test(why)) return 'It uses a file that is not there.';
  if (/^Its code does not compile/.test(why)) return 'There is a mistake in its code.';
  return 'Something in its code goes wrong.';
}

const COLOR_NAMES: [number, string][] = [[14, 'red'], [40, 'orange'], [66, 'yellow'], [165, 'green'], [195, 'teal'], [255, 'blue'], [290, 'purple'], [340, 'pink'], [360, 'red']];

function rgbOf(value: string): number[] | null {
  const hex = /^#([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.exec(value.trim())?.[1];
  if (hex) return (hex.length < 6 ? [...hex].slice(0, 3).map((c) => c + c) : [hex.slice(0, 2), hex.slice(2, 4), hex.slice(4, 6)]).map((h) => parseInt(h, 16));
  const rgb = /^rgb\(\s*(\d+)[ ,]+(\d+)[ ,]+(\d+)\s*\)$/i.exec(value.trim());
  return rgb ? rgb.slice(1).map(Number) : null;
}

export function colorWord(value: string): string {
  const rgb = rgbOf(value);
  if (!rgb) return '';
  const [r, g, b] = rgb.map((n) => n / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const light = (max + min) / 2;
  const chroma = max - min;
  if (light > 0.97) return 'white';
  if (light < 0.07) return 'black';
  if (chroma < 0.08) return light > 0.8 ? 'light gray' : light < 0.3 ? 'dark gray' : 'gray';
  const turn = max === r ? ((g - b) / chroma) % 6 : max === g ? (b - r) / chroma + 2 : (r - g) / chroma + 4;
  const hue = (turn * 60 + 360) % 360;
  const name = COLOR_NAMES.find(([to]) => hue <= to)![1];
  if (name === 'orange' && light < 0.42) return light < 0.2 ? 'dark brown' : 'brown';
  return light > 0.82 ? `light ${name}` : light < 0.24 ? `dark ${name}` : name;
}
