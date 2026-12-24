export type PageLook = { className?: string; attributes?: Record<string, string>; style?: Record<string, string> };
export type PageLooks = { light?: PageLook; dark?: PageLook };

const text = (value: unknown): value is string => typeof value === 'string';

export function lookFor(looks: unknown, theme: string | undefined): PageLook {
  if (!looks || typeof looks !== 'object') return {};
  const { light, dark } = looks as PageLooks;
  return (theme === 'dark' ? (dark ?? light) : light) ?? {};
}

export const themeOf = (doc: Document) => (doc.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');

export function watchTheme(doc: Document, changed: () => void): () => void {
  const Observer = (doc.defaultView as unknown as { MutationObserver?: typeof MutationObserver })?.MutationObserver;
  if (!Observer) return () => {};
  const seen = new Observer(changed);
  seen.observe(doc.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  return () => seen.disconnect();
}

export function followPageLook(doc: Document, looks: unknown): () => void {
  const root = doc.documentElement;
  let undo = () => {};
  let theme: string | undefined | null = null;
  const apply = () => {
    if (theme === root.dataset.theme) return;
    theme = root.dataset.theme;
    undo();
    const { className, attributes = {}, style = {} } = lookFor(looks, theme);
    const classes = text(className) ? className.split(/\s+/).filter(Boolean) : [];
    root.classList.add(...classes);
    const names = Object.keys(attributes).filter((n) => /^[\w-]+$/.test(n) && n !== 'data-theme' && text(attributes[n]));
    for (const n of names) root.setAttribute(n, attributes[n]);
    const props = Object.keys(style).filter((n) => text(style[n]));
    for (const n of props) root.style.setProperty(n, style[n]);
    undo = () => {
      root.classList.remove(...classes);
      for (const n of names) root.removeAttribute(n);
      for (const n of props) root.style.removeProperty(n);
    };
  };
  apply();
  const stop = watchTheme(doc, apply);
  return () => {
    stop();
    undo();
  };
}
