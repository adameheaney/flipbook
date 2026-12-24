import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { MouseEvent } from 'react';
import { Note } from '../ui';
import { useTools } from './context';
import { MOVES, PAIR, clicksOf, nextMove, type Move } from './flippyMoves';
import { TRICKS, perform, type TrickName } from './tricks';

const isTrick = (move: string | undefined): move is TrickName => !!move && move in TRICKS;

export function Flippy() {
  const { cheer } = useTools();
  const cheers = useSyncExternalStore(cheer.subscribe, cheer.get);
  const [{ move, turn }, setDoing] = useState<{ move?: Move | 'whirl'; turn: number }>({ turn: 0 });
  const box = useRef<HTMLButtonElement>(null);
  const done = useRef<Move[]>([]);
  const clicks = useRef<number[]>([]);
  const seen = useRef(cheers);
  const act = (next: Move | 'whirl') => setDoing((now) => ({ move: next, turn: now.turn + 1 }));
  useEffect(() => {
    if (cheers === seen.current) return;
    seen.current = cheers;
    act('bump');
  }, [cheers]);
  useLayoutEffect(() => {
    const note = box.current?.querySelector('svg');
    if (note && isTrick(move) && !matchMedia('(prefers-reduced-motion: reduce)').matches) perform(note, move);
  }, [move, turn]);
  const play = (e: MouseEvent) => {
    const now = clicksOf(clicks.current, performance.now());
    clicks.current = now.clicks;
    if (now.whirl) return act('whirl');
    const booky = (e.target as Element).closest("[data-who='booky']");
    const next = nextMove(done.current, booky ? PAIR : MOVES);
    done.current = [...done.current, next].slice(-MOVES.length);
    act(next);
  };
  return (
    <button ref={box} type="button" className="fb-flippy" title="Flippy and Booky" aria-label="Play with Flippy and Booky" onClick={play}>
      <Note key={turn} pair move={isTrick(move) ? undefined : move} />
    </button>
  );
}
