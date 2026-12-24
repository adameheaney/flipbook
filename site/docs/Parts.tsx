import { useState, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight, Check, Copy, ThumbsUp } from 'lucide-react';
import { to } from '../pages';
import { REPO } from '../release';
import { DOCS, type Block, type Doc } from './content';

const LINKS: Record<string, string> = { download: to('download'), changelog: to('changelog'), issues: `${REPO}/issues` };

const words = (text: string): ReactNode[] =>
  text.split(/(\*\*.+?\*\*|`.+?`|\[.+?\]\(\w+\))/).map((part, n) => {
    if (part.startsWith('**')) return <b key={n}>{part.slice(2, -2)}</b>;
    if (part.startsWith('`')) return <code key={n}>{part.slice(1, -1)}</code>;
    const [, name, where] = /^\[(.+)\]\((\w+)\)$/.exec(part) ?? [];
    return name ? <a key={n} href={LINKS[where]}>{name}</a> : part;
  });

function Request({ text }: { text: string }) {
  const [copied, setCopied] = useState<boolean>();
  const copy = () => navigator.clipboard.writeText(text).then(() => setCopied(true), () => setCopied(false));
  return (
    <div className="site-request">
      <p>{text}</p>
      <button type="button" onClick={() => void copy()}>{copied ? <Check aria-hidden /> : <Copy aria-hidden />}{copied ? 'Copied' : copied === false ? 'Try again' : 'Copy'}</button>
    </div>
  );
}

export const Body = ({ body }: { body: Block[] }) => (
  <>
    {body.map((b, n) => {
      if (typeof b === 'string') return <p key={n}>{words(b)}</p>;
      if ('ask' in b) return <Request key={n} text={b.ask} />;
      if ('keys' in b) return <dl key={n} className="site-keys">{b.keys.map(([key, what]) => <div key={key}><dt><kbd>{key}</kbd></dt><dd>{what}</dd></div>)}</dl>;
      return <ul key={n}>{b.list.map((x) => <li key={x}>{words(x)}</li>)}</ul>;
    })}
  </>
);

export const Options = ({ pick }: { pick: number }) => (
  <div className="site-options" aria-hidden="true">
    {['A', 'B', 'C'].map((o, n) => <div key={o} data-on={n === pick || undefined} data-look={o}><div><i /><i /><i /></div><p>{o}{n === pick && <ThumbsUp />}</p></div>)}
  </div>
);

export function Turn({ at }: { at: Doc }) {
  const n = DOCS.indexOf(at);
  const [before, after] = [DOCS[n - 1], DOCS[n + 1]];
  return (
    <nav className="site-turn" aria-label="Next and previous page" data-part="next">
      {before && <a href={to(before.id)}><ArrowLeft aria-hidden />{before.title}</a>}
      {after && <a href={to(after.id)} data-next>{after.title}<ArrowRight aria-hidden /></a>}
    </nav>
  );
}
