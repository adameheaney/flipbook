import type { ReactNode } from 'react';

export const Kbd = ({ children }: { children: ReactNode }) => <kbd className="fb-kbd" data-single={String(children).length === 1 || undefined}>{children}</kbd>;

export const Dot = ({ label }: { label: string }) => <i className="fb-dot" role="img" aria-label={label} />;

const Booky = ({ over }: { over?: boolean }) => (
  <g className={over ? 'fb-booky-over' : 'fb-booky-under'}>
    <g data-who="booky">
      <g transform="rotate(-9 50 50)">
        <path d="M6 26H76V96H6Z" className="fb-note-back" />
        <g transform="translate(-20 19)" className="fb-booky-face">
          <g className="fb-note-eyes">
            <path d="M40.2 51H56.2" />
            <path d="M65.8 51H81.8" />
          </g>
        </g>
      </g>
    </g>
  </g>
);

export function Note({ smile = 0, move, asleep, pair, size = 42 }: { smile?: number; move?: string; asleep?: boolean; pair?: boolean; size?: number }) {
  return (
    <svg key={smile} className="fb-note" data-move={move ?? (smile ? 'nod' : undefined)} viewBox="0 1 100 100" width={size} height={size} role="img" aria-label="Flipbook">
      {pair ? <Booky /> : <path d="M6 26H76V96H6Z" transform="rotate(-9 50 50)" className="fb-note-back" />}
      <g data-who="flippy">
        <g transform="rotate(5 50 50)">
          <g className="fb-note-front">
            <path d="M25 6H77L95 24V76H25Z" className="fb-note-sheet" />
            <g className="fb-note-eyes">
              <path d={asleep ? 'M40.2 51H56.2' : 'M40.2 53.5Q48.2 42 56.2 53.5'} />
              <path d={asleep ? 'M65.8 51H81.8' : 'M65.8 53.5Q73.8 42 81.8 53.5'} />
            </g>
          </g>
        </g>
      </g>
      {pair && <Booky over />}
    </svg>
  );
}
