import type { ReactNode } from 'react';
import { Copy, TriangleAlert } from '../icons';
import { useCopy } from '../shell/context';
import { Button, Popover, TextLink } from '../ui';
import type { Found } from './cards';
import { problems } from './found';

type MenuProps = { count: number; title: string; children: (close: () => void) => ReactNode };

export const FoundMenu = ({ count, title, children }: MenuProps) => count > 0 && <Popover label={problems(count)} text={problems(count)} title={title} icon={TriangleAlert} bad wide>{children}</Popover>;

type FoundProps = { found: Found[]; old?: string; ask?: { label: string; text: string } | null; labelOf: (cell: string) => string; see: (cell: string) => void };

export function FoundList({ found, old, ask, labelOf, see }: FoundProps) {
  const copy = useCopy();
  if (!found.length) return null;
  return (
    <>
      {old && <p className="fb-found-old">{old}</p>}
      <ul className="fb-found-list">
        {found.map((f, i) => {
          const cell = f.cells?.find(labelOf);
          return (
            <li key={`${i}|${f.text}`}>
              <p>{f.text}</p>
              {cell && <TextLink onClick={() => see(cell)}>See {labelOf(cell)}</TextLink>}
            </li>
          );
        })}
      </ul>
      {ask && (
        <div className="fb-side-do">
          <Button icon={Copy} onClick={() => void copy(ask.text)}>{ask.label}</Button>
        </div>
      )}
    </>
  );
}
