import type { ReactNode } from 'react';
import type { Icon } from './Button';

type RowProps = { title: string; note?: string; icon?: Icon; face?: ReactNode; end?: ReactNode; action?: ReactNode; current?: boolean; disabled?: boolean; href?: string; onClick?: () => void };

export function Row({ title, note, icon: Face, face, end, action, current, disabled, href, onClick }: RowProps) {
  const front = Face ? <Face aria-hidden /> : face;
  const inside = (
    <>
      {front && <span className="fb-row-face">{front}</span>}
      <span className="fb-row-text">
        <b>{title}</b>
        {note && <small>{note}</small>}
      </span>
      {end}
    </>
  );
  const row =
    href !== undefined && !disabled ? (
      <a className="fb-row" href={href} aria-current={current ? 'page' : undefined} onClick={onClick}>
        {inside}
      </a>
    ) : (
      <button type="button" className="fb-row" aria-current={current || undefined} disabled={disabled} onClick={onClick}>
        {inside}
      </button>
    );
  if (!action) return row;
  return (
    <div className="fb-row-wrap">
      {row}
      <div className="fb-row-action">{action}</div>
    </div>
  );
}
