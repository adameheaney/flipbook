import { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { to } from '../pages';
import { REPO } from '../release';
import { Page } from '../shared/Page';
import { DOCS, type DocId } from './content';
import { Body, Options, Turn } from './Parts';
import './docs.css';

export function Docs({ id }: { id: DocId }) {
  const [open, setOpen] = useState(false);
  const list = useRef<HTMLElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const leave = (e: PointerEvent) => !list.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('pointerdown', leave);
    return () => document.removeEventListener('pointerdown', leave);
  }, [open]);
  const escape = () => {
    if (!open) return;
    setOpen(false);
    button.current?.focus();
  };
  const at = DOCS.find((d) => d.id === id)!;
  const [name, file] = at.more;
  return (
    <Page now={id}>
      <div className="site-in site-side">
        <nav ref={list} aria-label="Documentation" data-part="pages" data-open={open || undefined} onKeyDown={(e) => e.key === 'Escape' && escape()} onBlur={(e) => e.relatedTarget && !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}>
          <button ref={button} type="button" aria-label={`Pages: ${at.title}`} aria-expanded={open} onClick={() => setOpen(!open)}>{at.title}<ChevronDown aria-hidden /></button>
          <ul>
            {DOCS.map((d) => (
              <li key={d.id}>
                <a href={to(d.id)} aria-current={d === at ? 'page' : undefined}>{d.title}</a>
                {d === at && <ul>{d.sections.map((s) => <li key={s.id}><a href={`#${s.id}`}>{s.title}</a></li>)}</ul>}
              </li>
            ))}
          </ul>
        </nav>
        <article data-part="article">
          <h1>{at.title}</h1>
          <p>{at.lead}</p>
          {at.sections.map((s) => (
            <section key={s.id} id={s.id}>
              <h2>{s.title}</h2>
              <div className="site-text"><Body body={s.body} />{s.options !== undefined && <Options pick={s.options} />}</div>
            </section>
          ))}
          <p className="site-more">More detail on GitHub: <a href={`${REPO}/blob/main/docs/${file}`}>{name}</a></p>
          <Turn at={at} />
        </article>
      </div>
    </Page>
  );
}
