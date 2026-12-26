import { spoken } from './flipbook/shell/places.ts';

type Said = { rule: string; text: string };
type Teller = (text: string) => string;

const cut = (s: string) => s.replace(/\s+/g, ' ').trim();
const said = (name: string) => `“${cut(name)}”`;
const PART = '"([^"]*)"';
const names = (s: string) => s.replace(/([a-z0-9])([A-Z])/g, '$1 $2');
const mine = (component: string) => spoken(component);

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

const SORTS: Record<string, string> = { button: 'button', link: 'link', field: 'field', textbox: 'field', searchbox: 'field', select: 'list', combobox: 'list', listbox: 'list', 'text area': 'text box', checkbox: 'checkbox', radio: 'choice', option: 'choice', switch: 'switch', slider: 'slider', tab: 'tab', menuitem: 'menu choice' };
const sort = (kind: string) => SORTS[kind] ?? 'part';

function thing(piece: string | undefined): string {
  if (!piece) return '';
  const named = new RegExp(`^(?:the |a )?${PART}(?: (.+))?$`).exec(piece.trim());
  if (named) return named[2] ? `the ${said(named[1])} ${sort(named[2])}` : said(named[1]);
  const kind = /^an? ([a-z ]+)$/.exec(piece.trim())?.[1];
  return kind ? `a ${sort(kind)}` : '';
}

const upper = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

const CANNOT = 'can’t be shown';

const PLAIN: Record<string, Teller> = {
  'render-error': (t) => {
    if (/^Flipbook could not draw it to check it/.test(t) || /^It did not render when it was checked/.test(t) || /could not be drawn, so it was not checked/.test(t)) return 'Flipbook tried to check this design, but could not draw it.';
    if (/A part of the design failed/.test(t)) return `A part of this design ${CANNOT}: something in its code goes wrong.`;
    return `${asSubject(/could not render(?::|$)/.test(t) && !/^It could not render/.test(t) ? firstCell(t) : undefined)} ${CANNOT}: something in its code goes wrong.`;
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
    if (out) return `${said(out[1])} is the chosen one${inCell(firstCell(t))}, but it is out of sight.`;
    const lost = new RegExp(`\\(${PART} is cut or hidden\\)`).exec(t);
    return `${lost ? said(lost[1]) : 'Something'} is cut off at the edge${inCell(firstCell(t))}, and nothing shows that there is more.`;
  },
  truncation: (t) => {
    const it = new RegExp(`^In ${PART}(?: in a frame \\d+px wide)?, ${PART}`).exec(t);
    const what = it ? said(it[2]) : 'Some text';
    if (/although there is room/.test(t)) return `${what} is cut short with “…”${inCell(it?.[1])}${onPhone(t)}, though there is room for all of it.`;
    return `${what} is cut so short${inCell(it?.[1])}${onPhone(t)} that you can’t read it.`;
  },
  'small-target': (t) => `${upper(thing(/^(?:The|A) .+? is \d+ by/.exec(t)?.[0].replace(/ is \d+ by$/, '').replace(/ in "[^"]*"$/, '').replace(/^(The|A)/, (x) => x.toLowerCase())) || 'a button')} is so small that it is hard to press.`,
  contrast: (t) => `${/^The icon/.test(t) ? (/^The icon of (the "[^"]*" [a-z ]+?) is /.test(t) ? `The icon of ${thing(/^The icon of (the "[^"]*" [a-z ]+?) is /.exec(t)![1])}` : 'An icon') : said(new RegExp(PART).exec(t)?.[1] ?? 'Some text')} is hard to see: its color is too close to the color behind it.`,
  'does-not-compile': () => `This design ${CANNOT}: there is a mistake in its code.`,
  'missing-package': (t) => {
    const name = new RegExp(PART).exec(t)?.[1];
    return /is a Node\.js module/.test(t) ? `This design ${CANNOT}: it uses something that does not work in a browser.` : `This design ${CANNOT}: it needs ${name ? said(name) : 'something'}, which is not installed.`;
  },
  'missing-app-file': (t) => (/needs a connected app/.test(t) ? `This design ${CANNOT}: it uses a part of an app, and no app is connected.` : `This design ${CANNOT}: it uses a file that is not in your app.`),
  'disallowed-import': () => `This design ${CANNOT}: it uses something Flipbook can’t load.`,
  'unknown-icon': (t) => `This design ${CANNOT}: it uses an icon that does not exist${/named (\w+),/.test(t) ? `, ${said(names(/named (\w+),/.exec(t)![1]))}` : ''}.`,
  'unknown-part': (t) => `This design ${CANNOT}: it uses a piece that your ${mine(/^@ds\/(\w+)\//.exec(t)?.[1] ?? 'component')} does not have.`,
  'unknown-choice': (t) => {
    const [, component, value] = new RegExp(`^(\\w+) has no \\w+ ${PART}`).exec(t) ?? [];
    return `${component ? `Your ${mine(component)}` : 'A component'} is asked for ${value ? `${said(value)}, ` : ''}a choice it does not have, so it may look wrong.`;
  },
  'unknown-component': (t) => `This design ${CANNOT}: it uses ${said(mine(/approved component (\w+)/.exec(t)?.[1] ?? 'component'))}, which you have not approved.`,
  'unknown-token': (t) => {
    const name = /^--([\w-]+)/.exec(t)?.[1] ?? '';
    const color = name.startsWith('color-');
    const words = name.replace(/^color-/, '').replaceAll('-', ' ');
    return `${color ? 'A color' : 'A value'} used here${words ? `, ${said(words)},` : ''} is not one of yours, so part of this may look wrong.`;
  },
  'css-not-imported': () => 'Some of the styling of this design is missing, so it looks unfinished.',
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
  'page-states': (t) => {
    const missing = [[/loading/, 'while it loads'], [/empty/, 'when it is empty'], [/error/, 'when something goes wrong']].flatMap(([test, words]) => ((test as RegExp).test(t) ? [words as string] : []));
    return `No example shows how this looks ${missing.length > 1 ? `${missing.slice(0, -1).join(', ')} or ${missing.at(-1)}` : (missing[0] ?? 'in every state')}.`;
  },
  'portal-inline': () => 'A menu or dialog in here opens inside the design, so its edge may be cut off.',
};

export const PLAIN_RULES = Object.keys(PLAIN);

function whole(rule: string, text: string): string {
  if (rule === 'page-states') return text;
  if (/^It (?!could|did)/.test(text)) return text.replace(/^It /, '"Default" ');
  const bare = ['overlap', 'clipped', 'truncation'].includes(rule) ? !/^In "/.test(text) : rule === 'overflow' && new RegExp(`^${PART} is squeezed`).test(text);
  return bare ? `In "Default", ${text.replace(/^(The|A|Content) /, (x) => x.toLowerCase())}` : text;
}

export function plainProblem({ rule, text }: Said): string {
  if (rule.startsWith('rule:')) {
    const title = /^Breaks the rule "(.*?)": /.exec(text)?.[1];
    return title ? `This goes against your rule ${said(title)}.` : `This goes against one of your rules: ${cut(text)}`;
  }
  if (!PLAIN[rule]) return text;
  const more = Number(/ \(and (\d+) more like it\)$/.exec(text)?.[1] ?? 0);
  const say = PLAIN[rule](whole(rule, text.replace(/ \(and \d+ more like it\)$/, '')));
  return more ? `${say} The same happens ${more === 1 ? 'once more' : `${more} more times`}.` : say;
}

type UnderRule = { text: string; rule?: string; cells?: string[] };

export function underRule<T extends UnderRule>(found: T[]): { found: T; say: string }[] {
  const own = found.filter((f) => !f.rule || f.rule.startsWith('rule:'));
  const rest = found.filter((f) => !own.includes(f)).map((f) => ({ found: f, say: plainProblem({ rule: f.rule!, text: f.text }) }));
  return own.length ? [{ found: own[0], say: `This design goes against it${own.length > 1 ? ' in more than one way' : ''}.` }, ...rest] : rest;
}

export function plainFailure(why: string): string {
  if (/Finding out why/.test(why)) return 'Flipbook is finding out why.';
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
  if (hex && (hex.length === 4 || hex.length === 8) && !/^f+$/i.test(hex.slice(hex.length === 4 ? 3 : 6))) return null;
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
  const turn = !chroma ? 0 : max === r ? ((g - b) / chroma) % 6 : max === g ? (b - r) / chroma + 2 : (r - g) / chroma + 4;
  const hue = (turn * 60 + 360) % 360;
  const cool = hue > 195 && hue <= 260;
  const strength = chroma / (1 - Math.abs(2 * light - 1));
  const slate = cool && ((chroma < 0.16 && strength < 0.35) || (chroma < 0.12 && light < 0.15));
  if (chroma < 0.08 ? !(cool && strength > 0.6) : slate) return light > 0.8 ? 'light gray' : light < 0.3 ? 'dark gray' : 'gray';
  const name = COLOR_NAMES.find(([to]) => hue <= to)![1];
  if (name === 'orange' && (light < 0.36 || chroma < 0.5) && light < 0.8) return light < 0.2 ? 'dark brown' : light > 0.6 ? 'light brown' : 'brown';
  if (name === 'red' && light > 0.72) return 'pink';
  return light > 0.82 ? `light ${name}` : light < 0.24 ? `dark ${name}` : name;
}
