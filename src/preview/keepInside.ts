import { keepScrollInside } from './scrollInside.ts';

export function keepInside(doc: Document, lead?: (to: string) => void) {
  if (doc.defaultView) keepScrollInside(doc.defaultView);
  const stayPut = (e: Event) => {
    const link = (e.target as Element | null)?.closest?.('a[href]');
    if (!link) return;
    e.preventDefault();
    const href = link.getAttribute('href') || '';
    if (e.type !== 'click' || !href) return;
    if (!href.startsWith('#')) {
      if (!lead) return;
      let stopped = false;
      e.preventDefault = () => void (stopped = true);
      setTimeout(() => stopped || lead(href));
      return;
    }
    if (href.length < 2) return;
    doc.getElementById(href.slice(1))?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  };
  doc.addEventListener('click', stayPut, true);
  doc.addEventListener('auxclick', stayPut, true);
  doc.addEventListener('submit', (e) => e.preventDefault(), true);
}
