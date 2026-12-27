import type { CSSProperties, KeyboardEvent } from 'react';
import { IconButton } from '../ui';
import type { Decision, Kind } from '../../types';
import { Check, Maximize2 } from '../icons';
import { PickMark } from './AgentsPick';
import { NOW, inQuestion, type Card, type Example } from './cards';
import { Canvas, type Aim } from './Canvas';
import { Thumb } from './Design';

type BoardProps = {
  cards: Card[];
  at: string;
  kind: Kind;
  name: string;
  tokens: string;
  paper: 'light' | 'dark';
  example: string;
  examples: Example[];
  questions: Decision[];
  question?: Decision;
  spot: boolean;
  chosen: (card: Card) => boolean;
  best: (id: string) => boolean;
  aim: Aim;
  varsOf: (card: Card) => Record<string, string>;
  select: (id: string) => void;
  open: (id: string) => void;
  focus: (id: string) => void;
  pick?: (id: string) => void;
};

const Tag = ({ card, chosen, best }: { card: Card; chosen: boolean; best: boolean }) => (
  <i data-ok={chosen || undefined}>
    {chosen && <Check aria-hidden />}
    {best && <PickMark />}
    {card.tag}
  </i>
);

export function Board({ cards, at, kind, name, tokens, paper, example, examples, questions, question, spot, chosen, best, aim, varsOf, select, open, focus, pick }: BoardProps) {
  const base = { kind, name, tokens, paper };
  const zoomTo = (e: KeyboardEvent, id: string) => {
    if (e.key !== 'Enter' || id !== at) return;
    e.preventDefault();
    open(id);
  };
  const acts = (card: Card) => (
    <span className="fb-frame-acts">
      <IconButton label={`Focus on ${card.tag}`} icon={Maximize2} onClick={() => focus(card.id)} />
      {pick && card.id !== NOW && card.state === 'ready' && !card.away && <IconButton label={chosen(card) ? `Clear ${card.tag}` : `Pick ${card.tag}`} icon={Check} data-picked={chosen(card) || undefined} onClick={(e) => e.detail < 2 && pick(card.id)} />}
    </span>
  );
  const frame = (card: Card, tall: number, note: string, part?: string) => (
    <article key={card.id} className="fb-frame" data-aim={card.id} data-on={card.id === at || undefined} data-away={card.away || undefined}>
      <header className="fb-frame-label">
        <Tag card={card} chosen={chosen(card)} best={best(card.id)} />
        <b>{card.name}</b>
        {note && <small>{note}</small>}
        {acts(card)}
      </header>
      <button type="button" aria-label={`${card.tag}, ${card.name}${best(card.id) ? ', your agent’s pick' : ''}`} aria-pressed={card.id === at} style={{ height: tall }} onClick={() => select(card.id)} onDoubleClick={() => open(card.id)} onKeyDown={(e) => zoomTo(e, card.id)}>
        <Thumb {...base} card={card} vars={varsOf(card)} example={example} part={part} spot={spot ? part : undefined} />
      </button>
    </article>
  );
  if (questions.length) {
    const now = cards.find((c) => c.id === NOW);
    return (
      <Canvas aim={aim} first={question ? `q${question.n}` : 'all'}>
        <div className="fb-topics">
          {questions.map((q) => (
            <section key={q.n} data-aim={`q${q.n}`} data-on={q === question || undefined}>
              <h2>
                <i>{q.n}</i>
                {q.question || q.name}
              </h2>
              <div className="fb-frames">{inQuestion(cards, q).filter((c) => c.id !== NOW).map((c) => frame(c, 560, '', q.part))}</div>
            </section>
          ))}
          {now && (
            <section>
              <h2>What you have now</h2>
              <div className="fb-frames">{frame({ ...now, name: 'Approved' }, 560, '')}</div>
            </section>
          )}
        </div>
      </Canvas>
    );
  }
  if (kind !== 'component') {
    return (
      <Canvas aim={aim} first="all">
        <div className="fb-frames" style={{ '--fb-cols': cards.length === 4 ? 2 : Math.min(3, cards.length) } as CSSProperties}>{cards.map((c) => frame(c, 760, c.away === 'dismissed' ? 'Dismissed' : ''))}</div>
      </Canvas>
    );
  }
  return (
    <Canvas aim={aim} first="all">
      <div className="fb-matrix" style={{ '--fb-cols': cards.length } as CSSProperties}>
        <span />
        {cards.map((c) => (
          <header key={c.id} className="fb-frame-label" data-near={c.id} data-on={c.id === at || undefined}>
            <div>
              <button type="button" aria-label={`${c.tag}, ${c.name}${best(c.id) ? ', your agent’s pick' : ''}`} title={best(c.id) ? 'Your agent’s pick' : undefined} aria-pressed={c.id === at} onClick={() => select(c.id)} onKeyDown={(e) => zoomTo(e, c.id)}>
                <Tag card={c} chosen={chosen(c)} best={best(c.id)} />
                <b>{c.name}</b>
              </button>
              {acts(c)}
            </div>
          </header>
        ))}
        {(examples.length ? examples : [{ id: '', label: 'As it comes', about: '' }]).map((x, i) => (
          <div key={x.id} className="fb-matrix-row" data-aim={`row${i + 1}`}>
            <h3>
              <span>
                {i < 9 && <i>{i + 1}</i>}
                {x.label}
              </span>
            </h3>
            {cards.map((c) => (
              <div key={c.id} className="fb-cell" data-aim={i ? undefined : c.id} data-on={c.id === at || undefined} data-away={c.away || undefined} onClick={() => select(c.id)} onDoubleClick={() => open(`row${i + 1}`)}>
                <Thumb {...base} card={c} vars={varsOf(c)} example={x.id} />
              </div>
            ))}
          </div>
        ))}
      </div>
    </Canvas>
  );
}
