# Libraries

A library is a free UI component library that a person browses in **Explore ideas** and hands to their agent with a request, so that "a settings dialog" plus Radix Primitives comes out with Radix's parts, states and keyboard model, and "a pricing section" plus Magic UI comes out with Magic UI's effects. Nothing is installed: the designer rebuilds what the library brings in the workspace's own tokens. This file is the research behind the built-in set: what defines each one in terms a designer can build, where it goes wrong, and the public pages that were read for it. The libraries themselves are data in `server/directions/libraryData.js`; how they reach your agent's brief is in `server/directions/flavors.js` and described in [How designs are briefed and checked](briefs-and-checks.md#directions). Libraries sit beside [Flavors](flavors.md), [References](references.md) and [Patterns](patterns.md).

## Ground rules

- A library is a direction to rebuild, not a package to install. The designer reproduces a library's parts and look with approved components (`@ds/...`), React and Motion, in the workspace's tokens. A design may import any package the workspace installs (an icon set, for one), but a library's own components are rebuilt so they follow the tokens. A value the tokens lack (a radius, a shadow, a second accent) is never hard-coded: the designer uses the closest token. In a workspace with no tokens, every value is plain CSS.
- Each entry has a mode, which says what attaching it brings: its **anatomy** (the parts and their names, the states, the keyboard and focus model), its **look**, or **both**. Its page in **Explore ideas** shows it as "Brings its anatomy", "Brings its look" or "Brings anatomy and look".
- Each entry says whether it is **rebuildable** with React, Motion and Lucide alone: **yes**, or **partly** when something real is lost (a WebGL background, a rich-text editor, React Aria's press handling). Where an effect needs GSAP, three.js, canvas or a shader, the guidance says what Motion or CSS does instead.
- Libraries, [flavors](flavors.md) and [references](references.md) are all directions and share one cap: at most 3 on a request, in any mix. With several, each variant of the round follows one, by the same rule as flavors.
- Only free libraries are in the set, and an entry describes only the free part. The license is recorded as the repository states it, with ", paid tier" added where part of the library is sold. Since nothing is installed, a license does not bind a design, but nothing is borrowed from a paid tier either.
- The rendered checks still apply: nothing may run past its frame, overlap, or be clipped or cut off. Where a library's usual look causes trouble (muted text on a muted surface, an edge made only of shadow, a loop that never stops), the guidance says how to keep the look and avoid it. Animated libraries always honor prefers-reduced-motion.
- Each guidance is 80 to 160 words, written as decisions along the same axes, in this order where they apply: anatomy, layout, density, type, shape, color, depth, imagery, motion, signature patterns, what to avoid, and where it suits and where it does not. It describes relationships between tokens ("the smallest radius", "one accent for one thing"), never hex values or pixel values to hard-code. The exact text sent to the designer is the `guidance` field in `server/directions/libraryData.js`, and the references below are sent with it as "Read more" links the designer may open when it can browse.

## Pictures

Each library card shows a picture: a bento of three or four of the library's own components, captured from its documentation and kept in `public/library-pictures/<id>.webp`, so every checkout has them. They are screenshots of free libraries' demos, in light mode, with the component alone (an overlay is shown open).

## How this was researched

Every reference below was opened and read on 15 December 2026. For each library that meant its own site or docs, its repository's README, or both, and its license where it has one. Pages that did not load are not cited (the Flowbite site and the Motion Primitives docs returned 403). Where the guidance or these notes say something the pages read do not state, because it comes from general knowledge of the library, the notes below say so. An agent reads the same entries with their traits through `flipbook_guide` with `topic: "libraries"` (see [Use your own agent](use-your-own-agent.md)). BoardUI and Bencho were added later and read the same way on 18 December 2026, with each repository's README and license. The built-in set is 30 libraries in 4 kinds.

## Headless primitives

Unstyled parts with the behavior built in. Attaching one brings its anatomy only: the part names, the states and the attributes they show on, and the keyboard and focus model. Every look decision stays with the workspace's tokens.

### Base UI (`base-ui`)

Unstyled React parts from the Radix and MUI teams, with state on data attributes. Built on: Own primitives. Styling: Unstyled. Frameworks: React. License: MIT. Brings its anatomy; rebuildable: yes.

- **What defines it.** Namespaced parts, with placement (the Positioner) kept apart from the look (the Popup); state on data attributes such as `data-open`, `data-highlighted`, `data-starting-style` and `data-ending-style`; a class or style can be a function of state; CSS variables for the anchor width, the available height and the transform origin. Menus loop focus and are modal by default; a menu opened on hover never is. MIT, from the people behind Radix, Floating UI and Material UI. Also read: the repository (https://github.com/mui/base-ui).
- **Where it goes wrong.** Styling the Positioner instead of the Popup. Enter and exit animations that skip the starting and ending style hooks, so they snap. Portaled layers without an isolated root.
- **References.** [Quick start (Base UI)](https://base-ui.com/react/overview/quick-start); [Styling (Base UI)](https://base-ui.com/react/handbook/styling); [Menu (Base UI)](https://base-ui.com/react/components/menu)

### Radix Primitives (`radix-primitives`)

The common headless baseline: WAI-ARIA parts, data-state, and asChild to swap elements. Built on: Own primitives. Styling: Unstyled. Frameworks: React (Vue port: Reka UI). License: MIT. Brings its anatomy; rebuildable: yes.

- **What defines it.** WAI-ARIA patterns with `data-state` as the main styling hook, plus `data-highlighted`, `data-side` and `data-align`; `asChild` renders your own element; roving focus and typeahead in menus; CSS variables for transform origin and available size. MIT, maintained by WorkOS. The Vue port, Reka UI (previously Radix Vue), is noted in its frameworks and not listed on its own. Also read: the repository (https://github.com/radix-ui/primitives) and Reka UI's (https://github.com/unovue/reka-ui).
- **Where it goes wrong.** Assuming defaults: an unstyled overlay covers nothing. Affordances that only appear on hover. Animations that ignore `data-side`, so a panel slides in from the wrong edge.
- **References.** [Introduction (Radix Primitives)](https://www.radix-ui.com/primitives/docs/overview/introduction); [Styling (Radix Primitives)](https://www.radix-ui.com/primitives/docs/guides/styling); [Dropdown Menu (Radix Primitives)](https://www.radix-ui.com/primitives/docs/components/dropdown-menu)

### React Aria Components (`react-aria-components`)

Adobe's unstyled parts; press and hover behave alike on mouse, touch and keys. Built on: React Aria. Styling: Unstyled. Frameworks: React. License: Apache-2.0. Brings its anatomy; rebuildable: partly.

- **What defines it.** One element per part, with pickers composed of parts (a Select is a Label, a Button, a SelectValue, a Popover and a ListBox); default `react-aria-*` classes; hover, press and focus normalized across mouse, touch and keyboard (`data-hovered`, `data-pressed`, `data-focus-visible`); render props; `data-entering` and `data-exiting` for motion. Apache-2.0, in Adobe's react-spectrum monorepo. It is "partly" rebuildable because the press and hover normalization and the internationalization layer are real machinery that a plain React rebuild only approximates.
- **Where it goes wrong.** Styling native `:hover` and `:focus`, so hover sticks on touch and rings show on a click. Keyframe exits that cannot be interrupted.
- **References.** [Getting started (React Aria)](https://react-aria.adobe.com/getting-started); [Styling (React Aria)](https://react-aria.adobe.com/styling); [adobe/react-spectrum (GitHub)](https://github.com/adobe/react-spectrum)

### Headless UI (`headless-ui`)

Tailwind Labs' small set of unstyled, accessible controls with plain data attributes. Built on: Own primitives. Styling: Unstyled. Frameworks: React, Vue. License: MIT. Brings its anatomy; rebuildable: yes.

- **What defines it.** Flat, prefixed parts (MenuButton, MenuItems); simple data attributes (`data-open`, `data-focus`, `data-active`, and `data-closed`, `data-enter`, `data-leave` for transitions); an `anchor` prop with side, alignment and gap; a full keyboard table per component. A small catalog of about 16 components. MIT, from Tailwind Labs, with packages for React and Vue (the docs lead with React; how actively the Vue package is kept up was not confirmed).
- **Where it goes wrong.** Using `data-focus` as the focus ring: it also marks mouse hover. Expecting widgets the small catalog does not have.
- **References.** [Headless UI (Tailwind Labs)](https://headlessui.com/); [Dropdown Menu (Headless UI)](https://headlessui.com/react/menu); [tailwindlabs/headlessui (GitHub)](https://github.com/tailwindlabs/headlessui)

### Ark UI (`ark-ui`)

Chakra's state-machine primitives, one API across React, Vue, Solid and Svelte. Built on: Zag.js. Styling: Unstyled. Frameworks: React, Vue, Solid, Svelte. License: MIT. Brings its anatomy; rebuildable: yes.

- **What defines it.** `data-scope` and `data-part` on every element, `data-state` for state, Zag.js state machines underneath, the same API across React, Vue, Solid and Svelte, and a `--layer-index` variable for stacking. More than 45 components. MIT, from Chakra Systems. Only the accordion's part names were read, so the guidance keeps part names generic.
- **Where it goes wrong.** Selecting a part without its scope, which leaks styles from one component into another. Treating `--layer-index` as the whole z-index.
- **References.** [Ark UI (Chakra Systems)](https://ark-ui.com/); [Styling (Ark UI)](https://ark-ui.com/docs/guides/styling); [chakra-ui/ark (GitHub)](https://github.com/chakra-ui/ark)

### Ariakit (`ariakit`)

Low-level ARIA components and stores, styled through data and ARIA attributes. Built on: Own primitives. Styling: Unstyled. Frameworks: React (Solid experimental). License: MIT, paid tier. Brings its anatomy; rebuildable: yes.

- **What defines it.** Prefixed parts around a provider or a store; a `render` prop; `data-active-item`; `data-focus-visible`, which also covers items that are only virtually focused; `data-enter` and `data-leave`; ARIA attributes used as selectors; CSS variables for the anchor width and the transform origin. The core packages are MIT; the Ariakit Plus recipes are under a paid license; the Solid package is experimental. The combobox page did not state the default focus model, so the guidance says the input "can" keep focus.
- **Where it goes wrong.** Styling `:focus` on composite items that are only virtually focused. Borrowing the paid Plus recipes.
- **References.** [Guide (Ariakit)](https://ariakit.com/guide); [Styling (Ariakit)](https://ariakit.com/guide/styling); [Combobox (Ariakit)](https://ariakit.com/components/combobox)

## Copy-paste, styled

Components you copy into your own code and own from then on, styled with Tailwind on top of a headless base. Attaching one brings its anatomy and its look.

### shadcn/ui (`shadcn`)

The copy-paste baseline: quiet neutral components you own and edit as source. Built on: Base UI (default), Radix, React Aria. Styling: Tailwind. Frameworks: React. License: MIT. Brings anatomy and look; rebuildable: yes.

- **What defines it.** Source you own and edit, not a dependency; neutral OKLCH tokens in background and foreground pairs; one `--radius` that scales a ladder of radii; a near-black primary. Base UI has been the default base since July 2026, with Radix and React Aria still offered. Eight styles (Vega, the classic one; Nova and Mira, compact; Maia and Luma, soft and roomy; Rhea, a compact Luma; Lyra, boxy; Sera, serif headings and square corners) over seven base colors. Also read: the changelog entries for the Base UI default and the React Aria base (https://ui.shadcn.com/docs/changelog/2026-07-base-ui-default, https://ui.shadcn.com/docs/changelog/2026-07-react-aria) and the repository (https://github.com/shadcn-ui/ui). The Luma, Rhea and Sera descriptions come from search snippets of their changelog pages, not full reads.
- **Where it goes wrong.** It looks generic when nothing is decided. Muted text on a muted surface can fail contrast. Brand color sprinkled everywhere breaks the quiet it depends on.
- **References.** [Introduction (shadcn/ui)](https://ui.shadcn.com/docs); [Theming (shadcn/ui)](https://ui.shadcn.com/docs/theming); [shadcn create changelog (shadcn/ui)](https://ui.shadcn.com/docs/changelog/2025-12-shadcn-create)

### coss ui (`coss-ui`)

shadcn's model rebuilt on Base UI, with alpha borders and more finished defaults. Built on: Base UI. Styling: Tailwind. Frameworks: React. License: MIT. Brings anatomy and look; rebuildable: yes.

- **What defines it.** Built directly on Base UI with Tailwind v4, by the Cal.com team. It differs from shadcn/ui in its semi-transparent ink borders paired with a small bottom shadow, faint alpha surfaces, extra info, success and warning tokens, and more finished defaults, with a sans and a mono pairing out of the box. It also ships hundreds of assembled patterns ("particles"). The coss repository is MIT; the coss ui pages say only "free and open source".
- **Where it goes wrong.** Swapping the alpha borders for solid grays, which leaves borders and shadows out of step (its own docs warn about this).
- **References.** [coss ui docs (coss.com)](https://coss.com/ui/docs); [Styling (coss ui)](https://coss.com/ui/docs/styling); [coss ui (coss.com)](https://coss.com/ui)

### Kibo UI (`kibo-ui`)

The bigger pieces shadcn leaves out: Gantt, Kanban, editor, dropzone, color picker. Built on: Radix, via shadcn/ui. Styling: Tailwind. Frameworks: React. License: MIT. Brings anatomy and look; rebuildable: partly.

- **What defines it.** A shadcn registry of the large composites shadcn/ui leaves out (Gantt, Kanban, editor, color picker, dropzone, QR code, code block, marquee) plus blocks. It inherits shadcn/ui's tokens, so its look is shadcn/ui's. MIT.
- **Where it goes wrong.** The editor and the drag logic depend on outside libraries a design cannot import, so they are rebuilt simplified: hence "partly" rebuildable.
- **References.** [Kibo UI (kibo-ui.com)](https://www.kibo-ui.com/); [kibo README (GitHub)](https://github.com/haydenbleasel/kibo)

### Tremor (`tremor`)

Dashboard components and charts: KPI cards, bar lists and clean blue-accented charts. Built on: Radix. Styling: Tailwind. Frameworks: React. License: Apache-2.0, paid tier. Brings anatomy and look; rebuildable: partly.

- **What defines it.** Dashboard components (Tremor Raw) on Radix and Tailwind v4, with charts on Recharts. Unlike shadcn/ui it has a real blue accent on a gray scale, medium radii and an extra-small shadow, and recommends Remix icons. Tremor is joining Vercel. Apache-2.0, with a paid set of premium blocks (pricing not read). Also read: the installation page (https://tremor.so/docs/getting-started/installation).
- **Where it goes wrong.** Rainbow series where one color would do. A delta shown by color alone, with no sign or arrow.
- **References.** [Tremor (tremor.so)](https://www.tremor.so/); [tremor README (GitHub)](https://github.com/tremorlabs/tremor); [Button (Tremor docs)](https://tremor.so/docs/ui/button)

### Intent UI (`intent-ui`)

React Aria components with a crisp neutral look and the widest control set. Built on: React Aria. Styling: Tailwind. Frameworks: React. License: MIT. Brings anatomy and look; rebuildable: yes.

- **What defines it.** React Aria Components with Tailwind v4, installed through the shadcn CLI, with the widest control set of the copy-paste group (date and time, color, tag, tree). Close to shadcn/ui, a little crisper and tighter, with rings on keyboard focus only. MIT; the separate blocks and templates site may be paid (its pricing was not read). Part of the look description is general knowledge.
- **Where it goes wrong.** Rings on mouse focus. Hover styles treated as touch styles.
- **References.** [Intent UI (intentui.com)](https://intentui.com/); [Introduction (Intent UI)](https://intentui.com/docs/getting-started/introduction); [intentui README (GitHub)](https://github.com/intentui/intentui)

### Untitled UI React (`untitled-ui`)

A polished Figma-born system: purple brand, soft gray shadows, every state drawn. Built on: React Aria. Styling: Tailwind. Frameworks: React. License: MIT, paid tier. Brings anatomy and look; rebuildable: yes.

- **What defines it.** React Aria and Tailwind, themed from one `theme.css`, with a purple brand scale by default (blue, indigo and violet are offered) and separate gray, error, warning and success scales. The free MIT set has the base components, core app UI (tables, tabs, date pickers, charts, pagination, modals, navigation) and one free variant of each marketing section; PRO is paid. Also read: the theming page (https://www.untitledui.com/react/docs/theming). The shadow, radius, font and badge details come from general knowledge of the Untitled UI kit, not the pages read.
- **Where it goes wrong.** Copying PRO page examples. Brand purple on everything.
- **References.** [Untitled UI React (untitledui.com)](https://www.untitledui.com/react); [Introduction (Untitled UI React docs)](https://www.untitledui.com/react/docs/introduction); [untitleduico/react README (GitHub)](https://github.com/untitleduico/react)

### BoardUI (`boardui`)

A Figma-born React system for dashboards and AI chat: roomy rounded cards on one accent. Built on: React Aria. Styling: Tailwind. Frameworks: React. License: MIT, paid tier. Brings anatomy and look; rebuildable: yes.

- **What defines it.** A React design system with 105 components designed in Figma, on React 19, Tailwind 4, React Aria and TanStack Table, with 400+ design tokens, light and dark variables and a swappable accent (blue by default). The Starter tier is free (fundamental components, basic blocks and templates, tokens, the CLI and an MCP server) and is what the repository publishes under MIT; BoardUI Pro adds the data charts, the generative UI cards and the templates and is paid. Foundations are color and typography, then base components such as accordion, avatar, button, checkbox, combobox, command palette, date picker, drawer, dropdown, modal, popover, tabs and table. Also read: the repository (https://github.com/BoardUI/boardui). The look (large rounded cards, pill chips) comes from the pages read; the shadow depth was judged from the screenshots.
- **Where it goes wrong.** Copying the Pro charts and templates, which are not in the free set. One accent on every surface of a card.
- **References.** [BoardUI components (boardui.com)](https://www.boardui.com/components); [Pricing and the free Starter (BoardUI)](https://www.boardui.com/#pricing); [BoardUI README (GitHub)](https://github.com/BoardUI/boardui)

## Installable kits

Libraries you install and theme. Attaching one brings its anatomy and its default look, rebuilt in the workspace's tokens. The React kits are "partly" rebuildable: the look is easy, while a combobox, a date picker or a data table takes real work. The kits made of CSS classes rebuild fully.

### Mantine (`mantine`)

A broad, tidy React kit: system type, small radius, one blue, calm gray chrome. Built on: Own primitives. Styling: CSS modules. Frameworks: React. License: MIT. Brings anatomy and look; rebuildable: partly.

- **What defines it.** More than 100 components and a set of hooks, styled with CSS modules: one primary (blue, lighter in light mode and darker in dark), system fonts, a small uniform radius, button variants filled, light, outline, subtle and default, and focus rings for the keyboard only. The default radius is from memory; the pages read did not state it.
- **Where it goes wrong.** It reads as a generic admin UI. The tinted text of the "light" variant can fall short on contrast.
- **References.** [Theme object (Mantine)](https://mantine.dev/theming/theme-object/); [Button (Mantine)](https://mantine.dev/core/button/); [mantinedev/mantine (GitHub)](https://github.com/mantinedev/mantine)

### HeroUI (`heroui`)

Formerly NextUI: soft, rounded React Aria components on a light gray canvas. Built on: React Aria. Styling: Tailwind. Frameworks: React. License: Apache-2.0. Brings anatomy and look; rebuildable: partly.

- **What defines it.** Formerly NextUI. Version 3 is on React Aria and Tailwind v4, with no provider and no Framer Motion: a light gray page, white surfaces, a blue accent, fields rounder than the base radius, a slight scale on press, soft surface and overlay shadows, and borderless filled fields. Whether buttons are fully round by default was not stated (the examples use it), so the guidance says "often".
- **Where it goes wrong.** Muted gray text on the gray canvas. Everything soft, so the hierarchy blurs.
- **References.** [heroui-inc/heroui (GitHub)](https://github.com/heroui-inc/heroui); [Colors (HeroUI)](https://www.heroui.com/docs/react/getting-started/colors); [Button (HeroUI)](https://www.heroui.com/docs/react/components/button)

### Chakra UI (`chakra-ui`)

Accessible React kit on Ark UI: neutral gray defaults, palettes swapped per section. Built on: Ark UI. Styling: CSS-in-JS. Frameworks: React. License: MIT, paid tier. Brings anatomy and look; rebuildable: partly.

- **What defines it.** Version 3 puts Ark UI's state machines under Emotion-based recipes. The default palette is gray, and each palette has seven roles (solid, muted, subtle, emphasized, contrast, fg, focusRing); button variants are solid, subtle, surface, outline, ghost and plain. The core is MIT; "paid tier" stands for the premium components the site sells.
- **Where it goes wrong.** All-gray screens with no hierarchy. Two palettes mixed inside one component.
- **References.** [Announcing v3 (Chakra UI)](https://chakra-ui.com/blog/announcing-v3); [Button (Chakra UI)](https://chakra-ui.com/docs/components/button); [Radii (Chakra UI)](https://chakra-ui.com/docs/theming/radii)

### MUI (Material UI) (`mui`)

The classic Material look: blue primary, Roboto, small corners, elevation shadows. Built on: Own primitives. Styling: CSS-in-JS. Frameworks: React. License: MIT, paid tier. Brings anatomy and look; rebuildable: partly.

- **What defines it.** The package's defaults, not the current Material system (that is the Material Design 3 reference; Material UI's docs still link the Material Design 2 guidelines): a blue primary and purple secondary, Roboto at a 14 pixel base with 13 type variants, uppercase buttons, small corners, a 25-step elevation scale and the ink ripple. The uppercase buttons, the radius, the spacing unit and the ripple are from knowledge of the defaults, not stated outright on the pages read. "Paid tier" stands for MUI X Pro and Premium.
- **Where it goes wrong.** It looks dated. Stacked elevations muddy the page. Uppercase buttons shout.
- **References.** [Palette (Material UI)](https://mui.com/material-ui/customization/palette/); [Typography (Material UI)](https://mui.com/material-ui/customization/typography/); [React Button component (Material UI)](https://mui.com/material-ui/react-button/)

### Ant Design (`ant-design`)

Enterprise React kit: compact controls, bright blue, a component for every back office. Built on: Own primitives. Styling: CSS-in-JS. Frameworks: React. License: MIT. Brings anatomy and look; rebuildable: partly.

- **What defines it.** An enterprise React kit, CSS-in-JS with an optional zero-runtime mode in version 6. Its seed tokens give a bright blue primary, a medium radius, a 14 pixel base font and 32 pixel controls, with default, dark and compact algorithms; its stated values are natural, certain, meaningful and growing. The MIT license is from knowledge: the README read links the license without its text.
- **Where it goes wrong.** Crowded forms, tiny text, and every screen looking like the same back office.
- **References.** [Customize Theme (Ant Design)](https://ant.design/docs/react/customize-theme); [Design Values (Ant Design)](https://ant.design/docs/spec/values); [ant-design/ant-design (GitHub)](https://github.com/ant-design/ant-design)

### daisyUI (`daisyui`)

Semantic Tailwind classes (btn, card) and dozens of themes, friendly and colorful. Built on: Tailwind plugin. Styling: Tailwind. Frameworks: Any (CSS classes). License: MIT. Brings anatomy and look; rebuildable: yes.

- **What defines it.** A Tailwind plugin of semantic classes (`btn`, `card`) with 35 themes in version 5. The default light theme has an indigo primary, a pink secondary, a teal accent, a near-black neutral, three base surfaces, and boxes rounder than fields. MIT.
- **Where it goes wrong.** Three saturated accents at once. The "content" color on a light status fill can be low contrast.
- **References.** [Introduction (daisyUI)](https://daisyui.com/docs/intro/); [Themes (daisyUI)](https://daisyui.com/docs/themes/); [light.css theme source (GitHub)](https://raw.githubusercontent.com/saadeghi/daisyui/master/packages/daisyui/src/themes/light.css)

### Flowbite (`flowbite`)

Tailwind utility components with data-attribute JS: clean, blue, gray, very complete. Built on: Tailwind, vanilla JS. Styling: Tailwind. Frameworks: Any (HTML + JS); community React, Vue, Svelte, Angular. License: MIT, paid tier. Brings anatomy and look; rebuildable: yes.

- **What defines it.** Tailwind components with vanilla JavaScript driven by data attributes; themes default (Inter), minimal, enterprise, playful and mono; a dark blue primary, rounded corners, gray borders and a thick focus ring. MIT, with a paid Pro (Figma system, blocks, dashboard). The Flowbite site returned 403, so the button look comes from the README's markup and general knowledge, not the button page.
- **Where it goes wrong.** Unthemed, it is stock Tailwind. Gradient buttons used too often.
- **References.** [themesberg/flowbite (GitHub)](https://github.com/themesberg/flowbite); [Flowbite README (GitHub)](https://raw.githubusercontent.com/themesberg/flowbite/main/README.md)

### Preline UI (`preline`)

Tailwind components and page blocks with headless JS plugins: crisp, blue, Inter. Built on: Tailwind, vanilla JS plugins. Styling: Tailwind. Frameworks: Any (HTML + JS). License: MIT and Preline UI Fair Use License, paid tier. Brings anatomy and look; rebuildable: yes.

- **What defines it.** Tailwind components and page blocks with 27 headless JavaScript plugins; the default theme is Inter with a blue primary, plus themes such as harvest, retro, ocean and moon; buttons are rounded, in solid, outline, ghost, soft, white and link. Licensed MIT and under the Preline UI Fair Use License, with a paid Pro.
- **Where it goes wrong.** Its focus style removes the outline and only shifts the fill, which fails a visible-focus check: the guidance asks for a ring.
- **References.** [htmlstreamofficial/preline (GitHub)](https://github.com/htmlstreamofficial/preline); [Buttons (Preline UI)](https://preline.co/docs/buttons.html); [Themes (Preline UI)](https://preline.co/docs/themes.html)

## Animated and effects

Effects and animated components. Attaching one brings its look, motion included (Animate UI also brings the anatomy of the primitives it animates). The guidance names the motion (springs, durations relative to the workspace's motion tokens, what leads), insists on prefers-reduced-motion, and says what Motion or CSS does in place of GSAP, canvas or WebGL, which a design cannot import.

### Aceternity UI (`aceternity-ui`)

Dark, cinematic hero effects: spotlights, beams, aurora, 3D cards and globes. Built on: Motion. Styling: Tailwind. Frameworks: React. License: Aceternity License (free components; no resale or redistribution), paid tier. Brings its look; rebuildable: partly.

- **What defines it.** Dark hero sections lit by effects (spotlight, background beams, aurora, meteors, sparkles, lamp), cards that tilt in 3D, text that writes itself in, and globes. Tailwind and Motion, compatible with shadcn/ui. The Aceternity License lets the free components be used in any number of products but forbids redistribution and resale; it is not open source. A paid All-Access tier adds blocks and templates. The canvas and shader pieces need a CSS or SVG stand-in; that they use WebGL or canvas is inferred, not stated on the page read.
- **Where it goes wrong.** Stacked effects. Glow behind muted text that fails contrast. Loops that never stop. Motion on navigation.
- **References.** [Components (Aceternity UI)](https://ui.aceternity.com/components); [Licence (Aceternity UI)](https://ui.aceternity.com/licence)

### Magic UI (`magic-ui`)

SaaS landing-page effects: marquee, number ticker, border beam, shimmer button. Built on: Motion. Styling: Tailwind. Frameworks: React. License: MIT, paid tier. Brings its look; rebuildable: partly.

- **What defines it.** Landing-page effects for software products: marquee, number ticker, border beam, shine border, shimmer button, animated beam, blur fade, text animate, bento grid, orbiting circles. MIT, with a paid Pro of templates and blocks. The globe, particles, confetti and icon cloud are canvas or WebGL and get a CSS stand-in.
- **Where it goes wrong.** Everything shimmering at once. Marquees and beams looping on screen forever.
- **References.** [magicuidesign/magicui (GitHub)](https://github.com/magicuidesign/magicui); [Components (Magic UI docs)](https://magicui.design/docs/components)

### React Bits (`react-bits`)

Showpiece text animations and WebGL backgrounds: split text, liquid chrome, ballpit. Built on: Motion, GSAP, three.js, OGL. Styling: CSS or Tailwind. Frameworks: React. License: MIT + Commons Clause, paid tier. Brings its look; rebuildable: partly.

- **What defines it.** More than 215 showpiece components: split, blur and shiny text, WebGL backgrounds (liquid chrome, light tunnel, strands, topography, metallic paint), a ballpit and a circular gallery, each in JavaScript or TypeScript and in CSS or Tailwind. The package lists GSAP, three.js, React Three Fiber, OGL, matter-js and Motion, so most of the heavy pieces are rebuilt as Motion or CSS approximations. MIT with the Commons Clause (use in products, no selling or redistributing the components); React Bits Pro is paid. Which component uses which library was read from the repository-wide package file, not per component.
- **Where it goes wrong.** Heavy dependencies for small effects. A continuous background behind text people have to read.
- **References.** [DavidHDev/react-bits (GitHub)](https://github.com/DavidHDev/react-bits); [LICENSE.md (React Bits, GitHub)](https://github.com/DavidHDev/react-bits/blob/main/LICENSE.md); [package.json (React Bits, GitHub)](https://raw.githubusercontent.com/DavidHDev/react-bits/main/package.json)

### Animate UI (`animate-ui`)

Animated drop-in versions of shadcn primitives: accordion, tabs, switch, toast. Built on: Radix, Base UI, React Aria, Motion. Styling: Tailwind. Frameworks: React. License: MIT + Commons Clause. Brings anatomy and look; rebuildable: yes.

- **What defines it.** Animated drop-in versions of shadcn/ui primitives on Radix, Base UI or React Aria (accordion, tabs, switch, checkbox, radio group, progress, toast, sliding number), plus animated icons, in Motion. MIT with the Commons Clause. Its docs pages did not render a full list, so backgrounds and text effects were not confirmed.
- **Where it goes wrong.** Bouncy springs on controls people use all the time. Motion that delays input.
- **References.** [imskyleen/animate-ui (GitHub)](https://github.com/imskyleen/animate-ui); [Animate UI](https://animate-ui.com)

### Motion Primitives (`motion-primitives`)

Restrained Motion building blocks: text effects, morphing dialog, animated number. Built on: Motion. Styling: Tailwind. Frameworks: React. License: MIT. Brings its look; rebuildable: yes.

- **What defines it.** Restrained Motion building blocks: text effect, shimmer, morph, loop and scramble; animated and sliding numbers; morphing dialog and popover; animated background; transition panel; spotlight; glow; progressive blur; infinite slider; tilt; magnetic. MIT. The docs site returned 403; the README and the component listing were read instead.
- **Where it goes wrong.** Shimmer on labels that are always visible. A morph on an action people repeat.
- **References.** [ibelick/motion-primitives (GitHub)](https://github.com/ibelick/motion-primitives); [components/core (Motion Primitives, GitHub)](https://github.com/ibelick/motion-primitives/tree/main/components/core)

### Cult UI (`cult-ui`)

Tactile, object-like shadcn components: dynamic island, dock, folded and shift cards. Built on: Motion, shadcn. Styling: Tailwind. Frameworks: React. License: MIT. Brings its look; rebuildable: partly.

- **What defines it.** More than 150 free components in a shadcn registry, tactile and object-like: dynamic island, dock, shift card, folded card, Kanban, a Mac screen, fluted glass, a globe. MIT; a separate commercial product funds it. How the fluted glass and the globe are built was not read; they are likely canvas or shader and get a CSS stand-in.
- **Where it goes wrong.** Edges made only of shadow. Hover motion on every card.
- **References.** [nolly-studio/cult-ui (GitHub)](https://github.com/nolly-studio/cult-ui)

### Eldora UI (`eldora-ui`)

Letter-by-letter text animations, device mockups and blocks for showing a product. Built on: shadcn registry. Styling: Tailwind. Frameworks: React. License: MIT. Brings its look; rebuildable: partly.

- **What defines it.** Text animations (letter and word pull-up, blur in, gradual spacing, wavy, font weight), device mockups, integration and logo timeline blocks, a globe and animated backgrounds, for showing a product. MIT, with no paid tier seen. No page read states its dependencies, so it is recorded as built on the shadcn registry.
- **Where it goes wrong.** Every heading animated. Letter effects on body text.
- **References.** [karthikmudunuri/eldoraui (GitHub)](https://github.com/karthikmudunuri/eldoraui); [Components (Eldora UI docs)](https://www.eldoraui.site/docs/components)

### Smooth UI (`smooth-ui`)

Small, polished micro-interactions: dynamic island, morphing buttons, scramble text. Built on: Motion. Styling: Tailwind. Frameworks: React. License: MIT. Brings its look; rebuildable: yes.

- **What defines it.** Small micro-interactions: a copy button, a dot-morph button, fluid morph, a dynamic island, expandable cards, a scrollable card stack, scramble on hover, wave and typewriter text, a cursor follower and an orb. Motion, Tailwind and Lucide icons, so it rebuilds closely. MIT.
- **Where it goes wrong.** Cursor followers and pulsing orbs in a work tool.
- **References.** [educlopez/smoothui (GitHub)](https://github.com/educlopez/smoothui)

### Bencho (`bencho`)

Small interactive blocks that answer your hand: a like, a send sheet, a toast stack, a wake slider. Built on: Motion. Styling: Plain CSS. Frameworks: React. License: MIT, paid tier. Brings its look; rebuildable: yes.

- **What defines it.** React blocks, each a folder with a component, a stylesheet and a README of props, written for React 19 and installed by copying or with the shadcn CLI; colors come from a few `--bencho-` variables with light and dark values. They use Motion for springs and Lucide for icons. The repository holds 43 free blocks and 30 sounds under MIT (the site counts them differently); Bencho Pro adds over 200 more blocks and sounds, an MCP server and a skill, and is paid. The homepage shows them as a bento wall of white cards on light gray. Also read: the docs (https://bencho.dev/docs). The visual details come from the homepage screenshot, not from the stylesheets.
- **Where it goes wrong.** Many animated blocks on one screen, motion that cannot be turned off, and the paid blocks used as a model.
- **References.** [Bencho (bencho.dev)](https://bencho.dev); [Docs (Bencho)](https://bencho.dev/docs); [cabralorenzo/bencho README (GitHub)](https://github.com/cabralorenzo/bencho)

## Considered and left out

- **Origin UI** ([originui.com](https://originui.com)): frozen and succeeded by coss ui, whose site it now redirects to. **Park UI** ([park-ui.com](https://park-ui.com)): its site did not load when its pictures were made.
- **21st.dev** ([21st.dev](https://21st.dev)) and **Uiverse** ([uiverse.io](https://uiverse.io)): marketplaces of components by many authors, not libraries with one look of their own. There is no single anatomy or look to attach, so they are not in the set.
- **Skiper UI** ([skiper-ui.com](https://skiper-ui.com)): uncommon interactions (image reveal, cursor trails, a dynamic island) on Motion and GSAP. Most of its components are paid, the homepage showed one free component, and no license file was found, so too little of it is free to describe.
- **Jolly UI** ([jollyui.dev](https://www.jollyui.dev/)): shadcn/ui's original look on React Aria Components. Its repository is archived and points to shadcn/ui, which now offers React Aria as a base, so the `shadcn` entry covers it.
- **Bits UI** and **Melt UI**: headless libraries for Svelte. Flipbook's designs are React, so they were not researched. **Reka UI** ([GitHub](https://github.com/unovue/reka-ui)), the Vue port of Radix, is noted in Radix Primitives' frameworks rather than listed on its own, since its parts follow Radix's.
- **Paid-only kits**, and the paid tiers of the libraries above (Untitled UI PRO, Aceternity All-Access, Magic UI Pro, React Bits Pro, Ariakit Plus, Chakra's premium components, MUI X Pro and Premium, the Pro versions of Flowbite and Preline, Tremor's premium blocks): an entry describes only what is free, and nothing is borrowed from what is sold.

## Add your own

**One of your own**, on the Libraries tab of **Explore ideas**, keeps a name, a link and your own notes in the workspace's `libraries.json` (the format is in [File formats](file-formats.md#librariesjson-referencesjson-and-patternsjson)). Your notes are the guidance the designer is told, and the link is sent with it as "The person's link". A workspace keeps up to 40 libraries of its own, listed first (the **Yours** chip shows only them). Write the notes the way the entries above are written: the parts and states to follow, the look in terms of the tokens, and what to leave out.
