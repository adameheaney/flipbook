import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { Decision, Kind } from '../../types';
import { Check } from '../icons';
import { PickMark } from './AgentsPick';
import type { Card } from './cards';
import { NOW, spokenCard, tagOf } from './cards';
import { Thumb } from './Design';

type StripProps = {
  cards: Card[];
  at: string;
  kind: Kind;
  name: string;
  tokens: string;
  example: string;
  paper: 'light' | 'dark';
  questions: Decision[];
  question?: Decision;
  picked: (n: number) => string;
  chosen: (card: Card) => boolean;
  best: (id: string) => boolean;
  where?: ReactNode;
  label: string;
  title?: string;
  ask: (n: number) => void;
  choose: (id: string) => void;
  children: ReactNode;
  spot?: string;
  comments?: (id: string) => number;
  say?: ReactNode;
};

export function Strip({ cards, at, questions, question, picked, chosen, best, where, label, title, ask, choose, children, comments, say, ...look }: StripProps) {
  const row = useRef<HTMLDivElement>(null);
  const [flipped, setFlipped] = useState('');
  const was = useRef(at);
  useEffect(() => {
    if (was.current === at) return;
    was.current = at;
    const card = cards.find((c) => c.id === at);
    const pressed = row.current?.querySelector('[aria-pressed="true"]');
    setFlipped(card && pressed !== document.activeElement ? `Showing ${spokenCard(card)}` : '');
  }, [at, cards]);
  useEffect(() => {
    const box = row.current?.getBoundingClientRect();
    const card = row.current?.querySelector('[aria-pressed="true"]')?.getBoundingClientRect();
    if (!box || !card) return;
    if (card.left < box.left) row.current!.scrollLeft -= box.left - card.left + 10;
    else if (card.right > box.right) row.current!.scrollLeft += card.right - box.right + 10;
  }, [at]);
  return (
    <footer className="fb-strip">
      {questions.length > 0 && (
        <div className="fb-asks" role="group" aria-label="Questions">
          {questions.map((q) => (
            <button key={q.n} type="button" aria-pressed={q === question} data-picked={picked(q.n) || undefined} onClick={() => ask(q.n)}>
              <i>{picked(q.n) ? <Check aria-hidden /> : q.n}</i>
              {q.name}
              {picked(q.n) && <em>{picked(q.n).toUpperCase()}</em>}
            </button>
          ))}
        </div>
      )}
      {title && <h3>{title}</h3>}
      <p className="fb-strip-say" role="status">{say}</p>
      <span className="fb-toast-heard" role="status">{flipped}</span>
      <div className="fb-strip-row">
        <div className="fb-where">{where}</div>
        <div ref={row} className="fb-cards" role="group" aria-label={label}>
          {cards.map((c) => (
            <button key={c.id} type="button" className="fb-card" aria-pressed={c.id === at} title={best(c.id) ? 'Your agent’s pick' : undefined} aria-label={[spokenCard(c), best(c.id) ? 'your agent’s pick' : '', comments?.(c.id) ? `${comments(c.id)} ${comments(c.id) === 1 ? 'comment' : 'comments'}` : ''].filter(Boolean).join(', ')} data-now={c.id === NOW || undefined} data-away={c.away || undefined} onClick={() => choose(c.id)}>
              <Thumb card={c} part={question?.part} {...look} spot={c.id === NOW ? undefined : look.spot} />
              <span data-ok={chosen(c) || undefined}>
                {chosen(c) && <Check aria-hidden />}
                {best(c.id) && <PickMark />}
                {tagOf(c)}
              </span>
              {Boolean(comments?.(c.id)) && <span className="fb-card-count">{comments!(c.id)}</span>}
            </button>
          ))}
        </div>
        <div className="fb-act">{children}</div>
      </div>
    </footer>
  );
}
