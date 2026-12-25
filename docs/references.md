# References

A reference is a published design system or a well-known app whose design language a person browses in **Explore ideas** and hands to their agent with a request, so that "a settings page" plus Carbon comes out on Carbon's grid and gray layers, and "a player bar" plus Spotify comes out with an artwork-led dark library around it. Nothing is installed or copied: the designer rebuilds the patterns in the workspace's own tokens. This file is the research behind the built-in set: what defines each one in terms a designer can build, where it goes wrong, and the public pages that were read for it. The references themselves are data in `server/directions/referenceData.js`; how they reach your agent's brief is in `server/directions/flavors.js` and described in [How designs are briefed and checked](briefs-and-checks.md#directions). References sit beside [Flavors](flavors.md), [Libraries](libraries.md) and [Patterns](patterns.md).

## Ground rules

- A reference to an app borrows its patterns and design language only: never its logo, its wordmark, the product's name in the interface, its mascot, its proprietary typeface or copied screens. Where the temptation is obvious (a brand color, a character, a typeface), the guidance says so. A design system is described by its own published documentation, which is what makes it a system. This is about the designs your agent makes: the card for a reference does show its real screens and its logo, only so you can tell which reference it is. They are kept in `public/reference-pictures/<id>.webp` and `public/reference-logos/<id>.webp`, and belong to their owners.
- A reference works inside the workspace's tokens and rules, which stay binding. When a reference wants something the tokens lack (a display size, a second accent, a harder edge), the designer uses the closest token. It never hard-codes a value, and a proprietary face such as a platform's system font is never required: the closest font token stands in. In a workspace with no tokens, every value is plain CSS.
- Each entry has a mode, which says what attaching it brings: its **anatomy** (the parts, their names and states, the keyboard and focus model), its **look**, or **both**. Design systems bring both. Apps bring their look, except where the app publishes a design system of its own (Coinbase, CRED, GitHub).
- References, [flavors](flavors.md) and [libraries](libraries.md) are all directions and share one cap: at most 3 on a request, in any mix. With several, each variant of the round follows one, by the same rule as flavors.
- The rendered checks still apply: nothing may run past its frame, overlap, or be clipped or cut off. Where a reference's usual look causes trouble (gray text on near-black, white text over a photo, status shown only by color), the guidance says how to keep the look and avoid it.
- Each guidance is 80 to 160 words, written as decisions along the same axes, in this order where they apply: anatomy, layout, density, type, shape, color, depth, imagery, motion, signature patterns, what to avoid, and where it suits and where it does not. It describes relationships between tokens, never hex values, proprietary font names or pixel values to hard-code. The exact text sent to the designer is the `guidance` field in `server/directions/referenceData.js`, and the references below are sent with it as "Read more" links the designer may open when it can browse.

## How this was researched

Every page cited below was opened and read on 15 December 2026, apart from some of the Mobbin category pages, as explained under Apps; pages that did not load are not cited. The built-in set is 75 references in 10 groups: 12 design systems and 63 apps.

- **Design systems** were read from their own documentation. Where a site is rendered by script and did not load, the same content was read another way, and the entry says how (Apple's documentation JSON, the Material Web docs on GitHub, Base Web's docs source in its repository). Where the guidance says something the pages read do not state, because it comes from general knowledge of the system, the notes below say so.
- **Apps** were chosen from the apps that Mobbin's public category pages name, read on 15 December 2026 while signed out; Mobbin's full catalog needs a login, so it was not used. Seven of those category pages were opened: six for mobile (finance, shopping, music and audio, travel and transportation, health and fitness, social networking) and one for web (productivity). The others cited are linked from the category index pages that loaded, and were not opened themselves. A Mobbin page is cited as the place an app was found, not as a description of it.
- **16 apps are sourced:** besides Mobbin, a public page of their own or a reputable write-up about their design loaded and was read (a design blog post, a published design system, a redesign announcement).
- **47 of the 63 apps are observed, not sourced**, and each such entry says so. No page about their design loaded, so their guidance comes from widely known, observable traits of the app: the layout, the patterns and the habits anyone who uses it sees. Treat these as a careful reading of the product, not as its makers' own account.

An agent reads the same entries through `flipbook_guide` with `topic: "references"` (see [Use your own agent](use-your-own-agent.md)). An agent that also has Mobbin's own MCP server, offered with Mobbin's Pro and Team plans, can pull real screens of a reference from [Mobbin](https://mobbin.com) to look at before it designs. That is an optional companion: Flipbook does not use it, and the rules above still hold for whatever the agent sees there.

## Design systems

### Apple Human Interface Guidelines (`apple-hig`)

Apple's platform rules: semantic colors, text styles, glass controls over content. Platforms: iOS, iPadOS, macOS, watchOS, tvOS, visionOS. Brings anatomy and look.

- **What defines it.** Semantic color roles that resolve per appearance; named text styles rather than sizes; controls on a translucent glass layer above the content; safe areas; the most important content at the top and leading edge. The HTML pages are rendered by script, so the same pages were read through Apple's documentation JSON. Concentric corners and the motion described in the guidance come from general knowledge, not the pages that loaded.
- **Where it goes wrong.** Hard-coded colors, semantic colors put to another use, thin weights at small sizes, every glass control tinted, and color as the only signal. Muted text on glass fails contrast, so labels stay high contrast and an increased-contrast variant is asked for. The system typeface is never required: without a system-style sans, the closest sans token stands in.
- **References.** [Color (Apple Human Interface Guidelines)](https://developer.apple.com/design/human-interface-guidelines/color); [Typography (Apple Human Interface Guidelines)](https://developer.apple.com/design/human-interface-guidelines/typography); [Layout (Apple Human Interface Guidelines)](https://developer.apple.com/design/human-interface-guidelines/layout)

### Material Design 3 (`material-3`)

Google's tonal system: color roles, a rounded shape scale, five button emphases. Platforms: Android, web, Flutter. Brings anatomy and look.

- **What defines it.** Color roles each paired with an "on" color, tinted containers, a ladder of surface containers, a type scale of five roles in three sizes each, a shape scale from none to full, and buttons in falling emphasis (filled, tonal, elevated, outlined, text). m3.material.io is rendered by script and did not load, so the Material Web docs on GitHub were read instead (color, typography, shape, button, elevation). The motion in the guidance (soft landings, growing from the source) is general knowledge.
- **Where it goes wrong.** Shadow creep, more than one filled button in a view, and every surface the same tone.
- **References.** [Color (Material Web docs, GitHub)](https://github.com/material-components/material-web/blob/main/docs/theming/color.md); [Typography (Material Web docs, GitHub)](https://github.com/material-components/material-web/blob/main/docs/theming/typography.md); [Buttons (Material Web docs, GitHub)](https://github.com/material-components/material-web/blob/main/docs/components/button.md)

### Fluent 2 (`fluent-2`)

Microsoft's productivity system: neutral layers, brand color for action, soft shadows. Platforms: Windows, web, iOS, Android. Brings anatomy and look.

- **What defines it.** Neutrals carry the interface and the brand color marks only the primary action and selection; a shadow ramp of a key and an ambient shadow whose blur grows with distance; a radius ramp tied to the size of the component; focus shown by a thicker stroke. Also read: the Typography page.
- **Where it goes wrong.** Brand color on large surfaces, all caps, and shadows of the same strength on colored surfaces.
- **References.** [Color (Fluent 2 Design System)](https://fluent2.microsoft.design/color); [Elevation (Fluent 2 Design System)](https://fluent2.microsoft.design/elevation); [Shapes (Fluent 2 Design System)](https://fluent2.microsoft.design/shapes)

### Carbon (`carbon`)

IBM's grid-strict system: square corners, layered grays, productive type and motion. Platforms: Web. Brings anatomy and look.

- **What defines it.** The 2x grid, depth by alternating gray layers across four themes, productive versus expressive type and motion, and one blue for links and the primary action. Also read: the Typography overview. Square corners and fields with a bottom border are general knowledge; the pages read do not state the radius.
- **Where it goes wrong.** Rounded pills and soft shadows break it. Expressive motion used everywhere instead of for the moments that deserve it.
- **References.** [Color overview (Carbon Design System)](https://carbondesignsystem.com/elements/color/overview/); [2x Grid overview (Carbon Design System)](https://carbondesignsystem.com/elements/2x-grid/overview/); [Motion overview (Carbon Design System)](https://carbondesignsystem.com/elements/motion/overview/)

### Polaris (`polaris`)

Shopify's admin language: a black and white canvas, sectioned cards, toned status. Platforms: Web (Shopify admin). Brings anatomy and look.

- **What defines it.** A mostly black and white admin, so color means status; tones (success, caution, warning, critical) for state only; sectioned cards; the page title as the largest heading. polaris.shopify.com now redirects to shopify.dev, and the React library is archived in favor of Polaris web components. Its license limits use to apps for Shopify, which does not matter here since nothing is installed. Cards with a shadow on a light gray page are general knowledge.
- **Where it goes wrong.** Decorative color and badges, and headings marked only by color.
- **References.** [Visual design (Shopify App Design Guidelines)](https://shopify.dev/docs/apps/design/visual-design); [Using Polaris web components (Shopify.dev)](https://shopify.dev/docs/api/polaris/using-polaris-web-components); [Shopify/polaris README (GitHub)](https://github.com/Shopify/polaris)

### Atlassian Design System (`atlassian`)

Atlassian's work-tool system: color roles by intent, four elevation levels. Platforms: Web, iOS, Android. Brings anatomy and look.

- **What defines it.** Color tokens by intent and emphasis, from subtlest to boldest; four elevation levels (sunken, default, raised, overlay); a space scale based on 8 and split into small, medium and large ranges; bold numerals for metrics. Also read: the Typography page.
- **Where it goes wrong.** Raising everything, elevation used for hover, and selected and focused looking the same.
- **References.** [Color (Atlassian Design System)](https://atlassian.design/foundations/color); [Elevation (Atlassian Design System)](https://atlassian.design/foundations/elevation); [Spacing (Atlassian Design System)](https://atlassian.design/foundations/spacing)

### Primer (`primer`)

GitHub's functional system: neutral grays, muted or emphasis roles, one primary action. Platforms: Web (GitHub). Brings anatomy and look.

- **What defines it.** Functional color roles with muted and emphasis variants, a green primary button, split pages with a pane that scrolls, and compact type at short measures. Also read: the Typography page.
- **Where it goes wrong.** More than one primary action, color used for emphasis in text, and copying GitHub's marks.
- **References.** [Color usage (Primer)](https://primer.style/product/getting-started/foundations/color-usage); [Layout (Primer)](https://primer.style/product/getting-started/foundations/layout); [Button (Primer)](https://primer.style/product/components/button)

### Spectrum (`spectrum`)

Adobe's creative-tool system: gray layers, a single accent, friendly rounded controls. Platforms: Web, desktop, iOS, Android. Brings anatomy and look.

- **What defines it.** Gray background layers for hierarchy, color only where it is needed, object styles (rounding, border width, shadow) that signal intent, fully round search fields, and static white or black controls over images. Also read: the Principles page. The Button page returned 404; buttons that lean to pills come from a search snippet of the principles page and general knowledge of Spectrum 2.
- **Where it goes wrong.** Colored backgrounds everywhere, hues of equal lightness side by side, and semantic color without a label.
- **References.** [Color fundamentals (Adobe Spectrum)](https://spectrum.adobe.com/page/color-fundamentals/); [Object styles (Adobe Spectrum)](https://spectrum.adobe.com/page/object-styles); [Typography (Adobe Spectrum)](https://spectrum.adobe.com/page/typography/)

### Lightning Design System (`lightning`)

Salesforce's CRM system: record pages, stacked cards, rounded Cosmos controls. Platforms: Web (Salesforce). Brings anatomy and look.

- **What defines it.** Record pages of stacked cards, a page header with actions, a stage path, styling hooks, a density the user chooses, and the rounder Cosmos look of SLDS 2. This is the least verified system: lightningdesignsystem.com is rendered by script and did not load, a Salesforce comparison page returned 403, and the anatomy (record page, related lists, path) and the tinted page background are general knowledge. The GitHub repository was archived on 12 August 2026.
- **Where it goes wrong.** Hard-coded values instead of styling hooks, and dense grids without labels.
- **References.** [What is SLDS 2 (Salesforce blog)](https://www.salesforce.com/blog/what-is-slds-2/); [Explore Salesforce Lightning Design System 2 (Trailhead)](https://trailhead.salesforce.com/content/learn/modules/salesforce-lightning-design-system-2-for-developers/explore-salesforce-lightning-design-system-2); [salesforce-ux/design-system README (GitHub)](https://github.com/salesforce-ux/design-system)

### Geist (`geist`)

Vercel's high-contrast system: stepped grays, thin borders, mono details, grid lines. Platforms: Web (Vercel). Brings anatomy and look.

- **What defines it.** Near-monochrome scales whose steps each have a job (fills, borders, solid fills, text); material presets for radius and shadow by elevation; separate type sets for labels and for copy; mono for code; tooltips as the only floating element with a stem; visible grid lines. Read through the Markdown versions of the pages, plus the Introduction.
- **Where it goes wrong.** Gradients, saturated fills and big soft shadows. Light gray secondary text below contrast.
- **References.** [Colors (Vercel Geist)](https://vercel.com/geist/colors); [Materials (Vercel Geist)](https://vercel.com/geist/materials); [Typography (Vercel Geist)](https://vercel.com/geist/typography)

### GOV.UK Design System (`govuk`)

UK government services: plain type, one thing per page, green start button, yellow focus. Platforms: Web. Brings anatomy and look.

- **What defines it.** A two-thirds column, one question per page, the label as the page heading, one green primary button, a yellow focus state used only for focus, and regular and bold type on a responsive scale. Also read: the Type scale page. The hard bottom edge on buttons is general knowledge; the button page did not cover it.
- **Where it goes wrong.** More than one primary button, icons in place of words, and borrowing the crown or the GOV.UK identity outside government. Its typeface is never required.
- **References.** [Colour (GOV.UK Design System)](https://design-system.service.gov.uk/styles/colour/); [Layout (GOV.UK Design System)](https://design-system.service.gov.uk/styles/layout/); [Button (GOV.UK Design System)](https://design-system.service.gov.uk/components/button/)

### Base Web (`base-web`)

Uber's React system: a black and white base, bold type, every part overridable by name. Platforms: Web (React). Brings anatomy and look.

- **What defines it.** A mono ladder that does nearly all the color work, a black primary button, display, heading, label and paragraph type each with a mono twin, and an overrides model that names every subpart. baseweb.design is rendered by script and did not load, so the README and the docs source in the repository were read. The README says Uber is limiting its engagement with the project. The black primary button and small radii are general knowledge.
- **Where it goes wrong.** A colorful primary, and gray on gray text in the mono ladder that fails contrast.
- **References.** [uber/baseweb README (GitHub)](https://github.com/uber/baseweb); [Theming guide (Base Web docs source, GitHub)](https://github.com/uber/baseweb/blob/main/documentation-site/pages/guides/theming.mdx); [Understanding overrides (Base Web docs source, GitHub)](https://github.com/uber/baseweb/blob/main/documentation-site/pages/guides/understanding-overrides.mdx)

## Music and media

### Spotify (`spotify`)

Dark media library: artwork shelves, a tinted header and a player bar that never leaves. Platforms: iOS, Android, web, desktop. Brings its look.

- **What defines it.** A dark library led by artwork, a player bar that stays on every screen, a header tinted by the artwork, and a three-level button hierarchy shared across platforms.
- **Where it goes wrong.** Muted gray text on near-black fails contrast. The accent spreads beyond play. Copying the brand green and the logo.
- **References.** [Creating coherence: How Spotify’s design system goes beyond platforms (designsystems.com)](https://www.designsystems.com/how-spotifys-design-system-goes-beyond-platforms/); [Music app designs (Mobbin)](https://mobbin.com/explore/mobile/app-categories/music-audio)

### TIDAL (`tidal`)

Black, monochrome and editorial: big artwork and quiet type for listening. Platforms: iOS, Android, web, desktop. Brings its look. Observed, not sourced.

- **What defines it.** Monochrome chrome with the artwork as the only color, and credits and quality tags treated as content.
- **Where it goes wrong.** Gray labels on black lose contrast. It looks generic when the artwork is weak.
- **References.** [Music app designs (Mobbin)](https://mobbin.com/explore/mobile/app-categories/music-audio)

### YouTube Music (`youtube-music`)

Dark player with a shelf-based home, mood chips and a fullscreen now playing. Platforms: iOS, Android, web. Brings its look. Observed, not sourced.

- **What defines it.** A row of mood chips, square and wide tiles mixed, and a mini player that grows into a tabbed full player.
- **Where it goes wrong.** Too many shelves feel endless. Tinted backgrounds can drop text contrast.
- **References.** [Music app designs (Mobbin)](https://mobbin.com/explore/mobile/app-categories/music-audio)

### HBO Max (`hbo-max`)

Cinematic streaming: full-bleed key art, dark gradients and poster rails. Platforms: iOS, Android, web, TV. Brings its look. Observed, not sourced.

- **What defines it.** A key-art hero with a scrim, poster rails and a dark cinematic base.
- **Where it goes wrong.** Text over art without a scrim, carousels that never stop moving, and every rail the same.
- **References.** [Entertainment app designs (Mobbin)](https://mobbin.com/explore/mobile/app-categories/entertainment)

### MUBI (`mubi`)

Curated cinema: one film at a time, still-led, typographic and calm. Platforms: iOS, Android. Brings its look. Observed, not sourced.

- **What defines it.** One curated item per view, imagery led by stills, and a typographic line of metadata.
- **Where it goes wrong.** Too sparse for heavy searching. Tiny uppercase metadata becomes illegible.
- **References.** [Entertainment app designs (Mobbin)](https://mobbin.com/explore/mobile/app-categories/entertainment)

## Finance

### Revolut (`revolut`)

Super-app banking: a balance hero, quick-action circles and stacked cards. Platforms: iOS, Android, web. Brings its look. Observed, not sourced.

- **What defines it.** A balance hero, round quick actions and product cards stacked below.
- **Where it goes wrong.** Too many products compete for the home. Hero text on a custom wallpaper loses contrast.
- **References.** [Finance app designs (Mobbin)](https://mobbin.com/explore/mobile/app-categories/finance)

### Monzo (`monzo`)

Friendly banking: warm color, exaggerated UI elements and plain words. Platforms: iOS, Android, web. Brings its look.

- **What defines it.** A warm accent with a bright secondary palette, deliberately exaggerated interface elements, and a home the person can arrange that keeps the core actions close.
- **Where it goes wrong.** Secondary colors everywhere become noise. Enlarged elements mean nothing once everything is enlarged.
- **References.** [We've had a little makeover (Monzo)](https://monzo.com/blog/weve-had-a-little-makeover); [How we built the new home screen (Monzo)](https://www.monzo.com/blog/how-we-built-the-new-home-screen); [Finance app designs (Mobbin)](https://mobbin.com/explore/mobile/app-categories/finance)

### Wise (`wise`)

Clear money movement: big numbers, plain fee breakdowns and a bright accent. Platforms: iOS, Android, web. Brings its look. Observed, not sourced.

- **What defines it.** A two-field converter with the fee itemized, one task per screen, and heavy display type with a bright accent.
- **Where it goes wrong.** Light text on the bright accent fails contrast. A flow feels slow when every step is a full screen.
- **References.** [Finance app designs (Mobbin)](https://mobbin.com/explore/mobile/app-categories/finance)

### Klarna (`klarna`)

Soft, shoppable fintech: light surfaces, pill controls and one soft accent. Platforms: iOS, Android, web. Brings its look. Observed, not sourced.

- **What defines it.** An installment timeline, black primary buttons, one pastel accent moment and a shopping feed.
- **Where it goes wrong.** White text on the pastel accent. Pastel used everywhere loses its point.
- **References.** [Finance app designs (Mobbin)](https://mobbin.com/explore/mobile/app-categories/finance)

### Coinbase (`coinbase`)

Trustworthy crypto: clean white surfaces, price charts and strict semantic color. Platforms: iOS, Android, web. Brings anatomy and look.

- **What defines it.** Semantic color roles, a type scale by role, and asset pages led by the price with a chart and range tabs. Its design system is public, so this entry brings anatomy as well as look.
- **Where it goes wrong.** Gain and loss shown only by color. Too many charts on one screen.
- **References.** [Coinbase Design System](https://cds.coinbase.com/); [Theming (Coinbase Design System)](https://cds.coinbase.com/getting-started/theming); [Finance app designs (Mobbin)](https://mobbin.com/explore/mobile/app-categories/finance)

### Nu (`nu`)

Simple neobank: one bold accent, white space and modular blocks. Platforms: iOS, Android. Brings its look.

- **What defines it.** A home of modular blocks, a row of round shortcut buttons, one saturated accent, and accessibility built into the foundation.
- **Where it goes wrong.** The accent overused on large areas. Larger text breaking blocks of fixed height.
- **References.** [Nu Brand System (Building Nu)](https://building.nu.com/nu-brand-system/); [How Nubank's design system delivered accessible and localized experiences (Figma)](https://www.figma.com/customers/nubank-design-system-accessible-experiences-with-figma/); [Finance app designs (Mobbin)](https://mobbin.com/explore/mobile/app-categories/finance)

### CRED (`cred`)

Dark, tactile and bold: NeoPOP buttons with hard 3D edges and no blur. Platforms: iOS, Android, web. Brings anatomy and look.

- **What defines it.** NeoPOP, its open-source design system: hard extruded edges with no blur, a black base, heavy uppercase type and a tactile press.
- **Where it goes wrong.** Too much drama for routine tasks. Edges made only of a pair of colors with low contrast between them.
- **References.** [neopop-web README (GitHub)](https://github.com/CRED-CLUB/neopop-web); [Finance app designs (Mobbin)](https://mobbin.com/explore/mobile/app-categories/finance)

### Public (`public`)

Calm investing: dark surfaces, line charts and community-style asset pages. Platforms: iOS, Android, web. Brings its look. Observed, not sourced.

- **What defines it.** A hero of the value with a chart, rows with sparklines, grids of stats, and explainers beside the data.
- **Where it goes wrong.** Gains and losses by color only. Stat labels with low contrast.
- **References.** [Finance app designs (Mobbin)](https://mobbin.com/explore/mobile/app-categories/finance)

### Apple Wallet (`apple-wallet`)

A stack of cards: each pass a colored face with fields in fixed slots. Platforms: iOS, watchOS. Brings its look. Observed, not sourced.

- **What defines it.** A stack of cards whose edges peek out, pass fields in fixed slots, and a detail view that lifts out of the stack.
- **Where it goes wrong.** Text over strip images. Contrast that fails on light card colors.
- **References.** [Finance app designs (Mobbin)](https://mobbin.com/explore/mobile/app-categories/finance)

## Productivity and developer tools

### Linear (`linear`)

Fast, quiet issue tracking: dense lists, a neutral chrome and keyboard everything. Platforms: Web, desktop, iOS. Brings its look.

- **What defines it.** A neutral chrome generated from a few inputs, dense single-line rows, a command menu, and status glyphs that show progress.
- **Where it goes wrong.** Copies end up gray on gray with low contrast. Shortcuts with no visible hint.
- **References.** [How we redesigned the Linear UI (Linear)](https://linear.app/now/how-we-redesigned-the-linear-ui); [Web productivity app designs (Mobbin)](https://mobbin.com/explore/web/app-categories/productivity)

### Notion (`notion`)

A blank page made of blocks: document-first, quiet chrome, text that breathes. Platforms: Web, desktop, iOS, Android. Brings its look.

- **What defines it.** A model of blocks with handles on hover, a slash menu, spacing that depends on which blocks sit next to each other, and a centered document column.
- **Where it goes wrong.** Light gray text fails contrast. Affordances that only appear on hover cannot be found on touch.
- **References.** [Updating the design of Notion pages (Notion)](https://www.notion.com/blog/updating-the-design-of-notion-pages); [Web productivity app designs (Mobbin)](https://mobbin.com/explore/web/app-categories/productivity)

### Todoist (`todoist`)

Calm task lists: round checkboxes, priority color and capture in one line. Platforms: Web, desktop, iOS, Android. Brings its look.

- **What defines it.** Round checkboxes colored by priority, quick add in natural language, and sections with an inline add.
- **Where it goes wrong.** Priority shown by color only. Collapsible navigation that hides the views people need.
- **References.** [Reimagining an app from the ground up: behind the scenes of Todoist's redesign (Adobe XD Ideas)](https://xd.adobe.com/ideas/perspectives/interviews/reimagining-an-app-from-the-ground-up-behind-the-scenes-of-todoists-redesign); [Web productivity app designs (Mobbin)](https://mobbin.com/explore/web/app-categories/productivity)

### Amie (`amie`)

Playful calendar: soft colors, rounded events and joyful small motion. Platforms: macOS, web, iOS. Brings its look. Observed, not sourced.

- **What defines it.** Rounded events tinted in pastels, tasks dragged into the calendar, and springy motion.
- **Where it goes wrong.** Pastels that fail contrast. A bounce on every interaction.
- **References.** [Web productivity app designs (Mobbin)](https://mobbin.com/explore/web/app-categories/productivity)

### Cal.com (`cal-com`)

Monochrome scheduling: a three-column booking page and plain, bordered settings. Platforms: Web. Brings its look. Observed, not sourced.

- **What defines it.** A three-pane booking page, a monochrome interface with one accent the person can theme, and bordered rows with toggles.
- **Where it goes wrong.** Faint borders on inputs. Gray secondary text below contrast.
- **References.** [Web productivity app designs (Mobbin)](https://mobbin.com/explore/web/app-categories/productivity)

### Airtable (`airtable`)

Spreadsheet meets database: colorful field types in a dense, friendly grid. Platforms: Web, iOS, Android. Brings its look. Observed, not sourced.

- **What defines it.** An icon for each field type, colored select pills, and one dataset in many views.
- **Where it goes wrong.** A rainbow of tags with low contrast. A crowded toolbar.
- **References.** [Web productivity app designs (Mobbin)](https://mobbin.com/explore/web/app-categories/productivity)

### Attio (`attio`)

Modern CRM: crisp, monochrome tables with small colored tags and tight type. Platforms: Web, iOS. Brings its look. Observed, not sourced.

- **What defines it.** Dense monochrome tables, an attribute column beside a timeline, and filter chips that read like sentences.
- **Where it goes wrong.** Hairlines too faint to see. Small gray text that cannot be read.
- **References.** [Web CRM app designs (Mobbin)](https://mobbin.com/explore/web/app-categories/crm)

### GitHub (`github`)

Developer workbench: bordered boxes, tabs with counters, plain functional color. Platforms: Web, desktop, iOS, Android. Brings anatomy and look.

- **What defines it.** Bordered boxes with header rows, tabs with counters, state color always paired with an icon, and monospace for identifiers. Primer is public, so this entry brings anatomy as well as look; the Primer reference covers the system itself.
- **Where it goes wrong.** Borders nested inside borders. State shown by color alone.
- **References.** [Primer, GitHub's design system](https://primer.style/); [Foundations (Primer)](https://primer.style/product/getting-started/foundations); [Web developer tools app designs (Mobbin)](https://mobbin.com/explore/web/app-categories/developer-tools)

### Tailscale (`tailscale`)

Friendly network admin: plain tables, status dots and warm, readable docs tone. Platforms: Web, macOS, Windows, iOS, Android. Brings its look. Observed, not sourced.

- **What defines it.** An admin console with top tabs, a table of machines with addresses in mono, and status dots with words beside them.
- **Where it goes wrong.** Status by the color of a dot only. Tables too wide for a phone.
- **References.** [Web developer tools app designs (Mobbin)](https://mobbin.com/explore/web/app-categories/developer-tools)

### Better Stack (`better-stack`)

Dark monitoring: status-colored rows, uptime bars and glossy, high-polish charts. Platforms: Web, iOS, Android. Brings its look. Observed, not sourced.

- **What defines it.** Strips of uptime bars, monitor rows colored by status, and a live tail of logs.
- **Where it goes wrong.** Endless pulsing, status by color only, and dark text on a dark ground.
- **References.** [Web developer tools app designs (Mobbin)](https://mobbin.com/explore/web/app-categories/developer-tools)

### Plane (`plane`)

Open-source project tracker: Linear-like density with friendlier color and layouts. Platforms: Web, desktop, iOS, Android. Brings its look. Observed, not sourced.

- **What defines it.** Issue rows with icons for state, priority and assignee, many layouts, and a panel that peeks in from the side.
- **Where it goes wrong.** Meaning carried by icons alone. Too many ways to switch the layout.
- **References.** [Web productivity app designs (Mobbin)](https://mobbin.com/explore/web/app-categories/productivity)

## Communication

### Telegram (`telegram`)

Fast messenger: dense chat list, colored avatars and lively bubbles on wallpaper. Platforms: iOS, Android, desktop, web. Brings its look. Observed, not sourced.

- **What defines it.** Folder tabs, dense chat rows with unread pills, and bubbles with the time and ticks inline over a wallpaper.
- **Where it goes wrong.** Wallpapers that hurt the contrast of bubbles. Too much motion.
- **References.** [Communication app designs (Mobbin)](https://mobbin.com/explore/mobile/app-categories/communication)

### WhatsApp (`whatsapp`)

Familiar messaging: plain lists, tinted bubbles and status ticks. Platforms: iOS, Android, desktop, web. Brings its look. Observed, not sourced.

- **What defines it.** Tinted outgoing bubbles, ticks for status, a floating button for a new chat, and voice notes drawn as waveforms.
- **Where it goes wrong.** Read state carried by color. A desktop layout that feels like a phone stretched wide.
- **References.** [Communication app designs (Mobbin)](https://mobbin.com/explore/mobile/app-categories/communication)

### Discord (`discord`)

Community chat: a server rail, a channel list and dense dark message streams. Platforms: Desktop, web, iOS, Android. Brings its look.

- **What defines it.** A rail of servers, a list of channels, the message stream and a list of members, with density options and messages grouped by sender.
- **Where it goes wrong.** Role colors that fail contrast. Four columns crowding a small screen.
- **References.** [Discord's redesigned PC app has multiple dark modes, a new overlay and more (Engadget)](https://www.engadget.com/gaming/pc/discords-redesigned-pc-app-has-multiple-dark-modes-a-new-overlay-and-more-160019822.html); [Social media app designs (Mobbin)](https://mobbin.com/explore/mobile/app-categories/social-networking)

### Signal (`signal`)

Private and plain: system-native messaging with one calm accent. Platforms: iOS, Android, desktop. Brings its look.

- **What defines it.** Platform-native restraint, one calm accent for outgoing messages, and visible states for edits and timers.
- **Where it goes wrong.** Blandness when nothing has hierarchy. Custom chat colors that lower contrast.
- **References.** [New Features Roll Call: Fall 2023 (Signal)](https://signal.org/blog/new-features-fall-2023/); [Communication app designs (Mobbin)](https://mobbin.com/explore/mobile/app-categories/communication)

### Snapchat (`snapchat`)

Camera-first: it opens on the viewfinder, with chunky overlays and swipes between areas. Platforms: iOS, Android. Brings its look. Observed, not sourced.

- **What defines it.** The camera as home, icons floating over it, colored glyphs per message type, and navigation by swipe.
- **Where it goes wrong.** Navigation hidden in swipes. White icons lost on bright images.
- **References.** [Social media app designs (Mobbin)](https://mobbin.com/explore/mobile/app-categories/social-networking)

### LINE (`line`)

Messaging super app: chats plus a home of services, stickers front and center. Platforms: iOS, Android, desktop. Brings its look. Observed, not sourced.

- **What defines it.** A home of services in a grid, chat full of stickers, and read status as text beside the bubble.
- **Where it goes wrong.** Everything on the home shouting at once. Borrowing the brand's characters.
- **References.** [Communication app designs (Mobbin)](https://mobbin.com/explore/mobile/app-categories/communication)

## Shopping

### SSENSE (`ssense`)

Austere fashion: white space, uppercase small type and product on plain ground. Platforms: iOS, Android, web. Brings its look. Observed, not sourced.

- **What defines it.** Black and white, small uppercase type, a product grid that puts the designer first, and square edges.
- **Where it goes wrong.** Tiny type everywhere. No hierarchy for the actions.
- **References.** [Shopping app designs (Mobbin)](https://mobbin.com/explore/mobile/app-categories/shopping)

### ZARA (`zara`)

Fashion magazine as store: full-bleed photography and tiny, sparse type. Platforms: iOS, Android, web. Brings its look. Observed, not sourced.

- **What defines it.** Full-bleed campaign photography, tiny uppercase type, and a toggle for the density of the grid.
- **Where it goes wrong.** Text on photos that fails contrast. Navigation hidden behind ambiguity.
- **References.** [Shopping app designs (Mobbin)](https://mobbin.com/explore/mobile/app-categories/shopping)

### GOAT (`goat`)

Sneaker marketplace: product on clean gray, size grids and price per size. Platforms: iOS, Android, web. Brings its look. Observed, not sourced.

- **What defines it.** Product photography cut out the same way every time, a grid of sizes with their prices, and condition tags.
- **Where it goes wrong.** Inconsistent product images break it. A size grid that cannot be read on a small screen.
- **References.** [Shopping app designs (Mobbin)](https://mobbin.com/explore/mobile/app-categories/shopping)

### Depop (`depop`)

Social resale: square photo grids, seller profiles and bold, youthful color. Platforms: iOS, Android, web. Brings its look. Observed, not sourced.

- **What defines it.** A grid of square photos taken by users, a shop that is also a social profile, and one loud accent.
- **Where it goes wrong.** Overlays on varied photos that lose contrast. A grid that turns to noise.
- **References.** [Shopping app designs (Mobbin)](https://mobbin.com/explore/mobile/app-categories/shopping)

### ASOS (`asos`)

Mass fashion store: efficient two-column grid, strong filters and black buttons. Platforms: iOS, Android, web. Brings its look. Observed, not sourced.

- **What defines it.** A two-column grid of tall product images, sticky filters, hearts to save, and sale prices with the old price struck through.
- **Where it goes wrong.** Promotional banners crowding the grid. Sale prices marked by color only.
- **References.** [Shopping app designs (Mobbin)](https://mobbin.com/explore/mobile/app-categories/shopping)

### Amazon Shopping (`amazon-shopping`)

Dense, utilitarian commerce: search first, information-packed results and buy boxes. Platforms: iOS, Android, web. Brings its look. Observed, not sourced.

- **What defines it.** Search first, result rows packed with information, a buy box, ratings and a delivery promise.
- **Where it goes wrong.** Everything competes. Small gray text that is hard to read.
- **References.** [Shopping app designs (Mobbin)](https://mobbin.com/explore/mobile/app-categories/shopping)

## Travel and home

### Airbnb (`airbnb`)

Warm, photo-led travel: large rounded images, a search pill and clear, human type. Platforms: iOS, Android, web. Brings its look.

- **What defines it.** A search pill, a row of category icons, rounded photo cards with a heart, and a small number of robust components.
- **Where it goes wrong.** A heart icon over bright photos with nothing behind it. A growing pile of one-off components.
- **References.** [5 tips from an Airbnb designer on maintaining a design system (designsystems.com)](https://www.designsystems.com/5-tips-from-an-airbnb-designer-on-maintaining-a-design-system/); [Travel app designs (Mobbin)](https://mobbin.com/explore/mobile/app-categories/travel-transportation)

### Zillow (`zillow`)

Map plus list home search: price pins and photo-led listing cards. Platforms: iOS, Android, web. Brings its look. Observed, not sourced.

- **What defines it.** A map with price pins linked to a list of cards, a bar of filter pills, and a line of key facts.
- **Where it goes wrong.** Map and list fighting for the space. Status carried by the color of a pin.
- **References.** [Real estate app designs (Mobbin)](https://mobbin.com/explore/mobile/app-categories/real-estate)

### Redfin (`redfin`)

Data-rich home search: map, dense facts and tour booking as the main action. Platforms: iOS, Android, web. Brings its look. Observed, not sourced.

- **What defines it.** Dense listing cards with badges, tour booking at the top, and tables of history and market data.
- **Where it goes wrong.** Tables that overwhelm the page. Badges that are only color.
- **References.** [Real estate app designs (Mobbin)](https://mobbin.com/explore/mobile/app-categories/real-estate)

### Vrbo (`vrbo`)

Whole-home rentals: big photos, trip boards and family-friendly clarity. Platforms: iOS, Android, web. Brings its look. Observed, not sourced.

- **What defines it.** How many it sleeps and how many bedrooms up front, the total price, and trip boards shared with others.
- **Where it goes wrong.** A generic grid of cards with no hierarchy. Fees revealed late.
- **References.** [Travel app designs (Mobbin)](https://mobbin.com/explore/mobile/app-categories/travel-transportation)

### Tripadvisor (`tripadvisor`)

Review-led travel: ratings as bubbles, long lists and trust signals everywhere. Platforms: iOS, Android, web. Brings its look. Observed, not sourced.

- **What defines it.** A rating made of circles with the number and the count beside it, review highlights, and bars that break the rating down.
- **Where it goes wrong.** Too many rails. Rating graphics with no number.
- **References.** [Travel app designs (Mobbin)](https://mobbin.com/explore/mobile/app-categories/travel-transportation)

## Learning and wellbeing

### Duolingo (`duolingo`)

Gamified learning: chunky rounded buttons, a path of nodes and bright, flat shapes. Platforms: iOS, Android, web. Brings its look.

- **What defines it.** A lesson path of round nodes, chunky buttons that press in, a few rounded shapes, and feedback that feels like a game.
- **Where it goes wrong.** Celebration overload. Right and wrong shown by color only. Borrowing the mascot.
- **References.** [Shape language: Duolingo's art style (Duolingo Blog)](https://blog.duolingo.com/shape-language-duolingos-art-style/); [Education app designs (Mobbin)](https://mobbin.com/explore/mobile/app-categories/education)

### Headspace (`headspace`)

Warm mindfulness: soft shapes, friendly illustration and plain, gentle language. Platforms: iOS, Android, web. Brings its look.

- **What defines it.** A Today view with sessions one tap away, warm and friendly illustration, and simplicity chosen over depth.
- **Where it goes wrong.** Illustration that copies the brand's characters. Bright text on a light ground.
- **References.** [Behind the Design: Headspace (Apple Developer)](https://developer.apple.com/news/?id=fkfnhq8u); [Fitness app designs (Mobbin)](https://mobbin.com/explore/mobile/app-categories/health-fitness)

### Calm app (`calm-app`)

Serene: full-screen nature scenes, translucent cards and quiet white type. Platforms: iOS, Android, web. Brings its look. Observed, not sourced.

- **What defines it.** Nature scenes as backgrounds, translucent cards, a breathing circle, and light white type. Named "Calm app" because a flavor is already called Calm.
- **Where it goes wrong.** White text over bright imagery. Ambient motion that never stops.
- **References.** [Fitness app designs (Mobbin)](https://mobbin.com/explore/mobile/app-categories/health-fitness)

### Brilliant (`brilliant`)

Interactive learning: a clean course path and tactile, manipulable diagrams. Platforms: iOS, Android, web. Brings its look. Observed, not sourced.

- **What defines it.** Interactive diagrams in short sequences of cards, an explanation right after each answer, and a course path.
- **Where it goes wrong.** Interactions that need a precise drag with no keyboard fallback. Feedback by color only.
- **References.** [Education app designs (Mobbin)](https://mobbin.com/explore/mobile/app-categories/education)

### MasterClass (`masterclass`)

Cinematic education: dark, moody portraits and course rails like a streaming service. Platforms: iOS, Android, web, TV. Brings its look. Observed, not sourced.

- **What defines it.** Dark cinematic portraits, rails like a streaming service, and display titles over scrims.
- **Where it goes wrong.** Autoplay with no pause. Text over photography without a scrim.
- **References.** [Education app designs (Mobbin)](https://mobbin.com/explore/mobile/app-categories/education)

### How We Feel (`how-we-feel`)

Emotion tracking: a color field of feelings, soft gradients and gentle words. Platforms: iOS, Android. Brings its look. Observed, not sourced.

- **What defines it.** A field of moods in four quadrants, picking a word for the feeling, and a history of colored dots.
- **Where it goes wrong.** Meaning carried by color only. Zooming fields that are hard to use on a small screen.
- **References.** [Fitness app designs (Mobbin)](https://mobbin.com/explore/mobile/app-categories/health-fitness)

## Maps, news and sports

### Citymapper (`citymapper`)

Transit planning with personality: colorful route strips and mode icons everywhere. Platforms: iOS, Android, web. Brings its look. Observed, not sourced.

- **What defines it.** Route strips of colored segments with an icon per mode, big minutes, and live departures.
- **Where it goes wrong.** Too many options shown with equal weight. Lines told apart by color only.
- **References.** [Maps and navigation app designs (Mobbin)](https://mobbin.com/explore/mobile/app-categories/maps-navigation)

### Apple Maps (`apple-maps`)

Map-first: full-bleed map with a draggable sheet that holds everything else. Platforms: iOS, macOS, web. Brings its look. Observed, not sourced.

- **What defines it.** A full-bleed map under a sheet with three heights, pins with category glyphs, and translucent chrome.
- **Where it goes wrong.** Text with low contrast on the translucent sheet. Sheets that hide the map entirely.
- **References.** [Maps and navigation app designs (Mobbin)](https://mobbin.com/explore/mobile/app-categories/maps-navigation)

### Google Maps (`google-maps`)

Information-dense mapping: search on top, chips beneath and sheets full of detail. Platforms: iOS, Android, web. Brings its look. Observed, not sourced.

- **What defines it.** Floating search with a row of chips, action pills, and rich place sheets with popular times.
- **Where it goes wrong.** Sheets overloaded with information. Status by color only.
- **References.** [Maps and navigation app designs (Mobbin)](https://mobbin.com/explore/mobile/app-categories/maps-navigation)

### Transit (`transit`)

Nearby departures first: big colored line cards with large countdowns. Platforms: iOS, Android. Brings its look.

- **What defines it.** ETA cards in the color of each line with huge countdowns, a vivid dark mode, and a home that starts with what is nearby.
- **Where it goes wrong.** White text on light line colors. Cards so tall that only two lines fit on screen.
- **References.** [Transit 6.0 launches with new typeface, refreshed design, Neon dark mode and new ETA cards (AlternativeTo)](https://alternativeto.net/news/2025/8/transit-6-0-launches-with-new-typeface-refreshed-design-neon-dark-mode-and-new-eta-cards); [Maps and navigation app designs (Mobbin)](https://mobbin.com/explore/mobile/app-categories/maps-navigation)

### The New York Times (`nyt`)

Newspaper authority on a screen: serif headlines, hairlines and a ranked feed. Platforms: iOS, Android, web. Brings its look.

- **What defines it.** Serif headlines ranked by size, hairline rules, a section bar that swipes, and several products mixed into one feed.
- **Where it goes wrong.** Every story the same size. Serif interface text at small sizes.
- **References.** [The New York Times redesigns its app to highlight a universe beyond just news (Nieman Lab)](https://www.niemanlab.org/2024/10/the-new-york-times-redesigns-its-app-to-highlight-a-universe-beyond-just-news/); [News app designs (Mobbin)](https://mobbin.com/explore/mobile/app-categories/news)

### Bloomberg (`bloomberg`)

Markets news: dense headlines, tickers and data in tabular, high-contrast rows. Platforms: iOS, Android, web. Brings its look. Observed, not sourced.

- **What defines it.** Market strips inside the feed, tabular numbers, and density in high contrast.
- **Where it goes wrong.** Scrolling marquees, changes shown by color only, and no room to breathe.
- **References.** [News app designs (Mobbin)](https://mobbin.com/explore/mobile/app-categories/news)

### Particle News (`particle-news`)

AI news digest: story cards with summaries, source counts and perspectives. Platforms: iOS, web. Brings its look. Observed, not sourced.

- **What defines it.** Story cards with a summary and a stack of sources, and a switch between perspectives.
- **Where it goes wrong.** Summaries that hide their sources. Too many toggles on one story.
- **References.** [News app designs (Mobbin)](https://mobbin.com/explore/mobile/app-categories/news)

### Apple Sports (`apple-sports`)

Scores at a glance: dark, bold scoreboards tinted by team colors. Platforms: iOS. Brings its look. Observed, not sourced.

- **What defines it.** Big bold scores on dark cards tinted by team, and almost no chrome.
- **Where it goes wrong.** Team tints too bright for white text.
- **References.** [Sports app designs (Mobbin)](https://mobbin.com/explore/mobile/app-categories/sports)

### FotMob (`fotmob`)

Football data app: dense match lists, rich stats and lineups on the pitch. Platforms: iOS, Android, web. Brings its look. Observed, not sourced.

- **What defines it.** The lineup drawn on a pitch, rating bubbles, bars that compare stats, and match lists grouped by league.
- **Where it goes wrong.** Density with no ranking. Colored ratings with no number.
- **References.** [Sports app designs (Mobbin)](https://mobbin.com/explore/mobile/app-categories/sports)

### Formula 1 (`formula-1`)

Race-weekend energy: bold italic-feeling type, timing tables and team-colored rows. Platforms: iOS, Android, web. Brings its look. Observed, not sourced.

- **What defines it.** A live timing leaderboard with bars in team colors, a countdown to the session, and fast, sharp type.
- **Where it goes wrong.** Team color as the only identity. Constant movement.
- **References.** [Sports app designs (Mobbin)](https://mobbin.com/explore/mobile/app-categories/sports)

## AI tools

### ChatGPT (`chatgpt`)

Conversation as the interface: a centered thread, a rounded composer and little else. Platforms: Web, desktop, iOS, Android. Brings its look. Observed, not sourced.

- **What defines it.** A centered thread with answers outside bubbles, a rounded composer, and monochrome chrome.
- **Where it goes wrong.** Secondary text with low contrast. No structure beyond the chat.
- **References.** [Web AI app designs (Mobbin)](https://mobbin.com/explore/web/app-categories/ai)

### Claude (`claude`)

Warm, literary assistant: a centered thread, warm neutrals and a serif reading voice. Platforms: Web, desktop, iOS, Android. Brings its look. Observed, not sourced.

- **What defines it.** Warm neutrals, a serif reading voice, and a side panel for long outputs beside the chat.
- **Where it goes wrong.** Warm grays too light to read. Serif type at tiny interface sizes.
- **References.** [Web AI app designs (Mobbin)](https://mobbin.com/explore/web/app-categories/ai)

### v0 (`v0`)

Generate-and-preview: chat on one side, live preview and code on the other. Platforms: Web. Brings its look. Observed, not sourced.

- **What defines it.** Chat and a live preview split side by side, monochrome developer chrome, and a version history.
- **Where it goes wrong.** Faint borders between panes. A cramped chat column.
- **References.** [Web AI app designs (Mobbin)](https://mobbin.com/explore/web/app-categories/ai)

### Krea AI (`krea-ai`)

Creative AI studio: a dark canvas, floating tool panels and image-first grids. Platforms: Web, iOS. Brings its look. Observed, not sourced.

- **What defines it.** A dark canvas, floating panels, input and output paired in real time, and grids of images.
- **Where it goes wrong.** Faint labels on dark. Panels that cover the work.
- **References.** [Web AI app designs (Mobbin)](https://mobbin.com/explore/web/app-categories/ai)

### FLORA (`flora`)

Node canvas for creative AI: blocks of text, image and video wired together. Platforms: Web. Brings its look. Observed, not sourced.

- **What defines it.** An infinite canvas of creative blocks connected by curved wires, each block run on its own.
- **Where it goes wrong.** Tiny ports, a graph that turns to spaghetti, and no keyboard support.
- **References.** [Web AI app designs (Mobbin)](https://mobbin.com/explore/web/app-categories/ai)

## Considered and left out

- **Material Design 2** ([Material UI palette docs](https://mui.com/material-ui/customization/palette/)): the older Material look (a blue primary, Roboto, uppercase buttons, the elevation scale) is what Material UI still ships, so it is the `mui` entry in [Libraries](libraries.md), and Material Design 3 is the system here.
- **Apps beyond Mobbin's public category pages**: the full catalog needs a login, so apps that only it lists were not considered. An app you want that is not here can be added as a reference of your own.

## Add your own

**One of your own**, on the References tab of **Explore ideas**, keeps a name, a link and your own notes in the workspace's `references.json` (the format is in [File formats](file-formats.md#librariesjson-referencesjson-and-patternsjson)). Your notes are the guidance the designer is told, and the link is sent with it as "The person's link": your own design system's site, or a page about the app. A workspace keeps up to 40 references of its own, listed first (the **Yours** chip shows only them). The same rules hold for yours: an app lends its patterns, never its logo, name, mascot, typeface or screens.
