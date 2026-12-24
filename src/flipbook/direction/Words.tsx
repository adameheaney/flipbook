import type { ReactNode } from 'react';
import { blocksOf, type Inline } from './markdown';

const TAGS = { strong: 'strong', em: 'em', code: 'code' } as const;
const line = (list: Inline[]): ReactNode =>
  list.map((x, i) => {
    if (x.kind === 'text') return x.text;
    if (x.kind === 'link') return <a key={i} className="fb-link" href={x.href} target="_blank" rel="noreferrer noopener">{x.text}</a>;
    const Tag = TAGS[x.kind];
    return <Tag key={i}>{x.text}</Tag>;
  });

export function Words({ text }: { text: string }) {
  return (
    <div className="fb-words" dir="auto">
      {blocksOf(text).map((b, i) => {
        if (b.kind === 'pre') return <pre key={i}>{b.text}</pre>;
        if (b.kind === 'p') return <p key={i}>{line(b.inline)}</p>;
        if (b.kind === 'h') return <h3 key={i}>{line(b.inline)}</h3>;
        const List = b.kind;
        return <List key={i}>{b.items.map((item, n) => <li key={n} value={item.n} style={item.depth ? { marginInlineStart: item.depth * 22 } : undefined}>{line(item.inline)}</li>)}</List>;
      })}
    </div>
  );
}
