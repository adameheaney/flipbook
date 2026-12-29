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

type Watch = { observer: IntersectionObserver; seen: Map<Element, Set<(here: boolean) => void>> };
const watches = new WeakMap<object, Map<string, Watch>>();

export function watchView(el: Element, onView: (here: boolean) => void, { root = null, rootMargin = '0px', scrollMargin = '0px' }: { root?: Element | Document | null; rootMargin?: string; scrollMargin?: string } = {}): () => void {
  if (typeof IntersectionObserver === 'undefined') return () => {};
  const at = root ?? el.ownerDocument;
  const margins = watches.get(at) ?? new Map<string, Watch>();
  watches.set(at, margins);
  const key = `${rootMargin}|${scrollMargin}`;
  let watch = margins.get(key);
  if (!watch) {
    const seen: Watch['seen'] = new Map();
    const observer = new IntersectionObserver((entries) => {
      const last = new Map(entries.map((entry) => [entry.target, entry.isIntersecting]));
      for (const [target, here] of last) for (const tell of [...(seen.get(target) ?? [])]) tell(here);
    }, { root, rootMargin, scrollMargin } as IntersectionObserverInit);
    watch = { observer, seen };
    margins.set(key, watch);
  }
  const { observer, seen } = watch;
  const tells = seen.get(el) ?? new Set();
  if (tells.size) observer.unobserve(el);
  seen.set(el, tells.add(onView));
  observer.observe(el);
  return () => {
    if (!tells.delete(onView) || tells.size) return;
    seen.delete(el);
    observer.unobserve(el);
    if (seen.size) return;
    observer.disconnect();
    if (margins.get(key)?.observer === observer) margins.delete(key);
  };
}

export const watchFar = (el: Element, onFar: (far: boolean) => void): (() => void) => watchView(el, (here) => onFar(!here), { root: scrollRootOf(el), rootMargin: FAR_MARGIN });
