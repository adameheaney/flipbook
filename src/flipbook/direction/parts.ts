import { findByHeading, findSection, splitSections, type SectionEdit } from '../../productSections.ts';

export type DocId = 'product' | 'brief';
export type Part = { heading: string; body: string; index: number; ask: string };
export type Edit = { base: SectionEdit | null; near: number; heading: string; body: string; asked: boolean };

export const DOCS: Record<DocId, { file: string; title: string; path: string; field: 'product' | 'designBrief'; about: string; asks: [string, string][] }> = {
  product: {
    file: 'product.md',
    title: 'Product',
    path: 'product',
    field: 'product',
    about: 'the product',
    asks: [['What it is', 'What is it, in a sentence or two?'], ['Who it is for', 'Who opens it, and what are they trying to get done?'], ['How it speaks', 'If it were a person, how would it talk?'], ['What matters most', 'What should always come first?']],
  },
  brief: {
    file: 'design-brief.md',
    title: 'Design brief',
    path: 'design-brief',
    field: 'designBrief',
    about: 'how it should look and feel',
    asks: [['The feeling', 'What should someone feel in the first second?'], ['Look', 'Which colors, shapes and type belong, and which do not?'], ['Motion', 'How do things move? Quick, soft, barely at all?'], ['Stay away from', 'What would make you wince?']],
  },
};

const TITLE = /^\s*#\s+(\S.*?)(?:\s+#+)?[ \t]*(?:\n+|$)/;
export const titleIn = (text: string) => TITLE.exec(text.replace(/\r\n?/g, '\n'))?.[1] ?? '';
export const bare = (body: string) => body.replace(TITLE, '');

export function partsOf(text: string, id: DocId): Part[] {
  const asks = DOCS[id].asks;
  const nth = (heading: string) => asks.findIndex(([name]) => name.toLowerCase() === heading.trim().toLowerCase());
  const out: Part[] = splitSections(text)
    .map((s, index) => ({ heading: s.heading, body: s.heading ? s.body : bare(s.body), index, ask: asks[nth(s.heading)]?.[1] ?? 'Nothing here yet. What belongs in it?' }))
    .filter((p) => p.heading || p.body);
  if (out.some((p) => p.heading && nth(p.heading) < 0)) return out;
  asks.forEach(([heading, ask], n) => {
    if (out.some((p) => nth(p.heading) === n)) return;
    const at = out.findIndex((p) => nth(p.heading) > n);
    out.splice(at < 0 ? out.length : at, 0, { heading, body: '', index: -1, ask });
  });
  return out;
}

export const leadsToTokens = (id: DocId, heading: string) => id === 'brief' && heading.trim().toLowerCase() === 'look';

export function placeFor(parts: Part[], heading: string): number {
  const at = parts.findIndex((p) => p.index < 0 && p.heading === heading);
  return at < 0 ? -1 : (parts.slice(at).find((p) => p.index >= 0)?.index ?? -1);
}

export function editing(text: string, edit: Edit): { at: number; changed: boolean } {
  if (!edit.base) return { at: -1, changed: false };
  const sections = splitSections(text);
  const same = findSection(sections, edit.base, edit.near);
  return same >= 0 ? { at: same, changed: false } : { at: findByHeading(sections, edit.base, edit.near), changed: true };
}

export function withTitle(text: string, edit: Edit): SectionEdit {
  const title = edit.base && !edit.base.heading ? titleIn(text) : '';
  return { heading: edit.heading, body: title ? `# ${title}\n\n${edit.body}` : edit.body };
}
