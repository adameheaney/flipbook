import type { ReactNode } from 'react';

export const Head = ({ title, children }: { title: string; children?: ReactNode }) => (
  <header>
    <h2>{title}</h2>
    {children}
  </header>
);

export const Group = ({ title, count, children }: { title?: string; count?: number; children: ReactNode }) => (
  <section>
    {title && (
      <h3>
        {title}
        {count !== undefined && <span>{count}</span>}
      </h3>
    )}
    <div>{children}</div>
  </section>
);

export const None = ({ children }: { children: ReactNode }) => <p className="fb-list-none">{children}</p>;
