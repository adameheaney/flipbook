import { Wordmark } from './letters';
import './FlipbookSymbol.css';

export type FlipbookSymbolProps = {
  view?: 'logo' | 'symbol' | 'icons';
};

export function Mark({ tiny = false }: { tiny?: boolean }) {
  if (tiny) {
    return (
      <svg className="ds-flipbook-symbol-mark" viewBox="0 0 16 16" data-tiny role="img" aria-label="Flipbook">
        <path d="M0 5H2V14H11V16H0Z" data-tone="ink" />
        <path d="M3 0H13L16 3V13H3Z" data-tone="turning" />
        <path d="M5 8.6Q6.5 5.6 8 8.6M11 8.6Q12.5 5.6 14 8.6" data-tone="smile" />
      </svg>
    );
  }
  return (
    <svg className="ds-flipbook-symbol-mark" viewBox="0 1 100 100" role="img" aria-label="Flipbook">
      <g transform="rotate(-9 50 50)">
        <path d="M6 26H76V96H6Z" data-tone="ink" />
      </g>
      <g transform="rotate(5 50 50)">
        <path d="M25 6H77L95 24V76H25Z" data-tone="turning" data-front />
        <path d="M40.2 53.5Q48.2 42 56.2 53.5" data-tone="smile" />
        <path d="M65.8 53.5Q73.8 42 81.8 53.5" data-tone="smile" />
      </g>
    </svg>
  );
}

export function FlipbookSymbol({ view = 'logo' }: FlipbookSymbolProps) {
  if (view === 'icons') {
    return (
      <div className="ds-flipbook-symbol" data-view="icons" data-part="icons">
        {['paper', 'ink', 'pink'].map((ground) => (
          <span key={ground} className="ds-flipbook-symbol-tile" data-ground={ground}>
            <Mark />
          </span>
        ))}
        {['large', 'medium', 'small'].map((size) => (
          <span key={size} className="ds-flipbook-symbol-size" data-size={size}>
            <Mark tiny={size !== 'large'} />
          </span>
        ))}
      </div>
    );
  }
  return (
    <div className="ds-flipbook-symbol" data-view={view} data-part={view}>
      <Mark />
      {view === 'logo' && <Wordmark />}
    </div>
  );
}
