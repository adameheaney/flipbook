import type { ReactNode } from 'react';
import { ArrowLeft, PanelLeft } from '../icons';
import { Button, IconButton, SearchField, Segments } from '../ui';
import type { Segment } from '../ui';

type HeadProps = { title: string; line: ReactNode; onList?: () => void; children?: ReactNode };

export const DocHead = ({ title, line, onList, children }: HeadProps) => (
  <header className="fb-doc-head">
    {onList && <IconButton label="Show the list" icon={PanelLeft} onClick={onList} />}
    <div>
      <h1>{title}</h1>
      <p>{line}</p>
    </div>
    {children && <div className="fb-doc-do">{children}</div>}
  </header>
);

type ExploreProps<T extends string> = { from: string; back: () => void; title: string; line: string; find: { label: string; value: string; set: (v: string) => void }; tab: T; tabs: Segment<T>[]; onTab: (id: T) => void; more?: ReactNode; children: ReactNode };

export function Explore<T extends string>({ from, back, title, line, find, tab, tabs, onTab, more, children }: ExploreProps<T>) {
  const finding = Boolean(find.value.trim());
  return (
    <div className="fb-explore">
      <header>
        <Button icon={ArrowLeft} onClick={back}>{from}</Button>
        <h1>{title}</h1>
        <p>{line}</p>
        <div className="fb-explore-tools">
          {tabs.length > 0 && <Segments label={title} value={finding ? ('' as T) : tab} options={tabs} onChange={(id) => { find.set(''); onTab(id); }} />}
          <SearchField label={find.label} value={find.value} onChange={find.set} />
          {more}
        </div>
      </header>
      {children}
    </div>
  );
}
