import * as S from '../store.js';
import { appPreview } from './files.js';
import { nextIsReady } from './next.js';

const HAND_OVER = 'Build it into the app\'s code, then call flipbook_library with action "built" and its name in ids. Flipbook then shows the app\'s own code in place of its copy, so there is one version to keep.';

const HAND_OVER_SCENE = 'Build the page into the app\'s code as a view that takes its data as props, with a thin wrapper that fetches it. Then call flipbook_library with action "built" and the view in builtAt, such as { "Orders": "src/orders/OrdersView.tsx#OrdersView" }. Flipbook then draws the scene from the app\'s own code, so there is one version to keep. flipbook_guide topic "app", Building a scene into the app, says how.';

const ASK_TO_UPDATE = 'tell the person that Flipbook shows it as Not built until that folder has the change, and ask whether to bring it up to date (such as pulling main once your branch is merged) and record it as built. Do that only on their yes, and keep the uncommitted changes there. Do not write the link into spec.json yourself';
export const builtElsewhere = (repo = S.repoRoot()) => `Flipbook reads the app in ${repo.replace(/\\/g, '/')}. If you built it on a branch or in a worktree that this folder does not have yet, ${ASK_TO_UPDATE}.`;
export const handOver = (kind) => `${kind === 'page' ? HAND_OVER_SCENE : HAND_OVER} ${builtElsewhere()}`;

export const appReady = () => Boolean(S.repoRoot() && appPreview(S.getRoot()));

export function appState() {
  if (!S.repoRoot()) return {};
  return appReady()
    ? { connectedApp: { setup: 'app/preview.tsx', use: 'flipbook_library shows the building blocks you pick on the Components page, and flipbook_find_component finds the right one. Designs import the app\'s real files as "@app/<path from the app\'s folder>". To redesign one of its components, start a round with replaces. flipbook_guide topic "app" says how.' } }
    : { connectedApp: { setup: 'not written yet', next: 'Write its setup first: flipbook_guide topic "app". Designs can then import its real React components, and flipbook_library puts its building blocks on the Components page and its frame in App shell; nothing has to be ported. A part that is not React or does not run here gets a small stand-in.' } };
}

const NEXT_BY_HAND = ' In Next.js: next/link (default: a component that draws an <a> and prevents its click), next/image (default: a component that draws an <img>), next/navigation (useRouter, usePathname, useSearchParams, useParams and whatever else the files you import use), and next/font when a file you import calls it.';
const NEXT_READY = `
- Next.js 13 or newer: write no stand-in for next/link, next/image, next/navigation, next/font/google or next/font/local. Flipbook has its own. A file that standIns names always goes first, and in the app's own files so does one that the app's shortcuts (tsconfig paths, bundler aliases) name. Links and the router go nowhere. status names the ones in use; tell the person.
  - The address, unless standIns has an entry for next/navigation (that file then gives it, and has no NextPath unless you export one): in Preview, import { NextPath } from 'next/navigation' (a name only Flipbook adds) and draw <NextPath path={path}>{children}</NextPath>. It takes params too: params={{ id: '42' }}. A shell can put another one around its navigation. useSelectedLayoutSegment answers with the first part of the address.
  - Images: an image the app imports is only its address here, so code that reads its .src or .width finds nothing. next/image draws it at its own size.
  - Fonts: a file for next/font/local is drawn. A Google font gives its class and variable, but Flipbook does not load it: load it under its own name ('Instrument Sans') in app/fonts.css or from a package. Fonts made in a file of their own can be imported: put their variable classes in page. For fonts made in the app's layout, set the same variables on :root in app/fonts.css.
  - Other parts that need the running app, such as next/router and next/headers, still need a stand-in of yours.`;

export function appGuide() {
  const next = nextIsReady(S.getRoot());
  const root = S.getRoot().replace(/\\/g, '/');
  return `# Designing with the connected app's real components
A design can import any React file of the connected app: import { Button } from "@app/src/ui/Button". The path starts at the app's folder (${S.repoRoot() ? S.repoRoot().replace(/\\/g, '/') : 'none is connected'}) and uses no alias; inside the app's own files its aliases work as they do in the app. Nothing is copied, so the design always shows the app as it is now. Flipbook never changes the app, and neither do you unless the person asks for it.

What works inside the app's files: tsconfig paths, CSS and CSS Modules, Sass, PostCSS and Tailwind through the app's own packages and config, CSS-in-JS, vanilla-extract, images (also from its public folder), "?raw" and "?react" imports, SVGs the bundler turns into components. The PostCSS config is found where the app's build tool looks for it, also above the app's folder in a monorepo, as postcss.config.js, .mjs or .cjs. Tailwind also reads the classes in your designs. Only React components can be drawn as they are, and they run on Flipbook's React 19: code written for React 17 or 18 usually works, defaultProps included. A component that runs on the server (an async component, or one that reads a database) cannot: import the client components it renders and put them together in the design, or give it a stand-in.

## An app that is not React, or a part that does not run here
Write a stand-in: a small React mockup of that one file, in app/stand-ins/, named in config.json under standIns by the app's file with its extension:
\`\`\`json
{ "standIns": { "@app/src/ui/Card.vue": "stand-ins/Card.tsx" } }
\`\`\`
- Designs still import "@app/src/ui/Card.vue", and get the stand-in. So do the app's own React files that import it.
- Read the app's file and make the stand-in look the same: its markup, class names, text and styles. Export every name that is imported from the file, with the props its callers pass (slots become children or props, emitted events become on... props). Leave out everything that calls the backend, reads a store or runs on the server: take that data as props or write sample values.
- Its styles: classes from the app's global stylesheets work once preview.tsx imports them. Put scoped styles in a CSS file beside the stand-in (./Card.css, no Sass) and import it. It can import other files of the app through "@app/...", other stand-ins included.
- Give each file a stand-in of its own, in app/, and keep it after the part is redesigned: the redesign takes its place by itself.
- Write one only for what the request needs, when it needs it, and only after the real file did not work (or is not React). The person does not approve stand-ins, so tell them which parts are stand-ins.
- To redesign such a part, start a round with replaces and the app's file, as for any other: it starts from the stand-in's code.
- When the app's file changes after a design that uses the stand-in was approved, that design is marked Needs review. Bring the stand-in up to date; the mark goes when the person reviews the design, or with flipbook_mark_reviewed once you looked at its render.
An app in Vue, Svelte, Angular or templates still gets the setup below: preview.tsx imports its global styles and fonts, and needs no providers.

## Setup, once per app
Write these in ${root}/app/. Read the app's entry file, its layout, its router, its providers and its fetch code first.

preview.tsx (required) wraps every design:
\`\`\`tsx
import '@app/src/styles/globals.css';
import { MemoryRouter } from 'react-router';
import { ThemeProvider } from '@app/src/theme';

export const page = { light: { className: 'light' }, dark: { className: 'dark' } };

export function Preview({ children, theme, path = '/' }: { children: React.ReactNode; theme: 'light' | 'dark'; path?: string }) {
  return (
    <ThemeProvider mode={theme}>
      <MemoryRouter initialEntries={[path]}>{children}</MemoryRouter>
    </ThemeProvider>
  );
}
\`\`\`
- theme is the one Flipbook shows now, and it changes while the preview is open. Give it to the app's theme provider when that takes a value. Leave out a provider that only writes the theme on the page (next-themes): page does that here.
- Import the global styles and fonts the app's entry file imports: the app's own files through "@app/...", a package by its name (import '@fontsource/inter/400.css'), never through node_modules. Fonts that index.html links from the web go in a file of your own, app/fonts.css, as @import url("https://..."), imported here. Copy what index.html puts on its <html> element into page. Give the components the providers they need. Create a store or query client inside the component (useState), so two previews do not share one.
- When the app's files load data through React Router (useFetcher, useLoaderData, a Form), a MemoryRouter is not enough: make a createMemoryRouter once (useState) for RouterProvider, with a route for every address they ask, each with a loader or action that returns sample data: { path: '/api/customers/:id', loader: () => ({ ... }) }. answers is not asked for these. Without that route the router shows "404 Not Found" in place of the design.
- Use the router's in-memory version, never the browser one: the address belongs to Flipbook. An app that routes by the hash can keep doing so: set window.location.hash in Preview, since each preview has its own. Next.js has no router to swap: ${next ? 'NextPath gives the address instead (below, at Next.js)' : 'its stand-in answers instead'}.
- Every preview has a document and window of its own, so dialogs, menus and toasts open inside the design, media queries see its width, and what the app writes on its page stays there. It cannot navigate away: setting window.location to another address does nothing, and its localStorage is kept apart from Flipbook's.
- page sets what the app puts on its <html> element in each theme: className, attributes or style. Leave it out when there is nothing. Import a generated class name from the app rather than typing it.
- A design's demo file can pass props to Preview: export const preview = { path: '/orders/42' }. Give every scene the address of the page it draws, so that the app's navigation marks the right item.

answers.ts or answers.json (when anything fetches) is the sample data. Flipbook stops the requests a design makes with fetch, XMLHttpRequest, EventSource, WebSocket or sendBeacon before they leave the page. A request with an answer gets it as JSON; one without never finishes, so the component shows its loading state.
\`\`\`ts
export default {
  '/api/orders': [{ id: 42, customer: 'Pine Street Grocers' }],
  'POST /api/orders/42/refund': { ok: true },
};
\`\`\`
A key is the path as the app requests it, with or without its query, and with no base path (BASE_URL is "/" here); other methods go before the path. A default-exported function ({ method, path }) => data works too. Match the shapes the app's code reads. A live feed (EventSource, WebSocket) stays silent. On a design's page, window.__flipbookBlocked lists the requests it made.

config.json (only when needed; every key is optional):
\`\`\`json
{
  "standIns": { "map-library": "stand-ins/map.tsx" },
  "aliases": { "assets": "src/assets" },
  "roots": ["src"],
  "define": { "process.env.API_URL": "/api" },
  "sass": { "apps/web/": { "before": "@use \\"@/styles/helpers\\" as h;", "aliases": { "@": "apps/web/src" } } }
}
\`\`\`
- standIns: a file in app/ used in place of one of the app's files (above), or of a package that only works in the running app. Export every name the app's files import from it.${next ? '' : NEXT_BY_HAND} A "use server" file needs none: Flipbook replaces its functions with ones that never finish.${next ? NEXT_READY : ''}
- aliases and roots: import paths of the app that Flipbook does not work out by itself, from the app's folder ("@": "frontend/src"). It learns most from the app's own imports, so add one only when a file is not found.
- package: the folder with the React app's package.json, when it is not the app's folder and Flipbook picks the wrong one of several.
- define: values the bundler puts in the code; VITE_ variables are read from .env and .env.development of the app and of its frontend package (name it under package when several could be it), not from .env.local: name what is only there here. sass: what the bundler puts before every Sass file under a folder, only when Flipbook does not find it in the app's Vite or webpack config by itself.

Then map the app's own colors, type and spacing to the workspace's tokens (flipbook_guide topic "roles"), giving each token the app's variable name in "from". A token the person changes then changes the real components too, where they read that variable. An app that keeps its theme in JavaScript, or a value written into a class or a build step, has no variable to follow: map its values anyway, for new designs, and tell the person that token changes do not reach its real components.

## The app's building blocks on the Components page
Once app/preview.tsx is written, call flipbook_library with action "add" and no ids. It links nothing new: it lists the app's components with the file, how many places use each, what it is built from, its props and a hint worked out from the code. You pick, without asking the person.
- **What to pick.** A building block is generic, knows nothing of the app's data, and is something you would reach for when designing a new screen: button, field, select, tabs, dialog, menu, card, badge, tooltip, row. Usually 10 to 40.
- **What to leave out.** Pages and sections of a page, dialogs for one job, loading and error screens, providers, and anything named after one feature. A design can still import any of them from "@app/...".
- **Variants.** Several forms of one thing are one component: link the general one and show each form as an example. A link that always opens a new tab is an example of the link.
- **Unsure?** Read the file, and see how the app uses it. A hint is only a guess from the code's structure.
Call it again with your picks in ids. The rest is remembered as left out, and the person can add any of it on the Components page. Then, for each one you linked, edit components/<Name>/spec.json and <Name>.demo.tsx (directly, without a round; never <Name>.tsx, which is the link to the app's file):
- **description**: one sentence on what it is for and when to use it. Flipbook's own ("A button in two looks.") says nothing.
- **examples**: the uses the app really has, with values from the app's own world, taken from the places that use it, and a "when" for each. Every prop the component needs to draw.
- **surroundings**: when its styles read something from an element around it (a background, a data attribute, a class, a CSS variable, a width), the demo draws that element around it: <div data-ground="yellow"><Button {...props} /></div>. Look for selectors with an ancestor in its CSS.
Then call it with action "status": Flipbook draws them, groups the ones that do not draw by what is wrong, and names under madeUp those whose words are still Flipbook's.
- Fix what many share first: a missing provider, router or element goes in app/preview.tsx, and what they fetch in app/answers.json. That usually repairs most of them at once.
- After a change in app/, Flipbook draws the ones that failed first. The ones that drew before are checked once more after them, so carry on without waiting, and call status once more at the end.
- When many are left, status splits them into groups that share no files (split). With helper agents, give each one group and the text in tellEach, all at the same time, and fix app/ yourself from what they report. Without them, work through the groups one at a time. Pass ids with status to hear about the ones you changed only.
- A component that cannot run here gets a stand-in (above).
- When all draw and madeUp is gone, look at a picture of each (flipbook_screenshot when you have it, else flipbook_guide topic "screenshots"). One can draw and still be unstyled, cut off or invisible on its background.
- Later, status says which components are new, changed or gone in the app. Action "add" without ids brings the changed ones up to date and keeps demos you or the person changed. A new one is added only when you name it, and only a building block is worth it; put the others in exclude.
- To find a component, for a design or a question, use flipbook_find_component rather than searching the code.

## The app shell
The app shell is the frame every screen sits in: the navigation, the top bar and the region for the page. Scenes are drawn in it. status and add say under appShell what Flipbook found.
- **The frame takes its screen as children**: call flipbook_library with action "add" and shell: "<its name>". It becomes the shell scenes are drawn in, when it is the first.
- **It does not** (it switches its screens inside, or draws them from a router): it cannot be linked, and it is not a component either. Write the shell from the app's real parts in shells/AppShell/ (or another name no design has): AppShell.tsx, AppShell.demo.tsx, AppShell.css and spec.json, as topic "formats" with ids ["spec.json"] describes. Import the real rail, title bar and other parts from "@app/...", and copy the frame's own markup, class names and data attributes, so that the app's styles apply. Where the frame draws its screen, render {children} in the same element. Make the current nav item, the title and the like props, listed in slots. Leave out what the frame loads or listens to. A part that needs the app's data gets it from app/answers.json, a provider in app/preview.tsx, or a stand-in. The demo passes children on and gives the real navigation items. spec.json has a description.
  Then call flipbook_library with action "add" and shell: "AppShell". Flipbook checks that it compiles, keeps it without a design round because it only repeats what the app has, and makes it the default when it is the first. Call it again the same way after you change it.
- **There is no frame**: say so, and link none.

## Suggest rules
Linking brings the app's building blocks and values, not how the person likes things done. Once the components draw and the workspace has no rules, suggest 5 to 10 and add none yourself. Take them from what the app already says and does: design instructions in its CLAUDE.md, AGENTS.md or docs, and what its own screens do every time (one loud button on a page, icons left of text, labels above fields). flipbook_guide topic "rules" lists ones Flipbook recommends. Give each as a short name, one sentence that can be checked, and where you saw it. Leave out what the tokens or components already settle. Add those the person says yes to with flipbook_rules, with their words in said. Every design after that is written to them.

To see that the setup works, start a scene round that draws one of the app's real pages, then flipbook_checks, and look at its page (flipbook_guide topic "screenshots"). Clean checks do not prove that the data and fonts arrived: when you cannot look yourself, ask the person to.

## Redesigning one of the app's components
Before you design a component, look for it in the app. When it is there, start a round with replaces, such as { "kind": "component", "name": "Button", "replaces": "src/ui/Button.tsx" } (add #ExportName when the export has another name). Each variant's folder starts with the app's own code. Change what the request asks for, keep every prop the app passes, and leave out anything that calls the backend: take the data as props instead. To leave the original as it is and add to it, import it from "@app/...".
When the person approves a variant, it takes the original's place everywhere in Flipbook, inside the app's other components too. The app is not changed. When the app's own file changes later, the redesign stays and is marked Needs review.
When the person asks you to build an approved design into the app, read its files with flipbook_read, change the app's code the way the app is written, and then call flipbook_library with action "built" and its name in ids: Flipbook stops showing its copy and shows the app's own component, so there is one version to keep. This is part of building it, so do it without being asked. The same goes for a component designed in Flipbook that the app did not have. When the app has it under another name, say where in builtAt, such as { "PlanCard": "src/billing/PricingCard.tsx#PricingCard" }. Keep the design's props where you can; when they differ, correct <Name>.demo.tsx and spec.json. Then call action "status" and compare it with the approved design. If you cannot get it to draw, put the approved design back with flipbook_restore_version and tell the person.

## Building a scene into the app
Build the page as two parts, so that Flipbook can draw the app's own code with sample data:
- **The view** draws the page from its props: the data, what is loading or failed, and a callback for each action. It fetches nothing and reads no route. Leave out the app's frame, since the scene is drawn in the app shell.
- **The wrapper** is what the route points at. It fetches, reads the route and passes everything to the view.
Follow how the app already splits its pages, when it does. Keep the scene's props for the view where you can.
When the design uses useFlow or useGo from "@flow", write them as the app's own state and router: "@flow" is Flipbook's, and the app does not have it.

Then call flipbook_library with action "built" and builtAt, such as { "Orders": "src/orders/OrdersView.tsx#OrdersView" }. The scene keeps its Demo, examples, states and app shell, and draws them with the view. When the view takes other props, correct <Name>.demo.tsx and spec.json. Then call action "status" with its name, and compare it with the approved design as the answer to "built" says.
${builtElsewhere(S.repoRoot() ?? 'the folder that is open')}
When the page cannot be split without changing how the app works, leave it whole, and call action "built" with its file in builtAt and the reason in keepDesign. The scene stays as it was designed, marked as built, and nobody has to keep it up to date.
To redesign a scene that shows the app's view, start a round on it as usual: each folder starts with the view's code, and with the scene's Demo and examples.

A new component the app does not have is an ordinary round. A scene imports what it uses from "@app/..."; import "@ds/<Name>/<Name>" only for a design the app has no version of.`;
}
