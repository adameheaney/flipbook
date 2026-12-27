import { useEffect, useRef, useState } from 'react';
import { designIn } from '../../designs/client';
import { deviceOf } from '../../devices';
import { isWide } from '../../kinds';
import type { Kind } from '../../types';
import type { Card } from './cards';
import { useCrashes, useFailure } from './Cover';
import { Sheet } from './Design';
import { deckFit } from './fitting';

type PairProps = { cards: Card[]; kind: Kind; name: string; tokens: string; example: string; paper: 'light' | 'dark'; width: number; epoch: number; over: boolean };

const ECHO_MS = 250;

export function Pair({ cards, kind, name, tokens, example, paper, width, epoch, over }: PairProps) {
  const box = useRef<HTMLDivElement>(null);
  const [grow, setGrow] = useState(1);
  const crashed = useCrashes(cards[0].dir).has(example);
  const failed = useFailure(cards[0].dir) || crashed;
  useEffect(() => {
    const designs = () => [...box.current!.querySelectorAll('.fb-half')].map((half) => designIn(half.querySelector('iframe')));
    let heard: (ReturnType<typeof designs>[number])[] = [];
    let off: (() => void)[] = [];
    const quiet = [0, 0];
    const follow = (from: number, top: number) => {
      if (Date.now() < quiet[from]) return;
      quiet[1 - from] = Date.now() + ECHO_MS;
      heard[1 - from]?.scrollTo(top);
    };
    const listen = () => {
      const now = designs();
      if (now.length === heard.length && now.every((d, i) => d === heard[i])) return;
      off.forEach((stop) => stop());
      heard = now;
      off = now.flatMap((design, i) => (design ? [design.onScroll((top) => follow(i, top))] : []));
    };
    listen();
    const changes = new MutationObserver(listen);
    changes.observe(box.current!, { subtree: true, childList: true, attributeFilter: ['data-wait'] });
    return () => {
      changes.disconnect();
      off.forEach((stop) => stop());
    };
  }, []);
  const fit = deckFit(width, over && isWide(kind) ? deviceOf(width).height : 0, !over);
  return (
    <div ref={box} className="fb-pair" data-over={over || undefined} data-paper={paper} style={fit} data-device={fit?.aspectRatio ? '' : undefined}>
      {cards.map((card, i) => (
        <section key={card.id} className="fb-half" aria-label={card.tag} inert={over && i === 0 && !failed}>
          {!over && <h3>{card.tag}</h3>}
          <Sheet card={card} kind={kind} name={name} tokens={tokens} example={example} paper={paper} width={width} epoch={epoch} grow={grow} onGrow={(k) => i === 0 && setGrow(k)} />
        </section>
      ))}
    </div>
  );
}
