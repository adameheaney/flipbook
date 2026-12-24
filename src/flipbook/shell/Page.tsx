import type { ReactNode } from 'react';
import { PanelLeft } from '../icons';
import { IconButton } from '../ui';

type HeadProps = { title: string; about?: string; record?: ReactNode; notice?: ReactNode; menu?: ReactNode; found?: ReactNode; tools?: ReactNode; onList?: () => void };

export const PageHead = ({ title, about, record, notice, menu, found, tools, onList }: HeadProps) => {
  const head = (
    <header className="fb-page-head">
      {onList && <IconButton label="Show the list" icon={PanelLeft} onClick={onList} />}
      <h1>{title}</h1>
      {menu}
      {found}
      <p>{about}</p>
      {tools}
    </header>
  );
  return record === undefined && notice === undefined ? head : <div>{head}{record}{notice}</div>;
};
