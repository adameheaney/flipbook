import { useEffect, useRef, useState } from 'react';
import { designIn } from '../../designs/client';
import type { Kind } from '../../types';
import type { Card } from './cards';
import { Sheet } from './Design';

type PairProps = { cards: Card[]; kind: Kind; name: string; tokens: string; example: string; paper: 'light' | 'dark'; width: number; epoch: number; over: boolean };

export function Pair({ cards, kind, name, tokens, example, paper, width, epoch, over }: PairProps) {
  const box = useRef<HTMLDivElement>(null);
  const [grow, setGrow] = useState(1);
  const leader = useRef(1);
  useEffect(() => {
    const designs = () => [...box.current!.querySelectorAll('.fb-half')].map((half) => designIn(half.querySelector('iframe')));
    let heard: (ReturnType<typeof designs>[number])[] = [];
    let off: (() => void)[] = [];
    const listen = () => {
      const now = designs();
      if (now.length === heard.length && now.every((d, i) => d === heard[i])) return;
      off.forEach((stop) => stop());
      heard = now;
      off = now.flatMap((design, i) => (design ? [design.onScroll((top) => i === leader.current && heard.forEach((other, n) => n !== i && other?.scrollTo(top)))] : []));
    };
    listen();
    const changes = new MutationObserver(listen);
    changes.observe(box.current!, { subtree: true, childList: true, attributeFilter: ['data-wait'] });
    return () => {
      changes.disconnect();
      off.forEach((stop) => stop());
    };
  }, []);
  const most = width && width < 1000 ? (over ? width : width * 2 + 16) : undefined;
  return (
    <div ref={box} className="fb-pair" data-over={over || undefined} data-paper={paper} style={most ? { maxInlineSize: most } : undefined}>
      {cards.map((card, i) => (
        <section key={card.id} className="fb-half" aria-label={card.tag} inert={over && i === 0} onPointerEnter={() => (leader.current = i)} onFocusCapture={() => (leader.current = i)}>
          {!over && <h3>{card.tag}</h3>}
          <Sheet card={card} kind={kind} name={name} tokens={tokens} example={example} paper={paper} width={width} epoch={epoch} grow={grow} onGrow={(k) => i === 0 && setGrow(k)} />
        </section>
      ))}
    </div>
  );
}
