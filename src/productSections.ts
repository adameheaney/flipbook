export type DocSection = { heading: string; body: string; raw: string };
export type SectionEdit = { heading: string; body: string };

const HEADING = /^##\s+(\S.*?)(?:\s+#+)?\s*$/;
const FENCE = /^\s*(`{3,}|~{3,})/;

const lf = (text: string) => text.replace(/\r\n?/g, '\n');
const trimBody = (text: string) => text.replace(/^(?:[ \t]*\n)+/, '').trimEnd();

export function splitSections(text: string): DocSection[] {
  const lines = lf(text).split('\n');
  const starts: number[] = [];
  let fence = '';
  lines.forEach((line, i) => {
    const mark = FENCE.exec(line)?.[1];
    if (fence) {
      if (mark && mark[0] === fence[0] && mark.length >= fence.length) fence = '';
    } else if (mark) fence = mark;
    else if (HEADING.test(line)) starts.push(i);
  });
  const cuts = starts[0] === 0 ? starts : [0, ...starts];
  const out: DocSection[] = [];
  cuts.forEach((from, n) => {
    const to = n + 1 < cuts.length ? cuts[n + 1] : lines.length;
    const part = lines.slice(from, to);
    const raw = part.join('\n') + (to < lines.length ? '\n' : '');
    const head = HEADING.exec(part[0] ?? '');
    const heading = starts.includes(from) && head ? head[1] : '';
    const body = trimBody((heading ? part.slice(1) : part).join('\n'));
    if (!heading && !body) return;
    out.push({ heading, body, raw });
  });
  return out;
}

const pieceOf = ({ heading, body }: SectionEdit, last: boolean) => {
  const h = heading.trim();
  const b = trimBody(lf(body));
  const text = h ? (b ? `## ${h}\n\n${b}` : `## ${h}`) : b;
  return last ? `${text}\n` : `${text}\n\n`;
};

const joined = (parts: string[]) => {
  const text = parts.join('');
  return text.trim() ? text.replace(/\n{3,}$/, '\n').replace(/^\n+/, '') : '';
};

const spaced = (raw: string) => (raw.endsWith('\n\n') ? raw : raw.endsWith('\n') ? `${raw}\n` : `${raw}\n\n`);

export function replaceSection(text: string, index: number, edit: SectionEdit): string {
  const parts = splitSections(text);
  if (index >= parts.length) return addSection(text, edit);
  const raws = parts.map((p) => p.raw);
  raws[index] = pieceOf(edit, index === parts.length - 1);
  return joined(raws);
}

export function addSection(text: string, edit: SectionEdit): string {
  const raws = splitSections(text).map((p) => p.raw);
  if (raws.length) raws[raws.length - 1] = spaced(raws[raws.length - 1]);
  return joined([...raws, pieceOf(edit, true)]);
}

export function insertSection(text: string, before: number, edit: SectionEdit): string {
  const raws = splitSections(text).map((p) => p.raw);
  if (before < 0 || before >= raws.length) return addSection(text, edit);
  if (before) raws[before - 1] = spaced(raws[before - 1]);
  raws.splice(before, 0, pieceOf(edit, false));
  return joined(raws);
}

export function removeSection(text: string, index: number): string {
  const parts = splitSections(text);
  const raws = parts.map((p) => p.raw).filter((_, i) => i !== index);
  if (raws.length && index >= parts.length - 1) raws[raws.length - 1] = raws[raws.length - 1].replace(/\n+$/, '\n');
  return joined(raws);
}

export const sameSection = (a: SectionEdit | undefined, b: SectionEdit | undefined) =>
  Boolean(a && b) && a!.heading.trim() === b!.heading.trim() && a!.body.trim() === b!.body.trim();

const nearest = (hits: number[], near: number) => (hits.length ? hits.reduce((best, i) => (Math.abs(i - near) < Math.abs(best - near) ? i : best)) : -1);

export function findSection(sections: SectionEdit[], was: SectionEdit | undefined, near: number): number {
  if (!was) return -1;
  if (sameSection(sections[near], was)) return near;
  return nearest(sections.flatMap((s, i) => (sameSection(s, was) ? [i] : [])), near);
}

export function findByHeading(sections: SectionEdit[], was: SectionEdit | undefined, near: number): number {
  if (!was) return -1;
  const exact = findSection(sections, was, near);
  if (exact >= 0) return exact;
  const name = was.heading.trim();
  if (!name) return sections[0] && !sections[0].heading.trim() ? 0 : -1;
  return nearest(sections.flatMap((s, i) => (s.heading.trim() === name ? [i] : [])), near);
}
