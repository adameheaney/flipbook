import { useEffect, useRef, useState } from 'react';
import type { Run } from '../../types';
import { Copy } from '../icons';
import { carryOnAsk } from '../shell/asks';
import { useCopy } from '../shell/context';
import { Button, Switch } from '../ui';
import { landed, type Card } from './cards';

export function useComing(cards: Card[], show: (id: string) => void) {
  const [on, set] = useState(false);
  const before = useRef(landed([], cards));
  const latest = useRef(show);
  latest.current = show;
  useEffect(() => {
    const fresh = landed(before.current, cards);
    before.current = landed([], cards);
    if (on && fresh.length) latest.current(fresh.at(-1)!);
  }, [cards, on]);
  return { on, set, left: cards.filter((c) => c.state === 'drawing' && !c.away).length };
}

export function Coming({ coming, quiet, run, cards }: { coming: ReturnType<typeof useComing>; quiet: boolean; run: Run; cards: Card[] }) {
  const copy = useCopy();
  const { on, set, left } = coming;
  if (!left) return null;
  return (
    <section>
      <h3>{quiet ? 'Your agent went quiet' : 'Still being drawn'}</h3>
      <p>{quiet ? `${left} not finished. Check its chat, it may be waiting for you.` : `${left} more on the way.`}</p>
      {quiet && (
        <div className="fb-side-do">
          <Button icon={Copy} onClick={() => void copy(carryOnAsk(run, cards))}>Copy for your agent</Button>
        </div>
      )}
      <div className="fb-side-switch">
        <span>Show each one as it lands</span>
        <Switch label="Show each one as it lands" on={on} onChange={set} />
      </div>
    </section>
  );
}
