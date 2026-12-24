export const FLAVOR_GROUPS = ['Typographic', 'Structural', 'Material and depth', 'Density and purpose', 'Mood', 'Era'];

export const FLAVORS = [
  {
    id: 'swiss',
    name: 'Swiss grid',
    group: 'Typographic',
    line: 'A strict grid, flush-left type and big jumps in size. Nothing decorative.',
    guidance:
      'Layout: snap every block to one column grid; align flush left, ragged right, asymmetric, never centered. Density: generous white space used as structure, with consistent gaps from the spacing scale. Type: one neutral sans family; hierarchy comes from large jumps in size (the largest size token against the smallest) and two weights at most, not from color or boxes. Shape: square or the smallest radius; hairline dividers only where the grid needs them. Color: neutrals plus one accent, used for one thing. Depth: none; no shadows or gradients. Imagery: objective, cropped to the grid; plain line icons. Motion: short and even, position and opacity only. Avoid: centered stacks, pills, tinted cards, decoration. Suits content-led and reference UI; too austere where warmth or play is the point.',
    specimen: { face: 'sans', weight: 700, radius: 'none', border: 'none', shadow: 'none', fill: 'surface', density: 'airy', align: 'start', rule: 'top' },
    refs: [
      { title: 'International Typographic Style (Wikipedia)', url: 'https://en.wikipedia.org/wiki/International_Typographic_Style' },
      { title: 'Lessons From Swiss Style Graphic Design (Smashing Magazine)', url: 'https://www.smashingmagazine.com/2009/07/lessons-from-swiss-style-graphic-design/' },
    ],
  },
  {
    id: 'editorial',
    name: 'Editorial',
    group: 'Typographic',
    line: 'Magazine layout: a display headline against quiet text, with room around it.',
    guidance:
      'Layout: compose like a magazine spread: a clear text measure, with one element (the headline, a figure, a price) breaking out wider or larger than everything else; asymmetry is welcome. Density: roomy; let white space set the pace, with tight groups far apart. Type: the strongest contrast the tokens allow between a display line and small quiet text; use a serif or display family if the tokens have one; add a small uppercase kicker or label above headings. Shape: few boxes; thin rules and space separate things; small or no radius. Color: mostly ink on paper, one accent used once. Depth: flat. Imagery: one considered image or figure, not icons everywhere. Motion: slow, soft fades. Avoid: uniform card grids, equal-weight text, icon rows. Suits marketing, pricing, reading and empty states; wrong for dense data entry.',
    specimen: { face: 'serif', weight: 600, radius: 'none', border: 'none', shadow: 'none', fill: 'surface', density: 'airy', align: 'start', rule: 'under', kicker: true },
    refs: [
      { title: 'Art Direction and Design (A List Apart)', url: 'https://alistapart.com/article/art-direction-and-design/' },
      { title: 'Editorial Design Patterns With CSS Grid And Named Columns (Smashing Magazine)', url: 'https://www.smashingmagazine.com/2019/10/editorial-design-patterns-css-grid-subgrid-naming/' },
    ],
  },
  {
    id: 'broadsheet',
    name: 'Broadsheet',
    group: 'Typographic',
    line: 'Newspaper order: columns, hairline rules and dense, ranked text.',
    guidance:
      'Layout: columns on a baseline rhythm; every gap, line height and block height is a multiple of one spacing unit; headline size ranks importance. Density: dense but ordered, with small text set on a steady line height. Type: three or four clearly ranked levels; a serif for text if the tokens have one; small uppercase labels for section names, dates and bylines. Shape: no radius, no boxes; solid hairline rules only, placed above a heading to separate it from what came before. Color: ink and paper; an accent only for a link or one flag. Depth: none. Imagery: rectangular, captioned, aligned to columns. Motion: almost none. Avoid: dotted or double lines, cards, shadows, pills, large empty areas. Suits feeds, tables, changelogs and summaries; wrong for touch-first or playful products.',
    specimen: { face: 'serif', weight: 700, radius: 'none', border: 'none', shadow: 'none', fill: 'surface', density: 'tight', align: 'start', rule: 'top', columns: true },
    refs: [
      { title: 'Setting Type on the Web to a Baseline Grid (A List Apart)', url: 'https://alistapart.com/article/settingtypeontheweb/' },
      { title: "Rules and borders (Butterick's Practical Typography)", url: 'https://practicaltypography.com/rules-and-borders.html' },
    ],
  },
  {
    id: 'terminal',
    name: 'Terminal',
    group: 'Typographic',
    line: 'Monospace on a character grid: frames, labels and a tiny palette.',
    guidance:
      'Layout: a character-cell grid; widths and gaps in ch units and whole line heights; panels framed by one-pixel lines, with labels sitting on the frame. Density: compact rows, no decorative padding. Type: one monospace family for everything, one size or two; hierarchy from uppercase, weight and inverse blocks. Shape: zero radius; single-line borders; no pills. Color: one background, one text color and one accent; selection is shown by swapping text and background. Depth: none; no shadows, gradients or blur. Imagery: none; plain characters such as brackets, arrows and carets, or thin line icons, with shortcuts shown beside actions. Motion: instant changes; a blinking cursor at most. Avoid: rounded cards, soft shadows, mixed fonts. Suits developer tools, logs and consoles; tiring for long reading and wrong for consumer flows.',
    specimen: { face: 'mono', weight: 500, radius: 'none', border: 'hair', shadow: 'none', fill: 'ink', density: 'tight', align: 'start', caps: true },
    refs: [
      { title: 'Text-based user interface (Wikipedia)', url: 'https://en.wikipedia.org/wiki/Text-based_user_interface' },
      { title: 'Box-drawing characters (Wikipedia)', url: 'https://en.wikipedia.org/wiki/Box-drawing_characters' },
    ],
  },
  {
    id: 'brutalist',
    name: 'Brutalist',
    group: 'Structural',
    line: 'Raw and undecorated: exposed structure, plain borders, default-looking parts.',
    guidance:
      'Layout: the plain document order, stacked and left aligned, with structure exposed and nothing arranged for effect. Density: whatever the content needs; uneven is fine. Type: one family, sans or monospace, at ordinary sizes; headings are only bigger and bolder; links are underlined. Shape: zero radius; one-pixel solid borders in the text color; simple table-like rows. Color: monochrome, text on background, plus the accent for links only. Depth: none at all. Imagery: none, or untreated. Motion: none; states change instantly. Keep the rawness in the look only: hierarchy, labels, focus and controls stay conventional and clear, and a button still looks pressable. Avoid: shadows, gradients, rounded corners, decoration, clashing colors, novelty interactions. Suits tools, documents, portfolios and utilities; wrong where trust rests on polish.',
    specimen: { face: 'mono', weight: 400, radius: 'none', border: 'hair', shadow: 'none', fill: 'surface', density: 'normal', align: 'start', underline: true },
    refs: [
      { title: 'Brutalism and Antidesign (Nielsen Norman Group)', url: 'https://www.nngroup.com/articles/brutalism-antidesign/' },
      { title: 'Brutalist Websites', url: 'https://brutalistwebsites.com/' },
    ],
  },
  {
    id: 'neo-brutalist',
    name: 'Neo-brutalist',
    group: 'Structural',
    line: 'Thick outlines, hard offset shadows and flat, loud fills.',
    guidance:
      'Layout: blocky panels in a simple grid, slightly oversized parts. Density: generous padding inside every box to balance the heavy outlines. Type: heavy headings at the boldest weight and a clean body face; labels may be uppercase. Shape: thick solid borders in the darkest neutral on every component; small or zero radius; bold dividers. Color: flat fills from the tokens, two or three strong colors at most, never gradients; text sits on fills that pass contrast. Depth: a hard offset shadow with no blur in the border color, down and to the end side; pressing a control moves it into its shadow. Imagery: simple geometric icons with thick strokes. Motion: quick and snappy, small shifts in position. Avoid: soft shadows, thin gray lines, blur, more than three fills. Suits bold consumer and creator products; wrong for dense or sober UI.',
    specimen: { face: 'sans', weight: 800, radius: 'sm', border: 'thick', shadow: 'hard', fill: 'tint', density: 'normal', align: 'start' },
    refs: [{ title: 'Neobrutalism: Definition and Best Practices (Nielsen Norman Group)', url: 'https://www.nngroup.com/articles/neobrutalism/' }],
  },
  {
    id: 'bauhaus',
    name: 'Bauhaus',
    group: 'Structural',
    line: 'Geometric primitives and nothing that does not work for its place.',
    guidance:
      'Layout: build from circles, squares and rectangles on a clear grid; every part has a job, and its form shows that job. Density: even and measured, one spacing step used consistently. Type: a geometric sans; lowercase or uppercase used on purpose for labels; two sizes with a strong difference. Shape: pure geometry: a full circle or a square corner, not a slightly rounded box; a circle for the one round thing (an avatar, a dot, a toggle), rectangles elsewhere. Color: solid blocks of the strongest token colors on a neutral ground, each color given one meaning. Depth: flat; overlap shapes instead of casting shadows. Imagery: geometric icons, no ornament. Motion: simple slides and rotations along straight lines. Avoid: decoration for its own sake, gradients, textures, shapes that do nothing. Suits systems with repeatable parts; cold for content that needs softness.',
    specimen: { face: 'sans', weight: 700, radius: 'none', border: 'none', shadow: 'none', fill: 'accent', density: 'normal', align: 'start', circle: true },
    refs: [
      { title: 'Bauhaus (Wikipedia)', url: 'https://en.wikipedia.org/wiki/Bauhaus' },
      { title: 'Bauhaus (Tate)', url: 'https://www.tate.org.uk/art/art-terms/b/bauhaus' },
    ],
  },
  {
    id: 'bento',
    name: 'Bento',
    group: 'Structural',
    line: 'Modular tiles of mixed sizes on one grid, one idea per tile.',
    guidance:
      'Layout: one grid of tiles with mixed column and row spans whose edges all line up; size ranks importance, with one hero tile and smaller ones around it; the most important tile comes first in the markup, and the grid stacks to one column when narrow. Density: one idea per tile: a title, a short line and one figure or control; nine tiles at most. Type: a large figure or title in each tile, small quiet labels. Shape: the same radius and the same gap on every tile, from the larger radius tokens. Color: neutral tiles, with one tile filled in the accent or the darkest neutral. Depth: flat tiles on a slightly different ground, or a hairline; no heavy shadows. Imagery: one visual per tile. Motion: tiles settle with a soft stagger. Avoid: equal tiles, nested cards. Suits overviews and summaries; wrong for forms and long lists.',
    specimen: { face: 'sans', weight: 600, radius: 'lg', border: 'hair', shadow: 'none', fill: 'surface', density: 'normal', align: 'start', tiles: true },
    refs: [
      { title: 'How to Use Bento Grids Design in Your Web Projects (freeCodeCamp)', url: 'https://www.freecodecamp.org/news/bento-grids-in-web-design/' },
      { title: 'Bento grid (Tabler documentation)', url: 'https://docs.tabler.io/ui/layout/bento-grid' },
    ],
  },
  {
    id: 'flat',
    name: 'Flat',
    group: 'Material and depth',
    line: 'Solid color, type and simple glyphs, with clear signs of what can be pressed.',
    guidance:
      'Layout: conventional and simple, so position helps say what things are. Density: low to medium. Type: carries the design; clear size steps and a medium weight for actions. Shape: simple filled shapes with a consistent radius; borders only on inputs. Color: solid blocks from the tokens with no gradients; the primary action is a filled, high-contrast block and nothing else shares its color; links keep the accent color. Depth: none, except one subtle cue where it tells people something can be pressed or sits on top (a hairline, or the popover shadow on a menu). Imagery: simple one-color glyph icons. Motion: quick color and opacity changes. Every control must still read as a control: filled or outlined, never bare text that could be a label. Avoid: bevels, gloss, textures, long shadows, ghost buttons for primary actions. Suits most product UI; weak when a screen is dense and unconventional.',
    specimen: { face: 'sans', weight: 600, radius: 'md', border: 'none', shadow: 'none', fill: 'accent', density: 'normal', align: 'start' },
    refs: [
      { title: 'Flat Design: Its Origins, Its Problems, and Why Flat 2.0 Is Better for Users (Nielsen Norman Group)', url: 'https://www.nngroup.com/articles/flat-design/' },
      { title: 'Flat UI Elements Attract Less Attention and Cause Uncertainty (Nielsen Norman Group)', url: 'https://www.nngroup.com/articles/flat-ui-less-attention-cause-uncertainty/' },
    ],
  },
  {
    id: 'elevation',
    name: 'Layered paper',
    group: 'Material and depth',
    line: 'Surfaces at a few clear heights: tone first, shadow where it earns it.',
    guidance:
      'Layout: think in surfaces stacked at a few heights: the page, a card resting on it, something floating above. Density: medium, with comfortable padding inside each surface. Type: plain and medium weight; the surfaces do the ranking. Shape: one radius per kind of surface, larger for larger surfaces. Color: separate surfaces first by tone, each level a step lighter or darker from the neutral tokens (in dark, higher is lighter); one accent for the floating action. Depth: at most three levels; a shadow only where a surface floats over others or invites pressing, small and tight when near, larger and softer when far; hover or drag raises a control one level, the same way everywhere. Imagery: simple filled icons. Motion: surfaces rise, expand and settle, decelerating in. Avoid: shadows on everything, many levels, a floating surface without a visible edge. Suits layered apps with sheets and menus; heavy for dense tables.',
    specimen: { face: 'sans', weight: 500, radius: 'lg', border: 'none', shadow: 'soft', fill: 'surface', density: 'normal', align: 'start', layer: true },
    refs: [
      { title: 'Elevation, overview (Material Design 3 documentation)', url: 'https://m3.material.io/styles/elevation/overview' },
      { title: 'Elevation, applying elevation (Material Design 3 documentation)', url: 'https://m3.material.io/styles/elevation/applying-elevation' },
    ],
  },
  {
    id: 'glass',
    name: 'Glass',
    group: 'Material and depth',
    line: 'A few frosted, translucent panes over a soft ground, with a light edge.',
    guidance:
      'Layout: a calm ground (a tint or soft gradient made with color-mix() over tokens) with one or two translucent panes over it; never glass on glass on glass. Density: roomy, with large padding inside panes. Type: medium to semibold so it holds over a shifting background; no thin weights. Shape: large radius; a one-pixel light edge (a low-opacity border) that gives the pane thickness. Color: pane fills are a surface token mixed with transparent; one accent. Depth: backdrop blur on the pane, more blur over busier backgrounds, plus a soft shadow under it. Check text and icons against the worst thing that can sit behind them, in light and dark, and give an opaque fallback under prefers-reduced-transparency. Imagery: soft color fields behind. Motion: slow fades and gentle scale. Avoid: glass everywhere, thin text, busy backgrounds with little blur. Suits overlays, bars and media; wrong for dense text.',
    specimen: { face: 'sans', weight: 600, radius: 'lg', border: 'hair', shadow: 'soft', fill: 'glass', density: 'airy', align: 'start' },
    refs: [
      { title: 'Glassmorphism: Definition and Best Practices (Nielsen Norman Group)', url: 'https://www.nngroup.com/articles/glassmorphism/' },
      { title: 'prefers-reduced-transparency (MDN)', url: 'https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-reduced-transparency' },
    ],
  },
  {
    id: 'tactile',
    name: 'Tactile',
    group: 'Material and depth',
    line: 'Controls that look physical: raised, pressable, with light from above.',
    guidance:
      'Layout: group controls on panels the way a device groups them, each control with a clear physical role: a switch that slides, a button that sits proud, a well that holds a value. Density: medium; controls need room to look touchable. Type: sturdy, medium to bold; labels may look engraved, small and uppercase. Shape: rounded, thick-looking parts; a visible rim on every control. Color: neutral materials from the surface tokens, with the accent as an indicator light. Depth: light from above: a subtle top-to-bottom gradient built with color-mix() over one token, a highlight on the top edge and a shadow below; pressed states sink with an inset shadow; inputs and tracks are sunken wells. Imagery: detailed, object-like icons used sparingly. Motion: a short travel on press and a quick settle. Avoid: textures and realism that carry no meaning, gauges where a number is clearer. Suits audio, device and control surfaces; heavy for content screens.',
    specimen: { face: 'sans', weight: 700, radius: 'md', border: 'bevel', shadow: 'soft', fill: 'tint', density: 'normal', align: 'center', caps: true },
    refs: [
      { title: 'Skeuomorphism (Nielsen Norman Group)', url: 'https://www.nngroup.com/articles/skeuomorphism/' },
      { title: 'Skeuomorph (Wikipedia)', url: 'https://en.wikipedia.org/wiki/Skeuomorph' },
    ],
  },
  {
    id: 'soft-relief',
    name: 'Soft relief',
    group: 'Material and depth',
    line: 'Soft raised and sunken surfaces, with real edges on anything you can press.',
    guidance:
      'Layout: few, large, soft shapes with space between them, so each has room for its shadows. Density: low. Type: medium weight in the strongest text color; never pale gray on gray. Shape: large radius everywhere. Color: one mid-tone surface shared by the page and its containers, plus one accent. Depth: static containers get relief only: a lighter shadow toward the light and a darker one away from it, mixed from the surface token; sunken wells use the same pair inset. This look is known to fail contrast when shadow is the only edge, so every interactive control also gets a real border or fill at 3:1 against its surroundings, text at 4.5:1, and states told apart by color, icon or label as well as by shadow. Imagery: simple rounded icons with labels. Motion: slow presses that sink. Avoid: borderless buttons, shadow-only states, pure white or black grounds. Suits a few large controls; wrong for dense or text-heavy UI.',
    specimen: { face: 'sans', weight: 600, radius: 'lg', border: 'none', shadow: 'relief', fill: 'tint', density: 'airy', align: 'center' },
    refs: [
      { title: 'Understanding Success Criterion 1.4.11: Non-text Contrast (W3C)', url: 'https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html' },
      { title: 'Neumorphism and CSS (CSS-Tricks)', url: 'https://css-tricks.com/neumorphism-and-css/' },
    ],
  },
  {
    id: 'dense-tool',
    name: 'Dense tool',
    group: 'Density and purpose',
    line: 'A professional tool: compact rows, panels, shortcuts, color only for meaning.',
    guidance:
      'Layout: panels and rows the way an editor or a trading screen has them: a slim header, aligned columns, a status line; group by closeness and alignment, not by boxes. Density: compact: the smallest spacing steps, short rows, the smaller type sizes; keep messages, validation and hit areas comfortable, and targets at 24 pixels or more. Type: small and even, medium weight for values, with tabular numerals for anything in a column; no display sizes. Shape: the smallest radius; hairline dividers instead of cards. Color: muted neutral chrome; color is reserved for status, selection and the one primary action. Depth: flat; a shadow only on a floating menu. Imagery: small line icons, with keyboard shortcuts shown beside actions. Motion: near instant; nothing that delays a repeated action. Avoid: large padding, hero type, decorative color, big rounded cards. Suits expert, all-day tools; overwhelming for newcomers and marketing.',
    specimen: { face: 'sans', weight: 500, radius: 'sm', border: 'hair', shadow: 'none', fill: 'surface', density: 'tight', align: 'start', rows: true },
    refs: [
      { title: 'UI Density (Matt Strom-Awn)', url: 'https://mattstromawn.com/writing/ui-density/' },
      { title: 'Content density (Cloudscape Design System)', url: 'https://cloudscape.design/foundation/visual-foundation/content-density/' },
    ],
  },
  {
    id: 'data-first',
    name: 'Data-first',
    group: 'Density and purpose',
    line: 'The numbers are the design: little ink that is not data.',
    guidance:
      'Layout: the figure comes first and largest, top and start; supporting figures sit in an aligned grid of small repeated units with shared scales. Density: medium to dense, with no frames around charts or numbers. Type: tabular lining numerals for every number in a column; a large value with a small quiet label and unit; plain words for annotation next to the data. Shape: almost no boxes; minimal gridlines; hairlines only to align. Color: one ink for data, a gray band or line for the normal range, and one accent dot or mark for the current or notable value; never color as the only signal. Depth: none. Imagery: word-sized inline charts drawn as simple SVG where a trend helps, no decoration. Motion: none beyond a value updating in place. Avoid: gauges, heavy legends, 3D, gradients, icons standing in for numbers. Suits metrics, pricing comparisons and reports; cold for onboarding or brand moments.',
    specimen: { face: 'sans', weight: 700, radius: 'none', border: 'none', shadow: 'none', fill: 'surface', density: 'tight', align: 'start', spark: true },
    refs: [
      { title: 'Sparkline theory and practice (Edward Tufte)', url: 'https://www.edwardtufte.com/notebook/sparkline-theory-and-practice-edward-tufte/' },
      { title: 'Small multiple (Wikipedia)', url: 'https://en.wikipedia.org/wiki/Small_multiple' },
    ],
  },
  {
    id: 'high-contrast',
    name: 'High contrast',
    group: 'Density and purpose',
    line: 'Accessible first: strong contrast, real borders, big targets, plain states.',
    guidance:
      'Layout: simple and predictable, with labels always visible. Density: comfortable; every target at least 24 by 24 CSS pixels, and 44 where there is room. Type: the regular and bold weights at the larger sizes; no thin or light text; nothing below the base size. Shape: a real solid border on every control and container, since shadows and background tints vanish in forced-colors mode; clear dividers. Color: the darkest neutral on the lightest and the reverse; aim for 7:1 on text and at least 3:1 on control edges and state marks; one strong accent. State is always shown by shape, icon or words as well as color. Depth: none. Imagery: simple solid icons, each with a text label. Motion: minimal, and none that is needed to understand a change. Focus: a solid outline two pixels or thicker. Avoid: gray on gray, placeholder-only labels, color-only status. Suits public, regulated and outdoor use; plain by design.',
    specimen: { face: 'sans', weight: 700, radius: 'sm', border: 'thick', shadow: 'none', fill: 'surface', density: 'normal', align: 'start', ring: true },
    refs: [
      { title: 'Understanding Success Criterion 1.4.6: Contrast (Enhanced) (W3C)', url: 'https://www.w3.org/WAI/WCAG22/Understanding/contrast-enhanced.html' },
      { title: 'forced-colors (MDN)', url: 'https://developer.mozilla.org/en-US/docs/Web/CSS/@media/forced-colors' },
    ],
  },
  {
    id: 'motion-led',
    name: 'Motion-led',
    group: 'Density and purpose',
    line: 'Movement explains the change: one thing leads, the rest follows.',
    guidance:
      'Layout: design the states first and how one becomes the next; keep one persistent element (a container, a title, a selected item) that visibly carries from state to state. Density: medium. Type: steady, so text does not jump. Shape: consistent radius, so a container can grow into its next form. Color: restrained, so motion is what draws the eye. Depth: a light lift on whatever is moving. Imagery: plain icons that can morph. Motion is the lead axis: every state change has a transition listed in the spec; entering parts decelerate, leaving parts accelerate and go faster than they came; small changes take the hover duration and large-area moves run slower than the move duration; stagger siblings so one thing leads; use layout and presence animation, not decoration. Under reduced motion, keep the feedback as a fade. Avoid: looping or idle animation, long durations. Suits flows with clear before and after; wrong for static, dense reference screens.',
    specimen: { face: 'sans', weight: 600, radius: 'md', border: 'none', shadow: 'soft', fill: 'accent', density: 'normal', align: 'start', trail: true },
    refs: [
      { title: 'Executing UX Animations: Duration and Motion Characteristics (Nielsen Norman Group)', url: 'https://www.nngroup.com/articles/animation-duration/' },
      { title: 'Transitions (Material Design 3 documentation)', url: 'https://m3.material.io/styles/motion/transitions/transition-patterns' },
    ],
  },
  {
    id: 'calm',
    name: 'Calm',
    group: 'Mood',
    line: 'Quiet by default: asks for little attention and shows status at the edge.',
    guidance:
      'Layout: one clear thing at the center of attention, set in a single start-aligned column; everything secondary moves to the trailing edge or behind a disclosure. Density: generous, even spacing. Type: regular and medium weights at modest sizes; nothing shouts. Shape: a soft medium radius; no outlines around containers, with space and a faint tint of the surface doing the separating. Color: low chroma: neutrals and one soft accent; the main action is a quiet tinted fill with dark text, not the darkest block on the screen; status is a small dot with a word, or a quiet count, never a banner; text still meets 4.5:1. Depth: flat. Imagery: little; thin line icons. Motion: slow and small, never attention-seeking. Errors and decisions stay plainly visible; nothing else interrupts. Avoid: badges, toasts, heavy filled buttons, saturated color, dense toolbars. Suits writing, planning and focus tools; too quiet where urgency matters.',
    specimen: { face: 'sans', weight: 500, radius: 'md', border: 'none', shadow: 'none', fill: 'tint', density: 'airy', align: 'start', dot: true },
    refs: [
      { title: 'Calm Technology (Amber Case)', url: 'https://calmtech.com/' },
      { title: 'Calm technology (Wikipedia)', url: 'https://en.wikipedia.org/wiki/Calm_technology' },
    ],
  },
  {
    id: 'playful',
    name: 'Playful',
    group: 'Mood',
    line: 'Round, bright and springy, with small rewards for every action.',
    guidance:
      'Layout: friendly and chunky: big parts, a clear main action, one thing slightly off-axis or oversized for character. Density: low; large touch targets and generous padding. Type: rounded-feeling and bold for headings and actions; short, warm labels. Shape: the largest radius and pills; thick, soft shapes; circles for avatars and counts. Color: several token colors used with confidence, each tied to a meaning, on light grounds; text stays on fills that pass contrast. Depth: soft, short shadows, or a solid darker edge under buttons that the press pushes into. Imagery: simple illustration-like icons with filled shapes. Motion: every action gets small local feedback: a press that squashes a little, a check that pops, a toggle that overshoots and settles; keep each short, and replace with a fade under reduced motion. Avoid: constant or looping motion, thin lines, gray-on-gray. Suits consumer, learning and habit products; wrong for serious or dense professional tools.',
    specimen: { face: 'sans', weight: 800, radius: 'full', border: 'none', shadow: 'hard', fill: 'accent', density: 'airy', align: 'center', soft: true },
    refs: [
      { title: 'Microinteractions in User Experience (Nielsen Norman Group)', url: 'https://www.nngroup.com/articles/microinteractions/' },
      { title: 'Springs and Bounces in Native CSS (Josh W. Comeau)', url: 'https://www.joshwcomeau.com/animation/linear-timing-function/' },
    ],
  },
  {
    id: 'japanese-minimal',
    name: 'Japanese minimal',
    group: 'Mood',
    line: 'Empty space as an element, off-center balance and one quiet detail.',
    guidance:
      'Layout: treat empty space as a part of the design, as important as the content: large, uneven margins, and an off-center balance instead of mirrored symmetry. Density: very low; a few elements, each placed with care. Type: light to regular weights at modest sizes, with one small detail (a label, a number) set apart; hierarchy by position and space before size. Shape: plain forms, small or no radius, one hairline at most. Color: muted, natural neutrals; one quiet accent used once; text still meets 4.5:1, so muted never means pale text. Depth: none. Imagery: none, or one subtle texture or line. Motion: stillness; where something must move, it is slow and slight. The compositional ideas are the point: no decorative brush strokes or themed fonts. Avoid: filling the space, symmetric card grids, bold fills, many icons. Suits focused, premium or reflective moments; wrong when much must be seen at once.',
    specimen: { face: 'sans', weight: 400, radius: 'none', border: 'none', shadow: 'none', fill: 'surface', density: 'airy', align: 'start', offset: true },
    refs: [
      { title: 'Japanese aesthetics (Wikipedia)', url: 'https://en.wikipedia.org/wiki/Japanese_aesthetics' },
      { title: 'Ma, negative space (Wikipedia)', url: 'https://en.wikipedia.org/wiki/Ma_(negative_space)' },
    ],
  },
  {
    id: 'art-deco',
    name: 'Art Deco',
    group: 'Era',
    line: 'Symmetry, stepped forms and fine geometric ornament on a rich ground.',
    guidance:
      'Layout: strict symmetry on a central axis; stacked, stepped tiers that narrow toward the top or the middle. Density: medium, with clear framed zones. Type: uppercase display headings with wide letter spacing, kept to headings and short labels; body text stays plain and readable. Shape: straight lines and stepped corners; thin double or inset frames; chevrons, zigzags or a sunburst of fine lines as a border, a divider or one background motif, drawn in CSS or simple SVG. Color: the darkest neutral or a deep token color as ground, with one bright, metallic-feeling accent kept to thin lines and small details; text on the dark ground uses the lightest neutral so it passes contrast. Depth: flat, glossy feel; no soft shadows. Imagery: stylized geometric motifs, never naturalistic. Motion: measured reveals that fan or step open. Avoid: ornament on every part, thin accent-colored text, asymmetry. Suits premium, event and hospitality moments; wrong for utility screens.',
    specimen: { face: 'sans', weight: 600, radius: 'none', border: 'hair', shadow: 'none', fill: 'ink', density: 'normal', align: 'center', caps: true, frame: true },
    refs: [
      { title: 'Art Deco (Wikipedia)', url: 'https://en.wikipedia.org/wiki/Art_Deco' },
      { title: 'An introduction to Art Deco (V&A)', url: 'https://www.vam.ac.uk/articles/an-introduction-to-art-deco' },
    ],
  },
  {
    id: 'memphis',
    name: 'Memphis',
    group: 'Era',
    line: 'Clashing color blocks, bold pattern and tilted geometric shapes.',
    guidance:
      'Layout: deliberately off-balance: blocks stacked or offset, one part tilted a few degrees, shapes poking out past an edge. Density: medium; content stays in calm, solid panels while the play happens around it. Type: bold, simple sans; short labels; one word may be set large. Shape: plain geometric solids (circles, triangles, bars, squiggle lines) as accents, with solid dark outlines; mixed radii on purpose. Color: three or more token colors placed side by side so they clash, in flat fills; all text sits on solid neutral or passing fills, never on pattern. Depth: flat; a hard offset block instead of a shadow. Imagery: one repeating pattern (dots, dashes, confetti) made in CSS, confined to a background band or one panel. Motion: quick wobbles and pops, used sparingly. Avoid: pattern behind text, gradients, soft shadows, pattern on every surface. Suits youth, events, celebration and empty states; tiring for everyday tools.',
    specimen: { face: 'sans', weight: 800, radius: 'sm', border: 'thick', shadow: 'hard', fill: 'tint', density: 'normal', align: 'start', tilt: true, dots: true },
    refs: [
      { title: 'Memphis Group (Wikipedia)', url: 'https://en.wikipedia.org/wiki/Memphis_Group' },
      { title: 'Memphis Group: awful or awesome? (Design Museum)', url: 'https://designmuseum.org/discover-design/all-stories/memphis-group-awful-or-awesome' },
    ],
  },
  {
    id: 'retro-desktop',
    name: 'Retro desktop',
    group: 'Era',
    line: 'Nineties system chrome: gray panels, beveled buttons and title bars.',
    guidance:
      'Layout: window-like panels with a title bar strip, a body and a row of small buttons at the end; group boxes with a caption on the frame; a status strip split into fields. Density: compact, with targets still 24 pixels or more. Type: one plain sans at one or two sizes; bold only in title bars. Shape: zero radius everywhere. Color: one mid neutral for all chrome, the lightest surface for wells, a strong accent only on the title bar with light text. Depth: bevels made of one-pixel light edges at the top and start and dark edges at the bottom and end, built from neutral tokens with inset shadows; buttons are raised and sink when pressed; fields, lists and checkboxes sit in sunken wells; add a real border so the edges survive forced colors. Imagery: tiny pictorial icons. Motion: none. Avoid: soft shadows, gradients, rounded corners. Suits nostalgic, tool-like or humorous moments; dated for most products.',
    specimen: { face: 'sans', weight: 700, radius: 'none', border: 'bevel', shadow: 'none', fill: 'tint', density: 'tight', align: 'start', titlebar: true },
    refs: [
      { title: '98.css, a design system for building faithful recreations of old UIs', url: 'https://jdan.github.io/98.css/' },
      { title: 'Windows 95 (Wikipedia)', url: 'https://en.wikipedia.org/wiki/Windows_95' },
    ],
  },
];
