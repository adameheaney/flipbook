import { SITE } from './release.ts';

export const PAGES = {
  home: { path: '', file: 'index.html', title: 'Flipbook, a design tool your own agent works in', description: 'See your app’s colors, components and screens in one place, and design new ones with the agent you already use. Free, with no account.' },
  compare: { path: 'compare/', file: 'compare/index.html', title: 'What makes Flipbook different', description: 'How Flipbook compares with Figma, Lovable, v0, 21st, Storybook and using your agent alone.' },
  pricing: { path: 'pricing/', file: 'pricing/index.html', title: 'Flipbook pricing: $0', description: 'Four plans, and every one is $0. No card, no account and no trial.' },
  download: { path: 'download/', file: 'download/index.html', title: 'Download the Flipbook beta for Windows, Mac or Linux', description: 'Run the installer, or give your agent a prompt and let it install Flipbook for you.' },
  missing: { path: '404.html', file: '404.html', title: 'Page not found, Flipbook', description: 'There is no page at this address.' },
} as const;

export type PageId = keyof typeof PAGES;

export const BASE = new URL(SITE).pathname;
export const to = (id: PageId) => BASE + PAGES[id].path;

const EARLY = `(function () {
  var root = document.documentElement;
  var dark = matchMedia('(prefers-color-scheme: dark)');
  function follow() { root.dataset.theme = dark.matches ? 'dark' : 'light'; }
  follow();
  dark.addEventListener('change', follow);
  try { if (sessionStorage.getItem('flipbook-arrived')) root.dataset.arrived = ''; } catch (e) {}
})();`;

type Tag = { tag: string; attrs?: Record<string, string>; children?: string; injectTo?: 'head' };

export function headOf(id: PageId): Tag[] {
  const { path, title, description } = PAGES[id];
  const address = SITE + path;
  const picture = `${SITE}card.png`;
  const meta = (attrs: Record<string, string>): Tag => ({ tag: 'meta', attrs });
  const tags: Tag[] = [
    { tag: 'title', children: title },
    meta({ name: 'description', content: description }),
    ...(id === 'missing' ? [meta({ name: 'robots', content: 'noindex' })] : [{ tag: 'link', attrs: { rel: 'canonical', href: address } }]),
    meta({ property: 'og:type', content: 'website' }),
    meta({ property: 'og:site_name', content: 'Flipbook' }),
    meta({ property: 'og:title', content: title }),
    meta({ property: 'og:description', content: description }),
    meta({ property: 'og:url', content: address }),
    meta({ property: 'og:image', content: picture }),
    meta({ property: 'og:image:width', content: '1200' }),
    meta({ property: 'og:image:height', content: '630' }),
    meta({ property: 'og:image:alt', content: 'Flipbook: a window into your app’s design system.' }),
    meta({ name: 'twitter:card', content: 'summary_large_image' }),
    { tag: 'link', attrs: { rel: 'icon', type: 'image/svg+xml', href: `${BASE}icon.svg` } },
    { tag: 'link', attrs: { rel: 'apple-touch-icon', href: `${BASE}icon.png` } },
    { tag: 'script', children: EARLY },
  ];
  return tags.map((tag) => ({ ...tag, injectTo: 'head' }));
}
