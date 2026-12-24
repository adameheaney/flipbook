export const LIBRARY_KINDS = [
  { id: 'headless', name: 'Headless primitives' },
  { id: 'copy-paste', name: 'Copy-paste, styled' },
  { id: 'kit', name: 'Installable kits' },
  { id: 'animated', name: 'Animated and effects' },
];

export const LIBRARIES = [
  {
    id: "base-ui",
    name: "Base UI",
    link: "https://base-ui.com",
    kind: "headless",
    builtOn: "Own primitives",
    styling: "Unstyled",
    frameworks: "React",
    license: "MIT",
    rebuildable: "yes",
    mode: "anatomy",
    line: "Unstyled React parts from the Radix and MUI teams, with state on data attributes.",
    guidance: "Anatomy: every component is a set of named parts under one namespace; a menu is Root, Trigger, Portal, Positioner, Popup, Arrow, Item, Group, GroupLabel, RadioGroup, CheckboxItem and Separator, with SubmenuRoot and SubmenuTrigger for nesting. The Positioner places, the Popup carries the look; keep that split. State shows as data attributes: data-open and data-closed, data-highlighted on the item under the pointer or arrow keys, data-pressed, data-disabled, data-side and data-align, and data-starting-style and data-ending-style for enter and exit. Keyboard: arrows move a highlight that loops by default, Escape closes and focus returns to the Trigger; menus are modal by default, hover-opened ones never. Look: nothing ships, so surface, radius, edge, shadow, type and the highlight all come from the workspace tokens; grow short and small from the transform origin toward the trigger, on the motion tokens. Avoid styling the Positioner or inventing parts. Suits app chrome: menus, popovers, selects, dialogs.",
    refs: [
      {
        title: "Quick start (Base UI)",
        url: "https://base-ui.com/react/overview/quick-start"
      },
      {
        title: "Styling (Base UI)",
        url: "https://base-ui.com/react/handbook/styling"
      },
      {
        title: "Menu (Base UI)",
        url: "https://base-ui.com/react/components/menu"
      }
    ]
  },
  {
    id: "radix-primitives",
    name: "Radix Primitives",
    link: "https://www.radix-ui.com/primitives",
    kind: "headless",
    builtOn: "Own primitives",
    styling: "Unstyled",
    frameworks: "React (Vue port: Reka UI)",
    license: "MIT",
    rebuildable: "yes",
    mode: "anatomy",
    line: "The common headless baseline: WAI-ARIA parts, data-state, and asChild to swap elements.",
    guidance: "Anatomy: compound parts named for their role; a dropdown menu is Root, Trigger, Portal, Content, Arrow, Item, Group, Label, Separator, CheckboxItem, RadioGroup, RadioItem and ItemIndicator, with Sub, SubTrigger and SubContent for nesting. Content is both the placed layer and the visible panel. State lives in data-state (open or closed; checked, unchecked or indeterminate) with data-highlighted, data-disabled, data-side, data-align and data-orientation beside it. Keyboard follows the WAI-ARIA patterns: roving focus, typeahead, the arrow toward the reading direction opens a submenu, Escape closes and returns focus to the Trigger, and labels are skipped. asChild renders a part as your own element, so the Trigger can be the workspace's button. Look: unstyled, even an overlay covers nothing until styled, so every surface, edge, highlight and entry comes from the tokens; slide a few units in from data-side. Avoid hover-only states with no keyboard equal. Suits menus, dialogs, tabs and forms in dense app UI.",
    refs: [
      {
        title: "Introduction (Radix Primitives)",
        url: "https://www.radix-ui.com/primitives/docs/overview/introduction"
      },
      {
        title: "Styling (Radix Primitives)",
        url: "https://www.radix-ui.com/primitives/docs/guides/styling"
      },
      {
        title: "Dropdown Menu (Radix Primitives)",
        url: "https://www.radix-ui.com/primitives/docs/components/dropdown-menu"
      }
    ]
  },
  {
    id: "react-aria-components",
    name: "React Aria Components",
    link: "https://react-aria.adobe.com",
    kind: "headless",
    builtOn: "React Aria",
    styling: "Unstyled",
    frameworks: "React",
    license: "Apache-2.0",
    rebuildable: "partly",
    mode: "anatomy",
    line: "Adobe's unstyled parts; press and hover behave alike on mouse, touch and keys.",
    guidance: "Anatomy: each component renders one element, and larger ones are composed from shared pieces: a Select is Label, Button, SelectValue, Popover and ListBox with ListBoxItem, and other pickers reuse the same Popover and ListBox. Each part has a default class such as react-aria-ListBoxItem. State shows as data attributes that act like pseudo-classes but hold across mouse, touch and keyboard: data-hovered, data-pressed, data-focused, data-focus-visible, data-selected, data-disabled, and data-entering and data-exiting for overlays. Press and hover are normalized, so hover never sticks after a tap; put focus rings on data-focus-visible only. Render props let className and children react to state, such as a check mark on the selected item, and the Popover exposes the trigger width so a list matches its button. Look: nothing ships; the tokens set every surface, ring, radius and motion. Avoid styling :hover and :active directly. Suits forms, collections and touch-heavy or international apps; more machinery than a static page needs.",
    refs: [
      {
        title: "Getting started (React Aria)",
        url: "https://react-aria.adobe.com/getting-started"
      },
      {
        title: "Styling (React Aria)",
        url: "https://react-aria.adobe.com/styling"
      },
      {
        title: "adobe/react-spectrum (GitHub)",
        url: "https://github.com/adobe/react-spectrum"
      }
    ]
  },
  {
    id: "headless-ui",
    name: "Headless UI",
    link: "https://headlessui.com",
    kind: "headless",
    builtOn: "Own primitives",
    styling: "Unstyled",
    frameworks: "React, Vue",
    license: "MIT",
    rebuildable: "yes",
    mode: "anatomy",
    line: "Tailwind Labs' small set of unstyled, accessible controls with plain data attributes.",
    guidance: "Anatomy: flat, prefixed parts per component; a menu is Menu, MenuButton, MenuItems, MenuItem, MenuSection, MenuHeading and MenuSeparator, and the same naming runs through Listbox, Combobox, Popover, Disclosure, Dialog, Tabs, Switch, RadioGroup and the form fields. State is plain data attributes: data-open, data-focus on the item under mouse or keyboard, data-active while pressed, data-disabled, and data-closed, data-enter and data-leave when the transition prop is on. Keyboard: Enter, Space or the arrows open a menu onto its first or last item, arrows move, Home and End jump, a typed letter finds a match, Escape closes. The anchor prop sets a side, start or end alignment and a gap, then portals the panel. Look: made for Tailwind utilities but unstyled, so every fill, radius and shadow comes from the tokens; fade and scale slightly from data-closed. Avoid treating data-focus as the focus ring, since it also marks mouse hover. Suits app UI with a modest set of controls.",
    refs: [
      {
        title: "Headless UI (Tailwind Labs)",
        url: "https://headlessui.com/"
      },
      {
        title: "Dropdown Menu (Headless UI)",
        url: "https://headlessui.com/react/menu"
      },
      {
        title: "tailwindlabs/headlessui (GitHub)",
        url: "https://github.com/tailwindlabs/headlessui"
      }
    ]
  },
  {
    id: "ark-ui",
    name: "Ark UI",
    link: "https://ark-ui.com",
    kind: "headless",
    builtOn: "Zag.js",
    styling: "Unstyled",
    frameworks: "React, Vue, Solid, Svelte",
    license: "MIT",
    rebuildable: "yes",
    mode: "anatomy",
    line: "Chakra's state-machine primitives, one API across React, Vue, Solid and Svelte.",
    guidance: "Anatomy: every element is labeled twice, data-scope for the component and data-part for its role, so an accordion item is scope accordion, part item; build and style by that pair rather than by one-off classes. Over 45 components share the pattern. State is data-state (open, closed, checked and the like), driven by Zag.js state machines, so a component moves through the same steps in every framework and never lands in an impossible state. Keyboard and focus follow the WAI-ARIA patterns. Overlays stack with a --layer-index count added to one shared base z-index, never used as the whole value. Look: nothing ships; Chakra's Panda recipes are one route, but here the workspace tokens supply every surface, edge, ring and motion, keyed to scope, part and state. Avoid styling a part without its scope, which leaks into other components. Suits design systems that must serve several frameworks and wide widget sets; heavy for a single dialog.",
    refs: [
      {
        title: "Ark UI (Chakra Systems)",
        url: "https://ark-ui.com/"
      },
      {
        title: "Styling (Ark UI)",
        url: "https://ark-ui.com/docs/guides/styling"
      },
      {
        title: "chakra-ui/ark (GitHub)",
        url: "https://github.com/chakra-ui/ark"
      }
    ]
  },
  {
    id: "ariakit",
    name: "Ariakit",
    link: "https://ariakit.com",
    kind: "headless",
    builtOn: "Own primitives",
    styling: "Unstyled",
    frameworks: "React (Solid experimental)",
    license: "MIT, paid tier",
    rebuildable: "yes",
    mode: "anatomy",
    line: "Low-level ARIA components and stores, styled through data and ARIA attributes.",
    guidance: "Anatomy: flat, prefixed parts around a provider; a combobox is ComboboxProvider, Combobox (the input), ComboboxPopover, ComboboxItem, ComboboxGroup, ComboboxGroupLabel, ComboboxSeparator, ComboboxDisclosure and ComboboxCancel. State sits in the provider or a store, controlled or not, and the render prop swaps any part's element for your own. Styling hooks: data-active-item on the item under the keyboard or pointer, data-focus-visible that also covers items reached by virtual focus, data-enter and data-leave for transitions, data-open for keyframes, and ARIA attributes (aria-expanded, aria-checked, aria-invalid, aria-disabled) used straight as selectors. Popovers expose the anchor width and a transform origin. Focus: in composite widgets the input can keep focus while the active item moves, so style data-active-item, not :focus. Look: unstyled; the tokens set every surface, ring and motion. Avoid copying Ariakit Plus recipes, which are paid. Suits search, command menus and form-heavy UI built on standard ARIA patterns.",
    refs: [
      {
        title: "Guide (Ariakit)",
        url: "https://ariakit.com/guide"
      },
      {
        title: "Styling (Ariakit)",
        url: "https://ariakit.com/guide/styling"
      },
      {
        title: "Combobox (Ariakit)",
        url: "https://ariakit.com/components/combobox"
      }
    ]
  },
  {
    id: "shadcn",
    name: "shadcn/ui",
    link: "https://ui.shadcn.com",
    kind: "copy-paste",
    builtOn: "Base UI (default), Radix, React Aria",
    styling: "Tailwind",
    frameworks: "React",
    license: "MIT",
    rebuildable: "yes",
    mode: "both",
    line: "The copy-paste baseline: quiet neutral components you own and edit as source.",
    guidance: "Anatomy: compound parts with plain names (Card with Header, Title, Description, Content, Footer; Dialog with Trigger, Content, Title, Close); every fill pairs with a text color made for it; visible focus ring on every control, full keyboard support from the primitive underneath. Layout: simple stacks inside bordered cards and sheets. Density: medium; Nova, Mira and Rhea tighten it, Maia and Luma open it up. Type: one sans, small body, headings set apart by weight, not size jumps. Shape: one base radius scaled up and down from a single token; Lyra and Sera go square. Color: near-monochrome neutrals, primary is near-black in light mode, one destructive red. Depth: hairline borders, a whisper of shadow. Motion: quick fades and zooms on overlays. Avoid: brand color everywhere, gradients, heavy shadows, muted text too faint to pass contrast. Suits product apps and admin tools; reads generic for marketing unless a style is pushed.",
    refs: [
      {
        title: "Introduction (shadcn/ui)",
        url: "https://ui.shadcn.com/docs"
      },
      {
        title: "Theming (shadcn/ui)",
        url: "https://ui.shadcn.com/docs/theming"
      },
      {
        title: "shadcn create changelog (shadcn/ui)",
        url: "https://ui.shadcn.com/docs/changelog/2025-12-shadcn-create"
      }
    ]
  },
  {
    id: "coss-ui",
    name: "coss ui",
    link: "https://coss.com/ui",
    kind: "copy-paste",
    builtOn: "Base UI",
    styling: "Tailwind",
    frameworks: "React",
    license: "MIT",
    rebuildable: "yes",
    mode: "both",
    line: "shadcn's model rebuilt on Base UI, with alpha borders and more finished defaults.",
    guidance: "Anatomy: Base UI parts (Trigger, Popup, Positioner, Item) styled as primitives, then assembled into particles such as auth forms, data tables and date pickers; buttons carry a loading state that keeps their width; extra controls shadcn lacks (Autocomplete, Number Field, OTP Field, Empty). Layout: product screens built from ready patterns. Density: medium, controls slightly taller and calmer than shadcn. Type: one sans, headings marked by weight; a mono for code. Shape: one medium radius. Color: neutral ink, near-black primary, separate info, success and warning colors; sunken and selected surfaces are faint ink tints. Depth: semi-transparent borders paired with a small bottom shadow, so edges hold on any background. Signature patterns: alpha borders and soft lift on every control. Avoid: replacing alpha borders with solid grays, which breaks the depth. Suits SaaS apps and settings; too quiet for expressive marketing.",
    refs: [
      {
        title: "coss ui docs (coss.com)",
        url: "https://coss.com/ui/docs"
      },
      {
        title: "Styling (coss ui)",
        url: "https://coss.com/ui/docs/styling"
      },
      {
        title: "coss ui (coss.com)",
        url: "https://coss.com/ui"
      }
    ]
  },
  {
    id: "kibo-ui",
    name: "Kibo UI",
    link: "https://www.kibo-ui.com",
    kind: "copy-paste",
    builtOn: "Radix, via shadcn/ui",
    styling: "Tailwind",
    frameworks: "React",
    license: "MIT",
    rebuildable: "partly",
    mode: "both",
    line: "The bigger pieces shadcn leaves out: Gantt, Kanban, editor, dropzone, color picker.",
    guidance: "Anatomy: large composable widgets split into named parts, for example a Kanban with Provider, Board, Header, Cards and Card, or a Gantt with sidebar, timeline, feature rows and a today marker; drag and drop with keyboard alternatives. Layout: one heavy widget filling a panel, framed by plain shadcn chrome. Density: dense inside the widget, roomy around it. Type: small sans throughout, item titles in medium weight. Shape: shadcn radius on cards and columns. Color: inherits shadcn tokens; status color appears only as small dots or bars. Depth: bordered columns and cards, light shadow while an item is dragged. Motion: items slide into place on drop; keep it short and honor reduced motion. Avoid: decorating every card, color-coding beyond status. Suits project tools, roadmaps and editors; the rich editor and some drag logic need libraries we cannot import, so rebuild them simplified.",
    refs: [
      {
        title: "Kibo UI (kibo-ui.com)",
        url: "https://www.kibo-ui.com/"
      },
      {
        title: "kibo README (GitHub)",
        url: "https://github.com/haydenbleasel/kibo"
      }
    ]
  },
  {
    id: "tremor",
    name: "Tremor",
    link: "https://www.tremor.so",
    kind: "copy-paste",
    builtOn: "Radix",
    styling: "Tailwind",
    frameworks: "React",
    license: "Apache-2.0, paid tier",
    rebuildable: "partly",
    mode: "both",
    line: "Dashboard components and charts: KPI cards, bar lists and clean blue-accented charts.",
    guidance: "Anatomy: KPI card (label, large number, delta badge), bar list, progress bar, category bar, tracker, spark charts, area, bar, line and donut charts with a legend and tooltip; inputs and tables for filters. Layout: a dashboard grid of equal cards, filters on top. Density: medium; numbers big, labels small and gray. Type: one sans, tabular figures for every number, the metric the largest size on the card. Shape: medium radius, bordered cards. Color: gray neutrals with one blue accent for primary actions and the first series; red and emerald only for deltas. Depth: hairline border plus the smallest shadow. Motion: brief transitions only. Signature patterns: metric over sparkline, tracker strip of colored blocks. Avoid: rainbow series, gridline clutter, delta color without a sign or arrow. Suits analytics and admin; draw charts as plain SVG since its chart engine cannot be imported.",
    refs: [
      {
        title: "Tremor (tremor.so)",
        url: "https://www.tremor.so/"
      },
      {
        title: "tremor README (GitHub)",
        url: "https://github.com/tremorlabs/tremor"
      },
      {
        title: "Button (Tremor docs)",
        url: "https://tremor.so/docs/ui/button"
      }
    ]
  },
  {
    id: "intent-ui",
    name: "Intent UI",
    link: "https://intentui.com",
    kind: "copy-paste",
    builtOn: "React Aria",
    styling: "Tailwind",
    frameworks: "React",
    license: "MIT",
    rebuildable: "yes",
    mode: "both",
    line: "React Aria components with a crisp neutral look and the widest control set.",
    guidance: "Anatomy: React Aria Components underneath, so states are data attributes (hovered, pressed, focus-visible, selected, disabled) and focus rings show only for keyboard; strong date, time, color and tag controls, combobox, grid list and tree with typeahead and full keyboard. Layout: app shells with sidebar, navbar and sheets. Density: medium, slightly tighter than shadcn. Type: one sans, small labels above fields, description and error text under them. Shape: medium radius, consistent across inputs and buttons. Color: neutral with one primary color, the ring tinted with it. Depth: hairline borders, light shadow on popovers. Motion: short fades and slides on overlays, honoring reduced motion. Signature patterns: hover and pressed styles that only appear on real pointer hover, not touch. Avoid: focus rings on mouse click. Suits complex forms, scheduling and admin tools.",
    refs: [
      {
        title: "Intent UI (intentui.com)",
        url: "https://intentui.com/"
      },
      {
        title: "Introduction (Intent UI)",
        url: "https://intentui.com/docs/getting-started/introduction"
      },
      {
        title: "intentui README (GitHub)",
        url: "https://github.com/intentui/intentui"
      }
    ]
  },
  {
    id: "untitled-ui",
    name: "Untitled UI React",
    link: "https://www.untitledui.com/react",
    kind: "copy-paste",
    builtOn: "React Aria",
    styling: "Tailwind",
    frameworks: "React",
    license: "MIT, paid tier",
    rebuildable: "yes",
    mode: "both",
    line: "A polished Figma-born system: purple brand, soft gray shadows, every state drawn.",
    guidance: "Anatomy: React Aria underneath; fields with label, hint and error text, leading icons and trailing help; buttons in primary, secondary, tertiary and link-color variants; badges, avatars with status, tabs, tables with sortable headers, date pickers, modals, pagination. Layout: app pages with a sidebar, a page header with actions, then cards and tables. Density: comfortable, generous padding. Type: one sans, semibold headings, small gray supporting text. Shape: medium radius, inputs and buttons alike. Color: a wide gray scale doing most of the work and one brand scale, purple by default, for primary actions, focus rings and links; separate error, warning and success scales. Depth: thin borders plus soft, layered gray shadows. Signature patterns: featured icons in tinted circles, badges with a dot. Avoid: using the PRO-only sections as a model; only the free MIT set counts here. Suits SaaS dashboards and settings.",
    refs: [
      {
        title: "Untitled UI React (untitledui.com)",
        url: "https://www.untitledui.com/react"
      },
      {
        title: "Introduction (Untitled UI React docs)",
        url: "https://www.untitledui.com/react/docs/introduction"
      },
      {
        title: "untitleduico/react README (GitHub)",
        url: "https://github.com/untitleduico/react"
      }
    ]
  },
  {
    id: "boardui",
    name: "BoardUI",
    link: "https://www.boardui.com",
    kind: "copy-paste",
    builtOn: "React Aria",
    styling: "Tailwind",
    frameworks: "React",
    license: "MIT, paid tier",
    rebuildable: "yes",
    mode: "both",
    line: "A Figma-born React system for dashboards and AI chat: roomy rounded cards on one accent.",
    guidance: "Anatomy: React Aria controls (accordion, avatar, breadcrumb, button and button group, carousel, checkbox, chip, combobox, command palette, date picker, drawer, dropdown, file upload, modal, popover, tabs) with TanStack Table for grids; the base set is free. Layout: dashboard pages made of cards, each a title row, a headline number, then a list or chart. Density: comfortable, roomy cards. Type: one clean sans on a display, title, headline, body and mono caption scale. Shape: large rounded cards, pill chips and buttons. Color: a neutral scale and one accent, blue by default, with light and dark variables for all of it. Depth: hairline borders and light shadows, popovers lifted. Motion: an animated checkbox tick, a gradient radio dot, drawers from any edge. Signature patterns: stat tiles, assistant answer cards. Avoid: the Pro charts and templates as a model; only the free MIT set counts. Suits dashboards and AI chat.",
    refs: [
      {
        title: "BoardUI components (boardui.com)",
        url: "https://www.boardui.com/components"
      },
      {
        title: "Pricing and the free Starter (BoardUI)",
        url: "https://www.boardui.com/#pricing"
      },
      {
        title: "BoardUI README (GitHub)",
        url: "https://github.com/BoardUI/boardui"
      }
    ]
  },
  {
    id: "mantine",
    name: "Mantine",
    link: "https://mantine.dev",
    kind: "kit",
    builtOn: "Own primitives",
    styling: "CSS modules",
    frameworks: "React",
    license: "MIT",
    rebuildable: "partly",
    mode: "both",
    line: "A broad, tidy React kit: system type, small radius, one blue, calm gray chrome.",
    guidance: "Anatomy: plain named parts (Button with leftSection and rightSection, Input with label, description and error, Combobox, Spotlight command palette, Notifications); focus rings show only for keyboard users; loading puts a spinner over the button and disables it. Layout: AppShell with header, navbar and aside; Stack and Group for rhythm. Density: medium, with compact sizes that keep the font and cut padding. Type: system sans, regular body, semibold headings, modest steps. Shape: a small radius everywhere, the same on buttons, inputs and cards. Color: one primary (blue by default) and a cool gray scale; variants are filled, light (tinted fill, colored text), outline, subtle and default (white with a gray border). Depth: thin borders first, soft small shadows on cards and menus. Motion: short fades and slides on popovers. Avoid: gradients, heavy shadows, more than one accent. Suits dashboards and internal tools; feels generic for brand-led marketing.",
    refs: [
      {
        title: "Theme object (Mantine)",
        url: "https://mantine.dev/theming/theme-object/"
      },
      {
        title: "Button (Mantine)",
        url: "https://mantine.dev/core/button/"
      },
      {
        title: "mantinedev/mantine (GitHub)",
        url: "https://github.com/mantinedev/mantine"
      }
    ]
  },
  {
    id: "heroui",
    name: "HeroUI",
    link: "https://www.heroui.com",
    kind: "kit",
    builtOn: "React Aria",
    styling: "Tailwind",
    frameworks: "React",
    license: "Apache-2.0",
    rebuildable: "partly",
    mode: "both",
    line: "Formerly NextUI: soft, rounded React Aria components on a light gray canvas.",
    guidance: "Anatomy: compound parts in the React Aria manner (TextField with Label, Input, Description and FieldError; Select, ComboBox, Tabs, Disclosure, Toast, AlertDialog); keyboard and focus behave like native controls, with a visible offset focus ring. Layout: white Surface cards floating on a faintly gray page. Density: comfortable, touch friendly. Type: neutral sans, medium weight for labels and buttons. Shape: generously rounded; fields rounder than the base radius, buttons often fully pill shaped. Color: one vivid blue accent for primary actions, a pale neutral fill for secondary and default controls, muted gray for supporting text, danger and danger-soft for destructive ones. Depth: soft diffuse shadows on surfaces and overlays, borderless fields with a gentle fill. Motion: a small scale down on press, quick fades on overlays. Avoid: hard borders, sharp corners, dense tables. Suits consumer apps and friendly SaaS; too soft for dense data tools. Check muted text contrast on the gray canvas.",
    refs: [
      {
        title: "heroui-inc/heroui (GitHub)",
        url: "https://github.com/heroui-inc/heroui"
      },
      {
        title: "Colors (HeroUI)",
        url: "https://www.heroui.com/docs/react/getting-started/colors"
      },
      {
        title: "Button (HeroUI)",
        url: "https://www.heroui.com/docs/react/components/button"
      }
    ]
  },
  {
    id: "chakra-ui",
    name: "Chakra UI",
    link: "https://chakra-ui.com",
    kind: "kit",
    builtOn: "Ark UI",
    styling: "CSS-in-JS",
    frameworks: "React",
    license: "MIT, paid tier",
    rebuildable: "partly",
    mode: "both",
    line: "Accessible React kit on Ark UI: neutral gray defaults, palettes swapped per section.",
    guidance: "Anatomy: compound, slot-based parts (Dialog.Root, Dialog.Trigger, Dialog.Content; Field with label, helper and error text), behavior from Ark UI state machines, WAI-ARIA keyboard models, a focus ring in the palette color. Layout: Stack, Flex and Grid with spacing props. Density: medium. Type: neutral sans, semibold headings, steady size steps. Shape: a medium radius scale, small on fields and buttons, larger on cards and dialogs. Color: gray is the default palette, so a fresh screen reads monochrome; a colorPalette (blue, teal, purple...) is swapped in per section and every component draws its solid, subtle, muted, emphasized, contrast and fg roles from it. Button variants: solid, subtle, surface, outline, ghost, plain. Depth: light borders and small shadows; panels slightly lifted in dark mode. Motion: CSS keyframe fades and scales on overlays. Avoid: mixing palettes inside one component. Suits product UI and design systems that need theming; plain for expressive brands.",
    refs: [
      {
        title: "Announcing v3 (Chakra UI)",
        url: "https://chakra-ui.com/blog/announcing-v3"
      },
      {
        title: "Button (Chakra UI)",
        url: "https://chakra-ui.com/docs/components/button"
      },
      {
        title: "Radii (Chakra UI)",
        url: "https://chakra-ui.com/docs/theming/radii"
      }
    ]
  },
  {
    id: "mui",
    name: "MUI (Material UI)",
    link: "https://mui.com/material-ui/",
    kind: "kit",
    builtOn: "Own primitives",
    styling: "CSS-in-JS",
    frameworks: "React",
    license: "MIT, paid tier",
    rebuildable: "partly",
    mode: "both",
    line: "The classic Material look: blue primary, Roboto, small corners, elevation shadows.",
    guidance: "Anatomy: TextField (filled, outlined or standard, with floating label and helper text), Button (text, contained, outlined), AppBar, Drawer, Paper, Card, Dialog, Snackbar, Autocomplete; keyboard and focus follow WAI-ARIA, with a visible focus state on every control. Layout: an eight-step spacing unit, Grid and Stack, a top AppBar with an optional side Drawer. Density: medium. Type: a neutral sans at a small base size, thirteen named variants from h1 to overline; buttons set in uppercase medium weight. Shape: a small radius, nearly square. Color: one strong blue primary and a purple secondary, with error, warning, info and success roles. Depth: the signature: Paper sits on numbered elevation shadows, contained buttons and app bars raised. Motion: ink ripples spreading from the press point, the enter and exit easings on what comes and goes. Avoid: pills, flat borderless cards. These are the package's defaults; the Material Design 3 reference covers the newer system. Suits admin and enterprise apps; dated for consumer brands.",
    refs: [
      {
        title: "Palette (Material UI)",
        url: "https://mui.com/material-ui/customization/palette/"
      },
      {
        title: "Typography (Material UI)",
        url: "https://mui.com/material-ui/customization/typography/"
      },
      {
        title: "React Button component (Material UI)",
        url: "https://mui.com/material-ui/react-button/"
      }
    ]
  },
  {
    id: "ant-design",
    name: "Ant Design",
    link: "https://ant.design",
    kind: "kit",
    builtOn: "Own primitives",
    styling: "CSS-in-JS",
    frameworks: "React",
    license: "MIT",
    rebuildable: "partly",
    mode: "both",
    line: "Enterprise React kit: compact controls, bright blue, a component for every back office.",
    guidance: "Anatomy: the widest coverage here: Form with Form.Item labels, rules and inline validation, Table with sorting, filters, selection and pagination, Tree, Transfer, Cascader, DatePicker, Steps, Descriptions, Statistic, Result, message and notification. Layout: Layout with Sider, Header and Content; a 24-column grid. Density: compact by default: short controls, a small base size, tight rows; a compact algorithm goes tighter still. Type: system sans at a small base size, headings in a few steps, gray secondary text. Shape: a small, consistent radius on buttons, inputs and cards. Color: one bright blue primary derived into a full ramp; white surfaces, light gray dividers and table headers. Depth: hairline borders, a faint shadow under primary buttons, floating shadows only on dropdowns and modals. Motion: quick, functional ease-out transitions. Signature: dense tables and forms read as one calm grid. Avoid: decorative imagery, oversized type. Suits admin consoles and data entry; heavy for marketing or mobile.",
    refs: [
      {
        title: "Customize Theme (Ant Design)",
        url: "https://ant.design/docs/react/customize-theme"
      },
      {
        title: "Design Values (Ant Design)",
        url: "https://ant.design/docs/spec/values"
      },
      {
        title: "ant-design/ant-design (GitHub)",
        url: "https://github.com/ant-design/ant-design"
      }
    ]
  },
  {
    id: "daisyui",
    name: "daisyUI",
    link: "https://daisyui.com",
    kind: "kit",
    builtOn: "Tailwind plugin",
    styling: "Tailwind",
    frameworks: "Any (CSS classes)",
    license: "MIT",
    rebuildable: "yes",
    mode: "both",
    line: "Semantic Tailwind classes (btn, card) and dozens of themes, friendly and colorful.",
    guidance: "Anatomy: one class per part with modifiers: btn with btn-primary, btn-outline, btn-ghost, btn-soft; card with card-body and card-title; plus modal, drawer, dropdown, tabs, steps, stat, badge, alert, toast, chat bubble; mostly CSS, with native details, dialog and checkbox doing the work, so focus is the browser's. Layout: plain blocks; navbar, footer and hero sections ready-made. Density: medium, two size controls for fields and selectors. Type: inherits the page font; bold card titles. Shape: three radii: boxes (cards, modals) rounded, fields smaller, selectors (checkbox, toggle, badge) their own. Color: semantic roles, each with a content color for text on it: primary (indigo by default), secondary (pink), accent (teal), neutral (near black), three base surfaces stepping from white to light gray, and info, success, warning, error. Depth: a subtle depth effect on buttons and fields, optional noise. Motion: short CSS transitions. Avoid: using all three accents on one screen. Suits prototypes, landing pages, playful apps; too candy-like for serious enterprise.",
    refs: [
      {
        title: "Introduction (daisyUI)",
        url: "https://daisyui.com/docs/intro/"
      },
      {
        title: "Themes (daisyUI)",
        url: "https://daisyui.com/docs/themes/"
      },
      {
        title: "light.css theme source (GitHub)",
        url: "https://raw.githubusercontent.com/saadeghi/daisyui/master/packages/daisyui/src/themes/light.css"
      }
    ]
  },
  {
    id: "flowbite",
    name: "Flowbite",
    link: "https://flowbite.com",
    kind: "kit",
    builtOn: "Tailwind, vanilla JS",
    styling: "Tailwind",
    frameworks: "Any (HTML + JS); community React, Vue, Svelte, Angular",
    license: "MIT, paid tier",
    rebuildable: "yes",
    mode: "both",
    line: "Tailwind utility components with data-attribute JS: clean, blue, gray, very complete.",
    guidance: "Anatomy: markup recipes driven by data attributes (data-modal-toggle, data-dropdown-toggle, data-tabs-target) for modal, drawer, dropdown, tabs, accordion, carousel, datepicker, speed dial, stepper, plus data tables, charts, chat bubbles and device mockups. Layout: navbar, sidebar, footer and section blocks on a centered container. Density: medium. Type: a neutral sans (Inter in the default theme), medium buttons, gray body text. Shape: rounded-large on buttons, inputs, cards and modals; pills as an option. Color: a deep blue primary for buttons and links, white surfaces, light gray borders and fills, dark gray surfaces in dark mode; alternative buttons are white with a gray border. Depth: thin borders with small shadows; modals and dropdowns lifted. Focus: a thick soft-colored ring around focused buttons and fields; keep it. Motion: brief CSS transitions on toggles. Avoid: gradient buttons everywhere. Suits marketing sites, dashboards and quick admin UIs; looks like stock Tailwind if left unthemed.",
    refs: [
      {
        title: "themesberg/flowbite (GitHub)",
        url: "https://github.com/themesberg/flowbite"
      },
      {
        title: "Flowbite README (GitHub)",
        url: "https://raw.githubusercontent.com/themesberg/flowbite/main/README.md"
      }
    ]
  },
  {
    id: "preline",
    name: "Preline UI",
    link: "https://preline.co",
    kind: "kit",
    builtOn: "Tailwind, vanilla JS plugins",
    styling: "Tailwind",
    frameworks: "Any (HTML + JS)",
    license: "MIT and Preline UI Fair Use License, paid tier",
    rebuildable: "yes",
    mode: "both",
    line: "Tailwind components and page blocks with headless JS plugins: crisp, blue, Inter.",
    guidance: "Anatomy: Tailwind markup plus headless plugins (overlay, dropdown, accordion, tabs, combobox, select, carousel, stepper, datepicker), each wiring keyboard and aria state through classes; hundreds of ready blocks (heroes, pricing, navbars, tables). Layout: section blocks on a centered container; app layouts with a sidebar. Density: medium, with roomy marketing sections. Type: a neutral sans (Inter in the default theme), small medium-weight buttons, muted gray supporting text. Shape: rounded-large on buttons, inputs and cards. Color: named by job (accent, surface, border, muted text) with a blue accent; button types solid, outline, ghost, soft (tinted fill, dark text), white and link. Depth: hairline borders, a very small shadow on white buttons and cards. Motion: short transitions on overlays and dropdowns. Focus: the kit drops the outline and only changes the fill on focus; add a visible ring to pass. Suits SaaS marketing, dashboards and admin pages; anonymous without a theme.",
    refs: [
      {
        title: "htmlstreamofficial/preline (GitHub)",
        url: "https://github.com/htmlstreamofficial/preline"
      },
      {
        title: "Buttons (Preline UI)",
        url: "https://preline.co/docs/buttons.html"
      },
      {
        title: "Themes (Preline UI)",
        url: "https://preline.co/docs/themes.html"
      }
    ]
  },
  {
    id: "aceternity-ui",
    name: "Aceternity UI",
    link: "https://ui.aceternity.com",
    kind: "animated",
    builtOn: "Motion",
    styling: "Tailwind",
    frameworks: "React",
    license: "Aceternity License (free components; no resale or redistribution), paid tier",
    rebuildable: "partly",
    mode: "look",
    line: "Dark, cinematic hero effects: spotlights, beams, aurora, 3D cards and globes.",
    guidance: "Layout: one full-bleed hero carries the effect, with a centered headline over it; the rest of the page stays calm. Type: a large heavy headline, often revealed or given a gradient, against small muted text. Color: near-black surfaces with one glowing accent; keep muted text above contrast minimums even over the glow. Depth: light instead of shadow: spotlight cones, beams, sparkles, glowing borders. Motion: Spotlight sweeps in once; Background Beams and Aurora drift on slow, long loops; 3D Card tilts toward the pointer on a soft spring; Text Generate fades words in with a short stagger. Rebuild with motion/react plus CSS gradients, masks and SVG; canvas and shader pieces (Canvas Reveal, Vortex, Cloud Shader, the globes) become a CSS gradient or SVG stand-in. Honor prefers-reduced-motion: show the final frame and stop loops. Avoid: motion on navigation, lists or anything seen constantly; more than one effect per screen. Suits launch and marketing pages; wrong for working app screens.",
    refs: [
      {
        title: "Components (Aceternity UI)",
        url: "https://ui.aceternity.com/components"
      },
      {
        title: "Licence (Aceternity UI)",
        url: "https://ui.aceternity.com/licence"
      }
    ]
  },
  {
    id: "magic-ui",
    name: "Magic UI",
    link: "https://magicui.design",
    kind: "animated",
    builtOn: "Motion",
    styling: "Tailwind",
    frameworks: "React",
    license: "MIT, paid tier",
    rebuildable: "partly",
    mode: "look",
    line: "SaaS landing-page effects: marquee, number ticker, border beam, shimmer button.",
    guidance: "Layout: a marketing page assembled from effect blocks: a Bento Grid of features, a Marquee of logos or testimonials, Orbiting Circles around a product icon. Type: Text Animate, Blur Fade and Number Ticker bring headlines and stats in once as they enter view; Animated Shiny Text and Aurora Text add a moving sheen to one short label. Shape: rounded cards; Border Beam and Shine Border trace light along an edge. Color: neutral surfaces, effects tinted with the accent. Motion: entrances are short fades with a slight upward move and a stagger; Number Ticker springs to its value; Marquee and beams loop at a steady linear pace. Everything rebuilds in motion/react and CSS except Globe, Particles, Confetti and Icon Cloud, which draw on canvas or WebGL: use an SVG or CSS stand-in. Honor prefers-reduced-motion: final values, no loops, a paused Marquee. Avoid: shimmer or beams on controls seen all day. Suits landing pages and launch moments; not dense tools.",
    refs: [
      {
        title: "magicuidesign/magicui (GitHub)",
        url: "https://github.com/magicuidesign/magicui"
      },
      {
        title: "Components (Magic UI docs)",
        url: "https://magicui.design/docs/components"
      }
    ]
  },
  {
    id: "react-bits",
    name: "React Bits",
    link: "https://reactbits.dev",
    kind: "animated",
    builtOn: "Motion, GSAP, three.js, OGL",
    styling: "CSS or Tailwind",
    frameworks: "React",
    license: "MIT + Commons Clause, paid tier",
    rebuildable: "partly",
    mode: "look",
    line: "Showpiece text animations and WebGL backgrounds: split text, liquid chrome, ballpit.",
    guidance: "Layout: one striking background or text effect fills a hero or a section break; the content over it stays plain and legible. Type: Split Text, Blur Text and Shiny Text reveal a headline by letter or word with a stagger, once. Imagery: the Backgrounds (Liquid Chrome, Light Tunnel, Strands, Topography, Metallic Paint) are the imagery; Circular Gallery and Profile Card turn photos into objects that bend and tilt. Motion: much of it runs on GSAP, three.js, OGL or matter-js. Rebuild text effects with motion/react staggers and springs, and GSAP timelines as Motion sequences; WebGL and physics pieces (Ballpit, Liquid Chrome, Fluid Glass) become a slow CSS gradient, a blurred SVG shape or a still image. Honor prefers-reduced-motion: render the end state and stop loops. Avoid: continuous backgrounds behind text people read, effects on navigation or repeated items, more than one showpiece per page. Suits portfolios, launches and playful brands; wrong for product UI.",
    refs: [
      {
        title: "DavidHDev/react-bits (GitHub)",
        url: "https://github.com/DavidHDev/react-bits"
      },
      {
        title: "LICENSE.md (React Bits, GitHub)",
        url: "https://github.com/DavidHDev/react-bits/blob/main/LICENSE.md"
      },
      {
        title: "package.json (React Bits, GitHub)",
        url: "https://raw.githubusercontent.com/DavidHDev/react-bits/main/package.json"
      }
    ]
  },
  {
    id: "animate-ui",
    name: "Animate UI",
    link: "https://animate-ui.com",
    kind: "animated",
    builtOn: "Radix, Base UI, React Aria, Motion",
    styling: "Tailwind",
    frameworks: "React",
    license: "MIT + Commons Clause",
    rebuildable: "yes",
    mode: "both",
    line: "Animated drop-in versions of shadcn primitives: accordion, tabs, switch, toast.",
    guidance: "Anatomy: the same parts as the shadcn components it replaces: Accordion with item, trigger and content; Tabs with list, triggers and a moving highlight; Switch with track and thumb; Checkbox, Radio Group, Progress and Toast. Keyboard and focus behavior come from Radix, Base UI or React Aria and stay intact. Layout, density and look follow the app; only state changes move. Motion: the tab highlight slides to the active trigger as one shared element; accordion content opens by height on a spring; the switch thumb springs across; the checkmark draws its path; Sliding Number rolls digits. Keep durations near the hover duration so controls stay quick. Honor prefers-reduced-motion: swap state instantly or crossfade. Avoid: bouncy springs on controls used dozens of times a session, animated focus rings, motion that delays input. Suits app UI that wants polish without spectacle; unnecessary where controls rarely change.",
    refs: [
      {
        title: "imskyleen/animate-ui (GitHub)",
        url: "https://github.com/imskyleen/animate-ui"
      },
      {
        title: "Animate UI",
        url: "https://animate-ui.com"
      }
    ]
  },
  {
    id: "motion-primitives",
    name: "Motion Primitives",
    link: "https://motion-primitives.com",
    kind: "animated",
    builtOn: "Motion",
    styling: "Tailwind",
    frameworks: "React",
    license: "MIT",
    rebuildable: "yes",
    mode: "look",
    line: "Restrained Motion building blocks: text effects, morphing dialog, animated number.",
    guidance: "Layout: effects sit inside ordinary layouts rather than taking over a hero. Type: Text Effect reveals by word or letter with blur and fade; Text Shimmer passes a soft highlight across a label; Text Morph and Text Loop swap words in place; Sliding Number and Animated Number roll digits to a new value. Depth: Spotlight and Glow Effect add soft light under the pointer; Progressive Blur fades an edge. Motion: springs with little bounce, and shared layout animation does the work: Morphing Dialog and Morphing Popover grow out of the element that opened them, Animated Background slides one highlight between options, Transition Panel crossfades content with direction. Infinite Slider is the only loop. Everything rebuilds in motion/react. Honor prefers-reduced-motion: crossfade instead of morph, numbers jump to value, sliders stop. Avoid: shimmer on labels always in view, morphing on high-frequency actions. Suits product UI and portfolios that want considered motion rather than spectacle.",
    refs: [
      {
        title: "ibelick/motion-primitives (GitHub)",
        url: "https://github.com/ibelick/motion-primitives"
      },
      {
        title: "components/core (Motion Primitives, GitHub)",
        url: "https://github.com/ibelick/motion-primitives/tree/main/components/core"
      }
    ]
  },
  {
    id: "cult-ui",
    name: "Cult UI",
    link: "https://www.cult-ui.com",
    kind: "animated",
    builtOn: "Motion, shadcn",
    styling: "Tailwind",
    frameworks: "React",
    license: "MIT",
    rebuildable: "partly",
    mode: "look",
    line: "Tactile, object-like shadcn components: dynamic island, dock, folded and shift cards.",
    guidance: "Layout: components read as small physical objects placed in a normal shadcn page. Shape: rounded, layered surfaces; Dynamic Island and Mac screen borrow hardware forms. Depth: soft layered shadows and inner highlights; keep a visible edge or border so cards do not rely on shadow alone. Motion: Dynamic Island grows between compact and expanded states on a shared layout spring; Dock magnifies icons near the pointer; Shift card and Folded card move their layers on hover; Kanban cards lift and settle on drag. Rebuild with motion/react layout animations; Globe and Fluted glass lean on canvas or shader work, so use an SVG globe, or a CSS repeating gradient with a backdrop blur. Honor prefers-reduced-motion: snap between states. Avoid: hover motion on every card of a grid, magnification on a dock used constantly. Suits landing pages and showcases; in app UI, use one piece at a time.",
    refs: [
      {
        title: "nolly-studio/cult-ui (GitHub)",
        url: "https://github.com/nolly-studio/cult-ui"
      }
    ]
  },
  {
    id: "eldora-ui",
    name: "Eldora UI",
    link: "https://www.eldoraui.site",
    kind: "animated",
    builtOn: "shadcn registry",
    styling: "Tailwind",
    frameworks: "React",
    license: "MIT",
    rebuildable: "partly",
    mode: "look",
    line: "Letter-by-letter text animations, device mockups and blocks for showing a product.",
    guidance: "Layout: product-showcase sections: a device mockup (browser, phone, laptop) framing a screen, an Integrations grid, a Logo Timeline, a Testimonial Slider. Type: the text animations carry the character: Letter Pull Up, Word Pull Up, Blur In, Gradual Spacing, Wavy and Font Weight text bring a headline in once, staggered by letter or word. Imagery: mockups hold real product screens; Cobe Globe and Map add geography. Motion: short staggered entrances, a soft spring on Card Flip Hover, a looping light on Photon Beam. Rebuild in motion/react; the WebGL globe and the animated backgrounds (Hacker, Novatrix, Photon Beam) become SVG or CSS gradients. Honor prefers-reduced-motion: show the text already set and stop loops. Avoid: animating every heading, letter effects on body text, looping backgrounds behind content people read. Suits marketing and launch pages; not app screens.",
    refs: [
      {
        title: "karthikmudunuri/eldoraui (GitHub)",
        url: "https://github.com/karthikmudunuri/eldoraui"
      },
      {
        title: "Components (Eldora UI docs)",
        url: "https://www.eldoraui.site/docs/components"
      }
    ]
  },
  {
    id: "smooth-ui",
    name: "Smooth UI",
    link: "https://smoothui.dev",
    kind: "animated",
    builtOn: "Motion",
    styling: "Tailwind",
    frameworks: "React",
    license: "MIT",
    rebuildable: "yes",
    mode: "look",
    line: "Small, polished micro-interactions: dynamic island, morphing buttons, scramble text.",
    guidance: "Layout: single pieces dropped into ordinary screens, not whole sections. Type: Scramble Hover, Wave Text and Typewriter Text play with one short label. Shape: rounded and soft; Clip Corners Button cuts its corners on hover. Motion: the micro-interaction is the point: Button Copy morphs its icon to a check and back, Dot Morph Button and Fluid Morph reshape on a state change, Dynamic Island and Expandable Cards grow on a shared layout spring, Scrollable Card Stack and App Download Stack fan cards on hover or scroll, Cursor Follow trails the pointer, Siri Orb pulses. Springs are quick with light bounce. Everything rebuilds in motion/react and lucide-react. Honor prefers-reduced-motion: swap states instantly, stop the orb and the cursor trail. Avoid: cursor followers in work tools, scramble on text people need to read, pulsing elements that are always on screen. Suits landing pages and feedback moments such as copy, save and success.",
    refs: [
      {
        title: "educlopez/smoothui (GitHub)",
        url: "https://github.com/educlopez/smoothui"
      }
    ]
  },
  {
    id: "bencho",
    name: "Bencho",
    link: "https://bencho.dev",
    kind: "animated",
    builtOn: "Motion",
    styling: "Plain CSS",
    frameworks: "React",
    license: "MIT, paid tier",
    rebuildable: "yes",
    mode: "look",
    line: "Small interactive blocks that answer your hand: a like, a send sheet, a toast stack, a wake slider.",
    guidance: "Layout: one small block per card, white on a light gray ground, set into a real app screen such as a send-money sheet or a huddle. Density: phone-sized and compact. Type: one clean sans, a bold title, quiet gray supporting text. Shape: generous radius on cards, full pills for primary buttons and chips. Color: near-black ink and white with one accent per block; the blocks read their colors from a few prefixed variables, light and dark. Depth: almost flat; separation by tone, not shadow. Motion: the character; spring presses, bursts on like, a rolling counter, a stack of toasts that settle, a folding bill, cards that swap. Signature patterns: every control answers the pointer within a frame, and state changes animate instead of jumping. Avoid: several animated blocks on one screen, sound or motion that cannot be turned off, and the paid blocks as a model; only the free MIT set counts. Suits consumer finance, social and messaging.",
    refs: [
      {
        title: "Bencho (bencho.dev)",
        url: "https://bencho.dev"
      },
      {
        title: "Docs (Bencho)",
        url: "https://bencho.dev/docs"
      },
      {
        title: "cabralorenzo/bencho README (GitHub)",
        url: "https://github.com/cabralorenzo/bencho"
      }
    ]
  },
];
