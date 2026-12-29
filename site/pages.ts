import { OUT, SITE, VISITS } from './release.ts';

export const PAGES = {
  home: { path: '', file: 'index.html', title: 'Flipbook, a free workspace for your app’s design', description: 'It keeps your colors, components, screens and design rules in your project. Your own AI agent designs from them, and you pick. Free, with no account.' },
  compare: { path: 'compare/', file: 'compare/index.html', title: 'What makes Flipbook different', description: 'How Flipbook compares with Figma, Subframe, Onlook, Lovable, v0, 21st, Storybook and Claude Code.' },
  pricing: { path: 'pricing/', file: 'pricing/index.html', title: 'Flipbook pricing: $0', description: 'Four plans, and every one is $0. No card, no account and no trial.' },
  download: { path: 'download/', file: 'download/index.html', title: 'Download the Flipbook beta for Windows, Mac or Linux', description: OUT ? 'Run the installer, or give your agent a prompt and let it install Flipbook for you.' : 'Flipbook for Windows, Mac and Linux is coming soon.' },
  docs: { path: 'docs/', file: 'docs/index.html', title: 'Get started with Flipbook', description: 'Install Flipbook, connect the agent you already use, and make your first design.' },
  docsDesign: { path: 'docs/design/', file: 'docs/design/index.html', title: 'Design with your agent in Flipbook', description: 'Ask for a round of designs, ask for another, change one thing, and say what you’re going for.' },
  docsReview: { path: 'docs/review/', file: 'docs/review/index.html', title: 'Review and approve designs in Flipbook', description: 'Compare the options, try them at real sizes in light and dark, approve one, and go back to an earlier version.' },
  docsSystem: { path: 'docs/design-system/', file: 'docs/design-system/index.html', title: 'Your design system in Flipbook', description: 'What a design system holds, how to get your first look, and where Flipbook keeps it.' },
  docsApp: { path: 'docs/your-app/', file: 'docs/your-app/index.html', title: 'Use Flipbook with your existing app', description: 'Link a React app, keep it in step with your code, and check what was built against the design.' },
  docsHelp: { path: 'docs/help/', file: 'docs/help/index.html', title: 'Flipbook updates, privacy and help', description: 'How to update Flipbook, what goes online, and what to do when something goes wrong.' },
  changelog: { path: 'changelog/', file: 'changelog/index.html', title: 'Flipbook changelog', description: 'What changed in each version of Flipbook, newest first.' },
  missing: { path: '404.html', file: '404.html', title: 'Page not found, Flipbook', description: 'There is no page at this address.' },
} as const;

export type PageId = keyof typeof PAGES;

export const BASE = new URL(SITE).pathname;
export const to = (id: PageId) => BASE + PAGES[id].path;

export const EARLY = `(function () {
  var root = document.documentElement;
  var dark = matchMedia('(prefers-color-scheme: dark)');
  function follow() { root.dataset.theme = dark.matches ? 'dark' : 'light'; }
  follow();
  dark.addEventListener('change', follow);
  var came = performance.getEntriesByType('navigation')[0];
  var how = came ? came.type : 'navigate';
  var inside = document.referrer.indexOf(location.origin + '/') === 0;
  if (how === 'back_forward' || (how === 'navigate' && inside)) root.dataset.arrived = '';
})();`;

export const COUNTER = `<script type="module" src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='${JSON.stringify({ token: VISITS })}'></script>`;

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
    meta({ property: 'og:image:alt', content: 'Flipbook is a free workspace for your app’s design. It lives in your project.' }),
    meta({ name: 'twitter:card', content: 'summary_large_image' }),
    { tag: 'link', attrs: { rel: 'icon', type: 'image/svg+xml', href: `${BASE}icon.svg` } },
    { tag: 'link', attrs: { rel: 'apple-touch-icon', href: `${BASE}icon.png` } },
    { tag: 'script', children: EARLY },
  ];
  return tags.map((tag) => ({ ...tag, injectTo: 'head' }));
}
