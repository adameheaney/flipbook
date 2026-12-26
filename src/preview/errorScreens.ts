import { plainReactError } from './reactErrors.ts';

type Texts = { querySelectorAll: (selector: string) => ArrayLike<{ textContent: string | null; nextElementSibling?: { textContent: string | null } | null }> };

const ROUTER_SCREEN = 'Unexpected Application Error!';

export function routerError(el: Texts): string | null {
  const title = Array.from(el.querySelectorAll('h2')).find((h) => h.textContent?.trim() === ROUTER_SCREEN);
  if (!title) return null;
  const said = title.nextElementSibling?.textContent?.trim() || 'no reason given';
  return `the app's router shows its error screen instead of the design: ${said}${/^40[45]\b/.test(said) ? '. A part of the app loads its data through the router, and no route in app/preview.tsx answers that address (flipbook_guide topic "app")' : ''}`;
}

const swallowed = new WeakMap<object, Set<string>>();

export function watchErrors(doc: object, own: (boundary: unknown) => boolean) {
  const seen = new Set<string>();
  swallowed.set(doc, seen);
  return (error: unknown, info: { errorBoundary?: unknown }) => {
    console.error(error);
    if (!own(info.errorBoundary)) seen.add(plainReactError(String((error as Error)?.message || error)).trim().slice(0, 140));
  };
}

export const swallowedErrors = (doc: object): string[] => [...(swallowed.get(doc) ?? [])].map((text) => `A part of the design failed, and the app's own error handling hides it or shows an error screen in its place: ${text}`);
