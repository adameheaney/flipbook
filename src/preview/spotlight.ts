const SPOTLIGHT_MS = 180;
const SPOTLIGHT_LOOK_MS = 400;
const SPOTLIGHT_SHADE = '0 0 0 200vmax color-mix(in srgb, var(--color-bg, #fff) 78%, transparent)';

export function spotlightIn(win: Window, doc: Document) {
  let part = '';
  let veil: HTMLDivElement | null = null;
  let target: Element | null = null;
  let tick = 0;
  let finding = 0;
  const Observer = (win as unknown as { ResizeObserver?: typeof ResizeObserver }).ResizeObserver;
  const sizes = Observer ? new Observer(() => soon()) : null;
  const reduced = () => Boolean(win.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  const drop = () => {
    veil?.remove();
    veil = null;
    target = null;
    sizes?.disconnect();
  };
  const find = (): Element | null => {
    const css = (win as unknown as { CSS?: typeof CSS }).CSS;
    const name = css?.escape ? css.escape(part) : part.replace(/["\\]/g, '\\$&');
    return doc.querySelector(`[data-part="${name}"]`);
  };
  const place = () => {
    tick = 0;
    win.clearTimeout(finding);
    if (!part) return drop();
    const el = target && target.isConnected ? target : find();
    if (!el) {
      drop();
      finding = win.setTimeout(place, SPOTLIGHT_LOOK_MS);
      return;
    }
    if (el !== target) {
      sizes?.disconnect();
      target = el;
      sizes?.observe(el);
      if (doc.body) sizes?.observe(doc.body);
    }
    if (!veil) {
      veil = doc.createElement('div');
      veil.dataset.spotlight = '';
      veil.setAttribute('aria-hidden', 'true');
      Object.assign(veil.style, { position: 'fixed', zIndex: '2147483647', pointerEvents: 'none', margin: '0', borderRadius: '4px', boxShadow: SPOTLIGHT_SHADE });
      doc.body.append(veil);
      if (!reduced()) veil.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: SPOTLIGHT_MS, easing: 'ease-out' });
    }
    const r = el.getBoundingClientRect();
    Object.assign(veil.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
  };
  function soon() {
    if (!tick && part) tick = win.requestAnimationFrame(place);
  }
  win.addEventListener('scroll', soon, true);
  win.addEventListener('resize', soon);
  return {
    set: (next: string) => {
      if (next === part) return;
      part = next;
      drop();
      soon();
    },
    stop: () => {
      part = '';
      win.removeEventListener('scroll', soon, true);
      win.removeEventListener('resize', soon);
      win.clearTimeout(finding);
      if (tick) win.cancelAnimationFrame(tick);
      tick = 0;
      drop();
    },
  };
}
