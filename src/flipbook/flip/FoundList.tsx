import { createContext, use } from 'react';
import { Copy, TriangleAlert } from '../icons';
import { useCopy } from '../shell/context';
import { Button, TextLink } from '../ui';
import type { Found } from './cards';
import { problems } from './found';

export const PanelContext = createContext<(part: string) => void>(() => {});

export function FoundButton({ count }: { count: number }) {
  const show = use(PanelContext);
  if (!count) return null;
  return (
    <button type="button" className="fb-found" onClick={() => show('found')}>
      <TriangleAlert aria-hidden />
      {problems(count)}
    </button>
  );
}

type FoundProps = { found: Found[]; old?: string; ask?: { label: string; text: string } | null; labelOf: (cell: string) => string; see: (cell: string) => void };

export function FoundList({ found, old, ask, labelOf, see }: FoundProps) {
  const copy = useCopy();
  if (!found.length) return null;
  return (
    <section data-part="found" tabIndex={-1}>
      <h3>The checks found {problems(found.length)}</h3>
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
    </section>
  );
}
