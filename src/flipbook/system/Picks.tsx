import { useId } from 'react';
import type { ReactNode } from 'react';

export const MANY = 12;

export function Choice({ title, line, children }: { title: string; line?: ReactNode; children?: ReactNode }) {
  return (
    <div className="fb-pick-switch">
      <div>
        <b>{title}</b>
        {line && <small>{line}</small>}
      </div>
      {children}
    </div>
  );
}

export function Tick({ title, note, on, onChange }: { title: string; note?: string; on: boolean; onChange: () => void }) {
  const id = useId();
  return (
    <label className="fb-pick">
      <input type="checkbox" checked={on} aria-labelledby={id} aria-describedby={note ? `${id}-note` : undefined} onChange={onChange} />
      <span>
        <b id={id}>{title}</b>
        {note && <small id={`${id}-note`}>{note}</small>}
      </span>
    </label>
  );
}
