import { LAYOUT_CHANGED } from './canvasEvents.ts';

export const FAR_MARGIN = '150%';

export const scrolls = (overflowX: string, overflowY: string) => /auto|scroll/.test(`${overflowX} ${overflowY}`);

let roots = new WeakMap<Element, Element | null>();
const watched = new WeakSet<Window>();

function resetOn(view: Window | null) {
  if (!view || watched.has(view)) return;
  watched.add(view);
  const reset = () => void (roots = new WeakMap());
  view.addEventListener('resize', reset);
  view.addEventListener(LAYOUT_CHANGED, reset);
}

export function scrollRootOf(el: Element): Element | null {
  const doc = el.ownerDocument;
  const view = doc.defaultView;
  resetOn(view);
  const walked: Element[] = [];
  let found: Element | null = null;
  for (let n = el.parentElement; n && n !== doc.body && n !== doc.documentElement; n = n.parentElement) {
    const known = roots.get(n);
    if (known !== undefined) {
      found = known;
      break;
    }
    walked.push(n);
    const s = view?.getComputedStyle(n);
    if (s && scrolls(s.overflowX, s.overflowY)) {
      found = n;
      break;
    }
  }
  for (const n of walked) roots.set(n, found);
  return found;
}

export function outerScrollRootOf(el: Element): Element | null {
  let outer: Element | null = null;
  for (let n = scrollRootOf(el); n; n = scrollRootOf(n)) outer = n;
  return outer;
}

export const nearOptions = (el: Element, margin: number): IntersectionObserverInit & { scrollMargin: string } => ({ root: outerScrollRootOf(el), rootMargin: `${margin}px`, scrollMargin: `${margin}px` });

export function watchFar(el: Element, onFar: (far: boolean) => void): () => void {
  if (typeof IntersectionObserver === 'undefined') return () => {};
  const observer = new IntersectionObserver(
    (entries) => {
      const last = entries[entries.length - 1];
      if (last) onFar(!last.isIntersecting);
    },
    { root: scrollRootOf(el), rootMargin: FAR_MARGIN },
  );
  observer.observe(el);
  return () => observer.disconnect();
}
