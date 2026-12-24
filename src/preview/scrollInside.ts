type Align = ScrollLogicalPosition;
type Span = [from: number, to: number];

export function shiftFor([from, to]: Span, [start, end]: Span, align: Align): number {
  if (align === 'start') return from - start;
  if (align === 'end') return to - end;
  if (align === 'center') return (from + to - start - end) / 2;
  if (from < start === to > end) return 0;
  const bigger = to - from > end - start;
  return from < start !== bigger ? from - start : to - end;
}

const FLIPPED: Record<Align, Align> = { start: 'end', end: 'start', center: 'center', nearest: 'nearest' };
const px = (value: string) => parseFloat(value) || 0;
const pad = (value: string, size: number) => (value.endsWith('%') ? (px(value) * size) / 100 : px(value));

export function held(by: number, now: number, room: number, backwards: boolean): number {
  if (!by) return 0;
  return Math.min(backwards ? 0 : room, Math.max(backwards ? -room : 0, now + by)) - now;
}
const above = (el: Element): Element | null => el.assignedSlot ?? el.parentElement ?? (el.getRootNode() as ShadowRoot).host ?? null;

export function scrollInside(el: Element, how?: boolean | ScrollIntoViewOptions) {
  const doc = el.ownerDocument;
  const win = doc.defaultView;
  if (!win || !el.getClientRects().length) return;
  const { block = 'start', inline = 'nearest', behavior } = typeof how === 'object' && how ? how : { block: how === false ? 'end' : 'start' } as ScrollIntoViewOptions;
  const own = win.getComputedStyle(el);
  const across = own.direction === 'rtl' ? FLIPPED[inline] : inline;
  const box = el.getBoundingClientRect();
  let tall: Span = [box.top - px(own.scrollMarginTop), box.bottom + px(own.scrollMarginBottom)];
  let wide: Span = [box.left - px(own.scrollMarginLeft), box.right + px(own.scrollMarginRight)];

  const move = (on: Element, top: number, left: number, zoom: number) => {
    const css = win.getComputedStyle(on);
    const down: Span = [top + pad(css.scrollPaddingTop, on.clientHeight) * zoom, top + (on.clientHeight - pad(css.scrollPaddingBottom, on.clientHeight)) * zoom];
    const along: Span = [left + pad(css.scrollPaddingLeft, on.clientWidth) * zoom, left + (on.clientWidth - pad(css.scrollPaddingRight, on.clientWidth)) * zoom];
    const flex = css.display.includes('flex') ? css.flexDirection : '';
    const leftward = (css.direction === 'rtl') !== (flex === 'row-reverse');
    const y = held(shiftFor(tall, down, block) / zoom, on.scrollTop, on.scrollHeight - on.clientHeight, flex === 'column-reverse');
    const x = held(shiftFor(wide, along, across) / zoom, on.scrollLeft, on.scrollWidth - on.clientWidth, leftward);
    if (!x && !y) return;
    on.scrollBy({ top: y, left: x, behavior });
    tall = [tall[0] - y * zoom, tall[1] - y * zoom];
    wide = [wide[0] - x * zoom, wide[1] - x * zoom];
  };

  if (own.position === 'fixed') return;
  const page = win.getComputedStyle(doc.documentElement);
  const bodyScrolls = `${page.overflowX} ${page.overflowY}` !== 'visible visible';
  let loose = own.position === 'absolute';
  for (let n = above(el); n && n !== doc.documentElement; n = above(n)) {
    if (n === doc.body && !bodyScrolls) break;
    const css = win.getComputedStyle(n);
    if (loose && css.position === 'static' && css.transform === 'none') continue;
    loose = css.position === 'absolute';
    if (/auto|scroll|hidden/.test(`${css.overflowX} ${css.overflowY}`)) {
      const at = n.getBoundingClientRect();
      const zoom = at.height / (n as HTMLElement).offsetHeight || 1;
      move(n, at.top + n.clientTop * zoom, at.left + n.clientLeft * zoom, zoom);
    }
    if (css.position === 'fixed') return;
  }
  if (doc.scrollingElement) move(doc.scrollingElement, 0, 0, 1);
}

export function keepScrollInside(win: Window) {
  (win as unknown as typeof globalThis).Element.prototype.scrollIntoView = function (this: Element, how?: boolean | ScrollIntoViewOptions) {
    scrollInside(this, how);
  } as Element['scrollIntoView'];
}
