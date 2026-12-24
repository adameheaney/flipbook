type Link = Pick<HTMLAnchorElement, 'href' | 'target' | 'click'>;
export type Press = Pick<MouseEvent, 'type' | 'button' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey' | 'preventDefault' | 'stopPropagation'>;

const pageOf = (href: string) => href.split('#')[0];

export function stayInWindow(press: Press, link: Link | null, here: string) {
  if (!link || link.target || pageOf(link.href) !== pageOf(here)) return;
  const middle = press.type === 'auxclick' && press.button === 1;
  const held = press.type === 'click' && (press.ctrlKey || press.metaKey || press.shiftKey || press.altKey);
  if (!middle && !held) return;
  press.preventDefault();
  press.stopPropagation();
  if (held) link.click();
}

export function keepLinksInWindow(doc: Document) {
  const press = (e: MouseEvent) => stayInWindow(e, e.target instanceof Element ? e.target.closest<HTMLAnchorElement>('a[href]') : null, doc.location.href);
  doc.addEventListener('click', press, true);
  doc.addEventListener('auxclick', press, true);
}
