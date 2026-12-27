import type { ReactNode } from 'react';
import { PanelLeft } from '../icons';
import { IconButton } from '../ui';

type HeadProps = { title: string; stage?: ReactNode; about?: string; record?: ReactNode; notice?: ReactNode; past?: ReactNode; menu?: ReactNode; found?: ReactNode; tools?: ReactNode; onList?: () => void };

export const PageHead = ({ title, stage, about, record, notice, past, menu, found, tools, onList }: HeadProps) => {
  const head = (
    <header className="fb-page-head">
      {onList && <IconButton label="Show the list" icon={PanelLeft} onClick={onList} />}
      <h1>{title}</h1>
      {stage}
      {past}
      {found}
      <p>{about}</p>
      {(tools || menu) && (
        <div className="fb-tools">
          {tools}
          {menu}
        </div>
      )}
    </header>
  );
  return record === undefined && notice === undefined ? head : <div>{head}{record}{notice}</div>;
};
