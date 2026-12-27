import { useState } from 'react';
import type { ReactNode } from 'react';

const OPEN = 'flipbook.open/';
const kept = (id: string) => {
  try {
    return localStorage.getItem(OPEN + id);
  } catch {
    return null;
  }
};

export function Fold({ id, title, note, start = false, children }: { id: string; title: string; note: string; start?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(() => (kept(id) ?? (start ? '1' : '0')) === '1');
  const toggled = (now: boolean) => {
    if (now === open) return;
    setOpen(now);
    try {
      localStorage.setItem(OPEN + id, now ? '1' : '0');
    } catch {
      return;
    }
  };
  return (
    <details className="fb-aside" open={open} onToggle={(e) => toggled(e.currentTarget.open)}>
      <summary>
        <b>{title}</b>
        <small>{note}</small>
      </summary>
      {children}
    </details>
  );
}
