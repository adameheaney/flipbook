export type Inline = { kind: 'text' | 'strong' | 'em' | 'code'; text: string } | { kind: 'link'; text: string; href: string };
export type Item = { inline: Inline[]; depth: number; n?: number };
export type Block = { kind: 'p'; inline: Inline[] } | { kind: 'h'; inline: Inline[] } | { kind: 'ul' | 'ol'; items: Item[] } | { kind: 'pre'; text: string };

const INLINE = /`([^`\n]+)`|\*\*(\S(?:[^*]*\S)?)\*\*|(?<![\w*])\*(\S(?:[^*]*\S)?)\*(?![\w*])|(?<![\w_])_(\S(?:[^_]*\S)?)_(?![\w_])|\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g;
const ITEM = /^(\s*)(?:[-*+]|(\d{1,9})[.)])\s+(.*)$/;
const HEAD = /^#{1,6}\s+(.*?)(?:\s+#+)?\s*$/;
const FENCE = /^\s*(```|~~~)/;
const TABLE = /^\s*\|/;

export function inlineOf(text: string): Inline[] {
  const out: Inline[] = [];
  let at = 0;
  for (const m of text.matchAll(INLINE)) {
    if (m.index > at) out.push({ kind: 'text', text: text.slice(at, m.index) });
    if (m[1] !== undefined) out.push({ kind: 'code', text: m[1] });
    else if (m[2] !== undefined) out.push({ kind: 'strong', text: m[2] });
    else if (m[5] !== undefined) out.push({ kind: 'link', text: m[5], href: m[6] });
    else out.push({ kind: 'em', text: m[3] ?? m[4] });
    at = m.index + m[0].length;
  }
  if (at < text.length) out.push({ kind: 'text', text: text.slice(at) });
  return out;
}

export function blocksOf(text: string): Block[] {
  const out: Block[] = [];
  let words: string[] = [];
  let rows: string[] = [];
  let list = null as { kind: 'ul' | 'ol'; items: { text: string; depth: number; n?: number }[] } | null;
  let code: { mark: string; lines: string[] } | null = null;
  let indents: number[] = [];
  const end = () => {
    if (words.length) out.push({ kind: 'p', inline: inlineOf(words.join(' ')) });
    if (rows.length) out.push({ kind: 'pre', text: rows.join('\n') });
    if (list) out.push({ kind: list.kind, items: list.items.map(({ text, ...rest }) => ({ ...rest, inline: inlineOf(text) })) });
    words = [];
    rows = [];
    list = null;
  };
  const depthAt = (indent: number) => {
    while (indents.length && indents.at(-1)! > indent) indents.pop();
    if (indents.at(-1) !== indent) indents.push(indent);
    return indents.length - 1;
  };
  for (const line of text.replace(/\r\n?/g, '\n').split('\n')) {
    const fence = FENCE.exec(line)?.[1];
    if (code) {
      if (fence === code.mark) {
        out.push({ kind: 'pre', text: code.lines.join('\n') });
        code = null;
      } else code.lines.push(line);
      continue;
    }
    if (fence) {
      end();
      code = { mark: fence, lines: [] };
      continue;
    }
    const head = HEAD.exec(line);
    const item = ITEM.exec(line);
    if (!line.trim()) end();
    else if (head) {
      end();
      indents = [];
      out.push({ kind: 'h', inline: inlineOf(head[1]) });
    } else if (item) {
      const kind = item[2] ? 'ol' : 'ul';
      if (list?.kind !== kind) {
        end();
        list = { kind, items: [] };
      }
      list!.items.push({ text: item[3], depth: depthAt(item[1].replaceAll('\t', '    ').length), ...(item[2] ? { n: Number(item[2]) } : {}) });
    } else if (TABLE.test(line)) {
      if (!rows.length) end();
      rows.push(line.trim());
    } else if (list) list.items.at(-1)!.text += ` ${line.trim()}`;
    else {
      if (rows.length) end();
      if (!/^\s/.test(line)) indents = [];
      words.push(line.trim());
    }
  }
  end();
  if (code) out.push({ kind: 'pre', text: code.lines.join('\n') });
  return out;
}
