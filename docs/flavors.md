# Flavors

A flavor is a predefined design direction that a person browses in **Explore ideas** and hands to their agent with a request, so that "a pricing card" plus the flavor Editorial comes out with a point of view. This file is the research behind the built-in set: what defines each one in terms a designer can build, where it goes wrong, and the public pages that were read for it. The flavors themselves are data in `server/directions/flavorData.js`; how they reach your agent's brief is in `server/directions/flavors.js` and described in [How designs are briefed and checked](briefs-and-checks.md#directions).

**Explore ideas** also has [libraries](libraries.md) (free UI component libraries such as Radix Primitives, shadcn/ui or Magic UI, rebuilt in your tokens and never installed) and [references](references.md) (published design systems such as Material Design 3 or Carbon, and the design language of well-known apps). They are directions like flavors and share the cap of 3 with them. Each has its own research file in the shape of this one. Unlike a flavor, a reference may be named after a product, because borrowing that product's patterns is the point; it still never takes a logo, a name in the interface or a typeface.

## Ground rules

- A flavor describes a movement or an approach, never a company's product or trade dress. No flavor is named after a brand, and no guidance names one (a test holds a deny list against the names, one-liners and guidance). References may be a design system's own documentation when that is the best public description of an idea.
- A flavor works inside the workspace's tokens and rules, which stay binding. When it wants something the tokens lack (a display type size, a serif or monospace family, a harder shadow, a second accent), the designer uses the closest token. It never hard-codes a value, except in a workspace with no tokens, where every value is plain CSS.
- The rendered checks still apply: nothing may run past its frame, overlap, or be clipped or cut off. Where a look is known to cause trouble (pale text, an edge made only of shadow), the guidance says how to keep the look and avoid it.
- Each guidance is 80 to 160 words, written as decisions along the same axes: layout, density, type, shape, color, depth, imagery, motion, what to avoid, and where it suits and where it does not. The exact text sent to the designer is the `guidance` field in `server/directions/flavorData.js`.

## How this was researched

Every reference below was opened and read on 14 December 2026; pages that did not load are not cited (among them several museum pages on the Bauhaus and Stephen Few's paper on dashboard pitfalls). Where the sources do not state something that the guidance still says, because it is ordinary practice for that look, the notes below say so. The built-in set is 23 flavors in 6 groups.

## Typographic

### Swiss grid (`swiss`)

A strict grid, flush-left type and big jumps in size. Nothing decorative.

- **What defines it.** Every block snaps to a mathematical grid; text is flush left and ragged right; the composition is asymmetric. One neutral sans family, with hierarchy from large jumps in size and not from decoration. White space is structure. Neither source makes color a defining trait, so the guidance keeps it to neutrals and one accent.
- **Where it goes wrong.** Without strong size contrast it turns into a generic clean template. Sans-serif is not an absolute rule (the Smashing article says so); the grid and the hierarchy matter more.
- **References.** [International Typographic Style (Wikipedia)](https://en.wikipedia.org/wiki/International_Typographic_Style); [Lessons From Swiss Style Graphic Design (Smashing Magazine)](https://www.smashingmagazine.com/2009/07/lessons-from-swiss-style-graphic-design/)

### Editorial (`editorial`)

Magazine layout: a display headline against quiet text, with room around it.

- **What defines it.** A column grid with a central text measure and elements that deliberately break out of it; a display face against a quiet text face; composition tuned to the content (balanced reads calm, unbalanced reads tense). Text is treated as the interface: leading, spacing, active white space, restrained color. Also read: "Web Design is 95% Typography" (https://ia.net/topics/the-web-is-all-about-typography-period).
- **Where it goes wrong.** Variety for its own sake is not art direction. Pull quotes and kickers are conventions, not rules stated by the sources.
- **References.** [Art Direction and Design (A List Apart)](https://alistapart.com/article/art-direction-and-design/); [Editorial Design Patterns With CSS Grid And Named Columns (Smashing Magazine)](https://www.smashingmagazine.com/2019/10/editorial-design-patterns-css-grid-subgrid-naming/)

### Broadsheet (`broadsheet`)

Newspaper order: columns, hairline rules and dense, ranked text.

- **What defines it.** A baseline grid: one line-height unit, with every margin, heading and block height a multiple of it. Columns, with headline size ranking importance. Solid hairline rules only, placed above a heading; boxes used sparingly. Also read: "News design" on Wikipedia, which is thin. Datelines and kickers in small capitals are the usual convention and are not stated by the sources.
- **Where it goes wrong.** Thick or patterned rules add noise. Dense small serif text needs a contrast and minimum-size check on screen.
- **References.** [Setting Type on the Web to a Baseline Grid (A List Apart)](https://alistapart.com/article/settingtypeontheweb/); [Rules and borders (Butterick's Practical Typography)](https://practicaltypography.com/rules-and-borders.html)

### Terminal (`terminal`)

Monospace on a character grid: frames, labels and a tiny palette.

- **What defines it.** Everything on a character-cell grid, in one monospace face, with frames drawn as box-drawing lines; a small fixed palette; keyboard-first. "No shadows, gradients or radii; state by inverse video" is standard practice added here, not a statement of the sources.
- **Where it goes wrong.** Colored text on colored backgrounds often fails 4.5:1. Box-drawing glyphs used as real text are noise to screen readers, so the guidance asks for one-pixel lines.
- **References.** [Text-based user interface (Wikipedia)](https://en.wikipedia.org/wiki/Text-based_user_interface); [Box-drawing characters (Wikipedia)](https://en.wikipedia.org/wiki/Box-drawing_characters)

## Structural

### Brutalist (`brutalist`)

Raw and undecorated: exposed structure, plain borders, default-looking parts.

- **What defines it.** A bare, nearly unstyled look that resembles early web pages: default-looking underlined links, monochrome, system or monospace type, no decoration. The rawness stays in the visual layer; hierarchy, navigation and interaction stay conventional.
- **Where it goes wrong.** Sliding into antidesign (clashing colors, no hierarchy, novelty interactions), which the NN/g article shows costs users their way.
- **References.** [Brutalism and Antidesign (Nielsen Norman Group)](https://www.nngroup.com/articles/brutalism-antidesign/); [Brutalist Websites](https://brutalistwebsites.com/)

### Neo-brutalist (`neo-brutalist`)

Thick outlines, hard offset shadows and flat, loud fills.

- **What defines it.** Thick solid borders and bold dividers; hard offset shadows in one solid color with no blur; flat saturated fills kept to two or three colors; blocky shapes; heavy display type with a clean body face; generous padding to offset the heavy borders.
- **Where it goes wrong.** Bold color pairs often fail text contrast. Dense borders cause clutter. States are hard to tell apart unless hover and press feedback is explicit.
- **References.** [Neobrutalism: Definition and Best Practices (Nielsen Norman Group)](https://www.nngroup.com/articles/neobrutalism/)

### Bauhaus (`bauhaus`)

Geometric primitives and nothing that does not work for its place.

- **What defines it.** Simple geometric primitives with no elaborate decoration; function decides form; standardized, repeatable parts; geometric sans type. The popular "red, yellow, blue" association is not stated by either page that was read (it is documented for De Stijl), so the guidance speaks of solid blocks of the strongest token colors and not of a fixed palette. The Tate page covers history and ethos only.
- **Where it goes wrong.** Shapes used as decoration contradict the premise. Pure primaries as text and background pairs often fail contrast.
- **References.** [Bauhaus (Wikipedia)](https://en.wikipedia.org/wiki/Bauhaus); [Bauhaus (Tate)](https://www.tate.org.uk/art/art-terms/b/bauhaus)

### Bento (`bento`)

Modular tiles of mixed sizes on one grid, one idea per tile.

- **What defines it.** One grid of tiles with mixed spans whose edges align; size encodes importance, with one hero tile; a uniform gap and radius; one idea per tile; nine tiles or fewer; stacks to one column when narrow. There is no source of the standing of NN/g for this trend: these two were the most concrete pages that loaded.
- **Where it goes wrong.** Equal-weight tiles kill hierarchy. Visual reordering that departs from markup order breaks keyboard and screen-reader flow.
- **References.** [How to Use Bento Grids Design in Your Web Projects (freeCodeCamp)](https://www.freecodecamp.org/news/bento-grids-in-web-design/); [Bento grid (Tabler documentation)](https://docs.tabler.io/ui/layout/bento-grid)

## Material and depth

### Flat (`flat`)

Solid color, type and simple glyphs, with clear signs of what can be pressed.

- **What defines it.** No gloss, bevels, textures or pseudo-3D; type, color blocks and simple glyphs carry the design. "Flat 2.0" keeps subtle shadows and layers only to signal depth and clickability.
- **Where it goes wrong.** Weak signifiers: in the NN/g eyetracking study, pages with weak clickability signifiers took 22% longer and needed 25% more fixations. The guidance therefore insists that every control reads as a control.
- **References.** [Flat Design: Its Origins, Its Problems, and Why Flat 2.0 Is Better for Users (Nielsen Norman Group)](https://www.nngroup.com/articles/flat-design/); [Flat UI Elements Attract Less Attention and Cause Uncertainty (Nielsen Norman Group)](https://www.nngroup.com/articles/flat-ui-less-attention-cause-uncertainty/)

### Layered paper (`elevation`)

Surfaces at a few clear heights: tone first, shadow where it earns it.

- **What defines it.** Every surface has a height, at a handful of levels; separation is tonal first, with shadows only where a surface floats over a busy background or invites interaction; shadow size and softness encode distance; interaction raises a component one level, consistently. The pages are rendered by script and were read in a browser. The flavor is named "Layered paper" because a flavor is an approach, not a product.
- **Where it goes wrong.** Too many levels muddies the hierarchy. Shadows vanish in forced-colors mode, so a floating surface needs an edge.
- **References.** [Elevation, overview (Material Design 3 documentation)](https://m3.material.io/styles/elevation/overview); [Elevation, applying elevation (Material Design 3 documentation)](https://m3.material.io/styles/elevation/applying-elevation)

### Glass (`glass`)

A few frosted, translucent panes over a soft ground, with a light edge.

- **What defines it.** Partly transparent panels with background blur; a low-opacity one-pixel stroke for an edge; layered over a colorful or gradient ground; more blur over busier backgrounds; used sparingly on a few surfaces.
- **Where it goes wrong.** Text contrast shifts with whatever is behind: check the worst case. Give an opaque fallback under prefers-reduced-transparency.
- **References.** [Glassmorphism: Definition and Best Practices (Nielsen Norman Group)](https://www.nngroup.com/articles/glassmorphism/); [prefers-reduced-transparency (MDN)](https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-reduced-transparency)

### Tactile (`tactile`)

Controls that look physical: raised, pressable, with light from above.

- **What defines it.** Controls that imitate physical objects: bevels, gradients, cast shadows, pressed-in buttons, sliding switches; detailed object-like icons. NN/g notes that it can make an unfamiliar interface more approachable.
- **Where it goes wrong.** Decorative realism adds clutter and load. Metaphors can misrepresent state: a gauge reads less precisely than a number.
- **References.** [Skeuomorphism (Nielsen Norman Group)](https://www.nngroup.com/articles/skeuomorphism/); [Skeuomorph (Wikipedia)](https://en.wikipedia.org/wiki/Skeuomorph)

### Soft relief (`soft-relief`)

Soft raised and sunken surfaces, with real edges on anything you can press.

- **What defines it.** Neumorphism: the element fill matches its parent and shape comes only from a light and a dark shadow on opposite sides; inset shadows for pressed states; large radii; a soft mid-tone palette. Why it fails contrast: WCAG 1.4.11 asks 3:1 against adjacent colors for whatever identifies a control and its states, and a same-color fill with soft shadows has no edge near that; raised and pressed differ only by shadow direction; contrast checkers do not count shadows. Also read: the Wikipedia article and "Neumorphism, the accessible and inclusive way" (https://axesslab.com/neumorphism/). The guidance keeps relief for static containers and gives every control a real edge.
- **Where it goes wrong.** Exactly the failures above. Box shadows are removed in forced-colors mode.
- **References.** [Understanding Success Criterion 1.4.11: Non-text Contrast (W3C)](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html); [Neumorphism and CSS (CSS-Tricks)](https://css-tricks.com/neumorphism-and-css/)

## Density and purpose

### Dense tool (`dense-tool`)

A professional tool: compact rows, panels, shortcuts, color only for meaning.

- **What defines it.** Many tables and lists on one screen, grouped by proximity and not by boxes; a compact density that tightens spacing; a fixed architecture of panels with a status bar; speed counts as density. Also read: the UX guidelines of a widely used code editor (https://code.visualstudio.com/api/ux-guidelines/overview). "Muted chrome with color reserved for meaning" is standard practice added here.
- **Where it goes wrong.** Do not compact everything: messages, validation and hit areas stay comfortable. Compact rows can fall under the 24 pixel target minimum of WCAG 2.5.8.
- **References.** [UI Density (Matt Strom-Awn)](https://mattstromawn.com/writing/ui-density/); [Content density (Cloudscape Design System)](https://cloudscape.design/foundation/visual-foundation/content-density/)

### Data-first (`data-first`)

The numbers are the design: little ink that is not data.

- **What defines it.** Maximize data-ink: no frames around charts, minimal gridlines; sparklines that are word-sized and inline, with a gray band for the normal range and one colored dot for the notable value; small multiples with shared scales; tabular lining figures. Also read: Butterick on alternate figures (https://practicaltypography.com/alternate-figures.html). Stephen Few could not be verified (his paper downloaded as an unreadable file), so nothing here is drawn from him.
- **Where it goes wrong.** Overloading the screen. Small multiples with differing scales mislead. Color as the only encoding.
- **References.** [Sparkline theory and practice (Edward Tufte)](https://www.edwardtufte.com/notebook/sparkline-theory-and-practice-edward-tufte/); [Small multiple (Wikipedia)](https://en.wikipedia.org/wiki/Small_multiple)

### High contrast (`high-contrast`)

Accessible first: strong contrast, real borders, big targets, plain states.

- **What defines it.** Text at 7:1 (AAA); control boundaries, state marks and meaningful graphics at 3:1; a focus indicator of at least a two-pixel perimeter; targets of at least 24 by 24 CSS pixels; real borders, because forced-colors mode removes box shadows and replaces colors. Also read: the Understanding pages for 1.4.11, 2.4.13 and 2.5.8.
- **Where it goes wrong.** Components defined only by a shadow or a background tint disappear in forced-colors mode. Ratios are not rounded: 2.999:1 fails 3:1.
- **References.** [Understanding Success Criterion 1.4.6: Contrast (Enhanced) (W3C)](https://www.w3.org/WAI/WCAG22/Understanding/contrast-enhanced.html); [forced-colors (MDN)](https://developer.mozilla.org/en-US/docs/Web/CSS/@media/forced-colors)

### Motion-led (`motion-led`)

Movement explains the change: one thing leads, the rest follows.

- **What defines it.** Transitions come first: a persistent element connects the start and end states; durations from about 100 ms for small toggles to 400 or 500 ms for large-area moves; exits faster than entrances; never linear (decelerate in, accelerate out); one thing leads the eye at a time. Also read: web.dev on prefers-reduced-motion and the twelve basic principles of animation on Wikipedia.
- **Where it goes wrong.** Animations that are too long are the more common error. Under prefers-reduced-motion, remove decorative motion and keep functional feedback.
- **References.** [Executing UX Animations: Duration and Motion Characteristics (Nielsen Norman Group)](https://www.nngroup.com/articles/animation-duration/); [Transitions (Material Design 3 documentation)](https://m3.material.io/styles/motion/transitions/transition-patterns)

## Mood

### Calm (`calm`)

Quiet by default: asks for little attention and shows status at the edge.

- **What defines it.** Ask for the smallest possible amount of attention; use the periphery (a dot, a tint, a quiet count); prefer passive status over modals and toasts; few features on the surface; undramatic failure states. The sources state principles, not visual specifications: low chroma, generous spacing and slow motion are a reasonable visual reading, and the guidance says so by being concrete about them.
- **Where it goes wrong.** Quiet must not mean low contrast. Critical alerts that stay peripheral get missed, so the guidance asks to say what may interrupt.
- **References.** [Calm Technology (Amber Case)](https://calmtech.com/); [Calm technology (Wikipedia)](https://en.wikipedia.org/wiki/Calm_technology)

### Playful (`playful`)

Round, bright and springy, with small rewards for every action.

- **What defines it.** Every trigger gets small local feedback; spring and bounce motion with a little overshoot; squash and stretch in moderation; delight only lands once the product is usable. Also read: "A Theory of User Delight" (NN/g). No single authoritative page defines a playful style: large radii, bright color and oversized targets are the usual vocabulary and are added here.
- **Where it goes wrong.** Constant motion distracts; frequently seen animations must be short. Honor prefers-reduced-motion.
- **References.** [Microinteractions in User Experience (Nielsen Norman Group)](https://www.nngroup.com/articles/microinteractions/); [Springs and Bounces in Native CSS (Josh W. Comeau)](https://www.joshwcomeau.com/animation/linear-timing-function/)

### Japanese minimal (`japanese-minimal`)

Empty space as an element, off-center balance and one quiet detail.

- **What defines it.** Ma: empty space as a deliberate element; kanso: restraint and few elements; fukinsei: asymmetric, off-center balance; shibui: simple overall, with one subtle detail; seijaku: stillness.
- **Where it goes wrong.** Muted-on-muted palettes and thin light type fail contrast. Emptiness without hierarchy reads as unfinished. Pastiche (brush strokes, themed fonts) misses the point, which is compositional.
- **References.** [Japanese aesthetics (Wikipedia)](https://en.wikipedia.org/wiki/Japanese_aesthetics); [Ma, negative space (Wikipedia)](https://en.wikipedia.org/wiki/Ma_(negative_space))

## Era

### Art Deco (`art-deco`)

Symmetry, stepped forms and fine geometric ornament on a rich ground.

- **What defines it.** Strong symmetry and straight-line geometry; zigzags and chevrons as borders and dividers; stepped forms and sunburst motifs; metallic accents on dark or rich grounds; display capitals for titles; stylized, never naturalistic, motifs.
- **Where it goes wrong.** Thin gold lines and gold text on dark often fail contrast. Ornate capitals are unreadable for body text, so they stay in headings.
- **References.** [Art Deco (Wikipedia)](https://en.wikipedia.org/wiki/Art_Deco); [An introduction to Art Deco (V&A)](https://www.vam.ac.uk/articles/an-introduction-to-art-deco)

### Memphis (`memphis`)

Clashing color blocks, bold pattern and tilted geometric shapes.

- **What defines it.** Bright, deliberately clashing colors in adjacent blocks; bold surface patterns; simple geometric solids; asymmetric, haphazard arrangement. Squiggles and black outlines are the familiar shorthand and are not described on either page.
- **Where it goes wrong.** Clashing color behind text fails contrast: keep text on solid panels. Pattern everywhere destroys hierarchy.
- **References.** [Memphis Group (Wikipedia)](https://en.wikipedia.org/wiki/Memphis_Group); [Memphis Group: awful or awesome? (Design Museum)](https://designmuseum.org/discover-design/all-stories/memphis-group-awful-or-awesome)

### Retro desktop (`retro-desktop`)

Nineties system chrome: gray panels, beveled buttons and title bars.

- **What defines it.** Gray chrome with zero radii; bevels from layered light and dark one-pixel edges, raised at rest and sunken when pressed; fields and lists in sunken wells; a title bar strip; a status bar split into fields. The stylesheet of the first reference gives exact values (https://raw.githubusercontent.com/jdan/98.css/main/style.css); the guidance asks for them to be built from neutral tokens instead.
- **Where it goes wrong.** The period 11 pixel text and 23 pixel controls are under comfortable reading and the 24 pixel target minimum. Bevels built from box shadows vanish in forced-colors mode. The period dotted focus line is too weak.
- **References.** [98.css, a design system for building faithful recreations of old UIs](https://jdan.github.io/98.css/); [Windows 95 (Wikipedia)](https://en.wikipedia.org/wiki/Windows_95)

## Considered and left out

- **De Stijl** ([Wikipedia](https://en.wikipedia.org/wiki/De_Stijl)): only horizontal and vertical lines, primaries with black, white and gray. Too close to Bauhaus and Swiss grid in what a designer would build from a neutral token set.
- **Constructivism** ([Wikipedia](https://en.wikipedia.org/wiki/Constructivism_(art))): bold lettering as the main graphic element, diagonals, photomontage. Distinct, but it leans on imagery a component rarely has.
- **Art Nouveau** ([Wikipedia](https://en.wikipedia.org/wiki/Art_Nouveau)): whiplash curves and plant motifs. Ornament that plain CSS over tokens does poorly.
- **Mid-century modern** ([Wikipedia](https://en.wikipedia.org/wiki/Mid-century_modern)) and **Scandinavian design** ([Wikipedia](https://en.wikipedia.org/wiki/Scandinavian_design)): overlap heavily with Swiss grid, Calm and Japanese minimal.
- **Y2K** ([Wikipedia](https://en.wikipedia.org/wiki/Y2K_aesthetic)) and **psychedelic poster style** ([Wikipedia](https://en.wikipedia.org/wiki/Psychedelic_art)): chrome, gloss and warped lettering. High legibility risk and a need for values no token set has.
- **Claymorphism**: no authoritative page was found, so it was not added.

A workspace can add any of these as a flavor of its own: **One of your own**, on the Flavors tab of **Explore ideas**, keeps a name and your guidance in the workspace's `flavors.json`.
