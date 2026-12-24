import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { linkText, type Catalog, type Entry } from '../../directionCatalog';
import { Check, Copy, ExternalLink, Pencil, Plus, RotateCcw, Trash2 } from '../icons';
import { useCopy } from '../shell/context';
import { Button, Dialog } from '../ui';
import { linkOf, saidIn, traitsOf } from './ideas';
import { IdeaPicture } from './Pictures';

export const OutLink = ({ href, children }: { href: string; children?: ReactNode }) => (
  <a className="fb-link fb-out" href={href} target="_blank" rel="noreferrer noopener">
    <ExternalLink aria-hidden />
    {children ?? linkText(href)}
  </a>
);

export function AboutIdea({ entry, catalog }: { entry: Entry; catalog: Catalog }) {
  const [playing, setPlaying] = useState(true);
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    setPlaying(true);
    const stop = setTimeout(() => setPlaying(false), 7600);
    return () => clearTimeout(stop);
  }, [turn]);
  const refs = 'refs' in entry.data ? (entry.data.refs ?? []) : [];
  const link = linkOf(entry);
  return (
    <div className="fb-about">
      <div className="fb-media" role="group" aria-label={entry.name} tabIndex={-1} ref={(el) => el?.setAttribute('autofocus', '')}>
        <span key={turn} aria-hidden="true"><IdeaPicture entry={entry} playing={playing} /></span>
      </div>
      {entry.type === 'pattern' && <Button icon={RotateCcw} onClick={() => setTurn((n) => n + 1)}>Play it again</Button>}
      {entry.line && <p>{entry.line}</p>}
      <ul className="fb-traits">{traitsOf(entry, catalog).map((t) => <li key={t}>{t}</li>)}</ul>
      {link && <OutLink href={link} />}
      <h3>{entry.own ? 'Your notes for your agent' : 'What your agent is told'}</h3>
      {saidIn(entry.data.guidance).map((p, i) => <p key={i}>{p}</p>)}
      {refs.length > 0 && (
        <>
          <h3>Read from</h3>
          {refs.map((r) => <OutLink key={r.url} href={r.url}>{r.title}</OutLink>)}
        </>
      )}
    </div>
  );
}

type Props = { entry: Entry; catalog: Catalog; on: boolean; busy: boolean; toggle: () => void; close: () => void; edit?: () => void; remove?: () => void };

export function IdeaDialog({ entry, catalog, on, busy, toggle, close, edit, remove }: Props) {
  const copy = useCopy();
  return (
    <Dialog
      open
      title={entry.name}
      onClose={close}
      actions={
        <>
          {remove && <Button look="danger" icon={Trash2} onClick={remove}>Delete</Button>}
          {edit && <Button icon={Pencil} onClick={edit}>Edit</Button>}
          <Button icon={Copy} onClick={() => void copy(`Use Flipbook: use the ${entry.type} ${entry.name} (${entry.id}) in my next design round.`)}>Copy for your agent</Button>
          <Button look="main" icon={on ? Check : Plus} busy={busy} aria-pressed={on} onClick={toggle}>{on ? 'On your board' : 'Add to your board'}</Button>
        </>
      }
    >
      <AboutIdea entry={entry} catalog={catalog} />
    </Dialog>
  );
}
