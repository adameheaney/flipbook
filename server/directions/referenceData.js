export const REFERENCE_GROUPS = ['Design systems', 'Music and media', 'Finance', 'Productivity and developer tools',
  'Communication', 'Shopping', 'Travel and home', 'Learning and wellbeing', 'Maps, news and sports', 'AI tools'];

export const REFERENCES = [
  {
    id: "apple-hig",
    name: "Apple Human Interface Guidelines",
    link: "https://developer.apple.com/design/human-interface-guidelines/",
    kind: "system",
    group: "Design systems",
    platforms: "iOS, iPadOS, macOS, watchOS, tvOS, visionOS",
    mode: "both",
    line: "Apple's platform rules: semantic colors, text styles, glass controls over content.",
    guidance: "Anatomy: a large title that collapses on scroll, tab bar or sidebar, grouped lists with disclosure rows, sheets for focused tasks; clear pressed and focus states. Layout: respect safe areas and margins; most important content top and leading; group with space, containers or separators; show more or less by size, never different features. Density: comfortable, generous touch targets. Type: the system sans through named text styles; hierarchy from size, weight and a secondary label color; Regular to Bold only, never thin weights at small sizes; without a system-style sans, use the closest sans. Shape: continuous rounded corners, nested radii kept concentric. Color: semantic roles (label, secondary label, grouped background); one tint for interactive things only. Depth: controls float on a translucent material above content; keep text on it high contrast. Motion: brief, physical, interruptible; honor reduced motion. Avoid: hard-coded colors, color as the only signal, tinted glass everywhere. Suits native-feeling apps and settings; too platform-bound for brand-led marketing.",
    refs: [
      {
        title: "Color (Apple Human Interface Guidelines)",
        url: "https://developer.apple.com/design/human-interface-guidelines/color"
      },
      {
        title: "Typography (Apple Human Interface Guidelines)",
        url: "https://developer.apple.com/design/human-interface-guidelines/typography"
      },
      {
        title: "Layout (Apple Human Interface Guidelines)",
        url: "https://developer.apple.com/design/human-interface-guidelines/layout"
      }
    ]
  },
  {
    id: "material-3",
    name: "Material Design 3",
    link: "https://m3.material.io",
    kind: "system",
    group: "Design systems",
    platforms: "Android, web, Flutter",
    mode: "both",
    line: "Google's tonal system: color roles, a rounded shape scale, five button emphases.",
    guidance: "Anatomy: buttons in falling emphasis (filled, tonal, outlined, text), a floating action button for the one key action; top app bar, navigation bar or rail, cards, chips, dialogs, sheets. Layout: canonical panes (list and detail, feed, supporting pane) that reflow with width. Density: roomy and touch-first. Type: five roles (display, headline, title, body, label), each in large, medium and small; a brand face for display and headline, a plain sans for the rest. Shape: a scale from none to full; small parts get small radii, containers larger, chips and buttons fully round. Color: every fill has an on-color for its content; tinted containers carry secondary emphasis; surfaces step through container tones instead of borders. Depth: mostly tonal; shadow only to separate from busy content or during drag. Motion: soft landings; things grow from their source. Avoid: shadows everywhere, more than one filled button per view. Suits Android and friendly product UI; reads generic where a strong brand is wanted.",
    refs: [
      {
        title: "Color (Material Web docs, GitHub)",
        url: "https://github.com/material-components/material-web/blob/main/docs/theming/color.md"
      },
      {
        title: "Typography (Material Web docs, GitHub)",
        url: "https://github.com/material-components/material-web/blob/main/docs/theming/typography.md"
      },
      {
        title: "Buttons (Material Web docs, GitHub)",
        url: "https://github.com/material-components/material-web/blob/main/docs/components/button.md"
      }
    ]
  },
  {
    id: "fluent-2",
    name: "Fluent 2",
    link: "https://fluent2.microsoft.design",
    kind: "system",
    group: "Design systems",
    platforms: "Windows, web, iOS, Android",
    mode: "both",
    line: "Microsoft's productivity system: neutral layers, brand color for action, soft shadows.",
    guidance: "Anatomy: command bars, tab lists, menus, dialogs, cards, person avatars and callouts with a beak; keyboard focus thickens the control's stroke. Layout: left navigation and a command bar over left-aligned content. Density: medium, with compact options for dense tools. Type: one neutral system sans on a semantic ramp from caption to display; Regular and Semibold carry nearly everything; sentence case, never all caps. Shape: a small radius on buttons and inputs, larger on popovers and sheets, square at screen edges, circles only for people, pills for tags and toggles. Color: neutrals do the work and signal state; brand color on primary buttons and selection, never large fields; status colors always paired with text or an icon. Depth: a shadow ramp where blur grows with distance, each shadow a sharp key plus a soft ambient. Motion: quick, directional, functional. Avoid: brand-colored backgrounds, centered body text. Suits productivity and enterprise; too reserved for expressive consumer brands.",
    refs: [
      {
        title: "Color (Fluent 2 Design System)",
        url: "https://fluent2.microsoft.design/color"
      },
      {
        title: "Elevation (Fluent 2 Design System)",
        url: "https://fluent2.microsoft.design/elevation"
      },
      {
        title: "Shapes (Fluent 2 Design System)",
        url: "https://fluent2.microsoft.design/shapes"
      }
    ]
  },
  {
    id: "carbon",
    name: "Carbon",
    link: "https://carbondesignsystem.com",
    kind: "system",
    group: "Design systems",
    platforms: "Web",
    mode: "both",
    line: "IBM's grid-strict system: square corners, layered grays, productive type and motion.",
    guidance: "Anatomy: shell header and side nav, data tables with toolbars and batch actions, tiles, tabs, inline notifications; focus is a solid inset border in the interactive color. Layout: the 2x grid on a small square mini unit; 16 columns on large screens; boxes keep set aspect ratios; text aligns to box padding. Density: productive and compact. Type: a neutral grotesque (open Plex fits; if absent, the closest sans); compact productive styles for UI, larger expressive ones for editorial; Light, Regular and SemiBold. Shape: square corners nearly everywhere; fields have a bottom border, not a full box. Color: four themes, white to near black; depth from alternating gray layers; one blue for links and the primary action; hover shifts a half step, selected a full step. Depth: flat. Motion: productive curves for tasks, expressive for rare big moments; duration scales with distance. Avoid: pills, decoration. Suits enterprise, data and dashboards; cold where warmth matters.",
    refs: [
      {
        title: "Color overview (Carbon Design System)",
        url: "https://carbondesignsystem.com/elements/color/overview/"
      },
      {
        title: "2x Grid overview (Carbon Design System)",
        url: "https://carbondesignsystem.com/elements/2x-grid/overview/"
      },
      {
        title: "Motion overview (Carbon Design System)",
        url: "https://carbondesignsystem.com/elements/motion/overview/"
      }
    ]
  },
  {
    id: "polaris",
    name: "Polaris",
    link: "https://polaris-react.shopify.com",
    kind: "system",
    group: "Design systems",
    platforms: "Web (Shopify admin)",
    mode: "both",
    line: "Shopify's admin language: a black and white canvas, sectioned cards, toned status.",
    guidance: "Anatomy: a page with title and one primary action, sections as cards, index tables with bulk actions, badges, banners, modals with one primary action. Layout: one main column with an optional narrower secondary column; stacks and grids with explicit gaps from one scale. Density: medium; merchants scan many rows. Type: one neutral sans; the page title is the largest heading and nested headings step down with depth; headings differ by weight and size, never by color or underline. Shape: moderately rounded cards and buttons. Color: mostly black and white so color stands out; tone means status only: success, caution for paused, warning for in progress, critical for blocked or errors; categories go in neutral chips; text contrast at least AA. Depth: soft shadow on cards over a light gray page, little else lifts. Imagery: one consistent illustration style. Motion: minimal. Avoid: colored text for meaning, decorative badges, the Shopify logo. Suits commerce and admin back offices; too plain for storefronts.",
    refs: [
      {
        title: "Visual design (Shopify App Design Guidelines)",
        url: "https://shopify.dev/docs/apps/design/visual-design"
      },
      {
        title: "Using Polaris web components (Shopify.dev)",
        url: "https://shopify.dev/docs/api/polaris/using-polaris-web-components"
      },
      {
        title: "Shopify/polaris README (GitHub)",
        url: "https://github.com/Shopify/polaris"
      }
    ]
  },
  {
    id: "atlassian",
    name: "Atlassian Design System",
    link: "https://atlassian.design",
    kind: "system",
    group: "Design systems",
    platforms: "Web, iOS, Android",
    mode: "both",
    line: "Atlassian's work-tool system: color roles by intent, four elevation levels.",
    guidance: "Anatomy: top and side navigation, boards of movable cards, tables, lozenges for status, inline edit, modals and flags for transient messages; selected and focused states stay visibly different, and selection also gets a checkmark or underline. Layout: space from one base scale; small gaps inside components, medium between parts, large for page structure; proximity shows what belongs together. Density: medium to compact. Type: one neutral sans; bold headings, regular body at a modest default size, medium weight for component labels, bold numerals for metrics, mono for code. Shape: small radii. Color: roles by intent (neutral, brand, information, success, warning, danger, discovery), each from subtlest to boldest; accent hues carry no meaning and swap freely. Depth: four levels: sunken wells for columns, the flat default page, raised cards with a shadow, overlays for menus and modals; in dark mode higher levels get lighter surfaces. Avoid: raising everything, using elevation for hover. Suits project and team tools; heavy for simple consumer apps.",
    refs: [
      {
        title: "Color (Atlassian Design System)",
        url: "https://atlassian.design/foundations/color"
      },
      {
        title: "Elevation (Atlassian Design System)",
        url: "https://atlassian.design/foundations/elevation"
      },
      {
        title: "Spacing (Atlassian Design System)",
        url: "https://atlassian.design/foundations/spacing"
      }
    ]
  },
  {
    id: "primer",
    name: "Primer",
    link: "https://primer.style",
    kind: "system",
    group: "Design systems",
    platforms: "Web (GitHub)",
    mode: "both",
    line: "GitHub's functional system: neutral grays, muted or emphasis roles, one primary action.",
    guidance: "Anatomy: header, underline navigation, split pages with a scrolling left pane, action lists, counters on buttons and tabs, labels, timeline items, blank states; buttons come as default, primary, invisible and danger. Layout: centered full pages with a capped width, split pages for list and detail whose pane scrolls on its own. Density: compact and information-rich. Type: the system sans; line heights on a small grid; lines under about 80 characters, left aligned; mono for code, hashes and paths. Shape: small radius, hairline borders. Color: functional roles for foreground, background and border, each with muted (subtle fill plus border) and emphasis (solid fill with on-emphasis text); accent for links, selection and focus; success for the primary button; danger for destructive; attention for warnings and running work. Depth: borders over shadows; shadows only for overlays. Avoid: color as the main emphasis for text, more than one primary, the Octocat or GitHub marks. Suits developer tools and dense dashboards; dry for lifestyle products.",
    refs: [
      {
        title: "Color usage (Primer)",
        url: "https://primer.style/product/getting-started/foundations/color-usage"
      },
      {
        title: "Layout (Primer)",
        url: "https://primer.style/product/getting-started/foundations/layout"
      },
      {
        title: "Button (Primer)",
        url: "https://primer.style/product/components/button"
      }
    ]
  },
  {
    id: "spectrum",
    name: "Spectrum",
    link: "https://spectrum.adobe.com",
    kind: "system",
    group: "Design systems",
    platforms: "Web, desktop, iOS, Android",
    mode: "both",
    line: "Adobe's creative-tool system: gray layers, a single accent, friendly rounded controls.",
    guidance: "Anatomy: action buttons, pickers and in-field buttons share one selected fill; search fields are fully round to signal global scope; checkboxes, radios and switches share a binary style; tool panels, toolbars, popovers and dialogs. Layout: a central canvas, panels at the edges. Density: medium on desktop, larger on touch. Type: one neutral grotesque at its default weights (the closest sans; the Adobe face is proprietary), ranked as heading, body, detail and code. Shape: generous rounding on buttons, toward pills; rounding, border width and drop shadow are object styles that cue intent. Color: hierarchy from stacked gray background layers in light and dark; color only where needed, the accent on the key action; semantic color always comes with a label or icon; use static white or black controls over images. Depth: light shadows for floating parts. Motion: quick and subtle. Avoid: colored backgrounds everywhere, neighboring hues of equal lightness that vibrate. Suits creative tools and editors; restrained for marketing.",
    refs: [
      {
        title: "Color fundamentals (Adobe Spectrum)",
        url: "https://spectrum.adobe.com/page/color-fundamentals/"
      },
      {
        title: "Object styles (Adobe Spectrum)",
        url: "https://spectrum.adobe.com/page/object-styles"
      },
      {
        title: "Typography (Adobe Spectrum)",
        url: "https://spectrum.adobe.com/page/typography/"
      }
    ]
  },
  {
    id: "lightning",
    name: "Lightning Design System",
    link: "https://www.lightningdesignsystem.com",
    kind: "system",
    group: "Design systems",
    platforms: "Web (Salesforce)",
    mode: "both",
    line: "Salesforce's CRM system: record pages, stacked cards, rounded Cosmos controls.",
    guidance: "Anatomy: global header and app navigation, a page header with record title and action buttons, tabs, record detail in labeled field sections, related lists as cards, data tables, a stage path, modals and toasts. Layout: record pages in regions: main detail plus a related or activity column, with cards stacked in each. Density: chosen by the person (compact or comfortable), so both must hold up. Type: one neutral sans on a readable scale; field label above or beside its value, label quieter. Shape: the newer Cosmos look rounds corners generously and pushes buttons toward pills, with circular motifs. Color: white card surfaces on a lightly tinted page; one brand blue for primary actions and links; a wider accent palette for themes; status colors paired with icons. Depth: light card edges and soft shadows. Motion: brief. Signature patterns: everything themed through global styling hooks, never per-component overrides. Avoid: hard-coded values, dense unlabeled grids. Suits CRM and record-centric business apps; bureaucratic elsewhere.",
    refs: [
      {
        title: "What is SLDS 2 (Salesforce blog)",
        url: "https://www.salesforce.com/blog/what-is-slds-2/"
      },
      {
        title: "Explore Salesforce Lightning Design System 2 (Trailhead)",
        url: "https://trailhead.salesforce.com/content/learn/modules/salesforce-lightning-design-system-2-for-developers/explore-salesforce-lightning-design-system-2"
      },
      {
        title: "salesforce-ux/design-system README (GitHub)",
        url: "https://github.com/salesforce-ux/design-system"
      }
    ]
  },
  {
    id: "geist",
    name: "Geist",
    link: "https://vercel.com/geist/introduction",
    kind: "system",
    group: "Design systems",
    platforms: "Web (Vercel)",
    mode: "both",
    line: "Vercel's high-contrast system: stepped grays, thin borders, mono details, grid lines.",
    guidance: "Anatomy: buttons in three sizes, inputs, menus, modals, tooltips (the only floating part with a stem), toggles, tabs, badges, status dots, keyboard hints, code snippets. Layout: visible grid lines and hairline borders frame sections on a crisp column grid. Density: compact; labels stay on one line. Type: a neutral grotesque with a companion mono (the open Geist faces fit; otherwise the closest sans and mono); separate sets for headings, single-line labels and multi-line copy; mono for code and IDs; tabular figures. Shape: a small radius on everyday surfaces and controls, larger on menus and modals, largest on fullscreen. Color: near monochrome; each scale has steps for fills, borders (each rest, hover, active), solid fills, then secondary and primary text; two background tones, the second used sparingly; hue only for status. Depth: shadow grows with elevation. Motion: fast and minimal. Avoid: gradients, saturated fills, big soft shadows, the Vercel triangle. Suits developer platforms and dashboards; stark for warm consumer brands.",
    refs: [
      {
        title: "Colors (Vercel Geist)",
        url: "https://vercel.com/geist/colors"
      },
      {
        title: "Materials (Vercel Geist)",
        url: "https://vercel.com/geist/materials"
      },
      {
        title: "Typography (Vercel Geist)",
        url: "https://vercel.com/geist/typography"
      }
    ]
  },
  {
    id: "govuk",
    name: "GOV.UK Design System",
    link: "https://design-system.service.gov.uk",
    kind: "system",
    group: "Design systems",
    platforms: "Web",
    mode: "both",
    line: "UK government services: plain type, one thing per page, green start button, yellow focus.",
    guidance: "Anatomy: header, phase banner, back link, question pages where the label is the heading, large radios and checkboxes, an error summary linking to each field, a check-answers list, a confirmation panel; keyboard focus is a heavy yellow highlight with a dark underline, used for nothing else. Layout: a width-capped container; main content in a two-thirds column even without a sidebar. Density: airy, one question per page. Type: a neutral grotesque (the closest sans; the GOV.UK face is proprietary) on a responsive scale with line heights on one rhythm; regular and bold only. Shape: square; buttons have a hard darker bottom edge. Color: near-black text, blue underlined links with distinct visited and hover, a green primary button, red only for errors and warning buttons; colors chosen by function. Depth: none. Motion: none. Avoid: more than one primary button per page, icons doing the work of words, the crown or GOV.UK branding. Suits forms and transactional services; plain on purpose.",
    refs: [
      {
        title: "Colour (GOV.UK Design System)",
        url: "https://design-system.service.gov.uk/styles/colour/"
      },
      {
        title: "Layout (GOV.UK Design System)",
        url: "https://design-system.service.gov.uk/styles/layout/"
      },
      {
        title: "Button (GOV.UK Design System)",
        url: "https://design-system.service.gov.uk/components/button/"
      }
    ]
  },
  {
    id: "base-web",
    name: "Base Web",
    link: "https://baseweb.design",
    kind: "system",
    group: "Design systems",
    platforms: "Web (React)",
    mode: "both",
    line: "Uber's React system: a black and white base, bold type, every part overridable by name.",
    guidance: "Anatomy: every component exposes named subparts (root, label, input, start and end enhancers) that can be restyled one by one, with state such as selected, dragged or disabled passed to each part. Layout: plain stacked forms and lists on one sizing scale. Density: medium. Type: a neutral grotesque ranked as display, heading, label and paragraph, each with a mono twin; strong contrast between display and paragraph (the closest sans; the Uber face is proprietary). Shape: small radii; buttons and inputs mostly rectangular, pills for tags. Color: a mono ladder from near white to near black does almost everything; the primary button is the darkest ink, inverted in dark theme; an accent reserved for links and focus; positive, warning and negative for status. Depth: little; a few shadow levels for popovers and sheets. Motion: short timings, nothing springy. Avoid: colorful primaries, decorative gradients, the Uber wordmark. Suits operational, logistics and marketplace tools; austere for playful brands.",
    refs: [
      {
        title: "uber/baseweb README (GitHub)",
        url: "https://github.com/uber/baseweb"
      },
      {
        title: "Theming guide (Base Web docs source, GitHub)",
        url: "https://github.com/uber/baseweb/blob/main/documentation-site/pages/guides/theming.mdx"
      },
      {
        title: "Understanding overrides (Base Web docs source, GitHub)",
        url: "https://github.com/uber/baseweb/blob/main/documentation-site/pages/guides/understanding-overrides.mdx"
      }
    ]
  },
  {
    id: "spotify",
    name: "Spotify",
    link: "https://www.spotify.com",
    kind: "app",
    group: "Music and media",
    platforms: "iOS, Android, web, desktop",
    mode: "look",
    line: "Dark media library: artwork shelves, a tinted header and a player bar that never leaves.",
    guidance: "Layout: a library rail on the left (bottom tabs on mobile), a scrolling area of horizontal shelves, and a now-playing bar pinned to the bottom of every screen. Density: medium; square artwork cards with two short lines beneath. Type: one bold sans; heavy shelf titles, the largest size for a hero title, small muted metadata. Shape: small-radius square artwork, round artist portraits, pill buttons and chips. Color: a near-black base with lighter steps for raised areas; one saturated accent for play and active states; headers tinted from the artwork, fading into the base. Depth: lighter surface, not shadow. Motion: a round play button rises on card hover. Avoid: the logo, the brand green as a value, the proprietary typeface; keep muted text at a step that passes contrast on the dark base. Suits catalogs and media libraries; wrong for document work or airy, light brands.",
    refs: [
      {
        title: "Creating coherence: How Spotify’s design system goes beyond platforms (designsystems.com)",
        url: "https://www.designsystems.com/how-spotifys-design-system-goes-beyond-platforms/"
      },
      {
        title: "Music app designs (Mobbin)",
        url: "https://mobbin.com/explore/mobile/app-categories/music-audio"
      }
    ]
  },
  {
    id: "tidal",
    name: "TIDAL",
    link: "https://tidal.com",
    kind: "app",
    group: "Music and media",
    platforms: "iOS, Android, web, desktop",
    mode: "look",
    line: "Black, monochrome and editorial: big artwork and quiet type for listening.",
    guidance: "Layout: bottom tabs on mobile, a slim side rail on desktop; home is a stack of horizontal rows led by large artwork, with an editorial hero at the top. Density: medium to airy; fewer, larger tiles than most players. Type: a neutral sans with tight, confident headings and small uppercase labels for categories and credits; credits and audio quality shown as plain text badges. Shape: square or barely rounded artwork, thin outlined buttons, small rectangular quality tags. Color: pure black and white with grays; color comes almost entirely from the artwork; an accent, if used, appears only on a quality or active marker. Depth: flat. Imagery: full-bleed album and artist photography carries the mood. Motion: restrained crossfades. Signature patterns: credits and audio-format tags treated as content, monochrome chrome around rich artwork. Avoid: the logo and any brand mark; gray-on-black labels below contrast. Suits audiophile, editorial and catalog screens; too cold for playful or social products.",
    refs: [
      {
        title: "Music app designs (Mobbin)",
        url: "https://mobbin.com/explore/mobile/app-categories/music-audio"
      }
    ]
  },
  {
    id: "youtube-music",
    name: "YouTube Music",
    link: "https://music.youtube.com",
    kind: "app",
    group: "Music and media",
    platforms: "iOS, Android, web",
    mode: "look",
    line: "Dark player with a shelf-based home, mood chips and a fullscreen now playing.",
    guidance: "Layout: bottom tabs on mobile, top bar with search on web; home opens with a row of mood or activity chips, then horizontal shelves of square album and wide video tiles. Now playing expands from a mini player into a fullscreen view with a song/video toggle and tabs for up next, lyrics and related. Density: medium. Type: one geometric-leaning sans, medium weight titles, small muted subtitles in one line. Shape: rounded squares for albums, circles for artists, pill chips. Color: a near-black surface with lifted gray layers; color comes from artwork, and the now-playing background is tinted from the cover; one bright accent for progress and the active chip. Depth: tonal layers. Motion: the mini player expands into the full player as one continuous sheet. Avoid: the logo and brand red as a value; low-contrast subtitles. Suits mixed audio and video catalogs; heavy for simple single-purpose players.",
    refs: [
      {
        title: "Music app designs (Mobbin)",
        url: "https://mobbin.com/explore/mobile/app-categories/music-audio"
      }
    ]
  },
  {
    id: "hbo-max",
    name: "HBO Max",
    link: "https://www.hbomax.com",
    kind: "app",
    group: "Music and media",
    platforms: "iOS, Android, web, TV",
    mode: "look",
    line: "Cinematic streaming: full-bleed key art, dark gradients and poster rails.",
    guidance: "Layout: a full-bleed hero carousel of key art at the top with title, short logline and two actions; below, horizontal rails of posters and wide stills grouped by collection. Detail pages open with large art fading into the background, then episodes as a list with thumbnails. Density: low at the top, medium in the rails. Type: a clean sans; title treatments come from the artwork, UI text stays small and calm. Shape: posters with a small radius, rectangular primary button. Color: deep, near-black blue or black base; one accent for focus and the primary action; gradients from art into background. Depth: gradient scrims over imagery rather than shadows. Motion: slow hero crossfades, focus scale on TV, previews that stop. Signature patterns: hero with scrim, collection rails, continue watching. Avoid: the logo and the service name in the UI; text over images without a scrim; autoplay that never pauses. Suits media catalogs and premium content; wrong for utility apps.",
    refs: [
      {
        title: "Entertainment app designs (Mobbin)",
        url: "https://mobbin.com/explore/mobile/app-categories/entertainment"
      }
    ]
  },
  {
    id: "mubi",
    name: "MUBI",
    link: "https://mubi.com",
    kind: "app",
    group: "Music and media",
    platforms: "iOS, Android",
    mode: "look",
    line: "Curated cinema: one film at a time, still-led, typographic and calm.",
    guidance: "Layout: a curated feed where one film fills the view at a time: a large still, the title, director and year, a short editorial note and one action; lists are few and short. Density: airy; one decision per screen. Type: an editorial pairing, a strong title size against small uppercase metadata (country, year, runtime) separated by thin dividers or dots. Shape: square corners on stills, thin outlined buttons. Color: mostly black and white; one accent, used sparingly; color comes from the film still. Depth: flat. Imagery: carefully chosen stills, not posters, shown large and uncropped where possible. Motion: slow fades between items. Signature patterns: the film of the day framing, metadata as a typographic line, curation text written like a critic. Avoid: the logo, the product name in headers, autoplay trailers; keep the uppercase metadata at a readable size. Suits curated or premium catalogs and editorial products; wrong for browsing huge libraries.",
    refs: [
      {
        title: "Entertainment app designs (Mobbin)",
        url: "https://mobbin.com/explore/mobile/app-categories/entertainment"
      }
    ]
  },
  {
    id: "revolut",
    name: "Revolut",
    link: "https://www.revolut.com",
    kind: "app",
    group: "Finance",
    platforms: "iOS, Android, web",
    mode: "look",
    line: "Super-app banking: a balance hero, quick-action circles and stacked cards.",
    guidance: "Layout: home opens with the balance as the largest text, an account switcher under it, then a row of round quick actions (add, move, details, more), then stacked cards for recent transactions and products. Bottom tabs hold the main areas. Density: medium; many products, each in its own card. Type: one geometric sans; the balance huge and bold, everything else small with clear weights. Shape: generous radius on cards, circular action buttons and merchant icons. Color: neutral surfaces with one bright accent for primary actions; the hero area may carry a soft wallpaper or gradient that users pick. Depth: card surfaces separated by tone. Imagery: round merchant logos and category icons in transactions. Motion: quick, springy sheet transitions. Avoid: the brand mark and card art; white text on light wallpapers. Suits finance dashboards and multi-product apps; overloaded for single-purpose tools.",
    refs: [
      {
        title: "Finance app designs (Mobbin)",
        url: "https://mobbin.com/explore/mobile/app-categories/finance"
      }
    ]
  },
  {
    id: "monzo",
    name: "Monzo",
    link: "https://monzo.com",
    kind: "app",
    group: "Finance",
    platforms: "iOS, Android, web",
    mode: "look",
    line: "Friendly banking: warm color, exaggerated UI elements and plain words.",
    guidance: "Layout: a home that leads with the balance and core actions (see balance, copy card details, search transactions), with customizable sections for savings pots, trends and other accounts below. Density: medium; simplicity as order, not removal. Type: a bold, warm display face for headlines, a readable sans for text. Shape: rounded cards and pills; savings pots as distinct rounded tiles with their own color or image. Color: one warm signature accent with a deep dark and a soft white, plus a wider set of bright secondary colors for categories and moments. Depth: flat with tonal cards. Imagery: playful abstract illustration with movement, not flat corporate people. Motion: small celebratory moments on success. Signature patterns: deliberately enlarged UI parts (charts, budget controls, split bill) to make one point clearly; friendly, direct copy. Avoid: the logo, the brand coral as a value, the hero typeface; interrupting users on arrival. Suits consumer finance and friendly utilities; too loud for enterprise tools.",
    refs: [
      {
        title: "We've had a little makeover (Monzo)",
        url: "https://monzo.com/blog/weve-had-a-little-makeover"
      },
      {
        title: "How we built the new home screen (Monzo)",
        url: "https://www.monzo.com/blog/how-we-built-the-new-home-screen"
      },
      {
        title: "Finance app designs (Mobbin)",
        url: "https://mobbin.com/explore/mobile/app-categories/finance"
      }
    ]
  },
  {
    id: "wise",
    name: "Wise",
    link: "https://wise.com",
    kind: "app",
    group: "Finance",
    platforms: "iOS, Android, web",
    mode: "look",
    line: "Clear money movement: big numbers, plain fee breakdowns and a bright accent.",
    guidance: "Layout: task flows one step per screen: amount, recipient, review, pay; the converter shows \"you send\" and \"they receive\" as two large stacked fields with the rate and fee itemized between them. Home lists balances by currency as rows with flags. Density: medium, very legible. Type: a heavy display weight for headlines and amounts against a tall, readable sans for text; plain, specific copy. Shape: large radius on cards and inputs, pill buttons. Color: a calm light base with dark green-black text and one bright, high-energy accent for the primary action; tinted backgrounds for marketing moments. Depth: flat. Imagery: chunky, simple 3D or flat illustration for empty and success states. Signature patterns: transparent fee breakdown, arrival time stated in words, currency flags. Avoid: the logo and brand colors as values; light text on the bright accent (use dark text on it). Suits money transfer, pricing and checkout flows; heavy for dense dashboards.",
    refs: [
      {
        title: "Finance app designs (Mobbin)",
        url: "https://mobbin.com/explore/mobile/app-categories/finance"
      }
    ]
  },
  {
    id: "klarna",
    name: "Klarna",
    link: "https://www.klarna.com",
    kind: "app",
    group: "Finance",
    platforms: "iOS, Android, web",
    mode: "look",
    line: "Soft, shoppable fintech: light surfaces, pill controls and one soft accent.",
    guidance: "Layout: a shopping-first home with a search bar, a feed of stores and products, and a clear summary of upcoming payments; purchases show as cards with a payment-plan timeline (four dots or steps) underneath. Density: medium. Type: one neutral sans with a confident, tight headline weight; amounts and dates clear. Shape: large radius, pill buttons and chips, rounded product images. Color: mostly black on white with one soft pastel accent used once per screen, usually for the main sign-up or pay action; black as the primary button. Depth: flat with very soft cards. Imagery: bright product photography and playful art direction. Motion: smooth, gentle. Signature patterns: the installment timeline, black primary buttons with a single pastel moment. Avoid: the logo, the brand pink as a value and its custom type; dark text on pastel is fine, white on pastel is not. Suits commerce, checkout and payments UIs; too soft for serious data tools.",
    refs: [
      {
        title: "Finance app designs (Mobbin)",
        url: "https://mobbin.com/explore/mobile/app-categories/finance"
      }
    ]
  },
  {
    id: "coinbase",
    name: "Coinbase",
    link: "https://www.coinbase.com",
    kind: "app",
    group: "Finance",
    platforms: "iOS, Android, web",
    mode: "both",
    line: "Trustworthy crypto: clean white surfaces, price charts and strict semantic color.",
    guidance: "Anatomy: an open-source system with role-named text styles (display, title, headline, body, label, caption, legal), semantic color roles (primary, muted, positive, negative, warning, line) and categories for inputs, cards, charts and numbers. Layout: an asset list of rows (icon, name, price, change) and asset pages led by a large price, a line chart with range tabs, then buy and sell actions fixed at the bottom. Density: medium. Type: a strict role scale; the price as display, caption the only uppercase role. Shape: radius from a scale, pill buttons. Color: neutral base, one blue-leaning primary for actions, positive and negative only for change. Depth: flat. Spacing: one 8-based scale with half steps. Avoid: the logo; color as the only signal for gains and losses, so add an arrow or sign. Suits finance, trading and data apps; formal for playful consumer work.",
    refs: [
      {
        title: "Coinbase Design System",
        url: "https://cds.coinbase.com/"
      },
      {
        title: "Theming (Coinbase Design System)",
        url: "https://cds.coinbase.com/getting-started/theming"
      },
      {
        title: "Finance app designs (Mobbin)",
        url: "https://mobbin.com/explore/mobile/app-categories/finance"
      }
    ]
  },
  {
    id: "nu",
    name: "Nu",
    link: "https://nubank.com.br",
    kind: "app",
    group: "Finance",
    platforms: "iOS, Android",
    mode: "look",
    line: "Simple neobank: one bold accent, white space and modular blocks.",
    guidance: "Layout: a single scrolling home of modular blocks: account balance, card, loans, shortcuts as a horizontal row of round icon buttons; each block opens its own flow. Density: airy; one idea per block. Type: one geometric sans; large, friendly balances; short plain labels. Shape: rounded blocks and circular shortcut buttons; cards shown vertically or horizontally depending on market. Color: mostly white with dark text, one strong saturated accent used for the header area and the primary action. Depth: flat; blocks separated by space and thin dividers. Imagery: simple line icons and calm illustration. Motion: short, purposeful transitions. Signature patterns: the shortcut row, modular blocks that can be added without disturbing others, hide-balance toggle. Avoid: the logo, the brand purple as a value, the brand typeface; white text on a light tint of the accent. Suits consumer finance and simple account apps; sparse for power tools. Accessibility is built into components: screen readers, text resizing, contrast.",
    refs: [
      {
        title: "Nu Brand System (Building Nu)",
        url: "https://building.nu.com/nu-brand-system/"
      },
      {
        title: "How Nubank's design system delivered accessible and localized experiences (Figma)",
        url: "https://www.figma.com/customers/nubank-design-system-accessible-experiences-with-figma/"
      },
      {
        title: "Finance app designs (Mobbin)",
        url: "https://mobbin.com/explore/mobile/app-categories/finance"
      }
    ]
  },
  {
    id: "cred",
    name: "CRED",
    link: "https://cred.club",
    kind: "app",
    group: "Finance",
    platforms: "iOS, Android, web",
    mode: "both",
    line: "Dark, tactile and bold: NeoPOP buttons with hard 3D edges and no blur.",
    guidance: "Anatomy: NeoPOP is an open component library (buttons, primitives, hooks) built around elevated, flat and link button kinds, sizes and light or dark color modes, tuned for mobile. Layout: full-screen dark surfaces with large statements, one card or offer per view, and a primary action anchored low. Density: low; drama over data. Type: a heavy, condensed-feeling sans for headlines, often uppercase, against small, wide-tracked labels. Shape: square corners; elevated buttons get solid, offset edges on two sides (a hard extrusion), not blurred shadows. Color: black base, white text, sharp saturated accents for one action. Depth: built from solid edge planes; pressing moves the face into the edge. Motion: tactile press and plunk, short and firm. Avoid: the logo; extrusions that are the only edge (keep a contrasting face), uppercase body text. Suits rewards, premium and game-like moments; wrong for dense, calm admin.",
    refs: [
      {
        title: "neopop-web README (GitHub)",
        url: "https://github.com/CRED-CLUB/neopop-web"
      },
      {
        title: "Finance app designs (Mobbin)",
        url: "https://mobbin.com/explore/mobile/app-categories/finance"
      }
    ]
  },
  {
    id: "public",
    name: "Public",
    link: "https://public.com",
    kind: "app",
    group: "Finance",
    platforms: "iOS, Android, web",
    mode: "look",
    line: "Calm investing: dark surfaces, line charts and community-style asset pages.",
    guidance: "Layout: a portfolio home led by total value and a line chart with range tabs, followed by holdings as rows (ticker, name, small sparkline, change); asset pages combine price chart, key stats in a two-column grid, news and an explainer. A trade sheet slides up with amount first. Density: medium; numbers aligned in columns. Type: a neutral sans with tabular numbers; value largest, stats small. Shape: rounded cards and pill range tabs. Color: dark, near-black surfaces (light mode available), positive and negative colors only for change, one accent for buy. Depth: tonal layers. Motion: chart scrubbing with a value readout that follows the finger. Signature patterns: sparkline rows, stat grids, plain-language explainers beside data. Avoid: the logo; red and green as the only signal (add signs and arrows); stats in low-contrast gray. Suits investing, analytics and finance; heavy for simple consumer tasks.",
    refs: [
      {
        title: "Finance app designs (Mobbin)",
        url: "https://mobbin.com/explore/mobile/app-categories/finance"
      }
    ]
  },
  {
    id: "apple-wallet",
    name: "Apple Wallet",
    link: "https://www.apple.com/wallet/",
    kind: "app",
    group: "Finance",
    platforms: "iOS, watchOS",
    mode: "look",
    line: "A stack of cards: each pass a colored face with fields in fixed slots.",
    guidance: "Layout: passes and cards as a vertical stack, each showing only its top edge; tapping one lifts it out and shows it whole, with the rest collapsing below. A pass has fixed field slots: header, primary (largest), secondary and auxiliary rows, and details on the back or in a sheet. Density: low per card, high per stack. Type: system sans; the primary field largest, labels small and uppercase above values. Shape: card ratio with generous radius. Color: each card owns its background color or art; text color chosen per card for contrast. Depth: real stacking, cards overlap with a slight shadow. Imagery: a strip image behind primary fields, kept free of text. Motion: cards slide and settle as a physical stack. Avoid: Apple marks and system icons as decoration, payment network logos, card art from real issuers; check text contrast on every card color. Suits tickets, passes, memberships and card pickers; wrong for long lists of data.",
    refs: [
      {
        title: "Finance app designs (Mobbin)",
        url: "https://mobbin.com/explore/mobile/app-categories/finance"
      }
    ]
  },
  {
    id: "linear",
    name: "Linear",
    link: "https://linear.app",
    kind: "app",
    group: "Productivity and developer tools",
    platforms: "Web, desktop, iOS",
    mode: "look",
    line: "Fast, quiet issue tracking: dense lists, a neutral chrome and keyboard everything.",
    guidance: "Layout: a compact sidebar of teams and views, a thin header with filters and display options, and a dense list or board in the main view; detail opens in a side panel or full page. Density: high but calm; single-line rows with status icon, ID, title, labels and assignee. Type: one neutral sans for everything, with a display cut for headings; small sizes, medium weights. Shape: small radius, hairline borders, tiny status glyphs (circles that fill by progress). Color: almost neutral chrome generated from a base, an accent and a contrast setting in a perceptual color space; one accent for focus and selection. Depth: surfaces separated by subtle lightness steps. Motion: very fast, near-instant. Signature patterns: command menu on a shortcut, keyboard hints in menus, progress-filling status icons, inbox of notifications. Avoid: the logo; color in the chrome; low-contrast text (it raised contrast and offers a high-contrast theme). Suits tools for experts and dense project work; cold for consumer apps.",
    refs: [
      {
        title: "How we redesigned the Linear UI (Linear)",
        url: "https://linear.app/now/how-we-redesigned-the-linear-ui"
      },
      {
        title: "Web productivity app designs (Mobbin)",
        url: "https://mobbin.com/explore/web/app-categories/productivity"
      }
    ]
  },
  {
    id: "notion",
    name: "Notion",
    link: "https://www.notion.com",
    kind: "app",
    group: "Productivity and developer tools",
    platforms: "Web, desktop, iOS, Android",
    mode: "look",
    line: "A blank page made of blocks: document-first, quiet chrome, text that breathes.",
    guidance: "Layout: a collapsible sidebar of pages as a tree; the main area is a centered document column with optional icon and cover above the title. Everything is a block with a hover handle on the left for drag and a menu. Density: comfortable for reading; list blocks sit closer together than paragraphs, so spacing depends on neighbors. Type: one neutral sans (serif and mono as page options); a large page title, three heading levels, quiet gray secondary text. Shape: small radius, no borders on blocks; hover reveals a soft gray fill. Color: black on white with a muted set of text and background highlight colors. Depth: flat; menus and popovers get a soft shadow. Imagery: emoji or simple page icons, optional cover.Signature patterns: slash command menu, block handles, database views (table, board, gallery) inside a page. Avoid: the logo and its illustration style; gray text too light to read. Suits docs, wikis and editors; sparse for data-heavy dashboards.",
    refs: [
      {
        title: "Updating the design of Notion pages (Notion)",
        url: "https://www.notion.com/blog/updating-the-design-of-notion-pages"
      },
      {
        title: "Web productivity app designs (Mobbin)",
        url: "https://mobbin.com/explore/web/app-categories/productivity"
      }
    ]
  },
  {
    id: "todoist",
    name: "Todoist",
    link: "https://todoist.com",
    kind: "app",
    group: "Productivity and developer tools",
    platforms: "Web, desktop, iOS, Android",
    mode: "look",
    line: "Calm task lists: round checkboxes, priority color and capture in one line.",
    guidance: "Layout: a sidebar of views (inbox, today, upcoming) and projects with favorites pinned; the main area is a list grouped by sections, with optional board view. Density: medium; each task one line with secondary details (date, project, labels) in a small row beneath. Type: one neutral sans, regular weight tasks, bold section headings, small meta text. Shape: round checkboxes whose ring color shows priority (four levels), small radius elsewhere. Color: mostly white or dark neutral with one warm accent for the add action and today; dates colored by urgency. Depth: flat; quick add opens as a floating card. Motion: a satisfying check and slide-away on completion. Signature patterns: quick add that parses natural language dates into a highlighted chip, sections with inline add, contextual tips in empty states. Avoid: the logo; priority shown by color alone (add a label or flag). Suits task and checklist UIs; plain for rich media.",
    refs: [
      {
        title: "Reimagining an app from the ground up: behind the scenes of Todoist's redesign (Adobe XD Ideas)",
        url: "https://xd.adobe.com/ideas/perspectives/interviews/reimagining-an-app-from-the-ground-up-behind-the-scenes-of-todoists-redesign"
      },
      {
        title: "Web productivity app designs (Mobbin)",
        url: "https://mobbin.com/explore/web/app-categories/productivity"
      }
    ]
  },
  {
    id: "amie",
    name: "Amie",
    link: "https://amie.so",
    kind: "app",
    group: "Productivity and developer tools",
    platforms: "macOS, web, iOS",
    mode: "look",
    line: "Playful calendar: soft colors, rounded events and joyful small motion.",
    guidance: "Layout: a week calendar as the main view with a slim sidebar for tasks and a mini month; events and to-dos share the grid, and tasks drag onto time slots. Density: medium; events as rounded blocks with title and time. Type: a friendly rounded-leaning sans, semibold titles, small light meta. Shape: large radius on everything, pill buttons, rounded event blocks with soft tinted fills. Color: light, airy surfaces; each calendar a pastel tint with a stronger same-hue text color; one accent for now and selection. Depth: soft, low shadows on popovers. Imagery: emoji used as small personal touches. Motion: springy, playful; items settle with a small bounce; completed tasks celebrate briefly. Signature patterns: tasks and events in one grid, drag a task to schedule it, a now line. Avoid: the logo; pastel fills with light text; constant bounce (keep reduced motion). Suits personal productivity and scheduling; too cute for enterprise tools.",
    refs: [
      {
        title: "Web productivity app designs (Mobbin)",
        url: "https://mobbin.com/explore/web/app-categories/productivity"
      }
    ]
  },
  {
    id: "cal-com",
    name: "Cal.com",
    link: "https://cal.com",
    kind: "app",
    group: "Productivity and developer tools",
    platforms: "Web",
    mode: "look",
    line: "Monochrome scheduling: a three-column booking page and plain, bordered settings.",
    guidance: "Layout: the public booking page is one card with three panes: event details on the left, a month calendar in the middle, time slots in a column on the right; the dashboard is a sidebar plus lists of event types as bordered rows with toggles. Density: medium. Type: one neutral sans; a semibold display for titles, small gray meta. Shape: medium radius cards and inputs, hairline borders. Color: near black and white, dark primary buttons, gray secondary; the booker can take one brand accent for selected day and slots. Depth: borders, minimal shadow. Imagery: avatars of hosts. Motion: quick fades. Signature patterns: available days marked with a filled cell, time slots as stacked outline buttons, 12/24 hour toggle, duration chips. Avoid: the logo; very light gray borders as the only boundary on inputs. Suits booking, settings and developer-friendly SaaS; plain for consumer brands.",
    refs: [
      {
        title: "Web productivity app designs (Mobbin)",
        url: "https://mobbin.com/explore/web/app-categories/productivity"
      }
    ]
  },
  {
    id: "airtable",
    name: "Airtable",
    link: "https://www.airtable.com",
    kind: "app",
    group: "Productivity and developer tools",
    platforms: "Web, iOS, Android",
    mode: "look",
    line: "Spreadsheet meets database: colorful field types in a dense, friendly grid.",
    guidance: "Layout: a base header with tables as tabs, a toolbar of view controls (filter, group, sort, color), a views sidebar, and the grid as the main area; records expand into a detail sheet. Density: high in the grid; compact rows with a row height option. Type: one neutral sans, small and even. Shape: small radius; colored pill tags for select fields, small field-type icons in column headers. Color: neutral grid with many soft-tinted option colors for select fields and a dark text color on each; one accent for primary actions. Depth: flat grid, floating sheets for records. Signature patterns: field-type icons, colored select pills, multiple views of the same data (grid, kanban, calendar, gallery), summary bar under columns. Avoid: the logo; light text on pastel pills (use dark text). Suits data-heavy internal tools and CRUD; overwhelming for simple lists.",
    refs: [
      {
        title: "Web productivity app designs (Mobbin)",
        url: "https://mobbin.com/explore/web/app-categories/productivity"
      }
    ]
  },
  {
    id: "attio",
    name: "Attio",
    link: "https://attio.com",
    kind: "app",
    group: "Productivity and developer tools",
    platforms: "Web, iOS",
    mode: "look",
    line: "Modern CRM: crisp, monochrome tables with small colored tags and tight type.",
    guidance: "Layout: a sidebar of objects and lists, a header with view tabs and filters, and a dense table or kanban; a record opens as a page with a left column of attributes and a right area of activity, notes and emails. Density: high and tidy; single-line rows, small avatars and favicons for companies. Type: one neutral sans at small sizes, medium weight labels, tabular numbers. Shape: small radius, hairline borders, small rounded tags. Color: near-monochrome with soft colored tags for status and stages; one accent for selection. Depth: borders and very soft shadows on popovers. Motion: fast. Signature patterns: attribute list beside an activity timeline, company favicons as identity, filter chips that read as sentences, command menu. Avoid: the logo; borders so faint that the table has no structure. Suits CRM, admin and data tools; austere for consumer apps.",
    refs: [
      {
        title: "Web CRM app designs (Mobbin)",
        url: "https://mobbin.com/explore/web/app-categories/crm"
      }
    ]
  },
  {
    id: "github",
    name: "GitHub",
    link: "https://github.com",
    kind: "app",
    group: "Productivity and developer tools",
    platforms: "Web, desktop, iOS, Android",
    mode: "both",
    line: "Developer workbench: bordered boxes, tabs with counters, plain functional color.",
    guidance: "Anatomy: Primer is public, with product UI components, Octicons as SVG icons, design tokens for color, spacing and type, and layout and accessibility guidance. Layout: a global header, a repository header with tabs that carry counter badges, then a main column with an optional sidebar of metadata. Density: medium to high; lists of issues as rows with state icon, title, labels and meta. Type: system sans for UI and a monospace for code, IDs and paths; small, practical sizes. Shape: small radius, bordered boxes with a gray header row, pill labels. Color: neutral grays, one blue for links and focus, green, purple and red for state (open, merged, closed), always paired with an icon. Depth: borders, not shadows. Signature patterns: tab counters, state icons with color, timelines of events, diff views. Avoid: the octocat and logo. Suits developer tools, dashboards and dense admin; dry for consumer brands.",
    refs: [
      {
        title: "Primer, GitHub's design system",
        url: "https://primer.style/"
      },
      {
        title: "Foundations (Primer)",
        url: "https://primer.style/product/getting-started/foundations"
      },
      {
        title: "Web developer tools app designs (Mobbin)",
        url: "https://mobbin.com/explore/web/app-categories/developer-tools"
      }
    ]
  },
  {
    id: "tailscale",
    name: "Tailscale",
    link: "https://tailscale.com",
    kind: "app",
    group: "Productivity and developer tools",
    platforms: "Web, macOS, Windows, iOS, Android",
    mode: "look",
    line: "Friendly network admin: plain tables, status dots and warm, readable docs tone.",
    guidance: "Layout: an admin console with top tabs (machines, apps, users, access controls, logs, settings) and a main table of machines: name, address in monospace, OS, last seen, status dot. Density: medium; tables with generous row height. Type: one neutral sans with monospace for addresses and keys; plain explanatory copy beside settings. Shape: small radius, bordered cards and tables, pill badges for tags and expiring keys. Color: warm off-white or neutral base, dark text, one muted accent; green and gray dots for connected and offline, always with a word. Depth: borders and light shadow on menus. Imagery: small, simple illustrations in empty states and onboarding. Signature patterns: a code editor view for access policy, copy buttons beside every address, status dots plus last-seen text. Avoid: the logo and its dot-grid mark. Suits admin consoles and developer settings; too plain for marketing.",
    refs: [
      {
        title: "Web developer tools app designs (Mobbin)",
        url: "https://mobbin.com/explore/web/app-categories/developer-tools"
      }
    ]
  },
  {
    id: "better-stack",
    name: "Better Stack",
    link: "https://betterstack.com",
    kind: "app",
    group: "Productivity and developer tools",
    platforms: "Web, iOS, Android",
    mode: "look",
    line: "Dark monitoring: status-colored rows, uptime bars and glossy, high-polish charts.",
    guidance: "Layout: a sidebar of products (uptime, logs, incidents, status pages), a header with search, and lists of monitors as rows with a status dot, name, uptime percentage and checked-ago time. Status pages show a row of thin daily uptime bars per service. Density: medium. Type: one neutral sans, numbers tabular. Shape: medium radius cards, pill status badges. Color: a deep dark navy-black base (light mode available), with green, amber and red for status; one cool accent for actions. Depth: subtle borders and glows on dark surfaces. Imagery: polished charts and gradients in marketing, restrained in the product. Motion: live tails of logs scrolling, gentle pulses on live status, which should stop or be paused. Signature patterns: uptime bar strips, incident timelines, live log tail with filters. Avoid: the logo; status color without text; pulsing that never stops. Suits monitoring, ops and status pages; heavy for calm consumer apps.",
    refs: [
      {
        title: "Web developer tools app designs (Mobbin)",
        url: "https://mobbin.com/explore/web/app-categories/developer-tools"
      }
    ]
  },
  {
    id: "plane",
    name: "Plane",
    link: "https://plane.so",
    kind: "app",
    group: "Productivity and developer tools",
    platforms: "Web, desktop, iOS, Android",
    mode: "look",
    line: "Open-source project tracker: Linear-like density with friendlier color and layouts.",
    guidance: "Layout: a workspace sidebar of projects with nested views (issues, cycles, modules, pages), a header of display and filter controls, and the work area as list, board, spreadsheet, calendar or gantt. Density: high; single-line issue rows with state, priority and assignee icons. Type: one neutral sans at small sizes. Shape: small radius, hairline borders, small pills for labels. Color: neutral with a clear blue accent; states and priorities have their own small colored icons. Depth: borders, light shadows on dropdowns. Motion: quick. Signature patterns: many layouts of the same issues, cycles with progress charts, a peek panel that opens issues beside the list. Avoid: the logo; icons as the only state signal (keep text in tooltips and in detail). Suits project tools and internal planning; dense for occasional users.",
    refs: [
      {
        title: "Web productivity app designs (Mobbin)",
        url: "https://mobbin.com/explore/web/app-categories/productivity"
      }
    ]
  },
  {
    id: "telegram",
    name: "Telegram",
    link: "https://telegram.org",
    kind: "app",
    group: "Communication",
    platforms: "iOS, Android, desktop, web",
    mode: "look",
    line: "Fast messenger: dense chat list, colored avatars and lively bubbles on wallpaper.",
    guidance: "Layout: a chat list of rows (round avatar, name, last message, time, unread count pill) with folder tabs on top; a chat screen of bubbles over a patterned or gradient wallpaper with a composer at the bottom. Density: high in the list, compact bubbles. Type: system sans; bold names, regular previews, small times inside bubbles. Shape: round avatars, rounded bubbles with a tail on the last in a group, pill unread counts. Color: light or dark neutral chrome, one accent for unread and send; initials avatars in a set of distinct tints. Depth: flat chrome over a textured wallpaper. Motion: lots of it: playful send animations, smooth swipes; make it respect reduced motion. Signature patterns: chat folders as tabs, swipe to reply, inline time and read ticks inside the bubble, pinned message bar. Avoid: the logo and paper plane mark; bubble text on busy wallpapers without enough contrast. Suits messaging and community; busy for focused tools.",
    refs: [
      {
        title: "Communication app designs (Mobbin)",
        url: "https://mobbin.com/explore/mobile/app-categories/communication"
      }
    ]
  },
  {
    id: "whatsapp",
    name: "WhatsApp",
    link: "https://www.whatsapp.com",
    kind: "app",
    group: "Communication",
    platforms: "iOS, Android, desktop, web",
    mode: "look",
    line: "Familiar messaging: plain lists, tinted bubbles and status ticks.",
    guidance: "Layout: bottom tabs (chats, updates, communities, calls) on mobile, a two-pane list and chat on desktop; chat rows with avatar, name, preview, time and unread badge. Density: medium-high. Type: system sans; simple, no flourishes. Shape: round avatars, rounded bubbles with a small tail, pill badges. Color: neutral surfaces; outgoing bubbles in a soft tint of one accent, incoming in white or dark gray; the accent also marks unread and the floating new-chat button. Depth: flat; a subtle doodle wallpaper behind chats. Motion: minimal. Signature patterns: single and double ticks for sent and read, a floating action button for new chat, voice note bubbles with waveform, swipe to reply. Avoid: the logo and brand green as a value; read state by color alone (keep the second tick). Suits messaging, support chats and simple social; plain for rich content.",
    refs: [
      {
        title: "Communication app designs (Mobbin)",
        url: "https://mobbin.com/explore/mobile/app-categories/communication"
      }
    ]
  },
  {
    id: "discord",
    name: "Discord",
    link: "https://discord.com",
    kind: "app",
    group: "Communication",
    platforms: "Desktop, web, iOS, Android",
    mode: "look",
    line: "Community chat: a server rail, a channel list and dense dark message streams.",
    guidance: "Layout: a narrow rail of round server icons on the far left, a channel list grouped by categories, the message stream in the middle and a member list on the right; voice and video controls gather in a bar at the bottom center. Density: user choice between compact, default and spacious; messages grouped by author with avatar only on the first. Type: one sans; bold names, regular text, tiny timestamps. Shape: round avatars and server icons that morph to a rounded square when active; small radius cards. Color: several dark themes from gray to near-black plus light; one accent for mentions, unread and primary actions; role colors on names. Depth: stepped surfaces. Motion: small hover feedback; animated emoji and stickers. Signature patterns: unread pill markers beside servers, mention badges, channel # and speaker icons, color-coded mute and camera buttons. Avoid: the logo and mascot; role colors that fail contrast on dark. Suits communities and chat-heavy apps; busy for focused tools.",
    refs: [
      {
        title: "Discord's redesigned PC app has multiple dark modes, a new overlay and more (Engadget)",
        url: "https://www.engadget.com/gaming/pc/discords-redesigned-pc-app-has-multiple-dark-modes-a-new-overlay-and-more-160019822.html"
      },
      {
        title: "Social media app designs (Mobbin)",
        url: "https://mobbin.com/explore/mobile/app-categories/social-networking"
      }
    ]
  },
  {
    id: "signal",
    name: "Signal",
    link: "https://signal.org",
    kind: "app",
    group: "Communication",
    platforms: "iOS, Android, desktop",
    mode: "look",
    line: "Private and plain: system-native messaging with one calm accent.",
    guidance: "Layout: a chat list and conversation, close to platform defaults; settings as simple grouped lists. Density: medium. Type: system sans, standard sizes; no display type. Shape: round avatars, rounded bubbles, standard platform controls. Color: neutral white or black surfaces; outgoing bubbles in one calm blue-leaning accent, incoming in gray; optional chat colors and wallpapers. Depth: flat. Imagery: few illustrations; simple line icons. Motion: minimal; spoilers revealed on tap. Signature patterns: plain, trustworthy settings, edited labels with history, disappearing message timers shown as a small icon, text formatting (bold, italic, strikethrough, mono) from selection. Avoid: the logo and speech-bubble mark; decorative flourishes that undercut the calm. Suits privacy and security products, settings-heavy apps; too austere for playful social.",
    refs: [
      {
        title: "New Features Roll Call: Fall 2023 (Signal)",
        url: "https://signal.org/blog/new-features-fall-2023/"
      },
      {
        title: "Communication app designs (Mobbin)",
        url: "https://mobbin.com/explore/mobile/app-categories/communication"
      }
    ]
  },
  {
    id: "snapchat",
    name: "Snapchat",
    link: "https://www.snapchat.com",
    kind: "app",
    group: "Communication",
    platforms: "iOS, Android",
    mode: "look",
    line: "Camera-first: it opens on the viewfinder, with chunky overlays and swipes between areas.",
    guidance: "Layout: the app opens on the camera; navigation is a bottom bar of icons and horizontal swipes between chat, camera, stories and spotlight. Controls float over the live view as white icons with soft shadows. Density: low on camera, medium in chat lists. Type: a rounded, heavy sans for UI; bold captions over media. Shape: rounded everything, circular shutter, pill buttons, bitmoji-style round avatars. Color: one bright, loud accent for highlights and the main action; status colors coded by message type (photo, video, chat) on small square icons. Depth: icons over media get shadows for legibility. Motion: fast, swipe-based, playful. Signature patterns: camera as home, swipe between sections, colored message-type glyphs, story rings. Avoid: the ghost mark, brand yellow as a value, avatar characters; white controls without shadow or scrim over bright media. Suits camera, social and youth-oriented products; wrong for productivity.",
    refs: [
      {
        title: "Social media app designs (Mobbin)",
        url: "https://mobbin.com/explore/mobile/app-categories/social-networking"
      }
    ]
  },
  {
    id: "line",
    name: "LINE",
    link: "https://line.me",
    kind: "app",
    group: "Communication",
    platforms: "iOS, Android, desktop",
    mode: "look",
    line: "Messaging super app: chats plus a home of services, stickers front and center.",
    guidance: "Layout: bottom tabs for home, chats, a feed, shopping or news and wallet; home shows a profile and friends list plus a grid of service shortcuts. Chats look like other messengers: rows with avatars, bubbles with timestamps beside them. Density: medium-high; many entry points. Type: system sans; simple weights. Shape: round avatars, rounded bubbles, square service icons with small radius. Color: neutral surfaces, one fresh accent for primary actions and outgoing bubbles; services bring their own small colors. Depth: flat. Imagery: large stickers and expressive characters inside chats; keep any characters your own. Motion: animated stickers. Signature patterns: service grid on home, sticker shop and sticker picker in the composer, read count text beside messages. Avoid: the brand characters and logo; a home crowded with every service equally loud. Suits super apps and messaging with commerce; cluttered for single-purpose products.",
    refs: [
      {
        title: "Communication app designs (Mobbin)",
        url: "https://mobbin.com/explore/mobile/app-categories/communication"
      }
    ]
  },
  {
    id: "ssense",
    name: "SSENSE",
    link: "https://www.ssense.com",
    kind: "app",
    group: "Shopping",
    platforms: "iOS, Android, web",
    mode: "look",
    line: "Austere fashion: white space, uppercase small type and product on plain ground.",
    guidance: "Layout: a strict grid of products with large images and two or three lines of small text beneath (designer in uppercase, name, price); editorial stories interleave as full-width blocks. Product pages: images stacked or swiped, small type to one side, a single black add-to-bag button. Density: airy; images dominate. Type: one neutral or mono-flavored sans, small sizes only, uppercase for designers and navigation; almost no size jumps. Shape: square, no radius, thin borders. Color: black and white only; prices and sale markers in black or one muted red. Depth: none. Imagery: cutout products on white or light gray, editorial photography for stories. Motion: none to minimal. Signature patterns: uppercase small text everywhere, designer-first listing, quiet filters as text links. Avoid: the logo; type so small and light it fails readability (keep body at a readable size). Suits fashion, luxury and editorial commerce; cold for mass-market.",
    refs: [
      {
        title: "Shopping app designs (Mobbin)",
        url: "https://mobbin.com/explore/mobile/app-categories/shopping"
      }
    ]
  },
  {
    id: "zara",
    name: "ZARA",
    link: "https://www.zara.com",
    kind: "app",
    group: "Shopping",
    platforms: "iOS, Android, web",
    mode: "look",
    line: "Fashion magazine as store: full-bleed photography and tiny, sparse type.",
    guidance: "Layout: full-screen campaign images that swipe between categories, with thin text navigation laid over them; listings switch between large single images and dense grids. Product pages are mostly image, with name, price and size picker in a small panel. Density: very airy on campaigns, dense in grids. Type: a high-contrast fashion display for occasional headings and a small, thin sans for everything else, often uppercase. Shape: square, no radius, outlined buttons. Color: black, white and the photography. Depth: none. Imagery: editorial photography carries everything. Motion: horizontal swipes, image changes. Signature patterns: category swipes over campaign images, grid density toggle, size selection as a plain list. Avoid: the logo and its display type; thin small text on images without a scrim (it routinely fails contrast). Suits fashion and lifestyle brands; hostile for task-focused shopping or accessibility-first products.",
    refs: [
      {
        title: "Shopping app designs (Mobbin)",
        url: "https://mobbin.com/explore/mobile/app-categories/shopping"
      }
    ]
  },
  {
    id: "goat",
    name: "GOAT",
    link: "https://www.goat.com",
    kind: "app",
    group: "Shopping",
    platforms: "iOS, Android, web",
    mode: "look",
    line: "Sneaker marketplace: product on clean gray, size grids and price per size.",
    guidance: "Layout: a feed of product tiles with the sneaker floating on a light gray ground, name and lowest price beneath; product pages lead with a 360 or carousel image, then a size grid where each cell shows the size and its price. Density: medium; many sizes at once. Type: a bold, wide sans for headings, small uppercase for brand and condition labels; prices bold. Shape: square tiles, small radius cells, pill condition tags (new, used). Color: white and light grays, black buttons; one accent sparingly for drops and offers. Depth: flat; products have soft ground shadows. Imagery: consistent studio cutouts, same angle across the catalog. Motion: product spin, smooth image carousels. Signature patterns: size grid with price per cell, condition tags, release calendars. Avoid: the logo; brand names in your UI beyond demo data. Suits marketplaces and product catalogs; plain for editorial brands.",
    refs: [
      {
        title: "Shopping app designs (Mobbin)",
        url: "https://mobbin.com/explore/mobile/app-categories/shopping"
      }
    ]
  },
  {
    id: "depop",
    name: "Depop",
    link: "https://www.depop.com",
    kind: "app",
    group: "Shopping",
    platforms: "iOS, Android, web",
    mode: "look",
    line: "Social resale: square photo grids, seller profiles and bold, youthful color.",
    guidance: "Layout: an explore feed of square item photos in a tight grid with small price labels; seller profiles like social profiles (avatar, ratings, followers, shop grid); item pages lead with swipeable photos, then price, size, condition and seller row. Density: high grid, little text. Type: a bold sans for headings, small regular text for details. Shape: square photos, small radius buttons, round avatars. Color: white base with one loud, saturated accent for primary actions and highlights. Depth: flat. Imagery: user photos, varied lighting, styled flat lays; the grid unifies them. Motion: likes with a small heart pop. Signature patterns: shop as profile, square grid, like and save on every item, sold overlays on the photo. Avoid: the logo; price labels over photos without a backing. Suits marketplaces, social commerce and user-generated catalogs; messy for premium brands.",
    refs: [
      {
        title: "Shopping app designs (Mobbin)",
        url: "https://mobbin.com/explore/mobile/app-categories/shopping"
      }
    ]
  },
  {
    id: "asos",
    name: "ASOS",
    link: "https://www.asos.com",
    kind: "app",
    group: "Shopping",
    platforms: "iOS, Android, web",
    mode: "look",
    line: "Mass fashion store: efficient two-column grid, strong filters and black buttons.",
    guidance: "Layout: tabs for home, search, saved, bag and account; listings in a two-column grid of tall product photos with name and price, plus a heart to save; a sticky filter and sort bar on top. Product pages: swipeable photos, name, price, color and size pickers, then a wide add button and save. Density: medium-high. Type: a bold, condensed-feeling sans for headings in uppercase, regular small text for products. Shape: square photos, small radius, outlined size boxes. Color: black and white with one accent for sale prices and promos. Depth: flat. Imagery: model photography on plain backgrounds, consistent crop. Signature patterns: save heart on every tile, sticky filters, sale price beside the struck-through original, delivery and returns info near the button. Avoid: the logo; sale shown by color only (keep the strike-through). Suits large catalogs and retail; generic for niche brands.",
    refs: [
      {
        title: "Shopping app designs (Mobbin)",
        url: "https://mobbin.com/explore/mobile/app-categories/shopping"
      }
    ]
  },
  {
    id: "amazon-shopping",
    name: "Amazon Shopping",
    link: "https://www.amazon.com",
    kind: "app",
    group: "Shopping",
    platforms: "iOS, Android, web",
    mode: "look",
    line: "Dense, utilitarian commerce: search first, information-packed results and buy boxes.",
    guidance: "Layout: a search bar always on top; results as rows or tiles packed with image, title, rating stars and count, price, delivery promise and badges; product pages stack images, title, price, buy box with quantity and two buttons, then long details, reviews and related rails. Density: very high. Type: one neutral sans; price larger with smaller currency and cents; lots of small text. Shape: small radius, pill or rounded buttons for primary actions. Color: white base, dark text, one warm accent pair for the two buy buttons, links in blue, deals in red. Depth: flat. Imagery: product images on white. Signature patterns: star ratings with counts, delivery date as a promise, badges (best seller, choice), rails of related products. Avoid: the logo and smile mark; clutter where nothing ranks above anything else; tiny gray text. Suits marketplaces and catalog search; wrong for premium or calm brands.",
    refs: [
      {
        title: "Shopping app designs (Mobbin)",
        url: "https://mobbin.com/explore/mobile/app-categories/shopping"
      }
    ]
  },
  {
    id: "airbnb",
    name: "Airbnb",
    link: "https://www.airbnb.com",
    kind: "app",
    group: "Travel and home",
    platforms: "iOS, Android, web",
    mode: "look",
    line: "Warm, photo-led travel: large rounded images, a search pill and clear, human type.",
    guidance: "Layout: a pill-shaped search bar on top that expands into steps (where, when, who); category icons in a scrolling row beneath; listings as cards with a large rounded photo carousel, location, dates, price and rating. Listing pages: photo grid, title, host row, amenities, a sticky booking card or bottom bar. Density: medium; generous gutters. Type: one friendly sans with bold headings and light, readable body. Shape: large radius on images and cards, pill search and chips, round avatars. Color: white base, dark text, one warm accent for the primary action; gray for secondary. Depth: soft shadow on the search pill and floating cards. Imagery: real photography leads. Motion: smooth, physical transitions between card and detail. Signature patterns: search pill, category icon row, wishlist heart on photos, price total shown clearly. Avoid: the logo and brand color as a value; a design system of many one-off components (it favors few, robust ones). Suits travel, marketplaces and listings; soft for dense tools.",
    refs: [
      {
        title: "5 tips from an Airbnb designer on maintaining a design system (designsystems.com)",
        url: "https://www.designsystems.com/5-tips-from-an-airbnb-designer-on-maintaining-a-design-system/"
      },
      {
        title: "Travel app designs (Mobbin)",
        url: "https://mobbin.com/explore/mobile/app-categories/travel-transportation"
      }
    ]
  },
  {
    id: "zillow",
    name: "Zillow",
    link: "https://www.zillow.com",
    kind: "app",
    group: "Travel and home",
    platforms: "iOS, Android, web",
    mode: "look",
    line: "Map plus list home search: price pins and photo-led listing cards.",
    guidance: "Layout: a split view of a map with price pins and a list of listing cards (list below on mobile with a toggle); a filter bar of pill dropdowns (price, beds and baths, home type). Listing pages: photo gallery, price, beds, baths and area in one bold line, address, then facts, estimate and agent contact fixed at the bottom. Density: medium-high. Type: one sans; price bold and large, specs in a compact line separated by bars. Shape: medium radius cards, pill filters, rounded pins. Color: white base, one blue-leaning accent for actions and pins, status dots by listing type (for sale, rent, sold) with text. Depth: cards with light shadow over the map. Imagery: listing photos lead each card. Signature patterns: price pins that highlight with the hovered card, save heart, key facts line. Avoid: the logo; pin color as the only status signal. Suits real estate, local search and map-plus-list UIs; heavy for simple browsing.",
    refs: [
      {
        title: "Real estate app designs (Mobbin)",
        url: "https://mobbin.com/explore/mobile/app-categories/real-estate"
      }
    ]
  },
  {
    id: "redfin",
    name: "Redfin",
    link: "https://www.redfin.com",
    kind: "app",
    group: "Travel and home",
    platforms: "iOS, Android, web",
    mode: "look",
    line: "Data-rich home search: map, dense facts and tour booking as the main action.",
    guidance: "Layout: map and list split like other home search, with denser cards that show more facts and badges (new, hot home, price drop); listing pages put a booking widget for tours high up, then detailed tables (property history, schools, market). Density: high. Type: one neutral sans; bold price, small facts, many table rows. Shape: small radius, rectangular cards, pill tags. Color: white base, dark text, one saturated accent for the primary action and badges. Depth: flat with borders. Imagery: listing photos, map overlays for schools and boundaries. Signature patterns: tour scheduler with day chips, price history tables, estimate with range, comparison of nearby sales. Avoid: the logo; brand red as a value; badges that rely on color alone. Suits data-rich listings and comparison tools; dense for casual consumers.",
    refs: [
      {
        title: "Real estate app designs (Mobbin)",
        url: "https://mobbin.com/explore/mobile/app-categories/real-estate"
      }
    ]
  },
  {
    id: "vrbo",
    name: "Vrbo",
    link: "https://www.vrbo.com",
    kind: "app",
    group: "Travel and home",
    platforms: "iOS, Android, web",
    mode: "look",
    line: "Whole-home rentals: big photos, trip boards and family-friendly clarity.",
    guidance: "Layout: a search form with destination, dates and travelers; results as large photo cards with property type, sleeps and bedrooms, rating and total price; listing pages with a photo mosaic, overview facts as icon rows, map and a booking panel. Trip boards gather saved homes for groups to vote on. Density: medium. Type: one clear sans; bold totals. Shape: medium radius, pill chips for filters, rounded photos. Color: white base, deep blue-leaning text color and one action accent. Depth: light shadows on cards. Imagery: whole-home and view photography. Signature patterns: total price including fees, sleeps and bedrooms up front, shared trip boards. Avoid: the logo; hiding fees until the end. Suits rentals, group planning and booking; generic for premium boutique brands.",
    refs: [
      {
        title: "Travel app designs (Mobbin)",
        url: "https://mobbin.com/explore/mobile/app-categories/travel-transportation"
      }
    ]
  },
  {
    id: "tripadvisor",
    name: "Tripadvisor",
    link: "https://www.tripadvisor.com",
    kind: "app",
    group: "Travel and home",
    platforms: "iOS, Android, web",
    mode: "look",
    line: "Review-led travel: ratings as bubbles, long lists and trust signals everywhere.",
    guidance: "Layout: search for a place, then a hub of things to do, places to stay and restaurants as horizontal rails; listing pages lead with photos, the rating and review count, awards, then sections for details, map and many reviews. Density: high. Type: one bold, rounded-leaning sans for headings, regular small text for reviews. Shape: pill buttons, rounded photo cards. Color: white base, black primary buttons, one fresh accent for ratings and highlights. Depth: flat. Imagery: user and owner photos. Signature patterns: rating shown as five filled circles with counts, review highlights pulled as quotes, rating breakdown bars, awards badges, sort and filter on reviews. Avoid: the owl logo, brand green as a value; rating meaning by fill color alone (show the number). Suits reviews, local discovery and travel planning; busy for focused booking.",
    refs: [
      {
        title: "Travel app designs (Mobbin)",
        url: "https://mobbin.com/explore/mobile/app-categories/travel-transportation"
      }
    ]
  },
  {
    id: "duolingo",
    name: "Duolingo",
    link: "https://www.duolingo.com",
    kind: "app",
    group: "Learning and wellbeing",
    platforms: "iOS, Android, web",
    mode: "look",
    line: "Gamified learning: chunky rounded buttons, a path of nodes and bright, flat shapes.",
    guidance: "Layout: a vertical path of round lesson nodes that zigzags down the screen, with unit headers; lessons are one exercise per screen with a big check button fixed at the bottom and feedback sliding up. Density: low; one thing at a time. Type: a rounded, heavy sans; big friendly headings, short text. Shape: rounded everything, no pointed shapes; buttons with a solid bottom edge that compresses on press. Color: bright, saturated flat colors on white; green-like for correct, red-like for wrong, with icons and text, not color alone. Depth: flat with that solid button edge; pill-shaped ground shadows. Imagery: simple illustration from few rounded shapes, exaggerated features. Motion: bouncy celebrations, streak fires, progress bars that fill. Signature patterns: streaks, XP, hearts, progress bar on top of lessons. Avoid: the owl mascot and characters, the logo, the brand typeface. Suits learning, habits and onboarding; childish for serious tools.",
    refs: [
      {
        title: "Shape language: Duolingo's art style (Duolingo Blog)",
        url: "https://blog.duolingo.com/shape-language-duolingos-art-style/"
      },
      {
        title: "Education app designs (Mobbin)",
        url: "https://mobbin.com/explore/mobile/app-categories/education"
      }
    ]
  },
  {
    id: "headspace",
    name: "Headspace",
    link: "https://www.headspace.com",
    kind: "app",
    group: "Learning and wellbeing",
    platforms: "iOS, Android, web",
    mode: "look",
    line: "Warm mindfulness: soft shapes, friendly illustration and plain, gentle language.",
    guidance: "Layout: a Today view with one-tap activities for morning, afternoon and night, without category labels; an Explore tab holding the full library: simplicity at the surface, depth underneath. Content cards are large with an illustration, title and duration. Density: airy. Type: a rounded, friendly sans; warm, plain labels. Shape: soft rounded shapes, pill buttons, circular play controls. Color: warm, saturated palette on light or deep calm surfaces; one bright accent for the main action. Depth: flat. Imagery: simple, abstracted character illustration built from a scalable shape language, with a range of emotions, not mystical imagery. Motion: slow, breathing animations during sessions; respect reduced motion. Signature patterns: durations as chips, a single play focus, gentle progress. Avoid: the brand characters and dot mark; bright accent text on light surfaces. Suits wellbeing, onboarding and calm consumer apps; wrong for dense data.",
    refs: [
      {
        title: "Behind the Design: Headspace (Apple Developer)",
        url: "https://developer.apple.com/news/?id=fkfnhq8u"
      },
      {
        title: "Fitness app designs (Mobbin)",
        url: "https://mobbin.com/explore/mobile/app-categories/health-fitness"
      }
    ]
  },
  {
    id: "calm-app",
    name: "Calm app",
    link: "https://www.calm.com",
    kind: "app",
    group: "Learning and wellbeing",
    platforms: "iOS, Android, web",
    mode: "look",
    line: "Serene: full-screen nature scenes, translucent cards and quiet white type.",
    guidance: "Layout: the home sits on a full-screen nature image or slow video; content as translucent cards and horizontal rails (sleep stories, meditations, music) over it; players are full screen with large centered controls. Density: low. Type: a light, airy sans in white; a gentle serif or display for titles if the tokens have one. Shape: rounded cards and circular play button. Color: cool, deep blue and night tones from the imagery; white text; little accent. Depth: frosted, translucent panels over imagery. Imagery: landscapes, water, sky, softly lit. Motion: slow ambient loops; a breathing circle that expands and contracts; these must pause with reduced motion. Signature patterns: scene as background, daily session card, sleep timer, breathing guide. Avoid: the logo; white text on bright parts of images (use a scrim); endless motion. Suits wellbeing, sleep and ambient media; wrong for busy task UIs.",
    refs: [
      {
        title: "Fitness app designs (Mobbin)",
        url: "https://mobbin.com/explore/mobile/app-categories/health-fitness"
      }
    ]
  },
  {
    id: "brilliant",
    name: "Brilliant",
    link: "https://brilliant.org",
    kind: "app",
    group: "Learning and wellbeing",
    platforms: "iOS, Android, web",
    mode: "look",
    line: "Interactive learning: a clean course path and tactile, manipulable diagrams.",
    guidance: "Layout: courses as a path of lessons with progress; each lesson a sequence of short cards with a question, an interactive diagram or puzzle, and a continue button at the bottom. Density: low per step. Type: a clean geometric sans; clear headings, readable math. Shape: rounded cards, chunky answer options with clear selected states. Color: light, clean base; distinct course colors on covers; green and red for feedback with icons and explanation. Depth: soft, slightly raised answer tiles. Imagery: crisp vector diagrams and 3D-looking course illustrations; interactive sliders, drag handles. Motion: smooth, physical feedback when manipulating diagrams; small streak celebrations. Signature patterns: learn by doing, immediate explanation after each answer, streak and progress. Avoid: the logo; feedback by color alone. Suits education, explainers and interactive onboarding; slow for reference lookups.",
    refs: [
      {
        title: "Education app designs (Mobbin)",
        url: "https://mobbin.com/explore/mobile/app-categories/education"
      }
    ]
  },
  {
    id: "masterclass",
    name: "MasterClass",
    link: "https://www.masterclass.com",
    kind: "app",
    group: "Learning and wellbeing",
    platforms: "iOS, Android, web, TV",
    mode: "look",
    line: "Cinematic education: dark, moody portraits and course rails like a streaming service.",
    guidance: "Layout: a hero of a large instructor portrait with course title and play, then rails of classes by category; class pages list lessons with thumbnails and durations, plus a workbook link. Density: low at the top, medium in rails. Type: a strong, condensed or serif display for titles against small sans text; uppercase small labels for categories. Shape: small radius on thumbnails, rectangular buttons. Color: near-black base, white text, one warm accent for the main action. Depth: gradient scrims over photography. Imagery: cinematic, dramatically lit portraits; consistent grading. Motion: autoplay trailers in heroes (allow pause, respect reduced motion). Signature patterns: instructor-first art, lesson lists with progress, a streaming-like rail home. Avoid: the logo; real instructor images as demo content; text on images without a scrim. Suits premium courses and media; heavy for quick tutorials.",
    refs: [
      {
        title: "Education app designs (Mobbin)",
        url: "https://mobbin.com/explore/mobile/app-categories/education"
      }
    ]
  },
  {
    id: "how-we-feel",
    name: "How We Feel",
    link: "https://howwefeel.org",
    kind: "app",
    group: "Learning and wellbeing",
    platforms: "iOS, Android",
    mode: "look",
    line: "Emotion tracking: a color field of feelings, soft gradients and gentle words.",
    guidance: "Layout: check-in starts on a field divided into four colored quadrants by energy and pleasantness; you drag or zoom into a quadrant to pick a specific word from a grid of feelings, then add context (who, where, what). Insights show patterns as colored dots over time. Density: low per step. Type: a rounded, friendly sans; words of feelings as the main content. Shape: circles and soft blobs, pill chips for context. Color: four hue families mapped to quadrants, soft gradients between them; dark and light modes. Depth: flat with glowing soft shapes. Motion: smooth zoom into the quadrant, floating blobs; pause with reduced motion. Signature patterns: the mood meter grid, color as meaning backed by words, calendar of colored check-ins, short exercises after check-in. Avoid: the logo; color as the only carrier of mood (keep the word). Suits wellbeing, journaling and reflection; wrong for productivity.",
    refs: [
      {
        title: "Fitness app designs (Mobbin)",
        url: "https://mobbin.com/explore/mobile/app-categories/health-fitness"
      }
    ]
  },
  {
    id: "citymapper",
    name: "Citymapper",
    link: "https://citymapper.com",
    kind: "app",
    group: "Maps, news and sports",
    platforms: "iOS, Android, web",
    mode: "look",
    line: "Transit planning with personality: colorful route strips and mode icons everywhere.",
    guidance: "Layout: a home of big mode icons (bus, rail, ferry, cycle, walk) and saved places above a map; results as a list of routes, each a horizontal strip of colored line segments and mode icons with total time large on the right. Journey mode gives step-by-step cards with live departures. Density: medium-high; lots of glanceable info. Type: one bold sans; big minutes, small details. Shape: rounded cards, pill line badges in line colors. Color: line colors from the city transit network with text labels; one bright accent for go actions. Depth: cards over map. Imagery: friendly, playful icons. Motion: live countdowns, smooth sheets. Signature patterns: route strips, live departure counts, rain-safe and cheapest options, get-me-somewhere button, disruption alerts. Avoid: the logo; line colors without names; tiny time text. Suits transit, travel and logistics; busy for single-purpose tools.",
    refs: [
      {
        title: "Maps and navigation app designs (Mobbin)",
        url: "https://mobbin.com/explore/mobile/app-categories/maps-navigation"
      }
    ]
  },
  {
    id: "apple-maps",
    name: "Apple Maps",
    link: "https://www.apple.com/maps/",
    kind: "app",
    group: "Maps, news and sports",
    platforms: "iOS, macOS, web",
    mode: "look",
    line: "Map-first: full-bleed map with a draggable sheet that holds everything else.",
    guidance: "Layout: the map fills the screen; a bottom sheet with three heights (peek, half, full) holds search, places, guides and directions; on large screens it becomes a floating side panel. Place cards: name, category, rating, photos row, action buttons in a row (directions, call, website). Density: medium inside the sheet. Type: system sans with bold titles. Shape: large radius sheet and cards, round action buttons. Color: neutral sheet over a softly colored map; one accent for actions and the route; categories as colored round glyphs. Depth: frosted, translucent sheet over the map; floating map controls. Motion: the sheet follows the finger with spring physics. Signature patterns: three-detent sheet, category glyph pins, look-around imagery, route line with alternate routes dimmed. Avoid: Apple marks and system icons as brand; translucency that hurts text contrast. Suits any map-first product; wrong where content outweighs the map.",
    refs: [
      {
        title: "Maps and navigation app designs (Mobbin)",
        url: "https://mobbin.com/explore/mobile/app-categories/maps-navigation"
      }
    ]
  },
  {
    id: "google-maps",
    name: "Google Maps",
    link: "https://www.google.com/maps/about/",
    kind: "app",
    group: "Maps, news and sports",
    platforms: "iOS, Android, web",
    mode: "look",
    line: "Information-dense mapping: search on top, chips beneath and sheets full of detail.",
    guidance: "Layout: a floating search bar on top, a row of category chips under it (restaurants, gas, coffee), the map behind, and a bottom sheet or left panel with place details; bottom tabs for explore, go, saved, contribute and updates. Place sheets: title, rating, price level, open status, action pill row, photos, reviews, popular times bar chart. Density: high. Type: one geometric-leaning sans; bold names, small dense meta. Shape: pill chips and buttons, rounded sheet. Color: neutral chrome, one blue accent for actions and the route; open and closed status with text; traffic as green, amber and red lines. Depth: elevated search bar and sheet. Signature patterns: chip row, action pill row, popular times chart, open now status text. Avoid: the logo and pin mark; traffic or status by color alone. Suits local search and places; dense for simple maps.",
    refs: [
      {
        title: "Maps and navigation app designs (Mobbin)",
        url: "https://mobbin.com/explore/mobile/app-categories/maps-navigation"
      }
    ]
  },
  {
    id: "transit",
    name: "Transit",
    link: "https://transitapp.com",
    kind: "app",
    group: "Maps, news and sports",
    platforms: "iOS, Android",
    mode: "look",
    line: "Nearby departures first: big colored line cards with large countdowns.",
    guidance: "Layout: the home shows nearby lines as large cards (ETA cards), each in its line color with route number, direction and big countdown minutes; the map sits behind; tapping a card shows the schedule and stops. Density: medium; larger type and more open space after the redesign. Type: a friendly, bold sans; huge numbers for minutes. Shape: rounded cards, pill route badges. Color: each card colored by its line, with text color picked per card for contrast; a high-contrast vivid dark mode for night. Depth: cards float over the map. Motion: live countdown updates, smooth expansion from card to detail. Signature patterns: ETA cards that stay visible while exploring routes, real-time indicator next to times, go mode with step alerts. Avoid: the logo; line colors that fail contrast with white text (switch to dark text). Suits real-time transit, logistics and status boards; narrow for broad travel planning.",
    refs: [
      {
        title: "Transit 6.0 launches with new typeface, refreshed design, Neon dark mode and new ETA cards (AlternativeTo)",
        url: "https://alternativeto.net/news/2025/8/transit-6-0-launches-with-new-typeface-refreshed-design-neon-dark-mode-and-new-eta-cards"
      },
      {
        title: "Maps and navigation app designs (Mobbin)",
        url: "https://mobbin.com/explore/mobile/app-categories/maps-navigation"
      }
    ]
  },
  {
    id: "nyt",
    name: "The New York Times",
    link: "https://www.nytimes.com",
    kind: "app",
    group: "Maps, news and sports",
    platforms: "iOS, Android, web",
    mode: "look",
    line: "Newspaper authority on a screen: serif headlines, hairlines and a ranked feed.",
    guidance: "Layout: four bottom tabs (home, listen, play, you); a swipeable row of sections at the top of home; the feed ranks stories by headline size, from a lead with a big image to compact text-only items, separated by hairline rules. Articles: a centered reading measure, kicker, headline, deck, byline, then text. Density: medium, ordered. Type: a serif for headlines and body if the tokens have one, a sans for labels and UI; small uppercase kickers. Shape: no radius, rectangular images. Color: ink on paper; color comes from photography and section accents in labels only. Depth: none. Imagery: large, captioned news photography. Motion: almost none. Signature patterns: section bar, hierarchy by headline size, live labels, mixed media (audio, games) previewed inside the main feed. Avoid: the masthead, the logo and its proprietary typefaces. Suits news, publishing and long reading; formal for playful apps.",
    refs: [
      {
        title: "The New York Times redesigns its app to highlight a universe beyond just news (Nieman Lab)",
        url: "https://www.niemanlab.org/2024/10/the-new-york-times-redesigns-its-app-to-highlight-a-universe-beyond-just-news/"
      },
      {
        title: "News app designs (Mobbin)",
        url: "https://mobbin.com/explore/mobile/app-categories/news"
      }
    ]
  },
  {
    id: "bloomberg",
    name: "Bloomberg",
    link: "https://www.bloomberg.com",
    kind: "app",
    group: "Maps, news and sports",
    platforms: "iOS, Android, web",
    mode: "look",
    line: "Markets news: dense headlines, tickers and data in tabular, high-contrast rows.",
    guidance: "Layout: a news feed of headlines with small thumbnails and time stamps, interleaved with market strips (indices, rates, commodities) showing value and change; quote pages lead with price and a line chart with range tabs, then stats tables and related news. Density: very high. Type: a neutral sans with tabular numbers, tight headlines, small labels. Shape: square, no radius, hairline dividers. Color: black or white base, strong contrast; positive and negative colors only for change, always with a sign; one accent for live and breaking. Depth: none. Imagery: sparse, used for features. Motion: live tickers updating in place; avoid scrolling marquees. Signature patterns: ticker strips, live labels, data inside news, watchlists. Avoid: the logo and terminal look copied wholesale; change shown by color alone. Suits finance, news and data dashboards; overwhelming for casual readers.",
    refs: [
      {
        title: "News app designs (Mobbin)",
        url: "https://mobbin.com/explore/mobile/app-categories/news"
      }
    ]
  },
  {
    id: "particle-news",
    name: "Particle News",
    link: "https://particle.news",
    kind: "app",
    group: "Maps, news and sports",
    platforms: "iOS, web",
    mode: "look",
    line: "AI news digest: story cards with summaries, source counts and perspectives.",
    guidance: "Layout: a feed of stories, each a card with an image, a headline, a short bulleted summary and a row of source favicons showing how many outlets covered it; the story page offers tabs or toggles for summary styles and perspectives, then the source articles. Density: medium. Type: a clean sans with clear headings and readable bullets. Shape: large radius cards, pill toggles. Color: neutral surfaces, one accent for selection, small colored markers for different perspectives with labels. Depth: soft card elevation. Motion: smooth card expansion. Signature patterns: source favicon stack with count, summary bullets, perspective switcher, listen option. Avoid: the logo; publisher logos as decoration beyond demo use; summaries without visible sources. Suits news, research digests and AI summaries; thin for long-form reading.",
    refs: [
      {
        title: "News app designs (Mobbin)",
        url: "https://mobbin.com/explore/mobile/app-categories/news"
      }
    ]
  },
  {
    id: "apple-sports",
    name: "Apple Sports",
    link: "https://www.apple.com/apple-sports/",
    kind: "app",
    group: "Maps, news and sports",
    platforms: "iOS",
    mode: "look",
    line: "Scores at a glance: dark, bold scoreboards tinted by team colors.",
    guidance: "Layout: a single scrolling list of followed leagues with game cards: two teams, large scores, period and clock; tapping opens box score, play-by-play and stats in a sheet. Density: high information, little chrome. Type: system sans with very bold, large numbers for scores and small uppercase status. Shape: rounded cards, round team marks. Color: near-black base; cards tinted with a gradient of both team colors, kept dark so white text passes. Depth: tinted cards over black. Motion: live score updates in place, no flashy effects. Signature patterns: scores as the hero, status line (final, live, start time), league filter as chips on top, betting odds optional. Avoid: Apple marks, real team and league logos in your UI beyond demo; bright team tints behind white text. Suits scores, live data and status boards; austere for editorial content.",
    refs: [
      {
        title: "Sports app designs (Mobbin)",
        url: "https://mobbin.com/explore/mobile/app-categories/sports"
      }
    ]
  },
  {
    id: "fotmob",
    name: "FotMob",
    link: "https://www.fotmob.com",
    kind: "app",
    group: "Maps, news and sports",
    platforms: "iOS, Android, web",
    mode: "look",
    line: "Football data app: dense match lists, rich stats and lineups on the pitch.",
    guidance: "Layout: a matches tab with games grouped by league in collapsible sections; each row shows teams with small crests, score or kickoff time and a live minute; match pages have tabs for facts, lineup (players placed on a pitch diagram with ratings), stats bars and table. Density: very high. Type: one sans, bold scores, small details. Shape: small radius cards, round player ratings with colored backgrounds, pill tabs. Color: dark or light neutral with one fresh accent; ratings colored by score band with the number visible. Depth: flat cards. Imagery: crests, player photos, the pitch diagram. Motion: live minute ticking, momentum chart drawing in. Signature patterns: lineup on a pitch, comparison stat bars, rating bubbles, live momentum graph. Avoid: the logo and real club crests beyond demo; rating color without number. Suits sports data and live stats; dense for casual fans.",
    refs: [
      {
        title: "Sports app designs (Mobbin)",
        url: "https://mobbin.com/explore/mobile/app-categories/sports"
      }
    ]
  },
  {
    id: "formula-1",
    name: "Formula 1",
    link: "https://www.formula1.com",
    kind: "app",
    group: "Maps, news and sports",
    platforms: "iOS, Android, web",
    mode: "look",
    line: "Race-weekend energy: bold italic-feeling type, timing tables and team-colored rows.",
    guidance: "Layout: a home for the current race weekend (session schedule with countdown), news cards, and standings; live timing shows a dense leaderboard with position, driver code, gap and tire, each row marked with a slim team-colored bar. Density: high in timing, medium elsewhere. Type: a wide, heavy sans for headings with a sense of speed, and tabular numbers for times. Shape: angled or square cuts, small radius. Color: dark base with white text, one hot accent for live and primary; team colors as thin markers only, with codes. Depth: flat with sharp dividers. Imagery: action photography, track maps as line drawings. Motion: quick, sliding transitions; live gaps updating in place. Signature patterns: session countdown, leaderboard with team bars, tire compound icons, track map with sectors. Avoid: the logo, brand typeface and team liveries as decoration. Suits sports, live events and racing data; aggressive for calm products.",
    refs: [
      {
        title: "Sports app designs (Mobbin)",
        url: "https://mobbin.com/explore/mobile/app-categories/sports"
      }
    ]
  },
  {
    id: "chatgpt",
    name: "ChatGPT",
    link: "https://chatgpt.com",
    kind: "app",
    group: "AI tools",
    platforms: "Web, desktop, iOS, Android",
    mode: "look",
    line: "Conversation as the interface: a centered thread, a rounded composer and little else.",
    guidance: "Layout: a collapsible sidebar of past chats; the main area is a centered reading column of messages, user turns in soft rounded bubbles on the right, model turns as plain text without a bubble; a large rounded composer pinned at the bottom with attach, tools and send. The empty state is a greeting and the composer centered. Density: airy, reading-width. Type: one neutral sans; markdown rendered with clear headings, lists and code blocks in mono. Shape: large radius composer, pill buttons. Color: near-monochrome; black or white primary button; almost no accent. Depth: flat; a subtle shadow on the composer. Motion: streaming text, a small pulsing indicator while thinking (stops when done). Signature patterns: unbubbled answers, copy and regenerate actions under each answer, model picker in the header. Avoid: the logo and mark; light gray text for answers. Suits assistants and chat-based tools; empty for data-heavy apps.",
    refs: [
      {
        title: "Web AI app designs (Mobbin)",
        url: "https://mobbin.com/explore/web/app-categories/ai"
      }
    ]
  },
  {
    id: "claude",
    name: "Claude",
    link: "https://claude.ai",
    kind: "app",
    group: "AI tools",
    platforms: "Web, desktop, iOS, Android",
    mode: "look",
    line: "Warm, literary assistant: a centered thread, warm neutrals and a serif reading voice.",
    guidance: "Layout: a collapsible sidebar of chats and projects; a centered reading column with user turns in soft rounded containers and responses as plain text; a rounded composer at the bottom; long outputs open in a side panel beside the chat. Density: airy. Type: a serif for response text and greetings if the tokens have one, a sans for UI; comfortable line height. Shape: generous radius on composer and cards. Color: warm off-white or warm dark neutrals, one warm, earthy accent used sparingly for the send button and highlights. Depth: flat with soft borders. Motion: streaming text, calm thinking indicator. Signature patterns: side panel for documents and code next to the conversation, project knowledge in a side area, greeting by time of day in large type. Avoid: the logo and spark mark; the accent as a hard value; warm gray text that loses contrast. Suits assistants, writing and reading tools; soft for dense data tools.",
    refs: [
      {
        title: "Web AI app designs (Mobbin)",
        url: "https://mobbin.com/explore/web/app-categories/ai"
      }
    ]
  },
  {
    id: "v0",
    name: "v0",
    link: "https://v0.app",
    kind: "app",
    group: "AI tools",
    platforms: "Web",
    mode: "look",
    line: "Generate-and-preview: chat on one side, live preview and code on the other.",
    guidance: "Layout: a narrow chat column on the left with prompts and generation steps; a large right pane with tabs for preview and code; a version selector and share or deploy actions in a top bar. The landing state is a centered prompt box with example chips. Density: medium-high, developer-tool feel. Type: a crisp neutral sans and a mono for code and file names; small sizes. Shape: medium radius, hairline borders. Color: monochrome black and white, gray steps for surfaces, almost no accent. Depth: borders, very light shadows. Motion: quick, with streaming steps showing progress. Signature patterns: split chat and preview, file tree beside code, version history, example prompt chips. Avoid: the logo and triangle mark; borders too faint to separate panes. Suits builders, generators and IDE-like tools; austere for consumer apps.",
    refs: [
      {
        title: "Web AI app designs (Mobbin)",
        url: "https://mobbin.com/explore/web/app-categories/ai"
      }
    ]
  },
  {
    id: "krea-ai",
    name: "Krea AI",
    link: "https://www.krea.ai",
    kind: "app",
    group: "AI tools",
    platforms: "Web, iOS",
    mode: "look",
    line: "Creative AI studio: a dark canvas, floating tool panels and image-first grids.",
    guidance: "Layout: a hub of tools (image, video, enhance, edit, realtime) as large preview tiles; each tool opens to a large canvas or result grid with a prompt bar and settings in floating panels or a side rail. Density: medium; the image dominates. Type: a neutral sans at small sizes; labels quiet. Shape: generous radius on panels and tiles, pill toggles. Color: dark, near-black workspace (light available), white text, one bright accent for generate; images provide the color. Depth: floating panels with soft shadow over the canvas. Imagery: user generations in masonry grids. Motion: live previews that update as you draw or type; smooth zoom. Signature patterns: realtime side-by-side input and output, style references as thumbnails, prompt bar at the bottom. Avoid: the logo; light gray labels on dark too faint. Suits creative tools, galleries and generators; wrong for forms or text.",
    refs: [
      {
        title: "Web AI app designs (Mobbin)",
        url: "https://mobbin.com/explore/web/app-categories/ai"
      }
    ]
  },
  {
    id: "flora",
    name: "FLORA",
    link: "https://www.flora.ai",
    kind: "app",
    group: "AI tools",
    platforms: "Web",
    mode: "look",
    line: "Node canvas for creative AI: blocks of text, image and video wired together.",
    guidance: "Layout: an infinite canvas where each step is a block (text, image, video) with a prompt and output, connected by curved wires to the next step; a minimal toolbar to add blocks and a zoom control. Density: low per block, high across the canvas. Type: a neutral sans at small sizes, with a more expressive display on marketing. Shape: rounded blocks, round ports, curved connectors. Color: dark or neutral canvas, white or dark blocks, one accent for selection and run; output images carry the color. Depth: blocks raised with soft shadow over a dotted grid. Motion: wires that follow dragged blocks along curves; results fade in. Signature patterns: node graph of creative steps, branching variations, run per block. Avoid: the logo; low-contrast ports and wires that are hard to target; drag-only connection with no keyboard path. Suits creative pipelines, workflow builders and canvases; overkill for one-shot generation.",
    refs: [
      {
        title: "Web AI app designs (Mobbin)",
        url: "https://mobbin.com/explore/web/app-categories/ai"
      }
    ]
  },
];
