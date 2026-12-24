import type { ReactNode } from 'react';
import { Button } from './Button';
import Badge from './Badge';

export interface CardProps {
  title: string;
  status?: 'open' | 'done';
  children?: ReactNode;
  onOpen?: () => void;
}

export function Card({ title, status = 'open', children, onOpen }: CardProps) {
  return (
    <article className="rounded-card border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm">
      <header className="mb-3 flex items-center justify-between gap-3">
        <h3 className="text-base font-semibold text-ink">{title}</h3>
        <Badge tone={status === 'done' ? 'success' : 'neutral'}>{status === 'done' ? 'Done' : 'Open'}</Badge>
      </header>
      <div className="text-sm text-gray-600">{children}</div>
      <Button variant="secondary" size="sm" className="mt-4" onClick={onOpen}>Open task</Button>
    </article>
  );
}
