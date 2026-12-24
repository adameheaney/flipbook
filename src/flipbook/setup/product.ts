import { addSection, insertSection, replaceSection, splitSections } from '../../productSections.ts';
import { bare, titleIn } from '../direction/parts.ts';

export type Intro = { name: string; words: string };
const WHAT = 'What it is';
const NOT_A_NAME = /^(the )?product( description)?$/i;

const whatAt = (text: string) => splitSections(text).findIndex((s) => s.heading.trim().toLowerCase() === WHAT.toLowerCase());

export function introOf(text: string): Intro {
  const sections = splitSections(text);
  const what = sections[whatAt(text)];
  const top = sections[0] && !sections[0].heading ? bare(sections[0].body).trim() : '';
  const name = titleIn(text);
  return { name: NOT_A_NAME.test(name) ? '' : name, words: what ? what.body.trim() : top };
}

export const isDescribed = (text: string) => splitSections(text).some((s) => Boolean((s.heading ? s.body : bare(s.body)).trim()));

export function withIntro(text: string, { name, words }: Intro): string {
  const was = introOf(text);
  const title = name.replace(/\s+/g, ' ').trim() || was.name;
  const says = words.trim();
  let out = text;
  if (title !== was.name) {
    const sections = splitSections(out);
    const top = sections[0] && !sections[0].heading ? bare(sections[0].body).trim() : '';
    const head = { heading: '', body: top ? `# ${title}\n\n${top}` : `# ${title}` };
    out = sections[0] && !sections[0].heading ? replaceSection(out, 0, head) : insertSection(out, 0, head);
  }
  if (says === was.words) return out;
  const at = whatAt(out);
  if (at >= 0) return replaceSection(out, at, { heading: splitSections(out)[at].heading, body: says });
  const sections = splitSections(out);
  const top = sections[0] && !sections[0].heading ? bare(sections[0].body).trim() : '';
  if (top) return replaceSection(out, 0, { heading: '', body: [titleIn(out) && `# ${titleIn(out)}`, says].filter(Boolean).join('\n\n') });
  const next = sections.findIndex((s) => s.heading);
  return next < 0 ? addSection(out, { heading: WHAT, body: says }) : insertSection(out, next, { heading: WHAT, body: says });
}
