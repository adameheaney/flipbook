import type { CSSProperties } from 'react';
import type { Run } from '../../types';
import { Blank } from '../flip/Design';
import type { Card } from '../flip/cards';
import { Check } from '../icons';
import { valuesOf, variantIn } from '../tokens/options';
import type { Token } from '../../types';
import { lookOf } from './look';

type Intro = { name: string; words: string };
type LookProps = { run: Run; id: string; flat: Token[]; intro: Intro };

export function LookSheet({ run, id, flat, intro }: LookProps) {
  const look = lookOf(valuesOf(run, variantIn(run, [], id), flat, 'light'));
  const style = Object.fromEntries(Object.entries(look).map(([k, v]) => [`--fb-look-${k}`, v])) as CSSProperties;
  return (
    <div className="fb-look" style={style}>
      <div>
        <h2>{intro.name || 'Good type needs air'}</h2>
        <p>{intro.words || 'A page is easier to finish when it is easy to start. This is how your words would look.'}</p>
        <div className="fb-look-row">
          <span className="fb-look-btn">Get started</span>
          <span className="fb-look-btn" data-quiet="">Not now</span>
        </div>
      </div>
      <div className="fb-look-kit">
        <div className="fb-look-inks">
          {['bg', 'surface', 'text', 'accent'].map((x) => <i key={x} style={{ background: `var(--fb-look-${x})` }} />)}
        </div>
        <div className="fb-look-card">
          <small>Email</small>
          <span className="fb-look-field">you@example.com</span>
          <span className="fb-look-check">
            <i><Check aria-hidden /></i>Keep me signed in
          </span>
        </div>
        <div className="fb-look-type">
          <b>Aa</b>
          <span>
            Headings<small>and the words under them</small>
          </span>
        </div>
      </div>
    </div>
  );
}

export function LookFrames({ cards, at, onPick, ...look }: Omit<LookProps, 'id'> & { cards: Card[]; at: Card; onPick: (id: string) => void }) {
  return (
    <div className="fb-look-frames" role="group" aria-label="Looks">
      {cards.map((c) => (
        <button key={c.id} type="button" className="fb-card" aria-pressed={c.id === at.id} aria-label={c.state === 'ready' ? `${c.tag}, ${c.name}` : `${c.tag}, not ready`} disabled={c.state !== 'ready'} onClick={() => onPick(c.id)}>
          <div className="fb-thumb" aria-hidden="true">{c.state === 'ready' ? <LookSheet {...look} id={c.id} /> : <Blank card={c} />}</div>
          <span>{c.tag}</span>
        </button>
      ))}
      <p>
        <b>{at.name}</b>
        {at.idea}
      </p>
    </div>
  );
}
